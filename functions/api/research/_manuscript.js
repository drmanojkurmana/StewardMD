/* ResearchMD Phase 5A.3 manuscript API (ES module, server side).
 * Contract: docs/research/contracts/phase-5/manuscript-api.md.
 * Numbers stay canonical {{run:<id>.<field>}} tokens (tokens.md). This module
 * looks up values already stored on a run or in the draft token table. It
 * never runs the stats engine and never rewrites a token into a number.
 *
 * A finished manuscript_draft job (result.json {draft}) becomes the next
 * version. jobCallback calls ingestManuscriptJob; GET also ingests so a
 * settled job shows up even when the callback already returned.
 */
import ENGINE from "./_engine.js";

const READ_ROLES = ["owner", "editor", "analyst", "reviewer", "viewer"];
const WRITE_ROLES = ["owner", "editor", "analyst"];
const APPROVE_ROLES = ["owner", "editor"];

const TOKEN_RE = /\{\{run:([A-Za-z0-9_-]+)\.([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)\}\}/g;
/* F-10: an AI or vendor name is never a valid author entry (exact,
 * case-insensitive match only; "MaiK Rao" stays a human byline entry). */
const AI_AUTHOR_NAMES = new Set(["maik", "stewardmd", "researchmd", "chatgpt", "gpt", "gemini", "claude", "openai"]);
export const AI_AUTHOR_MESSAGE = "AI tools cannot be listed as authors.";
/* F-12: publication consent is required only for single-patient publications. */
const CASE_STUDY_RE = /case[-_\s]?(?:report|series)/i;
export const PUBLICATION_CONSENT_MESSAGE =
  "Confirm the patient's written consent for publication first (Publication consent step).";
const LOOSE_RE = /\{\{run:([^}]*)\}\}/g;
const NUMBER_RE = /(?<![A-Za-z0-9_])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![A-Za-z0-9_])/g;
const YEAR_RE = /^(?:19|20)\d{2}$/;
const REVIEWER_RE = /\b\d+\s+(?:reviewers|assessors|screeners)\b|\b(?:reviewers|assessors|screeners)\s*(?:=|:)\s*\d+/gi;
const THRESHOLD_RE = /\b(?:threshold|cutoff|alpha|significance level|type I error)\b[^.!?]{0,30}?\d+(?:\.\d+)?%?|\b(?:heterogeneity|I2|I\u00b2)\b[^.!?]{0,30}?\b(?:25|50|75)\s*%|\b(?:90|95|99)\s*%\s*(?:CI|confidence)\b|\b(?:fewer\s+than|less\s+than|at\s+least|minimum\s+of)\s+\d+\s+(?:studies|trials)\b|\bk\s*(?:<|<=|>|>=|=)\s*10\b|\b(?:RoB|ROB|QUADAS|ROBINS-I|GRADE|PRISMA|CONSORT|STROBE)\s*-?\s*(?:20\d{2}|[12])\b|\bDomain\s+[1-5]\b|\b(?:PMID|PMCID)\s*[:#]?\s*\d{4,10}\b/gi;
/* An exponent is notation, not a result: I^2, chi^{2}, \\textsuperscript{2}. */
const EXPONENT_RE = /(?:\^\{?|\\textsuperscript\{)\s*\d+(?:\.\d+)?/g;
const CITE_RE = /\\cite\{([^}]+)\}|\[@([A-Za-z0-9_:-]+)\]/g;
const CLAIM_RE = /\b(?:reduc\w*|decreas\w*|increas\w*|improv\w*|worsen\w*|significant\w*|associat\w*|superior|inferior)\b/i;
/* A research question or objective is not a result claim; it needs no source. */
const WHETHER_RE = /\bwhether\b/i;
const OBJECTIVE_RE = /\b(?:aim(?:s|ed)?|objective|purpose|we (?:sought|set out) to|this (?:review|study|analysis) (?:asks|examines|assesses|evaluates|addresses))\b/i;
const CAUTION_RE = /\b(?:should\s+distinguish|distinguish\s+(?:a\s+)?(?:possible|potential)\s+\w+(?:\s+in\b[^.!?]*)?\s+from\s+evidence\s+of|should\s+not\s+be\s+(?:assumed|taken|treated|extrapolated|interpreted)\s+(?:to|as))\b/i;
const NEG_METHOD_RE = /\b(?:do\s+not|does\s+not|did\s+not|cannot|could\s+not|unable\s+to)\s+(?:establish|prove|justify|confirm|demonstrate|support|exclude)\b|\blimit(?:ed|ing)\s+(?:statistical\s+)?power\s+to\s+detect\b|\b(?:improve|increase)\s+(?:the\s+)?(?:statistical\s+)?(?:power|precision|comparability|completeness|consistency|reporting)\s+of\b|\bprecision\s+of\s+(?:future|pooled|effect)\s+estimates\b|\bfuture\s+(?:trials|studies|research|cohorts)\s+(?:should|could|may|will|are\s+needed)\b/i;
const DIR_DOWN_RE = /\b(?:reduc\w*|decreas\w*|lower(?:ed|ing|s)?|declin\w*)\b/i;
const DIR_UP_RE = /\b(?:increas\w*|higher|elevat\w*|greater)\b/i;
const SIG_NEG_RE = /\b(?:not|no|without|neither|nor|never)\s+(?:statistically\s+|clinically\s+|significantly\s+|reach\s+(?:statistical\s+)?|achieve\s+(?:statistical\s+)?)?significan\w*|\bfail(?:s|ed)?\s+to\s+reach\s+(?:statistical\s+)?significan\w*|\bdid\s+not\s+(?:reach|achieve|attain|show|demonstrate)\s+(?:statistical\s+)?significan\w*|\bdid\s+not\s+significantly\b|\bnon-?significan\w*|\bcross(?:ed|es|ing)?\s+(?:the\s+)?(?:null|unity|no\s+effect|1(?:\.0)?)\b|\binclud(?:e|es|ed|ing)\s+(?:the\s+)?(?:null|unity|no\s+effect|1(?:\.0)?)\b|\blimited\s+(?:statistical\s+)?power\s+to\s+detect\b|\b(?:cannot|could\s+not)\s+exclude\s+(?:a\s+)?(?:clinically\s+|statistically\s+)?significan\w*|\b(?:was|were|is|are)\s+not(?=\s*(?:[,;.]|$))/i;
const SIG_RE = /\bsignificant(?:ly)?\b/i;
const SENTENCE_RE = /(?<=[.!?])\s+/;
const NUMBER_SECTIONS = ["abstract", "results"];
const CLAIM_SECTIONS = ["abstract", "results", "discussion"];
const BRACKET_SECTIONS = ["abstract", "introduction", "methods", "results", "discussion", "conclusion"];
const CI_ALIASES = { ci: 1, ci95: 1, confidence_interval: 1, confidenceinterval: 1 };
const TWO_DEC = { estimate: 1, effect: 1, yi: 1, or: 1, rr: 1, rd: 1, md: 1, smd: 1, hr: 1, hedges_g: 1, ciLower: 1, ciUpper: 1, ci_lower: 1, ci_upper: 1, lower: 1, upper: 1, tau2: 1, tau: 1, se: 1, se_yi: 1, q: 1 };
const INT_FIELDS = { k: 1, n: 1, total: 1, sample_size: 1, count: 1, studies: 1, participants: 1, events: 1, events_intervention: 1, events_control: 1, df: 1 };
const NULLS = { OR: 1, RR: 1, HR: 1, ROM: 1, IRR: 1, RRR: 1, MD: 0, RD: 0, SMD: 0 };
const RATIO_MEASURES = new Set(["OR", "RR", "HR", "ROM", "IRR", "RRR"]);
/* Engine runs (research-engine.js) store pooled/wald/hksj/predictionInterval on log scale
 * for ratio measures; exponentiate those paths once so tokens render on ratio display scale. */
const LOG_RATIO_PATHS = new Set([
  "pooled.effect", "pooled.ciLower", "pooled.ciUpper",
  "wald.effect", "wald.ciLower", "wald.ciUpper",
  "hksj.effect", "hksj.ciLower", "hksj.ciUpper",
  "predictionInterval.lower", "predictionInterval.upper",
]);

function iso(ts) {
  return new Date(ts).toISOString().replace(/\.\d{3}Z$/, "Z");
}
export function isAiAuthor(name) {
  return AI_AUTHOR_NAMES.has(String(name || "").trim().toLowerCase());
}
export function isCaseStudyType(studyType) {
  return CASE_STUDY_RE.test(String(studyType || ""));
}
export async function publicationConsentRecord(db, projectId) {
  const row = await db.prepare(
    "SELECT * FROM research_publication_consents WHERE project_id=? ORDER BY created_ts DESC, id DESC LIMIT 1"
  ).bind(projectId).first();
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    writtenConsentObtained: row.written_consent_obtained === 1,
    patientSawManuscript: row.patient_saw_manuscript === 1,
    consentDate: row.consent_date || "",
    manuscriptVersion: row.manuscript_version == null ? null : row.manuscript_version,
    signedBy: row.signed_by || "",
    signedAt: row.signed_at ? iso(row.signed_at) : "",
  };
}
/* True when the project is a case report or case series and no publication
 * consent record exists yet. Every other study type is exempt (F-12). */
export async function publicationConsentRequired(db, projectId) {
  const project = await db.prepare("SELECT study_type FROM research_projects WHERE id=? AND status!='deleted'")
    .bind(projectId).first();
  if (!project || !isCaseStudyType(project.study_type)) return false;
  return !(await publicationConsentRecord(db, projectId));
}
function consentDateOk(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false;
  const t = Date.parse(value.trim());
  if (Number.isNaN(t)) return false;
  return value.trim() <= new Date().toISOString().slice(0, 10);
}
function parseJson(text, fallback) {
  try { const v = JSON.parse(text || ""); return v == null ? fallback : v; } catch { return fallback; }
}
function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function sectionGated(section, names) {
  const id = String(section.id || "").toLowerCase();
  const heading = String(section.heading || "").toLowerCase();
  return names.some((n) => id.indexOf(n) >= 0 || heading.indexOf(n) >= 0);
}
const MODEL_LABELS = {
  fixed: "fixed-effect",
  random_dl: "random-effects (DerSimonian-Laird)",
  random_reml: "random-effects (REML)",
};
const TEST_LABELS = {
  wald: "Wald",
  knha: "Knapp-Hartung",
};
function formatP(p) {
  if (p < 0.001) return "< .001";
  if (p > 0.999) return "> .999";
  return p.toFixed(3).replace(/^0/, "");
}
function formatField(fieldPath, value) {
  const last = String(fieldPath).split(".").pop();
  if (typeof value === "string") {
    if (last === "model") return MODEL_LABELS[value] || value;
    if (last === "test") return TEST_LABELS[value] || value;
    if (last === "measure") return value;
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (last === "p" || last === "pValue" || last === "p_value" || last === "pval") return formatP(value);
  if (last === "i2" || last === "i_squared") return value.toFixed(1) + "%";
  if (INT_FIELDS[last]) return String(Math.round(value));
  if (TWO_DEC[last] || typeof value === "number") return value.toFixed(2);
  return String(value);
}
function formatCi(lo, hi) {
  const a = formatField("estimate", lo);
  const b = formatField("estimate", hi);
  if (a == null || b == null) return null;
  return "(95% CI " + a + " to " + b + ")";
}

/* Stored numbers only: draft token table first, then each saved run's
 * result_json. No derived estimates. */
export async function tokenTable(db, projectId, stored) {
  const table = {};
  const src = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  for (const key of Object.keys(src)) {
    const entry = src[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const runId = entry.runId || key.split(".", 1)[0];
    table[key] = {
      value: entry.value, null: entry.null, measure: entry.measure || "", runId,
    };
  }
  const runs = (await db.prepare("SELECT id, measure, result_json, manifest_json FROM research_runs WHERE project_id=?").bind(projectId).all()).results || [];
  let studyById = null;
  try {
    const stRows = (await db.prepare("SELECT id, inputs_json FROM research_studies WHERE project_id=?").bind(projectId).all()).results || [];
    studyById = new Map(stRows.map((r) => [r.id, r]));
  } catch {}
  for (const run of runs) {
    const result = parseJson(run.result_json, {});
    const manifest = parseJson(run.manifest_json, {});
    const isEngineRatio = RATIO_MEASURES.has(String(run.measure || "").toUpperCase()) &&
      !!(result && result.pooled && typeof result.pooled === "object" && !Array.isArray(result.pooled)) &&
      result.scale !== "ratio";
    walkResult(result, "", table, run.id, run.measure, isEngineRatio);
    addRunMetadata(table, run, result);
    addRunCounts(table, run, result, manifest, studyById);
  }
  return table;
}
/* The engine stores the model and test names on result_json as strings, and
 * the study count only as the length of result.weights (or the manifest
 * inputs). The client resolver has always derived these; the export gate
 * needs the same view or it blocks a manuscript the app itself drafted. */
function addRunMetadata(table, run, result) {
  for (const field of ["model", "test", "measure"]) {
    const v = (result && result[field]) || (run && run[field]);
    const key = run.id + "." + field;
    if (typeof v === "string" && v && !table[key]) table[key] = { value: v, runId: run.id, measure: run.measure, null: NULLS[run.measure] };
  }
}
function addRunCounts(table, run, result, manifest, studyById) {
  const weights = Array.isArray(result && result.weights) ? result.weights : null;
  const inputs = Array.isArray(manifest && manifest.inputs) ? manifest.inputs : [];
  const excluded = new Set((Array.isArray(result && result.excluded) ? result.excluded : [])
    .map((e) => String(e && typeof e === "object" ? e.id : e)));
  const analysed = inputs.filter((input) => !excluded.has(String(input && input.id)));
  const k = (weights && weights.length) || analysed.length || 0;
  if (k > 0) {
    for (const field of ["k", "studies"]) {
      const key = run.id + "." + field;
      if (!table[key]) table[key] = { value: k, runId: run.id, measure: run.measure, null: NULLS[run.measure] };
    }
  }
  /* A total that silently drops trials without arm counts is a wrong number,
   * not a partial one, so only publish it when every analysed trial has n. */
  let total = 0;
  const complete = analysed.length > 0 && analysed.every((input) => {
    let vals = input && input.values && typeof input.values === "object" ? input.values : {};
    if ((vals.n1 == null || vals.n2 == null) && studyById && input && input.id) {
      const stRow = studyById.get(input.id);
      if (stRow && stRow.inputs_json) vals = Object.assign({}, parseJson(stRow.inputs_json, {}), vals);
    }
    const rawN1 = vals.n1 != null ? vals.n1 : vals.total1;
    const rawN2 = vals.n2 != null ? vals.n2 : vals.total2;
    const n1 = Number(rawN1);
    const n2 = Number(rawN2);
    if (rawN1 != null && rawN2 != null && Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0) {
      total += n1 + n2;
      return true;
    }
    return false;
  });
  if (complete) {
    for (const field of ["n", "total", "sample_size", "participants"]) {
      const key = run.id + "." + field;
      if (!table[key]) table[key] = { value: total, runId: run.id, measure: run.measure, null: NULLS[run.measure] };
    }
  }
}
function walkResult(node, prefix, table, runId, measure, isEngineRatio) {
  if (!node || typeof node !== "object") return;
  for (const k of Object.keys(node)) {
    if (!/^[A-Za-z0-9_]+$/.test(k)) continue;
    const path = prefix ? prefix + "." + k : k;
    const v = node[k];
    const key = runId + "." + path;
    if (typeof v === "number" && Number.isFinite(v)) {
      const outVal = (isEngineRatio && LOG_RATIO_PATHS.has(path)) ? Math.exp(v) : v;
      if (!table[key] && Number.isFinite(outVal)) table[key] = { value: outVal, runId, measure, null: NULLS[measure] };
    } else if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n))) {
      if (!table[key]) table[key] = { value: v.slice(), runId, measure, null: NULLS[measure] };
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      walkResult(v, path, table, runId, measure, isEngineRatio);
    }
  }
}
const FIELD_ALIASES = {
  estimate: ["effect", "pooled.effect"],
  effect: ["estimate", "pooled.effect"],
  ciLower: ["ci_lower", "pooled.ciLower"],
  ci_lower: ["ciLower", "pooled.ciLower"],
  ciUpper: ["ci_upper", "pooled.ciUpper"],
  ci_upper: ["ciUpper", "pooled.ciUpper"],
  p: ["pooled.p"],
  i2: ["heterogeneity.i2"],
  tau2: ["heterogeneity.tau2"],
  q: ["heterogeneity.q"],
  df: ["heterogeneity.df"],
};
function fieldValue(table, runId, field) {
  const entry = table[runId + "." + field];
  if (entry && typeof entry.value === "number") return entry.value;
  const alts = FIELD_ALIASES[field];
  if (alts) {
    for (const alt of alts) {
      const e2 = table[runId + "." + alt];
      if (e2 && typeof e2.value === "number") return e2.value;
    }
  }
  return null;
}
function boundsOf(table, runId) {
  const lo = fieldValue(table, runId, "ciLower");
  const hi = fieldValue(table, runId, "ciUpper");
  if (lo != null && hi != null) return [lo, hi];
  const ci = table[runId + ".ci"];
  if (ci && Array.isArray(ci.value) && ci.value.length === 2) return ci.value;
  return null;
}
function tokenResolves(table, runId, field) {
  if (table[runId + "." + field]) return true;
  if (fieldValue(table, runId, field) != null) return true;
  if (CI_ALIASES[String(field).toLowerCase()] && boundsOf(table, runId)) return true;
  return false;
}
function publicTokens(text, table) {
  const out = {};
  const re = new RegExp(TOKEN_RE.source, "g");
  let m;
  while ((m = re.exec(text || "")) !== null) {
    const runId = m[1], field = m[2], key = runId + "." + field;
    if (out[key] || !tokenResolves(table, runId, field)) continue;
    if (CI_ALIASES[field.toLowerCase()] && !table[key]) {
      const bounds = boundsOf(table, runId);
      const formatted = bounds ? formatCi(bounds[0], bounds[1]) : null;
      if (formatted) out[key] = { value: bounds, formatted };
      continue;
    }
    const entry = table[key];
    if (entry && Array.isArray(entry.value) && entry.value.length === 2) {
      const formatted = formatCi(entry.value[0], entry.value[1]);
      if (formatted) out[key] = { value: entry.value, formatted };
      continue;
    }
    const val = entry ? entry.value : fieldValue(table, runId, field);
    if (val == null) continue;
    const formatted = formatField(field, val);
    if (formatted == null) continue;
    out[key] = { value: val, formatted };
  }
  return out;
}
function runIdsOf(sections, table) {
  const ids = new Set();
  for (const key of Object.keys(table || {})) {
    const id = key.split(".", 1)[0];
    if (id) ids.add(id);
  }
  const re = new RegExp(TOKEN_RE.source, "g");
  for (const s of sections) {
    let m;
    while ((m = re.exec(s.text || "")) !== null) ids.add(m[1]);
  }
  return [...ids].sort();
}

function maskTokens(text) {
  return text.replace(new RegExp(TOKEN_RE.source, "g"), (s) => " ".repeat(s.length));
}
/* Draft text is converted from LaTeX ("Table 1", numbered lists); those numbers are labels, not results. */
const TABLE_FIGURE_RE = /\b(?:Table|Figure|Fig\.|Supplementary Table|eTable|eFigure)\s+\d+[A-Za-z]?\b/g;
const LIST_NUMBER_RE = /(?:^|\n)\s*\d+\.\s/g;
/* A number carrying a measurement unit states a definition or a timepoint
 * ("500 mL", "24 hours", "10 mg"), not a result effect. */
const UNIT_RE = /(?<![A-Za-z0-9_.])\d{1,3}(?:,\d{3})*(?:\.\d+)?\s*(?:mL|ml|millilit(?:re|er)s?|litres?|liters?|hours?|hrs?|h|minutes?|mins?|days?|weeks?|months?|kg|mg|µg|ug|mmHg|°C)\b/gi;
const NUMBER_IN_TEXT_RE = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
function numericKey(token) {
  const n = Number(String(token).replace(/,/g, ""));
  return Number.isFinite(n) ? String(n) : null;
}
/* Numbers a human verified on the extraction screen are traceable evidence,
 * not hand-typed results. They may be reported at trial level in Abstract or
 * Results while the pooled estimate stays a run token. */
export function numbersInText(text, into) {
  const set = into || new Set();
  const re = new RegExp(NUMBER_IN_TEXT_RE.source, "g");
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    const key = numericKey(m[0]);
    if (key != null) set.add(key);
  }
  return set;
}
function numbersInJson(value, into) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const key = numericKey(value);
    if (key != null) into.add(key);
  } else if (Array.isArray(value)) {
    for (const v of value) numbersInJson(v, into);
  } else if (value && typeof value === "object") {
    for (const key of Object.keys(value)) numbersInJson(value[key], into);
  }
  return into;
}
function addRoundedNumber(set, val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return;
  for (const dec of [1, 2, 3]) {
    const key = numericKey(val.toFixed(dec));
    if (key != null) set.add(key);
  }
  const raw = numericKey(val);
  if (raw != null) set.add(raw);
}
export async function verifiedEvidenceNumbers(db, projectId) {
  const set = new Set();
  const rows = (await db.prepare("SELECT id, quote, inputs_json, measure, verified FROM research_studies WHERE project_id=? AND verified=1").bind(projectId).all()).results || [];
  const studyById = new Map();
  for (const row of rows) {
    if (row.id) studyById.set(row.id, row);
    numbersInText(row.quote, set);
    if (/\bp\s*<\s*\.?001\b/i.test(String(row.quote || ""))) set.add("0.001");
    numbersInJson(parseJson(row.inputs_json, {}), set);
  }
  try {
    const searchRows = (await db.prepare("SELECT result_count FROM research_search_runs WHERE project_id=?").bind(projectId).all()).results || [];
    for (const sr of searchRows) {
      if (typeof sr.result_count === "number" && Number.isFinite(sr.result_count)) set.add(String(sr.result_count));
    }
  } catch {}
  try {
    const prismaRows = (await db.prepare("SELECT * FROM research_prisma_counts WHERE project_id=?").bind(projectId).all()).results || [];
    const pr = prismaRows[0];
    if (pr && typeof pr.records_identified === "number") {
      for (const k of [
        "records_identified", "records_from_databases", "records_from_other_sources",
        "records_duplicates_removed", "records_screened", "records_excluded",
        "reports_sought", "reports_not_retrieved", "reports_assessed",
        "reports_excluded", "studies_included",
      ]) {
        if (typeof pr[k] === "number" && Number.isFinite(pr[k])) set.add(String(pr[k]));
      }
    }
  } catch {}
  try {
    const robRows = (await db.prepare("SELECT study_id, tool, overall FROM research_rob_assessments WHERE project_id=? ORDER BY created_ts DESC").bind(projectId).all()).results || [];
    const seen = new Set();
    const counts = { low: 0, some_concerns: 0, high: 0 };
    let total = 0;
    for (const rr of robRows) {
      if (!rr || !rr.study_id || !rr.overall) continue;
      const key = String(rr.study_id) + "|" + String(rr.tool || "rob2");
      if (seen.has(key)) continue;
      seen.add(key);
      total++;
      if (counts[rr.overall] != null) counts[rr.overall]++;
    }
    if (total > 0) {
      set.add("0");
      set.add(String(total));
      if (counts.low > 0) set.add(String(counts.low));
      if (counts.some_concerns > 0) set.add(String(counts.some_concerns));
      if (counts.high > 0) set.add(String(counts.high));
    }
  } catch {}
  try {
    const gradeRows = (await db.prepare("SELECT input_json, result_json, baseline_risk FROM research_grade_assessments WHERE project_id=?").bind(projectId).all()).results || [];
    for (const gr of gradeRows) {
      if (typeof gr.baseline_risk === "number") addRoundedNumber(set, gr.baseline_risk);
      numbersInJson(parseJson(gr.input_json, {}), set);
      numbersInJson(parseJson(gr.result_json, {}), set);
    }
  } catch {}
  try {
    const runRows = (await db.prepare("SELECT id, measure, model, test, level, result_json, manifest_json FROM research_runs WHERE project_id=? ORDER BY created_ts DESC LIMIT 3").bind(projectId).all()).results || [];
    for (const run of runRows) {
      if (!run || !run.measure || !run.result_json) continue;
      const resObj = parseJson(run.result_json, {});
      const manObj = parseJson(run.manifest_json, {});
      if (typeof resObj.k === "number" && Number.isFinite(resObj.k)) set.add(String(Math.round(resObj.k)));
      if (Array.isArray(resObj.weights) && resObj.weights.length) set.add(String(resObj.weights.length));
      if (resObj.pooled && typeof resObj.pooled.p === "number" && Number.isFinite(resObj.pooled.p)) {
        addRoundedNumber(set, resObj.pooled.p);
        if (resObj.pooled.p >= 0 && resObj.pooled.p < 0.001) set.add("0.001");
      }
      const het = resObj && resObj.heterogeneity;
      if (het) {
        if (typeof het.p === "number" && Number.isFinite(het.p)) addRoundedNumber(set, het.p);
        if (typeof het.df === "number" && Number.isFinite(het.df)) set.add(String(Math.round(het.df)));
        if (typeof het.q === "number" && Number.isFinite(het.q)) addRoundedNumber(set, het.q);
        if (typeof het.i2 === "number" && Number.isFinite(het.i2)) addRoundedNumber(set, het.i2);
        if (typeof het.tau2 === "number" && Number.isFinite(het.tau2)) addRoundedNumber(set, het.tau2);
        if (typeof het.q === "number" && typeof het.df === "number" && het.q > 0 && het.df > 0) {
          addRoundedNumber(set, Math.max(0, ((het.q - het.df) / het.q) * 100));
        }
      }
      const excluded = new Set((Array.isArray(resObj && resObj.excluded) ? resObj.excluded : []).map((e) => String(e && typeof e === "object" ? e.id : e)));
      const manifestInputs = Array.isArray(manObj && manObj.inputs) ? manObj.inputs : [];
      const engineStudies = [];
      let knownTotal = 0;
      let reportedCount = 0;
      let analysedCount = 0;
      for (const inp of manifestInputs) {
        if (!inp || excluded.has(String(inp.id))) continue;
        analysedCount++;
        const stRow = studyById.get(inp.id);
        const stVals = stRow ? parseJson(stRow.inputs_json, {}) : {};
        const vals = (inp.values && typeof inp.values === "object") ? Object.assign({}, stVals, inp.values) : stVals;
        if (vals && typeof vals === "object") {
          engineStudies.push(Object.assign({ id: inp.id, verified: true }, vals));
          const rn1 = vals.n1 != null ? vals.n1 : vals.total1;
          const rn2 = vals.n2 != null ? vals.n2 : vals.total2;
          const n1 = Number(rn1);
          const n2 = Number(rn2);
          if (rn1 != null && rn2 != null && Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0) {
            knownTotal += Math.round(n1 + n2);
            reportedCount++;
          }
        }
      }
      if (knownTotal > 0) {
        set.add(String(knownTotal));
        if (reportedCount > 0) set.add(String(reportedCount));
        if (analysedCount > 0) set.add(String(analysedCount));
      }
      if (engineStudies.length >= 2 && ENGINE && typeof ENGINE.run === "function") {
        const isRatio = RATIO_MEASURES.has(String(run.measure).toUpperCase());
        const scaleVal = (v) => (isRatio ? Math.exp(v) : v);
        try {
          const fx = ENGINE.run({ measure: run.measure, model: "fixed", test: "wald", level: run.level || 0.95, studies: engineStudies });
          if (fx && fx.pooled) {
            addRoundedNumber(set, scaleVal(fx.pooled.effect));
            addRoundedNumber(set, scaleVal(fx.pooled.ciLower));
            addRoundedNumber(set, scaleVal(fx.pooled.ciUpper));
            addRoundedNumber(set, fx.pooled.p);
            if (typeof fx.pooled.p === "number" && fx.pooled.p >= 0 && fx.pooled.p < 0.001) set.add("0.001");
          }
          if (fx && fx.heterogeneity) {
            addRoundedNumber(set, fx.heterogeneity.i2);
            addRoundedNumber(set, fx.heterogeneity.q);
            if (typeof fx.heterogeneity.df === "number" && Number.isFinite(fx.heterogeneity.df)) {
              set.add(String(Math.round(fx.heterogeneity.df)));
            }
            if (typeof fx.heterogeneity.p === "number" && Number.isFinite(fx.heterogeneity.p)) {
              addRoundedNumber(set, fx.heterogeneity.p);
            }
          }
        } catch {}
        if (engineStudies.length >= 3 && typeof ENGINE.leaveOneOut === "function") {
          try {
            const loo = ENGINE.leaveOneOut({ measure: run.measure, model: run.model || "random_reml", test: run.test || "knha", level: run.level || 0.95, studies: engineStudies });
            let crosses = 0;
            for (const row of loo) {
              const est = scaleVal(row.effect);
              const lo = scaleVal(row.ciLower);
              const hi = scaleVal(row.ciUpper);
              addRoundedNumber(set, est);
              addRoundedNumber(set, lo);
              addRoundedNumber(set, hi);
              addRoundedNumber(set, row.i2);
              const nullVal = isRatio ? 1 : 0;
              if (lo <= nullVal && hi >= nullVal) crosses++;
            }
            set.add(String(loo.length));
            set.add(String(crosses));
          } catch {}
        }
        if (engineStudies.length >= 10 && typeof ENGINE.egger === "function") {
          try {
            const eg = ENGINE.egger({ measure: run.measure, model: run.model || "random_reml", test: run.test || "knha", level: run.level || 0.95, studies: engineStudies });
            if (eg) {
              addRoundedNumber(set, eg.est);
              addRoundedNumber(set, eg.t);
              addRoundedNumber(set, eg.p);
              if (eg.df != null) set.add(String(eg.df));
            }
          } catch {}
        }
      }
    }
  } catch {}
  return set;
}
function allowedNumberSpans(text) {
  const spans = [];
  for (const re of [REVIEWER_RE, THRESHOLD_RE, TABLE_FIGURE_RE, LIST_NUMBER_RE, EXPONENT_RE, UNIT_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      const inner = new RegExp(NUMBER_RE.source, "g");
      let n;
      while ((n = inner.exec(m[0])) !== null) spans.push([m.index + n.index, m.index + n.index + n[0].length]);
    }
  }
  return spans;
}
function spanAllowed(spans, start, end) {
  return spans.some((s) => s[0] === start && s[1] === end);
}

function hasUnbalancedBrackets(sentence) {
  const cleaned = String(sentence || "")
    .replace(/(?:^|\n|[.;:]\s+)(?:\d{1,2}|[a-zA-Z])\)\s+/g, " ")
    .replace(/\[@[A-Za-z0-9_:-]+(?:\s*,\s*@?[A-Za-z0-9_:-]+)*\]/g, " ")
    .replace(/\\cite\{[^}]+\}/g, " ");
  const hasNumberStmt = new RegExp(TOKEN_RE.source).test(cleaned) || /\d/.test(cleaned);
  if (!hasNumberStmt) return false;
  let round = 0;
  let square = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned.charAt(i);
    if (ch === "(") round++;
    else if (ch === ")") {
      round--;
      if (round < 0) return true;
    } else if (ch === "[") square++;
    else if (ch === "]") {
      square--;
      if (square < 0) return true;
    }
  }
  return round !== 0 || square !== 0;
}

/* Release gates. Types follow manuscript-api.md. Values compared here are
 * the stored token table, never a freshly computed effect. */
export function gateManuscript(sections, references, table, opts) {
  const requireRunTokens = !(opts && opts.requireRunTokens === false);
  const traceable = opts && opts.traceableNumbers instanceof Set ? opts.traceableNumbers : null;
  const failures = [];
  const checks = {
    tokens: { total: 0, resolved: 0, unresolved: 0 },
    citations: { total: 0, resolved: 0, unresolved: 0 },
    claims: { total: 0, linked: 0, unlinked: 0 },
  };
  const refs = Array.isArray(references) ? references : [];
  const byKey = {};
  for (const r of refs) if (r && r.key) byKey[r.key] = r;
  for (const section of sections) {
    const text = String(section.text || "");
    const sid = section.id || "";
    const location = (section.heading || sid || "Section") + " section";
    const numberGated = requireRunTokens && sectionGated(section, NUMBER_SECTIONS);
    if (numberGated) {
      const masked = maskTokens(text);
      const allowed = allowedNumberSpans(text);
      const numRe = new RegExp(NUMBER_RE.source, "g");
      let n;
      while ((n = numRe.exec(masked)) !== null) {
        if (YEAR_RE.test(n[0]) || spanAllowed(allowed, n.index, n.index + n[0].length)) continue;
        if (traceable && traceable.has(numericKey(n[0]))) continue;
        failures.push({
          type: "unresolved_token",
          message: "Bare number " + n[0] + " in " + location + " is not a run token.",
          token: n[0], sectionId: sid, location,
        });
      }
    }
    const tokRe = new RegExp(TOKEN_RE.source, "g");
    let tm;
    while ((tm = tokRe.exec(text)) !== null) {
      checks.tokens.total++;
      if (tokenResolves(table, tm[1], tm[2])) checks.tokens.resolved++;
      else {
        checks.tokens.unresolved++;
        failures.push({
          type: "unresolved_token",
          message: "Token " + tm[0] + " cannot be resolved from saved runs.",
          token: tm[0], sectionId: sid, location,
        });
      }
    }
    const loose = new RegExp(LOOSE_RE.source, "g");
    let lm;
    while ((lm = loose.exec(text)) !== null) {
      if (new RegExp("^" + TOKEN_RE.source + "$").test(lm[0])) continue;
      checks.tokens.total++;
      checks.tokens.unresolved++;
      failures.push({
        type: "unresolved_token",
        message: "Token " + lm[0] + " is not the canonical {{run:<id>.<field>}} form.",
        token: lm[0], sectionId: sid, location,
      });
    }
    const citeRe = new RegExp(CITE_RE.source, "g");
    let cm;
    while ((cm = citeRe.exec(text)) !== null) {
      const raw = cm[1] || cm[2] || "";
      for (const key of raw.split(",").map((k) => k.trim()).filter(Boolean)) {
        checks.citations.total++;
        const ref = byKey[key];
        const doi = ref && ref.doi ? String(ref.doi) : "";
        const pmid = ref && ref.pmid ? String(ref.pmid) : "";
        if (ref && (doi || pmid)) checks.citations.resolved++;
        else {
          checks.citations.unresolved++;
          failures.push({
            type: "unresolved_citation",
            message: ref
              ? "Citation key " + key + " has neither DOI nor PMID in references."
              : "Citation key " + key + " is not in the manuscript references.",
            key, sectionId: sid, location,
          });
        }
      }
    }
    if (sectionGated(section, BRACKET_SECTIONS)) {
      const bracketLines = text.split(/\n+/);
      for (const bLine of bracketLines) {
        if (hasUnbalancedBrackets(bLine)) {
          failures.push({
            type: "unbalanced_brackets",
            message: "A number statement in " + location + " has unbalanced brackets or parentheses.",
            sectionId: sid,
            location,
          });
          break;
        }
      }
    }
    if (!requireRunTokens || !sectionGated(section, CLAIM_SECTIONS)) continue;
    for (const sentence of text.split(SENTENCE_RE)) {
      if (!CLAIM_RE.test(sentence)) continue;
      const hasToken = new RegExp(TOKEN_RE.source).test(sentence);
      const hasNum = new RegExp(NUMBER_RE.source).test(maskTokens(sentence));
      const claimExempt = WHETHER_RE.test(sentence) || OBJECTIVE_RE.test(sentence) || CAUTION_RE.test(sentence) ||
        (!hasToken && !hasNum && (SIG_NEG_RE.test(sentence) || NEG_METHOD_RE.test(sentence)));
      if (!claimExempt) {
        checks.claims.total++;
        const linked = hasToken || new RegExp(CITE_RE.source).test(sentence);
        if (linked) checks.claims.linked++;
        else {
          checks.claims.unlinked++;
          failures.push({
            type: "unlinked_claim",
            message: "Claim in " + location + " has no linked run token or citation.",
            sectionId: sid, location,
          });
        }
      }
      const down = sentence.match(DIR_DOWN_RE);
      const up = sentence.match(DIR_UP_RE);
      const sigNeg = SIG_NEG_RE.test(sentence);
      const sig = SIG_RE.test(sentence);
      const runIds = new Set();
      const sr = new RegExp(TOKEN_RE.source, "g");
      let sm;
      while ((sm = sr.exec(sentence)) !== null) runIds.add(sm[1]);
      for (const runId of [...runIds].sort()) {
        const entry = Object.values(table).find((e) => e && e.runId === runId);
        if (!entry || typeof entry.null !== "number") continue;
        const estimate = fieldValue(table, runId, "estimate");
        if (estimate != null && down && !(estimate < entry.null)) {
          failures.push({
            type: "direction_mismatch",
            message: "Direction word \"" + down[0] + "\" does not match the stored estimate.",
            sectionId: sid, location,
          });
        }
        if (estimate != null && up && !(estimate > entry.null)) {
          failures.push({
            type: "direction_mismatch",
            message: "Direction word \"" + up[0] + "\" does not match the stored estimate.",
            sectionId: sid, location,
          });
        }
        if (!sig) continue;
        const bounds = boundsOf(table, runId);
        if (!bounds) continue;
        const excludes = bounds[0] > entry.null || bounds[1] < entry.null;
        if (sigNeg && excludes) {
          failures.push({
            type: "significance_mismatch",
            message: "The sentence says not significant, but the stored CI excludes the null.",
            sectionId: sid, location,
          });
        } else if (!sigNeg && !excludes) {
          failures.push({
            type: "significance_mismatch",
            message: "The sentence says significant, but the stored CI crosses the null.",
            sectionId: sid, location,
          });
        }
      }
    }
  }
  return { gatesPassed: failures.length === 0, gateFailures: failures, checks };
}

const TEMPLATE_SECTION_RANK = {
  title: 0,
  titlepage: 0,
  abstract: 1,
  introduction: 2,
  background: 2,
  methods: 3,
  materials: 3,
  materialsandmethods: 3,
  casepresentation: 4,
  presentation: 4,
  timeline: 5,
  results: 6,
  discussion: 7,
  conclusion: 8,
  conclusions: 8,
  patientperspective: 9,
  learningpoints: 10,
  declarations: 11,
  references: 90,
  appendix: 99,
  supplementaryappendix: 99,
};

function sectionTemplateRank(row) {
  if (!row || typeof row !== "object") return 50;
  const normId = String(row.section_id || row.id || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (Object.prototype.hasOwnProperty.call(TEMPLATE_SECTION_RANK, normId)) return TEMPLATE_SECTION_RANK[normId];
  const normHead = String(row.heading || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (Object.prototype.hasOwnProperty.call(TEMPLATE_SECTION_RANK, normHead)) return TEMPLATE_SECTION_RANK[normHead];
  return 50;
}

/* Sort manuscript sections into canonical reporting template order while
 * keeping any level > 1 subsections attached under their top-level parent. */
export function sortSectionsInTemplateOrder(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return Array.isArray(rows) ? rows.slice() : [];
  const groups = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const lvl = Number(row && row.level);
    if (groups.length > 0 && Number.isFinite(lvl) && lvl > 1) {
      groups[groups.length - 1].items.push(row);
    } else {
      groups.push({ rank: sectionTemplateRank(row), idx: groups.length, items: [row] });
    }
  }
  groups.sort((a, b) => (a.rank - b.rank) || (a.idx - b.idx));
  const out = [];
  for (const g of groups) {
    for (const item of g.items) out.push(item);
  }
  return out;
}

async function loadSections(db, versionId) {
  const rows = (await db.prepare("SELECT * FROM research_manuscript_sections WHERE version_id=? ORDER BY sort_order ASC, section_id ASC")
    .bind(versionId).all()).results || [];
  return sortSectionsInTemplateOrder(rows);
}
async function latestVersion(db, projectId) {
  return db.prepare("SELECT * FROM research_manuscript_versions WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
}
async function versionByNumber(db, projectId, version) {
  return db.prepare("SELECT * FROM research_manuscript_versions WHERE project_id=? AND version=?").bind(projectId, version).first();
}
function sectionOf(row) {
  return {
    id: row.section_id, heading: row.heading, level: row.level, text: row.text,
    updatedAt: iso(row.updated_ts), updatedBy: row.updated_by || "",
  };
}
async function approvalOf(db, row) {
  if (!row || row.status === "draft") return null;
  const a = await db.prepare("SELECT * FROM research_manuscript_approvals WHERE version_id=? ORDER BY created_ts DESC, id DESC LIMIT 1")
    .bind(row.id).first();
  if (!a) return null;
  if (a.status === "approved") {
    return { status: "approved", approvedBy: a.approved_by || "", approvedAt: a.approved_at ? iso(a.approved_at) : "", note: a.note || "" };
  }
  return { status: "requested", requestedBy: a.requested_by || "", requestedAt: a.requested_at ? iso(a.requested_at) : "", note: a.note || "" };
}
async function manuscriptOf(db, projectId, row) {
  const sections = await loadSections(db, row.id);
  const refs = parseJson(row.references_json, []);
  const stored = parseJson(row.tokens_json, {});
  const table = await tokenTable(db, projectId, stored);
  const text = sections.map((s) => s.text).join("\n");
  const lock = row.status === "locked" && row.lock_json ? parseJson(row.lock_json, null) : null;
  return {
    id: row.id, projectId: row.project_id, version: row.version,
    title: row.title, authors: parseJson(row.authors_json, []),
    affiliations: row.affiliations || "", status: row.status,
    sections: sections.map(sectionOf),
    tokens: publicTokens(text, table),
    references: refs,
    approval: await approvalOf(db, row),
    lock,
  };
}
function summaryOf(row, sectionCount) {
  const out = {
    id: row.id, version: row.version, title: row.title, status: row.status,
    sectionCount, referenceCount: parseJson(row.references_json, []).length,
    createdAt: iso(row.created_ts), createdBy: row.created_by || "",
  };
  if (row.status === "locked") {
    out.versionHash = row.version_hash || "";
    if (row.locked_at) out.lockedAt = iso(row.locked_at);
    out.lockedBy = row.locked_by || "";
  }
  return out;
}
async function hashPayload(row, sections) {
  const stored = parseJson(row.tokens_json, {});
  return {
    manuscript: {
      title: row.title,
      authors: parseJson(row.authors_json, []),
      affiliations: row.affiliations || "",
      sections: sections.map((s) => ({ id: s.section_id, heading: s.heading, level: s.level, text: s.text })),
      references: parseJson(row.references_json, []),
      tokens: stored,
    },
    runIds: runIdsOf(sections.map((s) => ({ text: s.text })), stored),
  };
}

function versionNumber(body) {
  return body && typeof body.version === "number" && Number.isInteger(body.version) ? body.version : null;
}
const SECTION_HEADINGS = {
  abstract: "Abstract",
  introduction: "Introduction",
  methods: "Methods",
  results: "Results",
  discussion: "Discussion",
  title: "Title Page",
  casePresentation: "Case Presentation",
  timeline: "Timeline",
  conclusion: "Conclusion",
  patientPerspective: "Patient Perspective",
  learningPoints: "Learning Points",
};
function defaultSectionHeading(sectionId) {
  if (SECTION_HEADINGS[sectionId]) return SECTION_HEADINGS[sectionId];
  const s = String(sectionId || "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Section";
}
async function ensureFirstVersion(ctx, projectId, project, now) {
  const { db, uid, api } = ctx;
  const { uuid, audit } = api;
  const id = uuid("man_");
  const title = (project && typeof project.title === "string" ? project.title : "").slice(0, 500);
  try {
    await db.prepare("INSERT INTO research_manuscript_versions (id,project_id,version,title,authors_json,affiliations,status,references_json,tokens_json,job_id,created_by,created_ts) VALUES (?,?,1,?,'[]','','draft','[]','{}','',?,?)")
      .bind(id, projectId, title, uid, now).run();
    await audit(db, projectId, uid, "manuscript_version_created", id, { version: 1, source: "section_save" });
    return await latestVersion(db, projectId);
  } catch (e) {
    const raced = await latestVersion(db, projectId);
    if (raced) return raced;
    throw e;
  }
}
async function editable(ctx, projectId, body, roles, denyMessage) {
  const { db, uid, requestId, api } = ctx;
  const { err, json, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, roles);
  if (gate.status) return { error: gateErr(gate, denyMessage, requestId) };
  await ingestProjectDrafts(ctx, projectId);
  const version = versionNumber(body);
  if (version == null) return { error: err(400, "invalid_body", "version must be an integer", requestId) };
  const row = await latestVersion(db, projectId);
  if (!row) return { error: err(404, "manuscript_not_found", "Manuscript not found", requestId) };
  if (version !== row.version) {
    return { error: json({
      error: { code: "stale_version", message: "Manuscript changed on the server", requestId },
      current: { manuscript: await manuscriptOf(db, projectId, row) },
    }, 409, { "x-request-id": requestId }) };
  }
  if (row.status === "locked") return { error: err(403, "manuscript_locked", "This manuscript version is locked", requestId) };
  return { row };
}

async function readR2Json(env, key) {
  if (!env.RESEARCH_R2 || !key) return null;
  const obj = await env.RESEARCH_R2.get(key);
  if (!obj) return null;
  try {
    if (typeof obj.json === "function") return await obj.json();
    if (typeof obj.text === "function") return JSON.parse(await obj.text());
  } catch { return null; }
  return null;
}

/* Insert one version from a manuscript_draft result.json. Idempotent on job id. */
function normIngestSectionId(id) {
  let s = String(id || "").trim().toLowerCase().replace(/^\d+[\s._-]*/, "").replace(/[\s_]+/g, "-");
  if (s === "conclusions") s = "conclusion";
  if (s === "background") s = "introduction";
  return s;
}

export async function ingestManuscriptJob(ctx, job) {
  if (!job || job.kind !== "manuscript_draft" || job.status !== "succeeded" || !job.result_r2_key) return null;
  const { db, env, api } = ctx;
  const { uuid } = api;
  const existing = await db.prepare("SELECT id FROM research_manuscript_versions WHERE project_id=? AND job_id=?")
    .bind(job.project_id, job.id).first();
  if (existing) return existing.id;
  const stored = await readR2Json(env, job.result_r2_key);
  const draft = stored && stored.draft;
  if (!draft || typeof draft !== "object" || !Array.isArray(draft.sections) || !draft.sections.length) return null;
  const singleSecRaw = draft.sectionId || (draft.draftOption && draft.draftOption.sectionId) || "";
  const singleSecId = typeof singleSecRaw === "string" ? normIngestSectionId(singleSecRaw) : "";
  const prevRow = singleSecId ? await latestVersion(db, job.project_id) : null;
  const prevSections = prevRow ? await loadSections(db, prevRow.id) : [];
  const project = await db.prepare("SELECT title FROM research_projects WHERE id=?").bind(job.project_id).first();
  const title = typeof draft.title === "string" && draft.title.trim() ? draft.title.trim().slice(0, 500)
    : ((prevRow && prevRow.title) || (project && project.title) || "");
  /* F-10: AI tool names are rejected as author entries on save. */
  let authors = Array.isArray(draft.authors)
    ? draft.authors.filter((a) => typeof a === "string" && !isAiAuthor(a)).slice(0, 40)
    : [];
  if (!authors.length && prevRow) authors = parseJson(prevRow.authors_json, []);
  const affiliations = typeof draft.affiliations === "string" && draft.affiliations
    ? draft.affiliations.slice(0, 500)
    : ((prevRow && prevRow.affiliations) || "");
  let references = Array.isArray(draft.references) ? draft.references : [];
  if (!references.length && prevRow) references = parseJson(prevRow.references_json, []);
  let tokens = draft.tokens && typeof draft.tokens === "object" && !Array.isArray(draft.tokens) ? draft.tokens : {};
  if (prevRow) {
    const prevTokens = parseJson(prevRow.tokens_json, {});
    if (prevTokens && typeof prevTokens === "object" && !Array.isArray(prevTokens)) {
      tokens = Object.assign({}, prevTokens, tokens);
    }
  }
  const incomingValid = [];
  for (const s of draft.sections) {
    if (!s || typeof s !== "object") continue;
    const sid = typeof s.id === "string" && s.id ? s.id.slice(0, 80) : "";
    if (!sid) continue;
    incomingValid.push({
      id: sid,
      normId: normIngestSectionId(sid),
      heading: typeof s.heading === "string" ? s.heading.slice(0, 300) : sid,
      level: Number.isInteger(s.level) && s.level >= 1 && s.level <= 6 ? s.level : 1,
      text: typeof s.text === "string" ? s.text : "",
    });
  }
  let mergedSections = incomingValid;
  if (singleSecId && prevSections.length) {
    const byNorm = new Map();
    const matchedIncoming = new Set();
    for (let idx = 0; idx < incomingValid.length; idx++) {
      const inc = incomingValid[idx];
      if (!byNorm.has(inc.normId)) byNorm.set(inc.normId, inc);
      if (inc.normId === singleSecId && !byNorm.has(singleSecId)) byNorm.set(singleSecId, inc);
    }
    mergedSections = [];
    for (const ps of prevSections) {
      const pNorm = normIngestSectionId(ps.section_id);
      const rep = byNorm.get(pNorm) || (pNorm === singleSecId ? incomingValid[0] : null);
      if (rep && (pNorm === singleSecId || byNorm.has(pNorm))) {
        matchedIncoming.add(rep.normId);
        mergedSections.push({
          id: ps.section_id || rep.id,
          heading: rep.heading || ps.heading || ps.section_id,
          level: rep.level || ps.level || 1,
          text: rep.text,
        });
      } else {
        mergedSections.push({
          id: ps.section_id,
          heading: ps.heading,
          level: Number.isInteger(ps.level) && ps.level >= 1 && ps.level <= 6 ? ps.level : 1,
          text: typeof ps.text === "string" ? ps.text : "",
        });
      }
    }
    for (const inc of incomingValid) {
      if (!matchedIncoming.has(inc.normId)) mergedSections.push(inc);
    }
  }
  const max = await db.prepare("SELECT MAX(version) AS v FROM research_manuscript_versions WHERE project_id=?").bind(job.project_id).first();
  const version = ((max && max.v) || 0) + 1;
  const id = uuid("man_");
  const now = Date.now();
  const actor = job.created_by || "";
  try {
    await db.prepare("INSERT INTO research_manuscript_versions (id,project_id,version,title,authors_json,affiliations,status,references_json,tokens_json,job_id,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id, job.project_id, version, title, JSON.stringify(authors), affiliations, "draft", JSON.stringify(references), JSON.stringify(tokens), job.id, actor, now).run();
  } catch {
    const raced = await db.prepare("SELECT id FROM research_manuscript_versions WHERE project_id=? AND job_id=?").bind(job.project_id, job.id).first();
    return raced ? raced.id : null;
  }
  let order = 0;
  const seen = new Set();
  for (const s of mergedSections) {
    if (!s || typeof s !== "object") continue;
    const sid = typeof s.id === "string" && s.id ? s.id.slice(0, 80) : "";
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    const heading = typeof s.heading === "string" ? s.heading.slice(0, 300) : sid;
    const level = Number.isInteger(s.level) && s.level >= 1 && s.level <= 6 ? s.level : 1;
    const text = typeof s.text === "string" ? s.text : "";
    await db.prepare("INSERT INTO research_manuscript_sections (version_id,section_id,heading,level,text,sort_order,updated_by,updated_ts) VALUES (?,?,?,?,?,?,?,?)")
      .bind(id, sid, heading, level, text, order++, actor, now).run();
  }
  await api.audit(db, job.project_id, actor || "worker", "manuscript_version_created", id, { jobId: job.id, version });
  return id;
}

export async function ingestProjectDrafts(ctx, projectId) {
  const { db } = ctx;
  const jobs = (await db.prepare("SELECT * FROM research_job_runs WHERE project_id=? AND kind='manuscript_draft' AND status='succeeded' AND result_r2_key!='' ORDER BY completed_ts ASC, id ASC")
    .bind(projectId).all()).results || [];
  for (const job of jobs) await ingestManuscriptJob(ctx, job);
}

export async function listVersions(ctx, projectId) {
  const { db, uid, requestId, api } = ctx;
  const { json, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  await ingestProjectDrafts(ctx, projectId);
  const rows = (await db.prepare("SELECT * FROM research_manuscript_versions WHERE project_id=? ORDER BY version ASC").bind(projectId).all()).results || [];
  const versions = [];
  for (const row of rows) {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM research_manuscript_sections WHERE version_id=?").bind(row.id).first();
    versions.push(summaryOf(row, (n && n.n) || 0));
  }
  return json({ versions }, 200, { "x-request-id": requestId });
}

export async function createVersion(ctx, projectId) {
  const { db, uid, requestId, api } = ctx;
  const { json, audit, uuid, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, "Starting a new draft version needs an owner, editor or analyst role", requestId);
  await ingestProjectDrafts(ctx, projectId);
  const latest = await latestVersion(db, projectId);
  const now = Date.now();
  if (!latest) {
    const first = await ensureFirstVersion(ctx, projectId, gate.project, now);
    return json({ manuscript: await manuscriptOf(db, projectId, first) }, 201, { "x-request-id": requestId });
  }
  if (latest.status === "draft") {
    return json({ manuscript: await manuscriptOf(db, projectId, latest) }, 200, { "x-request-id": requestId });
  }
  const nextVer = (Number(latest.version) || 0) + 1;
  const newId = uuid("man_");
  await db.prepare(
    "INSERT INTO research_manuscript_versions (id,project_id,version,title,authors_json,affiliations,status,references_json,tokens_json,job_id,created_by,created_ts) " +
    "VALUES (?,?,?,?,?,?,'draft',?,?,?, ?,?)"
  ).bind(
    newId, projectId, nextVer, latest.title || "", latest.authors_json || "[]", latest.affiliations || "",
    latest.references_json || "[]", latest.tokens_json || "{}", "", uid, now
  ).run();
  const prevSections = (await db.prepare("SELECT section_id, heading, level, text, sort_order FROM research_manuscript_sections WHERE version_id=? ORDER BY sort_order ASC, section_id ASC")
    .bind(latest.id).all()).results || [];
  for (const s of prevSections) {
    await db.prepare("INSERT INTO research_manuscript_sections (version_id,section_id,heading,level,text,sort_order,updated_by,updated_ts) VALUES (?,?,?,?,?,?,?,?)")
      .bind(newId, s.section_id, s.heading, s.level, s.text, s.sort_order, uid, now).run();
  }
  await audit(db, projectId, uid, "manuscript_version_created", newId, { version: nextVer, source: "new_revision", fromVersion: latest.version });
  const created = await versionByNumber(db, projectId, nextVer);
  return json({ manuscript: await manuscriptOf(db, projectId, created) }, 201, { "x-request-id": requestId });
}

export async function getManuscript(ctx, projectId, url) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  await ingestProjectDrafts(ctx, projectId);
  const raw = url.searchParams.get("version");
  let row;
  if (raw == null || raw === "") row = await latestVersion(db, projectId);
  else {
    const version = Number(raw);
    if (!Number.isInteger(version)) return err(400, "invalid_body", "version must be an integer", requestId);
    row = await versionByNumber(db, projectId, version);
  }
  if (!row) {
    if (raw == null || raw === "") return json({ manuscript: null }, 200, { "x-request-id": requestId });
    return err(404, "manuscript_not_found", "Manuscript not found", requestId);
  }
  return json({ manuscript: await manuscriptOf(db, projectId, row) }, 200, { "x-request-id": requestId });
}

/* F-12: records the clinician's attestation that written publication consent
 * exists and the patient saw the manuscript. Append-only: each confirmation
 * is a new row, and the audit event carries the date and version only. */
export async function savePublicationConsent(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, uuid, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, APPROVE_ROLES);
  if (gate.status) return gateErr(gate, "Publication consent needs an owner or editor role", requestId);
  if (body.writtenConsentObtained !== true)
    return err(400, "invalid_body", "writtenConsentObtained must be true", requestId);
  if (body.patientSawManuscript !== true)
    return err(400, "invalid_body", "patientSawManuscript must be true", requestId);
  const consentDate = typeof body.consentDate === "string" ? body.consentDate.trim() : "";
  if (!consentDateOk(consentDate))
    return err(400, "invalid_body", "consentDate must be a YYYY-MM-DD date that is not in the future", requestId);
  let version = null;
  if (body.manuscriptVersion !== undefined && body.manuscriptVersion !== null) {
    if (!Number.isInteger(body.manuscriptVersion) || body.manuscriptVersion < 1)
      return err(400, "invalid_body", "manuscriptVersion must be an integer of at least 1", requestId);
    version = body.manuscriptVersion;
  }
  const now = Date.now();
  const id = uuid("pcons_");
  await db.prepare(
    "INSERT INTO research_publication_consents (id,project_id,written_consent_obtained,patient_saw_manuscript,consent_date,manuscript_version,signed_by,signed_at,created_ts) VALUES (?,?,1,1,?,?,?,?,?)"
  ).bind(id, projectId, consentDate, version, uid, now, now).run();
  await audit(db, projectId, uid, "publication_consent_confirmed", id, { consentDate, manuscriptVersion: version });
  return json({
    publicationConsent: {
      id, projectId,
      writtenConsentObtained: true,
      patientSawManuscript: true,
      consentDate,
      manuscriptVersion: version,
      signedBy: uid,
      signedAt: iso(now),
    },
  }, 201, { "x-request-id": requestId });
}

export async function putSection(ctx, projectId, sectionId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, "Section edits need an owner, editor or analyst role", requestId);
  const sid = typeof sectionId === "string" ? sectionId.trim().slice(0, 80) : "";
  if (!sid) return err(400, "invalid_body", "sectionId is required", requestId);
  const version = versionNumber(body);
  if (version == null || version < 1) return err(400, "invalid_body", "version must be an integer", requestId);
  if (typeof body.text !== "string" || body.text.length > 200000)
    return err(400, "invalid_body", "text must be a string of at most 200000 characters", requestId);
  if (body.heading !== undefined && (typeof body.heading !== "string" || !body.heading.trim() || body.heading.length > 300))
    return err(400, "invalid_body", "heading must be 1-300 characters", requestId);
  await ingestProjectDrafts(ctx, projectId);
  let row = await latestVersion(db, projectId);
  if (row) {
    if (version !== row.version) {
      return json({
        error: { code: "stale_version", message: "Manuscript changed on the server", requestId },
        current: { manuscript: await manuscriptOf(db, projectId, row) },
      }, 409, { "x-request-id": requestId });
    }
    if (row.status === "locked") return err(403, "manuscript_locked", "This manuscript version is locked", requestId);
  } else {
    row = await ensureFirstVersion(ctx, projectId, gate.project, Date.now());
    if (row.status === "locked") return err(403, "manuscript_locked", "This manuscript version is locked", requestId);
  }
  const section = await db.prepare("SELECT * FROM research_manuscript_sections WHERE version_id=? AND section_id=?").bind(row.id, sid).first();
  const now = Date.now();
  if (section) {
    const heading = body.heading !== undefined ? body.heading.trim() : section.heading;
    await db.prepare("UPDATE research_manuscript_sections SET heading=?,text=?,updated_by=?,updated_ts=? WHERE version_id=? AND section_id=?")
      .bind(heading, body.text, uid, now, row.id, sid).run();
  } else {
    const heading = body.heading !== undefined ? body.heading.trim() : defaultSectionHeading(sid);
    const maxOrder = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS m FROM research_manuscript_sections WHERE version_id=?").bind(row.id).first();
    const sortOrder = (maxOrder && typeof maxOrder.m === "number" ? maxOrder.m : -1) + 1;
    await db.prepare("INSERT INTO research_manuscript_sections (version_id,section_id,heading,level,text,sort_order,updated_by,updated_ts) VALUES (?,?,?,1,?,?,?,?)")
      .bind(row.id, sid, heading, body.text, sortOrder, uid, now).run();
  }
  if (row.status === "review" || row.status === "approved")
    await db.prepare("UPDATE research_manuscript_versions SET status='draft' WHERE id=?").bind(row.id).run();
  await audit(db, projectId, uid, "manuscript_section_saved", row.id, { sectionId: sid, version: row.version });
  const fresh = await db.prepare("SELECT * FROM research_manuscript_sections WHERE version_id=? AND section_id=?").bind(row.id, sid).first();
  const stored = parseJson(row.tokens_json, {});
  const table = await tokenTable(db, projectId, stored);
  return json({ section: sectionOf(fresh), version: row.version, tokens: publicTokens(fresh.text, table) }, 200, { "x-request-id": requestId });
}

function cleanRefItem(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const key = typeof r.key === "string" ? r.key.trim().slice(0, 120) : "";
  const citation = typeof r.citation === "string" ? r.citation.trim().slice(0, 1000) : "";
  if (!key || !citation) return null;
  const out = {
    key,
    citation,
    doi: typeof r.doi === "string" ? r.doi.trim().slice(0, 200) : "",
    pmid: typeof r.pmid === "string" ? r.pmid.trim().slice(0, 40) : "",
  };
  if (typeof r.studyId === "string" && r.studyId.trim()) out.studyId = r.studyId.trim().slice(0, 80);
  if (typeof r.recordId === "string" && r.recordId.trim()) out.recordId = r.recordId.trim().slice(0, 80);
  if (typeof r.title === "string" && r.title.trim()) out.title = r.title.trim().slice(0, 400);
  if (Array.isArray(r.authors)) out.authors = r.authors.map((a) => String(a || "").trim()).filter(Boolean).slice(0, 30);
  if (typeof r.journal === "string" && r.journal.trim()) out.journal = r.journal.trim().slice(0, 200);
  if (Number.isFinite(Number(r.year)) && Number(r.year) > 1000) out.year = Number(r.year);
  if (typeof r.volume === "string" && r.volume.trim()) out.volume = r.volume.trim().slice(0, 30);
  if (typeof r.issue === "string" && r.issue.trim()) out.issue = r.issue.trim().slice(0, 30);
  if (typeof r.pages === "string" && r.pages.trim()) out.pages = r.pages.trim().slice(0, 60);
  return out;
}

export async function putReferences(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, "Reference edits need an owner, editor or analyst role", requestId);
  const version = versionNumber(body);
  if (version == null || version < 1) return err(400, "invalid_body", "version must be an integer", requestId);
  if (!Array.isArray(body.references) || body.references.length > 200)
    return err(400, "invalid_body", "references must be an array of at most 200 items", requestId);
  const cleanRefs = [];
  const seenKeys = new Set();
  for (const rawRef of body.references) {
    const item = cleanRefItem(rawRef);
    if (!item || seenKeys.has(item.key)) continue;
    seenKeys.add(item.key);
    cleanRefs.push(item);
  }
  await ingestProjectDrafts(ctx, projectId);
  let row = await latestVersion(db, projectId);
  if (row) {
    if (version !== row.version) {
      return json({
        error: { code: "stale_version", message: "Manuscript changed on the server", requestId },
        current: { manuscript: await manuscriptOf(db, projectId, row) },
      }, 409, { "x-request-id": requestId });
    }
    if (row.status === "locked") return err(403, "manuscript_locked", "This manuscript version is locked", requestId);
  } else {
    row = await ensureFirstVersion(ctx, projectId, gate.project, Date.now());
    if (row.status === "locked") return err(403, "manuscript_locked", "This manuscript version is locked", requestId);
  }
  const nextStatus = (row.status === "review" || row.status === "approved") ? "draft" : row.status;
  await db.prepare("UPDATE research_manuscript_versions SET references_json=?, status=? WHERE id=?")
    .bind(JSON.stringify(cleanRefs), nextStatus, row.id).run();
  await audit(db, projectId, uid, "manuscript_references_saved", row.id, { count: cleanRefs.length, version: row.version });
  return json({ references: cleanRefs, version: row.version }, 200, { "x-request-id": requestId });
}

export async function requestApproval(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, uuid } = api;
  const opened = await editable(ctx, projectId, body, WRITE_ROLES, "Approval requests need an owner, editor or analyst role");
  if (opened.error) return opened.error;
  const note = body.note === undefined ? "" : body.note;
  if (typeof note !== "string" || note.length > 2000) return err(400, "invalid_body", "note must be a string of at most 2000 characters", requestId);
  const now = Date.now();
  const id = uuid("appr_");
  await db.prepare("INSERT INTO research_manuscript_approvals (id,version_id,status,requested_by,requested_at,note,created_ts) VALUES (?,?, 'requested',?,?,?,?)")
    .bind(id, opened.row.id, uid, now, note, now).run();
  await db.prepare("UPDATE research_manuscript_versions SET status='review' WHERE id=?").bind(opened.row.id).run();
  await audit(db, projectId, uid, "manuscript_approval_requested", opened.row.id, { version: opened.row.version });
  return json({
    status: "review",
    approval: { status: "requested", requestedBy: uid, requestedAt: iso(now), note },
  }, 200, { "x-request-id": requestId });
}

export async function approveManuscript(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, uuid } = api;
  const opened = await editable(ctx, projectId, body, APPROVE_ROLES, "Approval needs an owner or editor role");
  if (opened.error) return opened.error;
  if (body.decision !== "approved") return err(400, "invalid_body", "decision must be approved", requestId);
  const note = body.note === undefined ? "" : body.note;
  if (typeof note !== "string" || note.length > 2000) return err(400, "invalid_body", "note must be a string of at most 2000 characters", requestId);
  const existing = await db.prepare("SELECT * FROM research_manuscript_approvals WHERE version_id=? AND status='approved' ORDER BY created_ts DESC LIMIT 1")
    .bind(opened.row.id).first();
  if (opened.row.status === "approved" && existing) {
    return json({
      status: "approved",
      approval: { status: "approved", approvedBy: existing.approved_by, approvedAt: iso(existing.approved_at), note: existing.note || "" },
    }, 200, { "x-request-id": requestId });
  }
  const now = Date.now();
  await db.prepare("INSERT INTO research_manuscript_approvals (id,version_id,status,approved_by,approved_at,note,decision,created_ts) VALUES (?,?, 'approved',?,?,?, 'approved',?)")
    .bind(uuid("appr_"), opened.row.id, uid, now, note, now).run();
  await db.prepare("UPDATE research_manuscript_versions SET status='approved' WHERE id=?").bind(opened.row.id).run();
  await audit(db, projectId, uid, "manuscript_approved", opened.row.id, { version: opened.row.version });
  return json({
    status: "approved",
    approval: { status: "approved", approvedBy: uid, approvedAt: iso(now), note },
  }, 200, { "x-request-id": requestId });
}

export async function lockManuscript(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit } = api;
  const opened = await editable(ctx, projectId, body, APPROVE_ROLES, "Locking needs an owner or editor role");
  if (opened.error) return opened.error;
  if (opened.row.status !== "approved")
    return err(409, "approval_required", "A clinician must approve this version before it can be locked", requestId);
  const sections = await loadSections(db, opened.row.id);
  const payload = await hashPayload(opened.row, sections);
  const versionHash = await sha256Hex(canonicalJson(payload));
  const now = Date.now();
  const lock = {
    version_hash: versionHash,
    locked_at: iso(now),
    locked_by: uid,
    run_ids: payload.runIds,
    manuscript_title: opened.row.title,
    section_count: sections.length,
    reference_count: parseJson(opened.row.references_json, []).length,
    status: "locked",
    metadata: {},
  };
  await db.prepare("UPDATE research_manuscript_versions SET status='locked', version_hash=?, locked_by=?, locked_at=?, lock_json=? WHERE id=? AND status='approved'")
    .bind(versionHash, uid, now, JSON.stringify(lock), opened.row.id).run();
  await audit(db, projectId, uid, "manuscript_locked", opened.row.id, { version: opened.row.version, versionHash });
  return json({ status: "locked", lock }, 200, { "x-request-id": requestId });
}

async function gatesFor(ctx, projectId, version) {
  const { db, err } = ctx.api ? { db: ctx.db, err: ctx.api.err } : ctx;
  const row = version == null ? await latestVersion(db, projectId) : await versionByNumber(db, projectId, version);
  if (!row) return { error: err(404, "manuscript_not_found", "Manuscript not found", ctx.requestId) };
  /* F-12: the export gate path (gates + export) refuses case reports and case
   * series until a publication consent record exists. */
  if (await publicationConsentRequired(db, projectId)) {
    return { error: err(409, "publication_consent_required", PUBLICATION_CONSENT_MESSAGE, ctx.requestId) };
  }
  const sections = (await loadSections(db, row.id)).map(sectionOf);
  const refs = parseJson(row.references_json, []);
  const table = await tokenTable(db, projectId, parseJson(row.tokens_json, {}));
  const project = await db.prepare("SELECT study_type FROM research_projects WHERE id=? AND status!='deleted'").bind(projectId).first();
  const st = project && project.study_type ? String(project.study_type) : "";
  const isReview = !st || /systematic|meta[-_\s]?analys/i.test(st);
  const hasRuns = Object.keys(table).length > 0;
  const tokOnce = new RegExp(TOKEN_RE.source);
  const hasTokens = sections.some((s) => tokOnce.test(String(s.text || "")));
  const traceableNumbers = await verifiedEvidenceNumbers(db, projectId);
  return { row, report: gateManuscript(sections, refs, table, { requireRunTokens: isReview || hasRuns || hasTokens, traceableNumbers }) };
}

export async function manuscriptGates(ctx, projectId, url) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  await ingestProjectDrafts(ctx, projectId);
  const raw = url.searchParams.get("version");
  let version = null;
  if (raw != null && raw !== "") {
    version = Number(raw);
    if (!Number.isInteger(version)) return err(400, "invalid_body", "version must be an integer", requestId);
  }
  const got = await gatesFor(ctx, projectId, version);
  if (got.error) return got.error;
  return json(got.report, 200, { "x-request-id": requestId });
}

export async function exportManuscript(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit, uuid, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, "Export needs an owner, editor or analyst role", requestId);
  await ingestProjectDrafts(ctx, projectId);
  const format = body.format === undefined ? "docx" : body.format;
  if (format !== "docx") return err(400, "invalid_body", "format must be docx", requestId);
  const version = versionNumber(body);
  if (version == null) return err(400, "invalid_body", "version must be an integer", requestId);
  const row = await latestVersion(db, projectId);
  if (!row) return err(404, "manuscript_not_found", "Manuscript not found", requestId);
  if (version !== row.version) {
    return json({
      error: { code: "stale_version", message: "Manuscript changed on the server", requestId },
      current: { manuscript: await manuscriptOf(db, projectId, row) },
    }, 409, { "x-request-id": requestId });
  }
  /* F-10: an AI tool listed as an author blocks the export outright. */
  const savedAuthors = parseJson(row.authors_json, []);
  if (Array.isArray(savedAuthors) && savedAuthors.some((a) => isAiAuthor(a))) {
    return err(422, "ai_author_rejected", AI_AUTHOR_MESSAGE, requestId);
  }
  const got = await gatesFor(ctx, projectId, row.version);
  if (got.error) return got.error;
  if (!got.report.gatesPassed) {
    return json({
      error: { code: "gate_failed", message: "Export blocked: manuscript contains unresolved tokens or citations.", requestId },
      gatesPassed: false,
      gateFailures: got.report.gateFailures,
    }, 422, { "x-request-id": requestId });
  }
  const jobId = uuid("job_");
  const now = Date.now();
  await db.prepare("INSERT INTO research_manuscript_exports (id,project_id,version_id,format,status,created_by,created_ts) VALUES (?,?,?, 'docx','pending',?,?)")
    .bind(jobId, projectId, row.id, uid, now).run();
  await audit(db, projectId, uid, "manuscript_export_queued", jobId, { version: row.version, format: "docx" });
  return json({ jobId, status: "pending", format: "docx", gatesPassed: true }, 202, { "x-request-id": requestId });
}
