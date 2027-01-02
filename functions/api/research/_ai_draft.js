/* ResearchMD Ask MaiK drafts (ES module, server side).
 * Contract: docs/research/contracts/phase-5/ai-draft.md.
 *
 * POST /v1/projects/{pid}/ai-draft
 *   body { task, input?, phiOverride? }
 *   200 { draft, model, costInr }
 *   Write role: owner, editor, analyst. Viewer and reviewer get 403.
 *   Unknown task: 400 invalid_task.
 *   Insufficient MaiK tokens: 402 insufficient_credits,
 *   message "You need more MaiK tokens".
 *   A blocked user-input PHI hit: 422 phi_blocked with overridable and
 *   allowedConditions (empty when not overridable).
 *   phiOverride is { accepted: true, termsVersion: "rmd-phi-override-v2",
 *   condition: "false_positive" } and is accepted on this route only.
 *   "anonymised" and "consent" are rejected: the override is one action, the
 *   doctor confirming a false detection. A patient name and any ID number or
 *   phone number (aadhaar, abha, ssn, nhs, mrn, phone) are never overridable.
 *   A valid override skips the user-input PHI block for that request and
 *   writes one ai_phi_override audit (categories, condition, terms version
 *   and channel only, never the text). Automated paths ignore it.
 *   Every scan of user-typed input here runs in mode "user".
 *
 * draft.status is always "unverified". The row is stored in
 * research_ai_drafts and is never copied into the protocol, risk of bias,
 * checklist or manuscript tables. A person saves through those routes.
 *
 * Tasks and output shapes (temperature 0, one provider call each):
 *   protocol (max 1200 tokens)
 *     { title, pico: {population, intervention, comparison, outcome},
 *       peco: null | {population, exposure, comparison, outcome},
 *       eligibility: [string], outcomes: {primary, secondary: [string]},
 *       analysis: {measure, model} }
 *   search_query (max 500)
 *     { pubmed, europePmc }
 *     pubmed must have balanced () and [] and only known field tags.
 *   rob (max 1500)
 *     { tool: "rob2", studies: [{ studyId, domains: [{ key, judgement, reason, quote }] }] }
 *     A quote that is not an exact substring of that study's snippet
 *     clears that domain (judgement, reason and quote become "").
 *   checklist (max 1500)
 *     { guidelineId, items: [{ itemNum, topic, status, section }] }
 *     status is "covered" or "missing". Covered with no matching manuscript
 *     section or the protocol is forced to "missing".
 *   title_abstract (max 800)
 *     { title, abstract: {background, methods, results, conclusions} }
 *     A bare number outside a {{run:<id>.<field>}} token is removed.
 *   polish (max 2000, the T1 output ceiling)
 *     input: { text?, sectionId?, journalId? }
 *     text wins when it is non-empty. Otherwise the latest manuscript
 *     section named by sectionId is read and is not written back.
 *     { polished, changes: [{ before, after, reason }], sectionId,
 *       journalId, spelling }
 *     spelling is British or American. American journals: nejm, jama,
 *     jama_internal_medicine, annals, plos_medicine. Anything else,
 *     including an Indian journal id and a missing journal, is British.
 *     reason is grammar, clarity, concision, academic tone,
 *     tense consistency, British spelling or American spelling, and the
 *     spelling reason must match the journal.
 *     Hard checks, else 422 invalid_draft and the row is not stored:
 *     every {{run:...}} token survives with the same count; no new
 *     number; no new citation; polished length is at most 1.2 times
 *     the section (integer: length * 5 <= input length * 6).
 *   thesis_to_paper (max 1200 per section)
 *     input: { text?, pages?: [{n, text}], section?, wordLimit?, paperType?,
 *              checklist?, journalId?, format?, filename? }
 *     One call per section. section omitted means abstract, introduction,
 *     methods, results and discussion. Default word limit is the journal
 *     main limit when journalId matches a row, else 3000.
 *     { paperType, checklist, suggestion, wordLimit, wordCount,
 *       trimmedToWordLimit, sections: [{ id, heading, text, flags, numbers }],
 *       suggestedTables, references }
 *     numbers: [{ value, locator: { page, table, label } }]
 *     label is "From your thesis, page 54, Table 7" when both are known.
 *     A number that is not an exact substring of the thesis text is removed
 *     and the sentence is flagged "check this number".
 *     references: the model may return references:[{citation, doi?, pmid?}].
 *     A citation is kept only when it is an exact substring of the thesis.
 *     doi and pmid are kept only when they appear verbatim in the thesis.
 *     A kept reference with neither doi nor pmid has
 *     flag "check this reference". Otherwise flag is "".
 *     DOCX: this repo has no DOCX reader. format "docx", a .docx filename,
 *     or docxBase64, without extracted text, returns 422 docx_needs_pdf
 *     and does not call a provider. Upload a PDF through the existing
 *     pdf-uploads route instead.
 *     The thesis PHI helper masks hard identifiers ([phone], [ID],
 *     [email], [DOB]) automatically before any provider call. Soft hits
 *     (patient_name, etc.) return 409 consent_needed with pages and
 *     masked context previews until consent is confirmed and audited.
 */
import { runUserAi, extractJson, parsePhiOverrideRequest, evaluatePhiOverride } from "./_suggest.js";
import { scan, scanAndMaskThesis } from "./_phi.js";
import { checklistItems } from "./_checklists.js";
import ENGINE from "./_engine.js";
import {
  formatVancouverCitation,
  recordToVancouverMeta,
  extractPubmedQueryFromClaim,
  buildPubmedQueryFallbacks,
  searchPubmedReferences,
} from "./_citations.js";
import { inrToMt } from "./_credits.js";
import { loadJournalDraftSpec } from "./_journals.js";
import DRAFT_OPTIONS from "../../../research-draft-options.js";
import HUMANIZER from "../../../research-humanizer.js";

const WRITE_ROLES = ["owner", "editor", "analyst"];
const TOKENS_MESSAGE = "You need more MaiK tokens";
export const TASKS = [
  "protocol", "search_query", "rob", "checklist", "title_abstract", "thesis_to_paper", "polish", "humanize",
  "iec_application", "consent_form", "ctri_fields",
  "publication_consent", "case_report_draft", "manuscript_draft", "manuscript_expand",
];
const MAX_OUT = {
  protocol: 1200,
  search_query: 500,
  rob: 1500,
  checklist: 1500,
  title_abstract: 800,
  thesis_to_paper: 1200,
  polish: 2000,
  humanize: 3500,
  iec_application: 2000,
  consent_form: 2000,
  ctri_fields: 2000,
  publication_consent: 2000,
  case_report_draft: 4500,
  manuscript_draft: 4000,
  manuscript_expand: 6500,
};
/* One T1 call has to return the whole section. 5000 characters leaves room
 * for the polished text inside the 2000 token output ceiling. */
const POLISH_TEXT_MAX = 5000;
const POLISH_CHANGES_MAX = 40;
const HUMANIZE_TEXT_MAX = 8000;
const AMERICAN_JOURNALS = new Set(["nejm", "jama", "jama_internal_medicine", "annals", "plos_medicine"]);
const PUBMED_TAGS = new Set([
  "ti", "tiab", "tw", "ab", "mh", "mesh", "majr", "au", "pt", "dp", "la", "sh", "sb",
  "nm", "rn", "pmid", "doi", "ta", "jt", "ad", "all", "ot", "edat", "crdt", "ptyp", "pl",
  "mh:noexp", "mesh:noexp",
]);
const ROB_KEYS = ["d1", "d2", "d3", "d4", "d5"];
const ROB_JUDGEMENTS = ["low", "some_concerns", "high"];
const THESIS_SECTIONS = [
  { id: "abstract", heading: "Abstract" },
  { id: "introduction", heading: "Introduction" },
  { id: "methods", heading: "Methods" },
  { id: "results", heading: "Results" },
  { id: "discussion", heading: "Discussion" },
  { id: "conclusion", heading: "Conclusion" },
];
const DRAFT_SECTIONS = [
  { id: "abstract", heading: "Abstract" },
  { id: "introduction", heading: "Introduction" },
  { id: "methods", heading: "Methods" },
  { id: "results", heading: "Results" },
  { id: "discussion", heading: "Discussion" },
  { id: "conclusion", heading: "Conclusion" },
  { id: "declarations", heading: "Declarations" },
  { id: "appendix", heading: "Appendix" },
];
const NUM_RE = /(?<![A-Za-z0-9.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g;

function inputOf(body) {
  const input = body && body.input;
  return input && typeof input === "object" && !Array.isArray(input) ? input : {};
}
function asText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function noEmDash(text) {
  return String(text || "").replace(/\s*\u2014\s*/g, " - ").replace(/[^\S\n]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
function roundInr(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function wordCount(text) {
  const m = String(text || "").trim().match(/\S+/g);
  return m ? m.length : 0;
}
function trimWords(text, max) {
  const words = String(text || "").trim().match(/\S+/g) || [];
  if (max < 1) return "";
  if (words.length <= max) return words.join(" ");
  return words.slice(0, max).join(" ");
}

async function oneCall(ctx, projectId, task, system, prompt, extraOpts) {
  const refId = ctx.api.uuid("adf_");
  return runUserAi(ctx, projectId, "ai_draft_" + task, system, prompt, refId, Object.assign({
    json: true,
    temperature: 0,
    maxOutputTokens: MAX_OUT[task] || 800,
    insufficientMessage: TOKENS_MESSAGE,
    /* Every /ai-draft input is user-typed, so the strict user mode applies. */
    phiMode: "user",
    phiRoute: "ai-draft",
    phiTask: task,
  }, extraOpts || {}));
}

/* Owner decision 27 Nov 2026: the override is ON by default. The server
 * switch RESEARCH_PHI_OVERRIDE turns it off only when it is exactly "0";
 * then a phiOverride body is ignored and 422 responses are not marked
 * overridable. The request is parsed here, then validated after the scan
 * because the override depends on the categories found. */
function overrideEnabled(env) {
  return !(env && env.RESEARCH_PHI_OVERRIDE === "0");
}
function overrideOpts(enabled, request) {
  return {
    phiEnabled: enabled === true,
    phiOverrideRequest: request || null,
  };
}

async function storeDraft(ctx, projectId, task, draft, model, costInr) {
  const { db, uid, api } = ctx;
  const id = api.uuid("draft_");
  const now = Date.now();
  const stored = Object.assign({ id, status: "unverified", task }, draft);
  await db.prepare("INSERT INTO research_ai_drafts (id,project_id,task,status,draft_json,model,cost_inr,created_by,created_ts) VALUES (?,?,?,'unverified',?,?,?,?,?)")
    .bind(id, projectId, task, JSON.stringify(stored), model || "", costInr, uid, now).run();
  await api.audit(db, projectId, uid, "ai_draft_stored", id, { task, status: "unverified" });
  return stored;
}
function respond(ctx, stored, model, costInr, costMt) {
  const mt = costMt != null ? Math.max(0, Math.round(Number(costMt) || 0)) : inrToMt(costInr);
  return ctx.api.json({ draft: stored, model: model || "", costInr: roundInr(costInr), costMt: mt }, 200, { "x-request-id": ctx.requestId });
}

async function loadProjectBits(db, projectId, prismaFn) {
  const project = await db.prepare("SELECT * FROM research_projects WHERE id=?").bind(projectId).first();
  const protocolRow = await db.prepare("SELECT version, status, content_json, locked_at FROM research_protocols WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
  let protocol = {};
  try { protocol = JSON.parse((protocolRow && protocolRow.content_json) || "{}"); } catch (e) { protocol = {}; }
  const protocolMeta = protocolRow
    ? {
        version: protocolRow.version || 1,
        status: protocolRow.status || "draft",
        lockedMonthYear: protocolRow.locked_at ? monthYearLabel("", protocolRow.locked_at) : "",
      }
    : null;
  const studies = (await db.prepare("SELECT id, label, quote, measure, inputs_json, locator_json, verified FROM research_studies WHERE project_id=? ORDER BY updated_ts DESC LIMIT 50")
    .bind(projectId).all()).results || [];
  const run = await db.prepare("SELECT id, result_json, manifest_json, measure, model, test, level FROM research_runs WHERE project_id=? ORDER BY created_ts DESC LIMIT 1")
    .bind(projectId).first();
  const version = await db.prepare("SELECT id FROM research_manuscript_versions WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
  let sections = [];
  if (version) {
    sections = (await db.prepare("SELECT section_id, heading, text FROM research_manuscript_sections WHERE version_id=? ORDER BY sort_order ASC")
      .bind(version.id).all()).results || [];
  }
  let rob = [];
  try {
    rob = (await db.prepare("SELECT r.study_id, r.tool, r.assessor_uid, r.domains_json, r.overall, r.stars, s.label FROM research_rob_assessments r JOIN research_studies s ON s.id=r.study_id WHERE r.project_id=? ORDER BY r.created_ts DESC")
      .bind(projectId).all()).results || [];
  } catch (e) { rob = []; }
  let grade = [];
  try {
    grade = (await db.prepare("SELECT outcome, design, input_json, result_json, baseline_risk FROM research_grade_assessments WHERE project_id=? ORDER BY created_ts DESC LIMIT 10")
      .bind(projectId).all()).results || [];
  } catch (e) { grade = []; }
  let searches = [];
  try {
    searches = (await db.prepare("SELECT database, query, filters_json, date_to, result_count, created_ts FROM research_search_runs WHERE project_id=? ORDER BY created_ts ASC LIMIT 10")
      .bind(projectId).all()).results || [];
  } catch (e) { searches = []; }
  let reviewerCount = 0;
  try {
    const revRow = await db.prepare("SELECT COUNT(DISTINCT reviewer_uid) AS n FROM research_screening_decisions WHERE project_id=?")
      .bind(projectId).first();
    reviewerCount = (revRow && revRow.n) || 0;
  } catch (e) { reviewerCount = 0; }
  let prisma = null;
  if (typeof prismaFn === "function") {
    try { prisma = await prismaFn(db, projectId); } catch (e) { prisma = null; }
  }
  let includedRecords = [];
  try {
    includedRecords = (await db.prepare(
      "SELECT rep.study_id, rep.status AS report_status, rec.id AS record_id, rec.source, rec.external_id, rec.title, rec.authors_json, rec.year, rec.doi, rec.metadata_json " +
      "FROM research_reports rep JOIN research_records rec ON rec.id=rep.record_id " +
      "WHERE rep.project_id=? AND (rep.status='included' OR rep.study_id IS NOT NULL) " +
      "ORDER BY rec.year ASC, rec.id ASC LIMIT 40"
    ).bind(projectId).all()).results || [];
  } catch (e) { includedRecords = []; }
  return { project, protocol, protocolMeta, studies, run, sections, rob, grade, searches, reviewerCount, prisma, includedRecords };
}

function protocolDraft(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const title = asText(parsed.title, 240);
  if (!title) return null;
  const src = parsed.pico && typeof parsed.pico === "object" ? parsed.pico : {};
  const pico = {
    population: asText(src.population, 2000),
    intervention: asText(src.intervention, 2000),
    comparison: asText(src.comparison, 2000),
    outcome: asText(src.outcome, 2000),
  };
  if (!pico.population || !pico.intervention || !pico.outcome) return null;
  let peco = null;
  if (parsed.peco && typeof parsed.peco === "object" && !Array.isArray(parsed.peco)) {
    peco = {
      population: asText(parsed.peco.population, 2000) || pico.population,
      exposure: asText(parsed.peco.exposure, 2000),
      comparison: asText(parsed.peco.comparison, 2000),
      outcome: asText(parsed.peco.outcome, 2000) || pico.outcome,
    };
    if (!peco.exposure) peco = null;
  }
  const rawElig = parsed.eligibility;
  let eligibility = Array.isArray(rawElig)
    ? rawElig.map((e) => asText(e, 500)).filter(Boolean).slice(0, 100) : [];
  if (!eligibility.length && rawElig && typeof rawElig === "object" && !Array.isArray(rawElig)) {
    const incR = Array.isArray(rawElig.inclusion) ? rawElig.inclusion : (Array.isArray(rawElig.inclusionCriteria) ? rawElig.inclusionCriteria : []);
    const excR = Array.isArray(rawElig.exclusion) ? rawElig.exclusion : (Array.isArray(rawElig.exclusionCriteria) ? rawElig.exclusionCriteria : []);
    eligibility = incR.concat(excR).map((e) => asText(e, 500)).filter(Boolean).slice(0, 100);
  }
  if (!eligibility.length) {
    const incAlt = Array.isArray(parsed.inclusionCriteria || parsed.inclusion_criteria || parsed.inclusion)
      ? (parsed.inclusionCriteria || parsed.inclusion_criteria || parsed.inclusion) : [];
    const excAlt = Array.isArray(parsed.exclusionCriteria || parsed.exclusion_criteria || parsed.exclusion)
      ? (parsed.exclusionCriteria || parsed.exclusion_criteria || parsed.exclusion) : [];
    eligibility = incAlt.concat(excAlt).map((e) => asText(e, 500)).filter(Boolean).slice(0, 100);
  }
  if (!eligibility.length) return null;
  const outcomesSrc = parsed.outcomes && typeof parsed.outcomes === "object" ? parsed.outcomes : {};
  const primary = asText(outcomesSrc.primary, 500) || pico.outcome;
  const secondary = Array.isArray(outcomesSrc.secondary)
    ? outcomesSrc.secondary.map((s) => asText(s, 500)).filter(Boolean).slice(0, 50) : [];
  const analysisSrc = parsed.analysis && typeof parsed.analysis === "object" ? parsed.analysis : {};
  const measure = ["RR", "OR", "HR", "RD", "MD", "SMD"].indexOf(analysisSrc.measure) >= 0 ? analysisSrc.measure : "RR";
  const model = asText(analysisSrc.model, 300) || "random-effects";
  const out = { title, pico, peco, eligibility, outcomes: { primary, secondary }, analysis: { measure, model } };
  const rawInc = parsed.inclusionCriteria || parsed.inclusion_criteria;
  const rawExc = parsed.exclusionCriteria || parsed.exclusion_criteria;
  const rawOps = parsed.operationalDefinitions || parsed.operational_definitions;
  const rawVars = parsed.dataVariables || parsed.data_variables;
  const rawSecObj = parsed.secondaryObjectives || parsed.secondary_objectives;
  if (typeof parsed.introduction === "string" && parsed.introduction.trim()) out.introduction = noEmDash(asText(parsed.introduction, 4500));
  if (typeof parsed.rationale === "string" && parsed.rationale.trim()) out.rationale = noEmDash(asText(parsed.rationale, 3500));
  if (typeof parsed.methodology === "string" && parsed.methodology.trim()) out.methodology = noEmDash(asText(parsed.methodology, 4500));
  if (parsed.literatureReview && typeof parsed.literatureReview === "object" && !Array.isArray(parsed.literatureReview)) {
    const lrNarrative = typeof parsed.literatureReview.narrative === "string" ? noEmDash(asText(parsed.literatureReview.narrative, 4500)) : "";
    const rawLrTbl = Array.isArray(parsed.literatureReview.summaryTable) ? parsed.literatureReview.summaryTable : [];
    const lrTbl = rawLrTbl.map((row) => {
      if (!row || typeof row !== "object") return null;
      const ay = noEmDash(asText(row.authorYear || row.study || row.author, 100));
      const dp = noEmDash(asText(row.designPopulation || row.design || row.population, 180));
      const kf = noEmDash(asText(row.keyFindings || row.findings || row.result, 260));
      const cn = noEmDash(asText(row.conclusion || row.summary, 200));
      return ay && (kf || dp) ? { authorYear: ay, designPopulation: dp, keyFindings: kf, conclusion: cn } : null;
    }).filter(Boolean).slice(0, 10);
    if (lrNarrative || lrTbl.length) out.literatureReview = { narrative: lrNarrative, summaryTable: lrTbl };
  }
  const rawRoutInv = parsed.routineInvestigations || parsed.routine_investigations;
  const rawSpecInv = parsed.specialInvestigations || parsed.special_investigations;
  if (Array.isArray(rawRoutInv)) out.routineInvestigations = rawRoutInv.map((x) => noEmDash(asText(x, 220))).filter(Boolean).slice(0, 16);
  if (Array.isArray(rawSpecInv)) out.specialInvestigations = rawSpecInv.map((x) => noEmDash(asText(x, 220))).filter(Boolean).slice(0, 16);
  if (typeof parsed.primaryObjective === "string" && parsed.primaryObjective.trim()) out.primaryObjective = noEmDash(asText(parsed.primaryObjective, 1000));
  else if (typeof parsed.primary_objective === "string" && parsed.primary_objective.trim()) out.primaryObjective = noEmDash(asText(parsed.primary_objective, 1000));
  if (Array.isArray(rawSecObj)) out.secondaryObjectives = rawSecObj.map((x) => noEmDash(asText(x, 500))).filter(Boolean).slice(0, 10);
  if (Array.isArray(rawInc)) out.inclusionCriteria = rawInc.map((x) => noEmDash(asText(x, 500))).filter(Boolean).slice(0, 20);
  if (Array.isArray(rawExc)) out.exclusionCriteria = rawExc.map((x) => noEmDash(asText(x, 500))).filter(Boolean).slice(0, 20);
  if (Array.isArray(rawOps)) {
    out.operationalDefinitions = rawOps.map((op) => {
      if (typeof op === "string") return noEmDash(asText(op, 600));
      if (op && typeof op === "object") {
        const tm = noEmDash(asText(op.term || op.name || op.variable, 160));
        const df = noEmDash(asText(op.definition || op.criteria || op.description, 600));
        return tm && df ? { term: tm, definition: df } : (df || tm);
      }
      return "";
    }).filter(Boolean).slice(0, 12);
  }
  if (parsed.sampleSize && typeof parsed.sampleSize === "object" && !Array.isArray(parsed.sampleSize)) {
    const ssObj = {};
    if (parsed.sampleSize.targetN != null && isFinite(Number(parsed.sampleSize.targetN))) ssObj.targetN = Number(parsed.sampleSize.targetN);
    if (parsed.sampleSize.method) ssObj.method = noEmDash(asText(parsed.sampleSize.method, 400));
    if (parsed.sampleSize.formula) ssObj.formula = noEmDash(asText(parsed.sampleSize.formula, 500));
    if (parsed.sampleSize.workingExample) ssObj.workingExample = noEmDash(asText(parsed.sampleSize.workingExample, 1000));
    if (parsed.sampleSize.justification) ssObj.justification = noEmDash(asText(parsed.sampleSize.justification, 1500));
    if (Object.keys(ssObj).length) out.sampleSize = ssObj;
  } else if (typeof parsed.sampleSizeJustification === "string" && parsed.sampleSizeJustification.trim()) {
    out.sampleSize = { justification: noEmDash(asText(parsed.sampleSizeJustification, 1500)) };
  }
  if (typeof parsed.statisticalPlan === "string" && parsed.statisticalPlan.trim()) out.statisticalPlan = noEmDash(asText(parsed.statisticalPlan, 2500));
  else if (typeof parsed.statistical_plan === "string" && parsed.statistical_plan.trim()) out.statisticalPlan = noEmDash(asText(parsed.statistical_plan, 2500));
  if (typeof parsed.ethicsNotes === "string" && parsed.ethicsNotes.trim()) out.ethicsNotes = noEmDash(asText(parsed.ethicsNotes, 1500));
  if (typeof parsed.limitations === "string" && parsed.limitations.trim()) out.limitations = noEmDash(asText(parsed.limitations, 1500));
  if (Array.isArray(rawVars)) {
    out.dataVariables = rawVars.map((dv) => {
      if (!dv || typeof dv !== "object") return null;
      const lbl = noEmDash(asText(dv.label || dv.name || dv.key, 120));
      const key = noEmDash(asText(dv.key || lbl, 60)).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
      if (!key) return null;
      return {
        key,
        label: lbl || key,
        type: ["number", "categorical", "date", "text"].indexOf(String(dv.type || "").toLowerCase()) >= 0 ? String(dv.type).toLowerCase() : "text",
        unit: noEmDash(asText(dv.unit || "-", 40)) || "-",
        coding: noEmDash(asText(dv.coding || "", 180)),
        definition: noEmDash(asText(dv.definition || lbl, 300)),
        sample: noEmDash(asText(dv.sample != null ? String(dv.sample) : "", 60)),
      };
    }).filter(Boolean).slice(0, 24);
  }
  return out;
}

function bracketsBalanced(s) {
  const open = { "(": ")", "[": "]" };
  const stack = [];
  for (const c of String(s || "")) {
    if (open[c]) stack.push(open[c]);
    else if (c === ")" || c === "]") {
      if (stack.pop() !== c) return false;
    }
  }
  return stack.length === 0;
}
function pubmedTagsOk(s) {
  const tags = String(s || "").match(/\[[^\]]+\]/g) || [];
  return tags.every((t) => PUBMED_TAGS.has(t.slice(1, -1).toLowerCase().replace(/\s+/g, "")));
}
function searchDraft(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const pubmed = asText(parsed.pubmed, 2000);
  if (!pubmed || !bracketsBalanced(pubmed) || !pubmedTagsOk(pubmed)) return null;
  let europePmc = asText(parsed.europePmc, 2000);
  if (!europePmc || !bracketsBalanced(europePmc)) europePmc = pubmed.replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  if (!europePmc || !bracketsBalanced(europePmc)) return null;
  return { pubmed, europePmc };
}

function robDraft(parsed, studies) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const byId = new Map(studies.map((s) => [s.studyId, s]));
  const incoming = Array.isArray(parsed.studies) ? parsed.studies : [];
  const outStudies = [];
  for (const study of studies) {
    const found = incoming.find((s) => s && s.studyId === study.studyId) || {};
    const got = Array.isArray(found.domains) ? found.domains : [];
    const domains = ROB_KEYS.map((key) => {
      const item = got.find((d) => d && d.key === key) || {};
      const quote = typeof item.quote === "string" ? item.quote : "";
      const snippet = study.snippet || "";
      const judgement = ROB_JUDGEMENTS.indexOf(item.judgement) >= 0 ? item.judgement : "";
      if (!quote || snippet.indexOf(quote) < 0) return { key, judgement: "", reason: "", quote: "" };
      return { key, judgement, reason: asText(item.reason, 300), quote: quote.slice(0, 2000) };
    });
    if (byId.has(study.studyId)) outStudies.push({ studyId: study.studyId, domains });
  }
  return { tool: "rob2", studies: outStudies };
}

function sectionKnown(section, headings) {
  const s = String(section || "").trim().toLowerCase();
  if (!s) return false;
  return headings.some((h) => {
    const name = String(h || "").trim().toLowerCase();
    return name && (name === s || name.indexOf(s) >= 0 || s.indexOf(name) >= 0);
  });
}
function checklistDraft(parsed, guide, headings) {
  if (!guide) return null;
  const got = parsed && Array.isArray(parsed.items) ? parsed.items : [];
  const items = guide.items.map((item) => {
    const found = got.find((g) => g && String(g.itemNum) === item.itemNum) || {};
    const section = asText(found.section, 200);
    let status = found.status === "covered" ? "covered" : "missing";
    if (status === "covered" && !sectionKnown(section, headings)) status = "missing";
    return { itemNum: item.itemNum, topic: item.topic, status, section: status === "covered" ? section : "" };
  });
  return { guidelineId: guide.id, name: guide.name, items };
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
function scrubFullDatesForPrompt(value) {
  const s = String(value == null ? "" : value);
  if (!s) return "";
  return s
    .replace(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, (_, y, m) => {
      const mi = parseInt(m, 10);
      return (mi >= 1 && mi <= 12 ? MONTH_NAMES[mi - 1] + " " : "") + y;
    })
    .replace(/(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)/g, (_, _d, m, y) => {
      const mi = parseInt(m, 10);
      return (mi >= 1 && mi <= 12 ? MONTH_NAMES[mi - 1] + " " : "") + y;
    });
}
function cleanPromptObj(val, maxLen) {
  if (!val || typeof val !== "object") return "";
  try {
    return scrubFullDatesForPrompt(JSON.stringify(val)).slice(0, maxLen || 2500);
  } catch (e) {
    return "";
  }
}
function planProportionPctStrings(plan) {
  const ss = plan && typeof plan === "object" ? plan.ssInputs : null;
  if (!ss || typeof ss !== "object") return "";
  const out = [];
  for (const k of ["p1", "p2", "p", "p0", "alpha", "power", "dropout", "allocation", "probEvent"]) {
    const v = Number(ss[k]);
    if (Number.isFinite(v) && v > 0 && v < 1) {
      const pct = Math.round(v * 1000) / 10;
      const pctStr = pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1);
      out.push(pctStr + "%");
    }
  }
  return out.join(" ");
}
function extractAllowedNumbers(chunks) {
  const out = new Set();
  const re = /(?<![A-Za-z0-9_.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g;
  for (const raw of chunks || []) {
    const s = String(raw || "");
    if (!s) continue;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(s)) !== null) {
      out.add(m[0]);
      out.add(m[0].replace(/,/g, ""));
      out.add(m[0].replace(/%$/, ""));
      out.add(m[0].replace(/[,%]/g, ""));
    }
  }
  return out;
}
const NON_RESULT_LABEL_SRC = "(?:\\^\\{?|\\\\textsuperscript\\{)\\s*\\d+(?:\\.\\d+)?\\}?|\\b(?:90|95|99)\\s*%\\s*(?:CI|confidence)\\b|\\b(?:RoB|ROB|QUADAS|ROBINS-I|GRADE|PRISMA|CONSORT|STROBE)\\s*-?\\s*(?:20\\d{2}|[12])\\b|\\b(?:Table|Figure|Fig\\.|Supplementary Table|eTable|eFigure|Appendix|Domain|Phase)\\s+\\d+[A-Za-z]?\\b|\\b(?:fewer\\s+than|less\\s+than|at\\s+least|minimum\\s+of)\\s+\\d+\\s+(?:studies|trials)\\b|\\bk\\s*(?:<|<=|>|>=|=)\\s*10\\b|(?:^|\\n)\\s*\\d+\\.\\s|(?<![A-Za-z0-9_.])\\d{1,3}(?:,\\d{3})*(?:\\.\\d+)?\\s*(?:mL|ml|millilit(?:re|er)s?|litres?|liters?|hours?|hrs?|h|minutes?|mins?|days?|weeks?|months?|kg|mg|mcg|µg|ug|mmHg|°C)\\b|(?<![A-Za-z0-9_.])(?:19|20)\\d{2}(?!\\.\\d|[A-Za-z0-9_])";
const BARE_NUM_MASK_RE = new RegExp("\\{\\{run:[A-Za-z0-9_-]+[:.][A-Za-z0-9_.]+\\}\\}|\\[@[A-Za-z0-9_:-]+\\]|\\\\cite\\{[^}]+\\}|" + NON_RESULT_LABEL_SRC, "gi");
const TOKEN_ONLY_MASK_RE = /\{\{run:[A-Za-z0-9_-]+[:.][A-Za-z0-9_.]+\}\}|\[@[A-Za-z0-9_:-]+\]|\\cite\{[^}]+\}/g;
function stripBareNumbers(text, allowedNumbers) {
  const tokens = [];
  const maskRe = allowedNumbers ? BARE_NUM_MASK_RE : TOKEN_ONLY_MASK_RE;
  maskRe.lastIndex = 0;
  const masked = String(text || "").replace(maskRe, (m) => {
    tokens.push(m);
    return "\u0000";
  });
  const stripped = masked.replace(/(?<![A-Za-z0-9_.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g, (m, offset, str) => {
    /* Preserve standard hyphenated identifiers (e.g. COVID-19, SARS-CoV-2, IL-6). */
    if (offset >= 2 && /[A-Za-z]-$/.test(str.slice(0, offset))) return m;
    if (allowedNumbers && (
      allowedNumbers.has(m) ||
      allowedNumbers.has(m.replace(/,/g, "")) ||
      allowedNumbers.has(m.replace(/%$/, "")) ||
      allowedNumbers.has(m.replace(/[,%]/g, ""))
    )) return m;
    return "";
  });
  let i = 0;
  return stripped
    .replace(/\u0000/g, () => tokens[i++] || "")
    .replace(/\(\s*(?:all\s+)?p\s*(?:<|<=|>|>=|=)\s*\)/gi, "")
    .replace(/\b(?:all\s+)?p\s*(?:<|<=|>|>=|=)\s*(?=[),.;]|$)/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/[^\S\n]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function normalizePairedRunTokens(text, measureByRunId) {
  const s = String(text || "");
  const hasNearbyEstimate = (before, runId) => {
    const tail = before.slice(-80);
    const re = new RegExp("\\{\\{run:" + runId + "[:.](?:estimate|effect)\\}\\}");
    return re.test(tail);
  };
  const measurePrefix = (before, runId) => {
    const m = measureByRunId && measureByRunId[runId] ? String(measureByRunId[runId]).toUpperCase() : "";
    if (!m) return "";
    if (/(?:risk ratio|odds ratio|hazard ratio|mean difference|risk difference|RR|OR|HR|MD|SMD|RD)\s*$/i.test(before.slice(-30))) return "";
    return m + " ";
  };
  let out = s.replace(
    /\{\{run:([A-Za-z0-9_-]+)[:.](test|model)\}\}\s*=\s*\{\{run:\1[:.](?:estimate|effect)\}\}/g,
    (full, runId, kind, offset, fullStr) => {
      const before = fullStr.slice(0, offset);
      const after = fullStr.slice(offset + full.length);
      const tok = "{{run:" + runId + "." + kind + "}}";
      const est = "{{run:" + runId + ".estimate}}";
      const suffix = kind === "test"
        ? (/^\s*adjusted\b/i.test(after) ? "" : " adjusted")
        : (/^\s*model\b/i.test(after) ? "" : " model");
      if (hasNearbyEstimate(before, runId)) return tok + suffix;
      return tok + suffix + " " + measurePrefix(before, runId) + est;
    }
  );
  out = out.replace(
    /\{\{run:([A-Za-z0-9_-]+)[:.](?:estimate|effect)\}\}\s*=\s*\{\{run:\1[:.](test|model)\}\}/g,
    (full, runId, kind, offset, fullStr) => {
      const before = fullStr.slice(0, offset);
      const tok = "{{run:" + runId + "." + kind + "}}";
      const est = "{{run:" + runId + ".estimate}}";
      const suffix = kind === "test" ? " adjusted" : " model";
      return tok + suffix + " " + measurePrefix(before, runId) + est;
    }
  );
  out = out.replace(
    /\b(Knapp-Hartung|Wald|fixed-effect|random-effects\s*\([^)]+\))\s*=\s*(-?\d+(?:\.\d+)?)\b/g,
    (full, label, num, offset, fullStr) => {
      const before = fullStr.slice(0, offset).slice(-80);
      const isTest = label === "Knapp-Hartung" || label === "Wald";
      const suffix = isTest ? " adjusted" : "";
      if (before.indexOf(num) >= 0) return label + suffix;
      return label + suffix + " " + num;
    }
  );
  out = out.replace(
    /\b(random-effects|fixed-effect)\s+(estimate|result|analysis|model)\s+(?:was|of)\s+\{\{run:([A-Za-z0-9_-]+)[:.]model\}\}/gi,
    "{{run:$3.model}} $2 was"
  );
  out = out.replace(
    /(\d+(?:\.\d+)?)\s*\/\s*(?:approximately|approx\.?|about|~)(?=\s|$|[.,;:\)\]])/gi,
    "$1 events"
  );
  out = out.replace(
    /\{\{run:([A-Za-z0-9_-]+)[:.](?:estimate|effect|rr|or|hr|md|smd|rd)\}\}\s*\{\{run:\1[:.](?:estimate|effect|rr|or|hr|md|smd|rd)\}\}/g,
    "{{run:$1.estimate}}"
  );
  return out;
}

function formatRecordCitation(rec) {
  const meta = recordToVancouverMeta(rec);
  return meta ? meta.citation : "";
}

function refKeySlug(raw, fallback) {
  const s = String(raw || "").replace(/[^A-Za-z0-9_:-]+/g, "_").replace(/^_+|_+$/g, "");
  return s || fallback;
}

function buildProjectReferences(bits, extra) {
  const recByStudy = new Map();
  const recByPmid = new Map();
  const recByDoi = new Map();
  for (const r of (bits.includedRecords || [])) {
    if (r.study_id && !recByStudy.has(r.study_id)) recByStudy.set(r.study_id, r);
    const ext = String(r.external_id || "").trim();
    if (String(r.source || "").toLowerCase() === "pubmed" && /^\d+$/.test(ext) && !recByPmid.has(ext)) {
      recByPmid.set(ext, r);
    }
    const d = String(r.doi || "").trim().toLowerCase();
    if (d && !recByDoi.has(d)) recByDoi.set(d, r);
  }
  const refs = [];
  const bgList = [];
  const seen = new Set();
  const byKey = new Map();
  const studyKeyById = new Map();
  const recKeyById = new Map();

  const addRef = (rec, study) => {
    const meta = rec ? recordToVancouverMeta(rec) : null;
    let cite = meta ? meta.citation : "";
    let pmid = meta ? meta.pmid : "";
    let doi = meta ? meta.doi : "";
    let locCite = "";
    if (study) {
      try {
        const loc = JSON.parse(study.locator_json || "{}");
        if (loc && loc.citation) locCite = String(loc.citation).trim();
      } catch (e) {}
      if (!pmid) {
        const pm = (String(study.label || "") + " " + locCite).match(/\bPMID[:\s]*(\d{5,10})\b/i);
        if (pm) pmid = pm[1];
      }
      if (!doi) {
        const dm = (String(study.label || "") + " " + locCite).match(/\b(10\.\d{4,9}\/[^\s,;]+)/i);
        if (dm) doi = dm[1].replace(/[.)]+$/, "");
      }
      if (!cite) cite = locCite || asText(study.label, 200);
    }
    if (!cite) return;
    const dedupKey = (pmid ? "pmid:" + pmid : "") || (doi ? "doi:" + doi.toLowerCase() : "") || cite.toLowerCase();
    if (seen.has(dedupKey)) {
      const existing = refs.find((r) =>
        (pmid && r.pmid === pmid) ||
        (doi && r.doi && r.doi.toLowerCase() === doi.toLowerCase()) ||
        r.citation.toLowerCase() === cite.toLowerCase()
      );
      if (existing) {
        if (study && study.id) studyKeyById.set(study.id, existing.key);
        if (rec && rec.record_id) recKeyById.set(rec.record_id, existing.key);
      }
      return;
    }
    seen.add(dedupKey);
    const key = (study && study.id)
      ? refKeySlug(study.id, "ref" + (refs.length + 1))
      : ((rec && rec.record_id)
        ? refKeySlug(rec.record_id, "ref" + (refs.length + 1))
        : (pmid ? ("pmid" + pmid) : ("ref" + (refs.length + 1))));
    const item = {
      key,
      citation: cite,
      doi,
      pmid,
    };
    if (study && study.id) item.studyId = study.id;
    if (rec && rec.record_id) item.recordId = rec.record_id;
    if (meta) {
      if (meta.title) item.title = meta.title;
      if (meta.authors && meta.authors.length) item.authors = meta.authors;
      if (meta.journal) item.journal = meta.journal;
      if (meta.year) item.year = meta.year;
      if (meta.volume) item.volume = meta.volume;
      if (meta.issue) item.issue = meta.issue;
      if (meta.pages) item.pages = meta.pages;
    }
    refs.push(item);
    byKey.set(key, item);
    if (study && study.id) studyKeyById.set(study.id, key);
    if (rec && rec.record_id) recKeyById.set(rec.record_id, key);
  };

  for (const st of (bits.studies || [])) {
    let rec = recByStudy.get(st.id) || null;
    if (!rec) {
      let locCite = "";
      try { locCite = String((JSON.parse(st.locator_json || "{}")).citation || ""); } catch (e) {}
      const pm = (String(st.label || "") + " " + locCite).match(/\bPMID[:\s]*(\d{5,10})\b/i);
      if (pm && recByPmid.has(pm[1])) rec = recByPmid.get(pm[1]);
      if (!rec) {
        const dm = (String(st.label || "") + " " + locCite).match(/\b(10\.\d{4,9}\/[^\s,;]+)/i);
        if (dm && recByDoi.has(dm[1].toLowerCase())) rec = recByDoi.get(dm[1].toLowerCase());
      }
    }
    addRef(rec, st);
  }
  for (const r of (bits.includedRecords || [])) addRef(r, null);

  let datasetRef = null;
  const ds = extra && extra.datasetSource && typeof extra.datasetSource === "object" ? extra.datasetSource : null;
  if (ds && (ds.doi || ds.pmid) && (ds.citation || ds.title)) {
    const dsDoi = asText(ds.doi, 160);
    const dsPmid = /^\d+$/.test(String(ds.pmid || "").trim()) ? String(ds.pmid).trim() : "";
    const dsCite = ds.title
      ? (formatVancouverCitation({
          authors: Array.isArray(ds.authors) ? ds.authors : [],
          hasMoreAuthors: !!ds.hasMoreAuthors,
          title: ds.title,
          journal: ds.journal || "",
          year: ds.year,
          volume: ds.volume || "",
          issue: ds.issue || "",
          pages: ds.pages || "",
          doi: dsDoi,
          pmid: dsPmid,
        }) || asText(ds.citation, 600))
      : asText(ds.citation, 600);
    const dedupKey = (dsPmid ? "pmid:" + dsPmid : "") || (dsDoi ? "doi:" + dsDoi.toLowerCase() : "") || dsCite.toLowerCase();
    if (dsCite && !seen.has(dedupKey)) {
      seen.add(dedupKey);
      const dsKey = dsPmid ? ("dataset_pmid" + dsPmid) : "dataset_source";
      datasetRef = {
        key: dsKey,
        citation: dsCite,
        doi: dsDoi,
        pmid: dsPmid,
        ...(ds.title ? { title: asText(ds.title, 400) } : {}),
        ...(Array.isArray(ds.authors) && ds.authors.length ? { authors: ds.authors.slice(0, 12) } : {}),
        ...(ds.journal ? { journal: asText(ds.journal, 180) } : {}),
        ...(ds.year ? { year: Number(ds.year) } : {}),
        ...(ds.volume ? { volume: asText(ds.volume, 30) } : {}),
        ...(ds.issue ? { issue: asText(ds.issue, 30) } : {}),
        ...(ds.pages ? { pages: asText(ds.pages, 60) } : {}),
      };
      refs.push(datasetRef);
      byKey.set(dsKey, datasetRef);
    }
  }

  for (const bg of (extra && Array.isArray(extra.backgroundRefs) ? extra.backgroundRefs : [])) {
    if (!bg || typeof bg !== "object") continue;
    const bgPmid = /^\d+$/.test(String(bg.pmid || "").trim()) ? String(bg.pmid).trim() : "";
    const bgDoi = asText(bg.doi, 160);
    const bgCite = asText(bg.citation, 800) || formatVancouverCitation(bg);
    if (!bgCite || (!bgPmid && !bgDoi)) continue;
    const dedupKey = (bgPmid ? "pmid:" + bgPmid : "") || ("doi:" + bgDoi.toLowerCase());
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const bgKey = refKeySlug(bg.key || (bgPmid ? ("bg_pmid" + bgPmid) : ("bg_" + (bgList.length + 1))), "bg_" + (bgList.length + 1));
    if (byKey.has(bgKey)) continue;
    const bgItem = {
      key: bgKey,
      citation: bgCite,
      doi: bgDoi,
      pmid: bgPmid,
      ...(bg.title ? { title: asText(bg.title, 400) } : {}),
      ...(Array.isArray(bg.authors) && bg.authors.length ? { authors: bg.authors.slice(0, 12) } : {}),
      ...(bg.journal ? { journal: asText(bg.journal, 180) } : {}),
      ...(bg.year ? { year: Number(bg.year) } : {}),
      ...(bg.volume ? { volume: asText(bg.volume, 30) } : {}),
      ...(bg.issue ? { issue: asText(bg.issue, 30) } : {}),
      ...(bg.pages ? { pages: asText(bg.pages, 60) } : {}),
    };
    bgList.push(bgItem);
    byKey.set(bgKey, bgItem);
  }

  const text = refs.map((r, idx) => (idx + 1) + ". " + r.citation).join("\n");
  return { list: refs, bgList, byKey, datasetRef, text, recByStudy, recByPmid, recByDoi, studyKeyById, recKeyById };
}

function sanitizeDraftCitations(text, byKey) {
  if (!byKey || typeof byKey.has !== "function") return String(text || "");
  return String(text || "")
    .replace(/\[@([A-Za-z0-9_:-]+)\]/g, (full, key) => (byKey.has(key) ? full : ""))
    .replace(/\\cite\{([^}]+)\}/g, (full, raw) => {
      const kept = raw.split(",").map((k) => k.trim()).filter((k) => k && byKey.has(k));
      return kept.length ? ("\\cite{" + kept.join(", ") + "}") : "";
    })
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/[^\S\n]{2,}/g, " ")
    .trim();
}

const BOILERPLATE_SENTENCE_RE = /[^.!?]*\bno additional protocol,\s*sample-size,\s*randomi[sz]ation or blinding[^.!?]*[.!?]?/gi;
const OBS_PROSPERO_RE = /(?:\*{0,2}\b(?:PROSPERO|Protocol|Review|Trial)\s+registration\b\*{0,2}\s*:[^.\n]*(?:\.|$))/gi;

function stripDraftBoilerplate(text) {
  return String(text || "").replace(BOILERPLATE_SENTENCE_RE, "").replace(/[^\S\n]{2,}/g, " ").trim();
}

function limitRepeatedSectionCitations(text, opts) {
  const s = String(text || "");
  if (!s) return "";
  const isMeta = !!(opts && opts.isMeta);
  const datasetKey = opts && opts.datasetKey ? String(opts.datasetKey) : "";
  const sid = String((opts && opts.sectionId) || "").toLowerCase();
  if (sid === "references" || sid === "appendix") return s;

  let out = s;
  if (datasetKey) {
    const dsToken = "[@" + datasetKey + "]";
    const escDs = datasetKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const dsRe = new RegExp("\\s*\\[@" + escDs + "\\]", "g");
    if (sid === "results") {
      out = out.replace(dsRe, "");
    } else if (sid === "abstract" || sid === "discussion" || sid === "conclusion") {
      const statSentenceRe = /\b(?:OR|HR|RR|CI|log-rank|Schoenfeld|logistic|Cox|hazard|odds\s+ratio|chi-?square|unadjusted|adjusted|table\s*1|interquartile|IQR|median)\b|\bp\s*[<=>]/i;
      const dataIntroRe = /\b(?:dataset|data\s+source|reported\s+by|described\s+by|publicly\s+available|derived\s+from|extracted\s+from|original\s+cohort|Chicco)\b/i;
      out = out.split(/(\n+)/).map((chunk) => {
        if (!chunk || /^\n+$/.test(chunk)) return chunk;
        return chunk.split(/(?<=[.!?])\s+/).map((sent) => {
          if (sent.indexOf(dsToken) >= 0 && statSentenceRe.test(sent) && !dataIntroRe.test(sent)) {
            return sent.replace(dsRe, "");
          }
          return sent;
        }).join(" ");
      }).join("");
    }
    let seenDs = 0;
    out = out.replace(new RegExp("\\[@" + escDs + "\\]", "g"), (full) => {
      seenDs++;
      return seenDs <= 1 ? full : "";
    });
  }

  if (!isMeta) {
    const counts = new Map();
    out = out.replace(/\[@([A-Za-z0-9_:-]+)\]/g, (full, key) => {
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return n <= 2 ? full : "";
    });
  }

  return out
    .replace(/[^\S\n]+([.,;:])/g, "$1")
    .replace(/[^\S\n]{2,}/g, " ")
    .trim();
}

function manuscriptDraft(parsed, fallbackTitle, allowedNumbers, extraRefs, measureByRunId, extras) {
  let root = parsed;
  if (Array.isArray(root)) root = root.length ? root[0] : null;
  if (root && typeof root === "object" && !Array.isArray(root) && !Array.isArray(root.sections)) {
    const inner = root.manuscript || root.draft || root.data;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) root = inner;
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) return null;
  const title = noEmDash(stripBareNumbers(asText(root.title, 300), allowedNumbers)) || noEmDash(asText(fallbackTitle, 300));
  const byId = new Map();
  function flattenSecValue(val) {
    if (typeof val === "string") return val.trim() ? val : "";
    if (Array.isArray(val)) {
      const items = val.map((x) => (typeof x === "string" ? x.trim() : asText(x, 600))).filter(Boolean);
      return items.length ? items.join("; ") : "";
    }
    if (val && typeof val === "object") {
      const parts = [];
      for (const [hk, hv] of Object.entries(val)) {
        const sub = typeof hv === "string" ? hv.trim() : (Array.isArray(hv) ? hv.map((x) => asText(x, 300)).filter(Boolean).join("; ") : asText(hv, 800));
        if (sub) parts.push(String(hk).trim() + ": " + sub);
      }
      return parts.length ? parts.join("\n\n") : "";
    }
    return "";
  }
  if (Array.isArray(root.sections)) {
    for (const s of root.sections) {
      if (!s || typeof s !== "object") continue;
      const id = String(s.id || s.sectionId || "").trim().toLowerCase();
      const txt = flattenSecValue(s.text);
      if (id && txt) byId.set(id, txt);
    }
  } else if (root.sections && typeof root.sections === "object") {
    for (const [k, v] of Object.entries(root.sections)) {
      const txt = flattenSecValue(v);
      if (txt) byId.set(String(k).trim().toLowerCase(), txt);
    }
  }
  for (const s of DRAFT_SECTIONS) {
    if (!byId.has(s.id)) {
      const txt = flattenSecValue(root[s.id]);
      if (txt) byId.set(s.id, txt);
    }
  }
  const onlyIds = (extras && Array.isArray(extras.onlySectionIds) && extras.onlySectionIds.length)
    ? new Set(extras.onlySectionIds.map((x) => String(x || "").trim().toLowerCase()))
    : null;
  const singleSecId = extras && extras.singleSectionId ? String(extras.singleSectionId).trim().toLowerCase() : "";
  if (!byId.size) {
    const rootTxt = flattenSecValue(root.text);
    const targetOnlyId = singleSecId || (onlyIds && onlyIds.size === 1 ? Array.from(onlyIds)[0] : "");
    if (targetOnlyId && rootTxt) byId.set(targetOnlyId, rootTxt);
  }
  if (!byId.has("keywords")) {
    const kwInit = flattenSecValue(root.keywords || (root.sections && !Array.isArray(root.sections) && root.sections.keywords));
    if (kwInit) byId.set("keywords", kwInit);
  }
  const hasCore = ["abstract", "introduction", "methods", "results", "discussion", "conclusion"].some((id) => byId.has(id)) ||
    (singleSecId && byId.has(singleSecId)) ||
    (onlyIds && Array.from(onlyIds).some((id) => byId.has(id)));
  if (!hasCore) return null;
  if ((!singleSecId || singleSecId === "declarations") && (!onlyIds || onlyIds.has("declarations"))) {
    if (extras && extras.declarations && !byId.has("declarations")) {
      byId.set("declarations", extras.declarations);
    }
  }
  if ((!singleSecId || singleSecId === "appendix") && (!onlyIds || onlyIds.has("appendix"))) {
    if (extras && extras.appendix) {
      const existingApp = byId.get("appendix");
      byId.set("appendix", existingApp && existingApp.indexOf(extras.appendix.slice(0, 40)) >= 0
        ? existingApp
        : extras.appendix);
    }
  }
  const sections = [];
  const hasKnownRefs = !!(extraRefs && extraRefs.byKey && typeof extraRefs.byKey.has === "function");
  const preRefIds = ["abstract", "introduction", "methods", "results", "discussion", "conclusion", "declarations"];
  for (const s of DRAFT_SECTIONS) {
    if (preRefIds.indexOf(s.id) < 0) continue;
    if (singleSecId && s.id !== singleSecId) continue;
    if (onlyIds && !onlyIds.has(s.id)) continue;
    const raw = byId.get(s.id);
    if (!raw) continue;
    const norm = normalizePairedRunTokens(raw, measureByRunId);
    const maxLen = s.id === "abstract" ? 6000 : (s.id === "results" ? 12000 : 14000);
    let baseInput = asText(norm, maxLen);
    if (s.id === "declarations" && extras && extras.stripProspero) {
      baseInput = baseInput.replace(OBS_PROSPERO_RE, "");
    }
    if (s.id === "abstract" && extras && extras.isMeta && extras.searchYear) {
      baseInput = baseInput.replace(
        /\b(in\s+(?:January|February|March|April|May|June|July|August|September|October|November|December))\b(?!\s+\d{4})/gi,
        "$1 " + extras.searchYear
      );
    }
    if (s.id === "abstract") {
      baseInput = baseInput
        .replace(/\b((?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:[a-z]+\s+){0,4}(?:trials?|studies)\b[^.\n]*?)\s*\(\s*\{\{run:[A-Za-z0-9_.-]+\.k\}\}\s*\)/gi, "$1")
        .split(/(?<=[.!?])\s+/)
        .map((sent) => {
          const hasClaim = /\b(?:reduc\w*|decreas\w*|increas\w*|improv\w*|worsen\w*|significant\w*|associat\w*|superior|inferior)\b/i.test(sent);
          const hasRun = /\{\{run:[A-Za-z0-9_-]+[:.][A-Za-z0-9_.]+\}\}/.test(sent);
          const exempt = /\bwhether\b/i.test(sent) || /\b(?:aim(?:s|ed)?|objective|purpose)\b/i.test(sent);
          if (!hasClaim || hasRun || exempt) {
            return sent
              .replace(/\s*(?:\[@[A-Za-z0-9_:-]+(?:\s*,\s*@?[A-Za-z0-9_:-]+)*\])+/g, "")
              .replace(/\s+([.,;:])/g, "$1")
              .replace(/\s{2,}/g, " ")
              .trim();
          }
          return sent;
        })
        .filter(Boolean)
        .join(" ");
    }
    const cleanedBase = noEmDash(stripDraftBoilerplate((s.id === "abstract" || s.id === "results")
      ? stripBareNumbers(baseInput, allowedNumbers)
      : baseInput));
    const sanitized = hasKnownRefs ? sanitizeDraftCitations(cleanedBase, extraRefs.byKey) : cleanedBase;
    const cleaned = limitRepeatedSectionCitations(sanitized, {
      isMeta: !!(extras && extras.isMeta),
      datasetKey: extraRefs && extraRefs.datasetRef ? extraRefs.datasetRef.key : "",
      sectionId: s.id,
    });
    if (cleaned) sections.push({ id: s.id, heading: s.heading, text: cleaned });
  }
  const rawKw = root.keywords || (root.sections && !Array.isArray(root.sections) && root.sections.keywords) || byId.get("keywords");
  let kwList = [];
  if (Array.isArray(rawKw)) {
    kwList = rawKw.map((k) => noEmDash(asText(k, 80))).filter(Boolean).slice(0, 6);
  } else if (typeof rawKw === "string" && rawKw.trim()) {
    kwList = rawKw.split(/[;,]/).map((k) => noEmDash(asText(k, 80))).filter(Boolean).slice(0, 6);
  }
  if (!sections.length && kwList.length && (singleSecId === "keywords" || (onlyIds && onlyIds.has("keywords")))) {
    sections.push({ id: "keywords", heading: "Keywords", text: kwList.join("; ") });
  }
  if (!sections.length) return null;
  const out = { title, sections };
  if (kwList.length && !sections.some((sec) => String(sec.id || "").toLowerCase() === "keywords")) {
    sections.splice(1, 0, { id: "keywords", heading: "Keywords", text: kwList.join("; ") });
  }
  if (kwList.length) out.keywords = kwList;
  const rawKp = root.keyPoints || root.key_points || (root.sections && !Array.isArray(root.sections) && (root.sections.keyPoints || root.sections.key_points));
  if (Array.isArray(rawKp)) {
    const kpList = rawKp.map((kp) => noEmDash(asText(kp, 350))).filter(Boolean).slice(0, 5);
    if (kpList.length) out.keyPoints = kpList;
  }
  if (extraRefs && (Array.isArray(extraRefs.list) || Array.isArray(extraRefs.bgList))) {
    const finalRefs = Array.isArray(extraRefs.list) ? extraRefs.list.slice() : [];
    const includedKeys = new Set(finalRefs.map((r) => r.key));
    const citedKeys = new Set();
    for (const sec of sections) {
      for (const k of citeIds(sec.text)) citedKeys.add(k);
    }
    const appRaw = byId.get("appendix");
    if (appRaw) {
      for (const k of citeIds(appRaw)) citedKeys.add(k);
    }
    for (const bg of (extraRefs.bgList || [])) {
      if ((citedKeys.has(bg.key) || citedKeys.has("k:" + bg.key)) && !includedKeys.has(bg.key)) {
        includedKeys.add(bg.key);
        finalRefs.push(bg);
      }
    }
    if (finalRefs.length) {
      const refByCiteKey = new Map();
      for (const r of finalRefs) {
        if (r && r.key) {
          refByCiteKey.set(r.key, r);
          if (!refByCiteKey.has("k:" + r.key)) refByCiteKey.set("k:" + r.key, r);
        }
      }
      const orderedRefs = [];
      const seenRefObjs = new Set();
      const bodyTexts = sections
        .filter((sec) => !/references$/i.test(String(sec.id || "")))
        .map((sec) => sec.text);
      if (appRaw) bodyTexts.push(appRaw);
      const citeTokRe = /\[(@[A-Za-z0-9_:-]+(?:\s*,\s*@?[A-Za-z0-9_:-]+)*)\]|\\cite\{([^}]+)\}/g;
      for (const txt of bodyTexts) {
        let m;
        citeTokRe.lastIndex = 0;
        while ((m = citeTokRe.exec(String(txt || ""))) !== null) {
          const grp = m[1] != null ? m[1] : m[2];
          for (const part of String(grp || "").split(",")) {
            const k = part.replace(/^\s*@?/, "").trim();
            if (!k) continue;
            const hit = refByCiteKey.get(k) || (/^k:/.test(k) ? refByCiteKey.get(k.slice(2)) : null);
            if (hit && !seenRefObjs.has(hit)) {
              seenRefObjs.add(hit);
              orderedRefs.push(hit);
            }
          }
        }
      }
      for (const r of finalRefs) {
        if (!seenRefObjs.has(r)) orderedRefs.push(r);
      }
      const refsText = orderedRefs.map((r, idx) => (idx + 1) + ". " + r.citation).join("\n");
      if (!singleSecId || singleSecId === "references") {
        sections.push({ id: "references", heading: "References", text: noEmDash(refsText) });
      }
      out.references = orderedRefs;
    }
  }
  const appText = byId.get("appendix");
  if (appText && (!singleSecId || singleSecId === "appendix")) {
    const cleanedApp = noEmDash(asText(normalizePairedRunTokens(appText, measureByRunId), 16000));
    if (cleanedApp) {
      sections.push({
        id: "appendix",
        heading: (extras && extras.appendixHeading) || "Appendix",
        text: cleanedApp,
      });
    }
  }
  if (extras && extras.draftOption) {
    out.draftOption = {
      lengthMode: extras.draftOption.lengthMode,
      journalId: extras.draftOption.journalId || "",
      articleType: extras.draftOption.articleType || "",
      sectionId: singleSecId || "",
    };
    if (extras.draftOption.journalSpec) {
      const limCheck = DRAFT_OPTIONS.checkJournalLimits(out, extras.draftOption.journalSpec, extras.draftOption.articleType);
      if (limCheck && limCheck.warnings && limCheck.warnings.length) {
        out.warnings = limCheck.warnings;
      }
    }
  }
  return out;
}
function titleDraft(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const title = stripBareNumbers(asText(parsed.title, 300));
  if (!title) return null;
  const src = typeof parsed.abstract === "string"
    ? { background: "", methods: "", results: parsed.abstract, conclusions: "" }
    : (parsed.abstract && typeof parsed.abstract === "object" ? parsed.abstract : null);
  if (!src) return null;
  const abstract = {
    background: stripBareNumbers(asText(src.background, 2000)),
    methods: stripBareNumbers(asText(src.methods, 2000)),
    results: stripBareNumbers(asText(src.results, 4000)),
    conclusions: stripBareNumbers(asText(src.conclusions, 2000)),
  };
  if (!abstract.background && !abstract.methods && !abstract.results && !abstract.conclusions) return null;
  return { title, abstract };
}

export const CONSENT_LANGUAGES_LIST = [
  { code: "en", name: "English", script: "Latin", dir: "ltr" },
  { code: "te", name: "Telugu", script: "Telugu", dir: "ltr" },
  { code: "hi", name: "Hindi", script: "Devanagari", dir: "ltr" },
  { code: "kn", name: "Kannada", script: "Kannada", dir: "ltr" },
  { code: "ta", name: "Tamil", script: "Tamil", dir: "ltr" },
  { code: "ml", name: "Malayalam", script: "Malayalam", dir: "ltr" },
  { code: "gu", name: "Gujarati", script: "Gujarati", dir: "ltr" },
  { code: "bn", name: "Bengali", script: "Bengali", dir: "ltr" },
  { code: "ur", name: "Urdu", script: "Perso-Arabic Nastaliq", dir: "rtl" },
  { code: "mr", name: "Marathi", script: "Devanagari", dir: "ltr" },
];

export const CONSENT_LANGUAGES = new Set([
  "English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati", "Urdu",
  "en", "hi", "te", "ta", "kn", "ml", "mr", "bn", "gu", "ur",
]);

export const SCRIPT_RANGES = {
  te: [[0x0C00, 0x0C7F]],
  hi: [[0x0900, 0x097F]],
  mr: [[0x0900, 0x097F]],
  kn: [[0x0C80, 0x0CFF]],
  ta: [[0x0B80, 0x0BFF]],
  ml: [[0x0D00, 0x0D7F]],
  gu: [[0x0A80, 0x0AFF]],
  bn: [[0x0980, 0x09FF]],
  ur: [[0x0600, 0x06FF], [0x0750, 0x077F]],
};

export const LANG_MAP = {
  en: "English", english: "English",
  te: "Telugu", telugu: "Telugu",
  hi: "Hindi", hindi: "Hindi",
  kn: "Kannada", kannada: "Kannada",
  ta: "Tamil", tamil: "Tamil",
  ml: "Malayalam", malayalam: "Malayalam",
  mr: "Marathi", marathi: "Marathi",
  bn: "Bengali", bengali: "Bengali",
  gu: "Gujarati", gujarati: "Gujarati",
  ur: "Urdu", urdu: "Urdu",
};

export const CODE_BY_NAME = {
  english: "en", en: "en",
  telugu: "te", te: "te",
  hindi: "hi", hi: "hi",
  kannada: "kn", kn: "kn",
  tamil: "ta", ta: "ta",
  malayalam: "ml", ml: "ml",
  marathi: "mr", mr: "mr",
  bengali: "bn", bn: "bn",
  gujarati: "gu", gu: "gu",
  urdu: "ur", ur: "ur",
};

export function checkScriptRatio(text, lang) {
  const norm = String(lang || "").trim().toLowerCase();
  const code = CODE_BY_NAME[norm] || norm;
  if (code === "en") return { ok: true, ratio: 1, targetLetters: 0, totalLetters: 0 };
  const ranges = SCRIPT_RANGES[code];
  if (!ranges) return { ok: false, ratio: 0, reason: "unknown_language" };
  const str = String(text || "");
  let targetLetters = 0;
  let totalLetters = 0;
  for (const ch of str) {
    if (/\p{L}|\p{M}/u.test(ch)) {
      totalLetters++;
      const cp = ch.codePointAt(0);
      let inScript = false;
      for (let i = 0; i < ranges.length; i++) {
        if (cp >= ranges[i][0] && cp <= ranges[i][1]) {
          inScript = true;
          break;
        }
      }
      if (inScript) targetLetters++;
    }
  }
  if (totalLetters === 0) return { ok: false, ratio: 0, targetLetters: 0, totalLetters: 0 };
  const ratio = targetLetters / totalLetters;
  return { ok: ratio >= 0.6, ratio, targetLetters, totalLetters };
}

function stripContactInfo(text) {
  if (!text || typeof text !== "string") return "";
  let s = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "");
  s = s.replace(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,5}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}\b/g, "");
  s = s.replace(/\b\d{10}\b/g, "");
  return s.replace(/\s{2,}/g, " ").trim();
}

function iecDraft(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const clean = (s, max = 4000) => stripContactInfo(asText(s, max));
  const title = clean(parsed.title, 300);
  if (!title) return null;
  const background = clean(parsed.background, 4000);
  const design = clean(parsed.design, 1000);
  const setting = clean(parsed.setting, 1000);
  const duration = clean(parsed.duration, 500);
  const sampleSize = clean(parsed.sampleSize, 1000);
  const methodology = clean(parsed.methodology, 4000);
  const statisticalAnalysis = clean(parsed.statisticalAnalysis, 2000);
  const risks = clean(parsed.risks, 2000);
  const benefits = clean(parsed.benefits, 2000);
  const confidentiality = clean(parsed.confidentiality, 2000);
  const compensation = clean(parsed.compensation, 2000);
  const conflictOfInterest = clean(parsed.conflictOfInterest, 2000);
  const funding = clean(parsed.funding, 2000);
  const consentProcess = clean(parsed.consentProcess, 2000);
  const vulnerablePopulations = clean(parsed.vulnerablePopulations, 2000);

  const cleanArr = (arr) => Array.isArray(arr) ? arr.map((item) => clean(item, 500)).filter(Boolean) : [];
  const investigators = cleanArr(parsed.investigators);
  const objectives = cleanArr(parsed.objectives);
  const inclusion = cleanArr(parsed.inclusion);
  const exclusion = cleanArr(parsed.exclusion);

  if (!background || !design || !methodology || !risks || !benefits) return null;

  return {
    title,
    investigators,
    background,
    objectives,
    design,
    setting,
    duration,
    sampleSize,
    inclusion,
    exclusion,
    methodology,
    statisticalAnalysis,
    risks,
    benefits,
    confidentiality,
    compensation,
    conflictOfInterest,
    funding,
    consentProcess,
    vulnerablePopulations,
  };
}

function consentVersionDraft(src, lang) {
  if (!src || typeof src !== "object" || Array.isArray(src)) return null;
  const pis = src.participantInformationSheet && typeof src.participantInformationSheet === "object" ? src.participantInformationSheet : {};
  const cf = src.consentForm && typeof src.consentForm === "object" ? src.consentForm : {};

  const clean = (s) => stripContactInfo(asText(s, 3000));
  const participantInformationSheet = {
    title: clean(pis.title),
    purpose: clean(pis.purpose),
    procedures: clean(pis.procedures),
    duration: clean(pis.duration),
    risks: clean(pis.risks),
    benefits: clean(pis.benefits),
    alternatives: clean(pis.alternatives),
    confidentiality: clean(pis.confidentiality),
    voluntary: clean(pis.voluntary),
    contact: clean(pis.contact),
  };

  const statements = Array.isArray(cf.statements) ? cf.statements.map(clean).filter(Boolean) : [];
  const signatureBlock = clean(cf.signatureBlock);
  const consentForm = { statements, signatureBlock };

  if (!participantInformationSheet.title || !participantInformationSheet.purpose || !participantInformationSheet.procedures || !statements.length) {
    return null;
  }
  return { participantInformationSheet, consentForm, language: lang || "English" };
}

function consentDraft(parsed, requestedLang) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const reqLower = String(requestedLang || "").trim().toLowerCase();
  const langName = LANG_MAP[reqLower] || requestedLang || "English";
  const langCode = CODE_BY_NAME[reqLower] || CODE_BY_NAME[langName.toLowerCase()] || "en";

  if (langCode === "en") {
    const v = consentVersionDraft(parsed.englishVersion || parsed, "English");
    if (!v) return null;
    return v;
  }

  // When language is not English, return BOTH englishVersion and translatedVersion objects of the same shape.
  const eng = consentVersionDraft(parsed.englishVersion, "English");
  const trans = consentVersionDraft(parsed.translatedVersion || (parsed.translatedVersion === undefined ? parsed : null), langName);
  if (!eng || !trans) return null;

  const transText = [
    trans.participantInformationSheet.title,
    trans.participantInformationSheet.purpose,
    trans.participantInformationSheet.procedures,
    trans.participantInformationSheet.risks,
    trans.participantInformationSheet.benefits,
    trans.participantInformationSheet.voluntary,
    trans.consentForm.statements.join(" ")
  ].join(" ");

  const scriptRes = checkScriptRatio(transText, langCode);
  if (!scriptRes.ok) return null;

  return {
    participantInformationSheet: trans.participantInformationSheet,
    consentForm: trans.consentForm,
    language: langName,
    englishVersion: eng,
    translatedVersion: trans,
  };
}

function unwrapCtriObject(parsed) {
  let obj = parsed;
  if (Array.isArray(obj)) obj = obj.length === 1 ? obj[0] : null;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  for (const key of ["ctri", "ctriFields", "ctri_fields", "fields", "draft", "data", "registration"]) {
    const inner = obj[key];
    if (inner && typeof inner === "object" && !Array.isArray(inner) &&
        !(obj.publicTitle || obj.public_title || obj.scientificTitle || obj.scientific_title)) {
      return inner;
    }
  }
  return obj;
}

function pickProp(obj, keys) {
  if (!obj || typeof obj !== "object") return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  }
  return undefined;
}

function ctriText(val, clean, max) {
  if (typeof val === "string") return clean(val, max);
  if (typeof val === "number" && Number.isFinite(val)) return clean(String(val), max);
  if (Array.isArray(val)) {
    const parts = [];
    for (const item of val) {
      if (typeof item === "string") {
        const t = clean(item, max);
        if (t) parts.push(t);
      } else if (item && typeof item === "object") {
        const t = clean(pickProp(item, ["text", "criterion", "name", "outcome", "description", "title", "value"]), max);
        if (t) parts.push(t);
      }
    }
    return clean(parts.join("\n"), max);
  }
  if (val && typeof val === "object") {
    return clean(pickProp(val, ["text", "name", "outcome", "description", "title", "value"]), max);
  }
  return "";
}

function ctriDraft(parsed) {
  const obj = unwrapCtriObject(parsed);
  if (!obj) return null;
  const clean = (s, max = 2000) => stripContactInfo(asText(s, max));
  const publicTitle = ctriText(pickProp(obj, [
    "publicTitle", "public_title", "publicStudyTitle", "public_study_title", "shortTitle", "short_title", "title",
  ]), clean, 300);
  const scientificTitle = ctriText(pickProp(obj, [
    "scientificTitle", "scientific_title", "scientificStudyTitle", "scientific_study_title",
    "officialTitle", "official_title", "fullTitle", "full_title",
  ]), clean, 300);
  if (!publicTitle || !scientificTitle) return null;

  const studyType = ctriText(pickProp(obj, ["studyType", "study_type", "typeOfStudy", "type_of_study"]), clean, 200);
  const phase = ctriText(pickProp(obj, ["phase", "studyPhase", "study_phase", "trialPhase", "trial_phase"]), clean, 100);
  const condition = ctriText(pickProp(obj, [
    "condition", "healthCondition", "health_condition", "conditionStudied", "condition_studied", "disease", "indication",
  ]), clean, 500);
  const intervention = ctriText(pickProp(obj, ["intervention", "interventions", "interventionName", "intervention_name"]), clean, 2000);
  const comparator = ctriText(pickProp(obj, [
    "comparator", "comparatorAgent", "comparator_agent", "control", "controlIntervention", "control_intervention",
  ]), clean, 2000);
  const inclusion = ctriText(pickProp(obj, ["inclusion", "inclusionCriteria", "inclusion_criteria"]), clean, 3000);
  const exclusion = ctriText(pickProp(obj, ["exclusion", "exclusionCriteria", "exclusion_criteria"]), clean, 3000);

  let rawPo = pickProp(obj, ["primaryOutcome", "primary_outcome", "primaryOutcomes", "primary_outcomes", "primaryOutcomeName", "primary_outcome_name"]);
  if (Array.isArray(rawPo)) rawPo = rawPo.find((x) => x != null && x !== "");
  let poOutcome = "";
  let poTime = "";
  if (typeof rawPo === "string") {
    poOutcome = clean(rawPo, 1000);
    poTime = ctriText(pickProp(obj, [
      "primaryOutcomeTime", "primary_outcome_time", "primaryTimepoint", "primary_timepoint", "timepoint", "timeFrame", "timeframe",
    ]), clean, 500);
  } else if (rawPo && typeof rawPo === "object") {
    poOutcome = ctriText(pickProp(rawPo, [
      "outcome", "outcomeMeasure", "outcome_measure", "measure", "name", "title", "description", "endpoint",
    ]), clean, 1000);
    poTime = ctriText(pickProp(rawPo, [
      "timepoint", "timePoint", "time_point", "timeframe", "timeFrame", "time_frame", "time", "duration",
    ]), clean, 500);
  }
  const primaryOutcome = { outcome: poOutcome, timepoint: poTime };
  if (!primaryOutcome.outcome) return null;

  const rawSec = pickProp(obj, ["secondaryOutcomes", "secondary_outcomes"]);
  let secondaryOutcomes = [];
  if (Array.isArray(rawSec)) {
    secondaryOutcomes = rawSec.map((item) => {
      if (typeof item === "string") return clean(item, 1000);
      if (item && typeof item === "object") {
        const name = ctriText(pickProp(item, ["outcome", "outcomeMeasure", "outcome_measure", "measure", "name", "title", "description"]), clean, 800);
        const tp = ctriText(pickProp(item, ["timepoint", "timePoint", "time_point", "timeframe", "timeFrame", "time_frame", "time"]), clean, 200);
        return name ? (tp ? name + " (" + tp + ")" : name) : "";
      }
      return "";
    }).filter(Boolean);
  } else if (typeof rawSec === "string") {
    secondaryOutcomes = rawSec.split(/[\n;]+/).map((s) => clean(s, 1000)).filter(Boolean);
  }

  let targetSampleSize = pickProp(obj, ["targetSampleSize", "target_sample_size", "sampleSize", "sample_size"]);
  if (typeof targetSampleSize === "string") {
    const parsedNum = parseInt(targetSampleSize, 10);
    if (!Number.isNaN(parsedNum) && String(parsedNum) === targetSampleSize.trim()) targetSampleSize = parsedNum;
  }

  const sites = ctriText(pickProp(obj, ["sites", "studySites", "study_sites", "centres", "centers"]), clean, 1000);
  const recruitmentStatus = "Not Yet Recruiting";
  const ethicsCommittee = "";
  const regulatoryClearance = "";
  const fundingSource = ctriText(pickProp(obj, ["fundingSource", "funding_source", "funding", "sourceOfFunding", "source_of_funding"]), clean, 500);

  let briefSummary = ctriText(pickProp(obj, ["briefSummary", "brief_summary", "summary", "laySummary", "lay_summary"]), clean, 5000);
  if (briefSummary) {
    briefSummary = trimWords(briefSummary, 300);
  }

  return {
    publicTitle,
    scientificTitle,
    studyType,
    phase,
    condition,
    intervention,
    comparator,
    inclusion,
    exclusion,
    primaryOutcome,
    secondaryOutcomes,
    targetSampleSize: targetSampleSize || "",
    sites,
    recruitmentStatus,
    ethicsCommittee,
    regulatoryClearance,
    fundingSource,
    briefSummary,
  };
}

function publicationConsentDraft(parsed, requestedLang) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const english = stripContactInfo(asText(parsed.english, 10000));
  const local = stripContactInfo(asText(parsed.local, 10000));
  const reqLower = String(requestedLang || "").trim().toLowerCase();
  const languageName = asText(parsed.languageName, 80) || LANG_MAP[reqLower] || requestedLang || "English";
  const langCode = CODE_BY_NAME[reqLower] || CODE_BY_NAME[languageName.toLowerCase()] || "en";
  if (!english) return null;
  const finalLocal = local || (langCode === "en" ? english : "");
  if (!finalLocal) return null;

  if (langCode !== "en") {
    const scriptRes = checkScriptRatio(finalLocal, langCode);
    if (!scriptRes.ok) return null;
  }

  return {
    english,
    local: finalLocal,
    languageName,
  };
}

function cleanCaseSecText(s, maxLen, refsContext) {
  const base = noEmDash(asText(s, maxLen));
  if (refsContext && refsContext.byKey && refsContext.byKey.size > 0) {
    return sanitizeDraftCitations(base, refsContext.byKey);
  }
  return base.replace(/\s*\[@[A-Za-z0-9_:-]+\]/g, "").trim();
}

function caseReportDraft(parsed, refsContext) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const sec = parsed.sections && typeof parsed.sections === "object" && !Array.isArray(parsed.sections) ? parsed.sections : parsed;
  const title = cleanCaseSecText(sec.title, 500, null);
  const abstract = cleanCaseSecText(sec.abstract, 4000, null);
  const introduction = cleanCaseSecText(sec.introduction, 5000, refsContext);
  const casePresentation = cleanCaseSecText(sec.casePresentation || sec.presentation || sec.case_presentation || sec.caseSeries || sec.case_series || sec.cases, 12000, refsContext);
  const timeline = cleanCaseSecText(sec.timeline, 4000, refsContext);
  const discussion = cleanCaseSecText(sec.discussion, 10000, refsContext);
  const conclusion = cleanCaseSecText(sec.conclusion, 4000, refsContext);
  const patientPerspective = cleanCaseSecText(sec.patientPerspective || sec.perspective || "", 2000, null);
  let keywords = [];
  const rawKw = sec.keywords || parsed.keywords;
  if (Array.isArray(rawKw)) {
    keywords = rawKw.map((k) => cleanCaseSecText(k, 80, null)).filter(Boolean).slice(0, 6);
  } else if (typeof rawKw === "string" && rawKw.trim()) {
    keywords = rawKw.split(/[;,]/).map((k) => cleanCaseSecText(k, 80, null)).filter(Boolean).slice(0, 6);
  }
  let learningPoints = [];
  if (Array.isArray(sec.learningPoints || sec.learning_points)) {
    learningPoints = (sec.learningPoints || sec.learning_points).map((lp) => cleanCaseSecText(lp, 500, null)).filter(Boolean);
  }
  let keyPoints = [];
  if (Array.isArray(sec.keyPoints || sec.key_points || parsed.keyPoints || parsed.key_points)) {
    keyPoints = (sec.keyPoints || sec.key_points || parsed.keyPoints || parsed.key_points).map((kp) => cleanCaseSecText(kp, 350, null)).filter(Boolean).slice(0, 4);
  }
  if (!keyPoints.length && learningPoints.length) {
    keyPoints = learningPoints.slice(0, 4);
  }
  if (!title || !abstract || !introduction || !casePresentation || !discussion || !conclusion) {
    return null;
  }
  return {
    ...(keyPoints.length ? { keyPoints } : {}),
    sections: {
      title,
      keywords,
      abstract,
      introduction,
      casePresentation,
      timeline,
      discussion,
      conclusion,
      patientPerspective,
      learningPoints,
    },
  };
}

function designQuoteFor(rawText, patterns) {
  const sentences = String(rawText || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+/);
  for (const sent of sentences) {
    const clean = sent.trim();
    if (clean.length < 18 || clean.length > 280) continue;
    const low = clean.toLowerCase();
    if (/future\s+randomi[sz]ed|inform\s+the\s+design\s+of\s+a\s+randomi[sz]ed|systematic\s+review\s+identified/.test(low)) continue;
    for (const re of patterns) {
      if (re.test(clean)) return clean.length > 190 ? clean.slice(0, 187) + "..." : clean;
    }
  }
  return "";
}

function suggestDesign(text, pages) {
  const s = String(text || "");
  const pageList = Array.isArray(pages) && pages.length ? pages : [{ n: 1, text: s }];
  const nonToc = pageList.filter((p) => {
    const t = String((p && p.text) || "");
    const dotLines = (t.match(/\.{4,}\s*\d+/g) || []).length;
    return !/\btable\s+of\s+contents\b|\blist\s+of\s+(?:tables|figures)\b/i.test(t.slice(0, 300)) && dotLines < 3;
  });
  const usable = nonToc.length ? nonToc : pageList;
  const front = usable.slice(0, Math.min(18, usable.length)).map((p) => String((p && p.text) || "")).join("\n");
  const titleText = usable.slice(0, Math.min(4, usable.length)).map((p) => String((p && p.text) || "")).join("\n").toLowerCase();
  const fLow = front.toLowerCase();
  const sLow = usable.map((p) => String((p && p.text) || "")).join("\n").toLowerCase();
  const defs = [
    {
      paperType: "rct", checklist: "CONSORT",
      label: "Randomised controlled trial (RCT) (a trial that assigns people by chance)",
      pats: [/\brandomi[sz]ed\s+(?:controlled|intrapatient|clinical|placebo|double[- ]blind|multicentre|multicenter)?\s*(?:controlled\s+)?trial\b/i, /\brandomly\s+(?:allocated|assigned|divided)\b/i, /\bintrapatient\s+(?:concurrent\s+)?controlled\b/i, /\bplacebo[- ]controlled\b/i, /\bconsort\b/i],
      neg: /\binform\s+the\s+design\s+of\s+a\s+randomi[sz]ed|\bfuture\s+randomi[sz]ed\b/i,
    },
    {
      paperType: "diagnostic", checklist: "STARD",
      label: "Diagnostic accuracy study (a study comparing a test against a reference standard)",
      pats: [/\bdiagnostic\s+accuracy\b/i, /\breference\s+standard\b/i, /\bsensitivity\b.{0,40}\bspecificity\b/i, /\broc\s+curve\b|\bstard\b/i],
    },
    {
      paperType: "cohort", checklist: "STROBE",
      label: "Cohort study (a study following defined patient groups over time)",
      pats: [/\bprospective\s+cohort\b|\bretrospective\s+cohort\b|\bcohort\s+study\b|\bunselected[^.]{0,40}cohort\b/i, /\bfollowed\s+up\s+(?:for|every)\b|\bkaplan[- ]meier\b/i, /\bnear\s+consecutive\s+patients\b.{0,50}\benrolled\b/i],
    },
    {
      paperType: "case_control", checklist: "STROBE",
      label: "Case-control study (a study comparing cases against matched controls)",
      pats: [/\bcase[- ]control\s+study\b/i, /\bmatched\s+controls?\b/i, /\bodds\s+ratio\b.{0,50}\bcontrols?\b/i],
    },
    {
      paperType: "cross_sectional", checklist: "STROBE",
      label: "Cross-sectional study (a study measuring prevalence or findings at one point in time)",
      pats: [/\bcross[- ]sectional\s+(?:study|survey|analysis)\b/i, /\bpoint\s+prevalence\b/i],
    },
    {
      paperType: "qualitative", checklist: "SRQR",
      label: "Qualitative study (a study analyzing interviews, themes, or experiences)",
      pats: [/\bqualitative\s+study\b|\bthematic\s+analysis\b|\bfocus\s+groups?\b|\bsemi[- ]structured\s+interviews?\b/i],
    },
    {
      paperType: "case_series", checklist: "CARE",
      label: "Case series (a report of a run of similar patients)",
      pats: [/\bcase\s+series\b|\bcase\s+report\b/i],
    },
    {
      paperType: "systematic_review", checklist: "PRISMA",
      label: "Systematic review (a review that finds and combines every eligible study)",
      pats: [/\bsystematic\s+review(?:\s+and\s+meta[- ]analysis)?\b|\bmeta[- ]analysis\b|\bprisma\b/i],
      neg: /\bi\s+systematically\s+reviewed\b|\bsystematic\s+review\s+(?:also\s+)?identified\b/i,
    },
  ];
  let best = { score: 0, def: null, quote: "" };
  const scores = new Map();
  for (const d of defs) {
    let sc = 0;
    for (const re of d.pats) {
      const mTitle = titleText.match(new RegExp(re.source, "gi"));
      if (mTitle) sc += mTitle.length * 10;
      const mFront = fLow.match(new RegExp(re.source, "gi"));
      if (mFront) sc += mFront.length * 4;
      const mAll = sLow.match(new RegExp(re.source, "gi"));
      if (mAll) sc += Math.min(8, mAll.length);
    }
    if (d.neg && d.neg.test(front.slice(0, 6000)) && sc <= 10) sc = Math.max(0, sc - 8);
    scores.set(d.paperType, sc);
  }
  const titleArea = usable.slice(0, Math.min(6, usable.length)).map((p) => String((p && p.text) || "")).join("\n").toLowerCase();
  const hasEmpiricalAim = /\b(?:enrolled\s+in\s+the\s+study|consecutive\s+patients|patients\s+were\s+followed|randomi[sz]ed\s+(?:controlled|intrapatient)|prevalence\s+of)\b/.test(titleArea);
  if ((scores.get("systematic_review") || 0) > 0 && ((scores.get("rct") || 0) >= 8 || (scores.get("cohort") || 0) >= 6 || hasEmpiricalAim)) {
    if (!/\bsystematic\s+review\b|\bmeta[- ]analysis\b/.test(titleText)) {
      scores.set("systematic_review", (scores.get("systematic_review") || 0) * 0.1);
    }
  }
  for (const d of defs) {
    const sc = scores.get(d.paperType) || 0;
    if (sc > best.score) {
      best = { score: sc, def: d, quote: designQuoteFor(front, d.pats) || designQuoteFor(s, d.pats) };
    }
  }
  if (best.def && best.score > 0) {
    return {
      paperType: best.def.paperType,
      checklist: best.def.checklist,
      label: best.def.label,
      quote: best.quote,
    };
  }
  return { paperType: "observational", checklist: "STROBE", label: "Observational study (a study that watches what happened, without assigning treatment)", quote: "" };
}
function thesisSource(input) {
  if (Array.isArray(input.pages) && input.pages.length)
    return input.pages.map((p) => String(p && p.text || "")).join("\n\n");
  return typeof input.text === "string" ? input.text : "";
}
function isDocx(input) {
  const format = String(input.format || "").toLowerCase();
  const name = String(input.filename || input.name || "").toLowerCase();
  return format === "docx" || /\.docx$/.test(name) || typeof input.docxBase64 === "string";
}
function phiPageList(input, hits) {
  const pages = Array.isArray(input.pages) ? input.pages : [];
  const found = new Set();
  if (pages.length) {
    let cursor = 0;
    const spans = pages.map((p) => {
      const text = String(p && p.text || "");
      const start = cursor;
      cursor += text.length + 2;
      return { n: p && p.n, start, end: start + text.length };
    });
    for (const h of hits) {
      const span = spans.find((s) => h.start < s.end && h.end > s.start);
      if (span && span.n != null) found.add(span.n);
    }
    for (const p of pages) {
      if (p && p.n != null && scan(String(p.text || ""), { mode: "user" }).blocked) found.add(p.n);
    }
  }
  return [...found];
}
function scrubNumbers(text, source) {
  const flags = [];
  const kept = [];
  const parts = String(text || "").split(/(?<=[.!?])\s+/);
  const out = [];
  for (const sentence of parts) {
    let removed = false;
    const next = sentence.replace(NUM_RE, (m) => {
      if (source.indexOf(m) >= 0) { kept.push(m); return m; }
      removed = true;
      return "";
    }).replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
    if (!next && !removed) continue;
    if (removed) {
      flags.push("check this number");
      out.push((next + " (check this number)").trim());
    } else if (next) out.push(next);
  }
  return { text: out.join(" "), flags: flags.length ? ["check this number"] : [], numbers: [...new Set(kept)] };
}
function locatorFor(value, pages, full) {
  let page = null;
  let table = "";
  const tableRe = /Table\s+\d+[A-Za-z]?/i;
  if (Array.isArray(pages)) {
    for (const p of pages) {
      if (p && String(p.text || "").indexOf(value) >= 0) {
        page = p.n == null ? null : p.n;
        const tm = String(p.text || "").match(tableRe);
        if (tm) table = tm[0].replace(/\s+/g, " ");
        break;
      }
    }
  }
  if (!table && full) {
    const idx = full.indexOf(value);
    if (idx >= 0) {
      const window = full.slice(Math.max(0, idx - 80), idx + String(value).length + 80);
      const tm = window.match(tableRe);
      if (tm) table = tm[0].replace(/\s+/g, " ");
    }
  }
  let label = "From your thesis";
  if (page != null && table) label = "From your thesis, page " + page + ", " + table;
  else if (page != null) label = "From your thesis, page " + page;
  else if (table) label = "From your thesis, " + table;
  return { page, table, label };
}
function thesisReferences(full, list) {
  const src = String(full || "");
  const lower = src.toLowerCase();
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const citation = asText(item.citation || item.text, 500);
    if (!citation || src.indexOf(citation) < 0) continue;
    const key = citation.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let doi = asText(item.doi, 200);
    let pmid = asText(item.pmid, 20);
    if (doi && lower.indexOf(doi.toLowerCase()) < 0) doi = "";
    if (pmid && src.indexOf(pmid) < 0) pmid = "";
    out.push({ citation, doi, pmid, flag: doi || pmid ? "" : "check this reference" });
    if (out.length >= 40) break;
  }
  return out;
}
function suggestedTables(text) {
  const seen = new Set();
  const out = [];
  const re = /Table\s+\d+[A-Za-z]?/gi;
  let m;
  while ((m = re.exec(String(text || ""))) !== null && out.length < 3) {
    const id = m[0].replace(/\s+/g, " ");
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const window = text.slice(Math.max(0, m.index - 60), m.index + id.length + 80);
    out.push({
      id,
      reason: /\d/.test(window)
        ? "This table sits next to a result number in the thesis."
        : "This table appears in the thesis.",
    });
  }
  return out;
}
function sectionText(raw) {
  const parsed = extractJson(raw);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.text === "string") return parsed.text;
  const s = String(raw || "").trim();
  if (!s || s.charAt(0) === "{") return "";
  return s;
}
function budgetsFor(sections, wordLimit) {
  if (sections.length === 1) return new Map([[sections[0].id, wordLimit]]);
  const abstract = sections.find((s) => s.id === "abstract");
  const rest = sections.filter((s) => s.id !== "abstract");
  const abstractBudget = abstract ? Math.min(250, Math.max(1, wordLimit - rest.length)) : 0;
  const each = rest.length ? Math.max(1, Math.floor((wordLimit - (abstract ? abstractBudget : 0)) / rest.length)) : 0;
  const map = new Map();
  if (abstract) map.set("abstract", abstractBudget || 1);
  for (const s of rest) map.set(s.id, each || 1);
  return map;
}

function thesisChapterExcerpt(maskedPages, maskedFull, sectionId, maxChars = 17500) {
  if (maskedFull.length <= maxChars) return [maskedFull];
  const pages = Array.isArray(maskedPages) && maskedPages.length
    ? maskedPages.map((p, idx) => ({ n: (p && p.n != null) ? p.n : idx + 1, text: String((p && p.text) || "") }))
    : [{ n: 1, text: maskedFull }];
  const cues = {
    abstract: /\b(summary|abstract|aims?|conclusions?|results?)\b/i,
    introduction: /\b(introduction|background|aims?|objectives?|rationale|literature\s+review)\b/i,
    methods: /\b(methods?|patients?\s+and\s+methods?|materials?\s+and\s+methods?|study\s+design|statistical\s+analysis|eligibility|randomi[sz]ation)\b/i,
    results: /\b(results?|findings?|outcomes?|table\s+\d+|baseline\s+characteristics)\b/i,
    discussion: /\b(discussion|general\s+discussion|limitations?|strengths?|implications?)\b/i,
    conclusion: /\b(conclusions?|future\s+directions?|summary|clinical\s+implications?)\b/i,
  }[sectionId] || /\b(introduction|methods|results|discussion)\b/i;

  const matched = [];
  for (const p of pages) {
    if (/^\s*(references|bibliography|dankwoord|curriculum\s+vitae|acknowledgements?)\b/im.test(p.text.slice(0, 260))) continue;
    if (cues.test(p.text) || (sectionId === "abstract" && p.n <= 8)) matched.push(p);
  }
  const sourcePages = matched.length ? matched : pages;
  const chunks = [];
  let cur = "";
  for (const p of sourcePages) {
    const piece = "[Page " + p.n + "]\n" + p.text.slice(0, 6000) + "\n\n";
    if (cur.length + piece.length > maxChars && cur.length > 0) {
      chunks.push(cur);
      cur = "";
      if (chunks.length >= 4) break;
    }
    cur += piece.slice(0, maxChars - cur.length);
  }
  if (cur.trim() && chunks.length < 4) chunks.push(cur);
  return chunks.length ? chunks : [maskedFull.slice(0, maxChars)];
}

async function thesisTask(ctx, projectId, input) {
  const { db, uid, requestId, api } = ctx;
  const { json, err, audit } = api;
  const textPresent = (typeof input.text === "string" && input.text.trim()) ||
    (Array.isArray(input.pages) && input.pages.some((p) => p && String(p.text || "").trim()));
  if (isDocx(input) && !textPresent) {
    return err(422, "docx_needs_pdf",
      "This file is a DOCX (Word document). Export it as PDF (in Word: File, then Save As, then PDF) and upload the PDF.",
      requestId);
  }
  const full = thesisSource(input);
  if (!full.trim())
    return err(400, "invalid_body", "Thesis text is required. Export a DOCX (Word document) as PDF and upload the PDF.", requestId);
  const thesisScan = scanAndMaskThesis(input);
  const consentObj = input.phiConsent && typeof input.phiConsent === "object" ? input.phiConsent : null;
  const hasConsent = input.phiConsent === true || (consentObj && consentObj.confirmed === true);
  const consentTs = (consentObj && typeof consentObj.timestamp === "string" && consentObj.timestamp) ||
    (typeof input.consentTs === "string" && input.consentTs) || new Date().toISOString();
  if (thesisScan.softHits.length > 0 && !hasConsent) {
    return json({
      error: {
        code: "consent_needed",
        message: "Please confirm there are no patient names left in your thesis before continuing.",
        requestId,
      },
      pages: thesisScan.softPages,
      maskedCount: thesisScan.maskedCount,
      findings: thesisScan.softHits.slice(0, 50),
      categories: thesisScan.softCategories,
    }, 409, { "x-request-id": requestId });
  }
  if (hasConsent) {
    await audit(db, projectId, uid, "thesis_phi_consent", "thesis", {
      purpose: "thesis_to_paper",
      pages: thesisScan.softPages,
      maskedCount: thesisScan.maskedCount,
      maskedCategories: thesisScan.maskedCategories,
      consentTs,
    });
  }
  const maskedFull = thesisScan.maskedText;
  const maskedPages = thesisScan.maskedPages.length ? thesisScan.maskedPages : input.pages;
  let journalLimit = null;
  if (typeof input.journalId === "string" && input.journalId) {
    const journal = await db.prepare("SELECT word_limit_main FROM research_journals WHERE id=?").bind(input.journalId).first();
    if (journal && Number.isInteger(journal.word_limit_main) && journal.word_limit_main > 0) journalLimit = journal.word_limit_main;
  }
  const requested = input.wordLimit != null ? input.wordLimit : (journalLimit || 3000);
  if (!Number.isInteger(requested) || requested < 1 || requested > 20000)
    return err(400, "invalid_body", "wordLimit must be an integer from 1 to 20000", requestId);
  const wordLimit = requested;
  let sections = THESIS_SECTIONS;
  if (input.section !== undefined && input.section !== null && input.section !== "") {
    const id = String(input.section).toLowerCase();
    const found = THESIS_SECTIONS.find((s) => s.id === id);
    if (!found) return err(400, "invalid_body", "section must be abstract, introduction, methods, results, discussion or conclusion", requestId);
    sections = [found];
  }
  const suggestion = suggestDesign(maskedFull, maskedPages);
  const paperType = asText(input.paperType, 80) || suggestion.paperType;
  const checklist = asText(input.checklist, 40) || suggestion.checklist;
  const budgets = budgetsFor(sections, wordLimit);
  const system = "You turn thesis text into one section of a journal article (IMRaD + Conclusion: Abstract, Introduction, Methods, Results, Discussion, Conclusion). " +
    "Return ONLY JSON {\"text\":\"...\"}. Copy numbers exactly from the thesis. Do not invent or recompute a number. " +
    "Keep the author's wording where you can. Stay within the word budget. No em-dash characters.";
  let model = "";
  let costInr = 0;
  let costMt = 0;
  const drafted = [];
  const modelRefs = [];
  for (const section of sections) {
    const budget = budgets.get(section.id) || wordLimit;
    const chunks = thesisChapterExcerpt(maskedPages, maskedFull, section.id, 17500);
    let sourceForSection = chunks[0];
    if (chunks.length > 1) {
      const notes = [];
      for (let ci = 0; ci < chunks.length; ci++) {
        const sumPrompt = "Condense part " + (ci + 1) + " of " + chunks.length + " for the " + section.heading +
          " section. Keep exact numbers, outcomes, tables and sample sizes verbatim. Return ONLY JSON {\"text\":\"...\"}.\n\n" + chunks[ci];
        const subOut = await oneCall(ctx, projectId, "thesis_to_paper", system, sumPrompt, { thesisCleared: true });
        if (subOut.error) return subOut.error;
        model = subOut.model || model;
        costInr += subOut.costInr || 0;
        costMt += subOut.costMt != null ? subOut.costMt : inrToMt(subOut.costInr || 0);
        const noteTxt = sectionText(subOut.text);
        if (noteTxt) notes.push(noteTxt);
      }
      if (notes.length) sourceForSection = notes.join("\n\n").slice(0, 17500);
    }
    const sectionHint = section.id === "abstract"
      ? "\nFormat: Structured abstract using headings Background:, Methods:, Results:, Conclusion:."
      : (section.id === "conclusion"
        ? "\nFormat: Write a concise Conclusion (2-4 sentences) capturing the main clinical takeaway."
        : (section.id === "introduction" ? "\nFormat: Condense thesis introduction and literature review cleanly into background and study rationale." : ""));
    const prompt = "Section: " + section.heading + "\nWord budget: " + budget +
      "\nPaper type: " + paperType + "\nChecklist: " + checklist + sectionHint + "\n\nThesis text:\n" + sourceForSection;
    const out = await oneCall(ctx, projectId, "thesis_to_paper", system, prompt, { thesisCleared: true });
    if (out.error) return out.error;
    model = out.model || model;
    costInr += out.costInr || 0;
    costMt += out.costMt != null ? out.costMt : inrToMt(out.costInr || 0);
    const parsed = extractJson(out.text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray(parsed.references))
      modelRefs.push(...parsed.references);
    const scrubbed = scrubNumbers(sectionText(out.text), maskedFull);
    const trimmed = trimWords(scrubbed.text, budget);
    const trimmedFlag = wordCount(scrubbed.text) > budget;
    const still = scrubbed.numbers.filter((n) => trimmed.indexOf(n) >= 0);
    drafted.push({
      id: section.id,
      heading: section.heading,
      text: trimmed,
      flags: scrubbed.flags,
      trimmedToWordLimit: trimmedFlag,
      numbers: still.map((value) => ({ value, locator: locatorFor(value, maskedPages, maskedFull) })),
    });
  }
  let total = drafted.reduce((n, s) => n + wordCount(s.text), 0);
  let trimmedToWordLimit = drafted.some((s) => s.trimmedToWordLimit);
  while (total > wordLimit && drafted.length) {
    let target = drafted.find((s) => s.id === "discussion" && wordCount(s.text) > 1);
    if (!target) {
      for (let di = drafted.length - 1; di >= 0; di--) {
        if (wordCount(drafted[di].text) > 0) { target = drafted[di]; break; }
      }
    }
    if (!target) break;
    const over = total - wordLimit;
    const curW = wordCount(target.text);
    const keep = target.id === "discussion" ? Math.max(0, curW - over) : Math.max(0, curW - over);
    target.text = trimWords(target.text, keep);
    target.numbers = target.numbers.filter((n) => target.text.indexOf(n.value) >= 0);
    target.trimmedToWordLimit = true;
    trimmedToWordLimit = true;
    total = drafted.reduce((n, s) => n + wordCount(s.text), 0);
  }
  const draft = {
    paperType,
    checklist,
    suggestion,
    wordLimit,
    wordCount: total,
    trimmedToWordLimit,
    sections: drafted.map((s) => ({
      id: s.id, heading: s.heading, text: s.text, flags: s.flags, numbers: s.numbers,
    })),
    suggestedTables: suggestedTables(maskedFull),
    references: thesisReferences(maskedFull, modelRefs),
  };
  const stored = await storeDraft(ctx, projectId, "thesis_to_paper", draft, model, roundInr(costInr));
  return respond(ctx, stored, model, costInr, costMt);
}

function studySnippets(bits, input) {
  const extra = new Map();
  const list = Array.isArray(input.studies) ? input.studies : [];
  for (const s of list) {
    if (s && s.studyId) extra.set(s.studyId, asText(s.abstract || s.snippet || "", 1500));
  }
  return bits.studies.map((s) => ({
    studyId: s.id,
    label: s.label || "",
    snippet: (extra.get(s.id) || s.quote || "").slice(0, 1500),
  }));
}
function spellingOf(journalId) {
  const id = String(journalId || "").trim().toLowerCase();
  return AMERICAN_JOURNALS.has(id) ? "American" : "British";
}
function tokenBag(text) {
  const bag = new Map();
  const re = /\{\{run:[^}]*\}\}/g;
  let m;
  const src = String(text || "");
  while ((m = re.exec(src))) bag.set(m[0], (bag.get(m[0]) || 0) + 1);
  return bag;
}
function sameBag(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, n] of a) if (b.get(k) !== n) return false;
  return true;
}
function maskRunTokens(text) {
  return String(text || "").replace(/\{\{run:[^}]*\}\}/g, " ");
}
function numberBag(text) {
  const bag = new Map();
  const re = /(?<![A-Za-z0-9.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g;
  let m;
  const src = maskRunTokens(text);
  while ((m = re.exec(src))) bag.set(m[0], (bag.get(m[0]) || 0) + 1);
  return bag;
}
function citeIds(text) {
  const src = maskRunTokens(text);
  const ids = new Set();
  let m;
  const keyRe = /\[@([A-Za-z0-9_:-]+)\]|\\cite\{([^}]+)\}/g;
  while ((m = keyRe.exec(src))) {
    const raw = m[1] || m[2] || "";
    for (const key of raw.split(",")) {
      const k = key.trim();
      if (k) ids.add("k:" + k);
    }
  }
  const numRe = /\[[0-9]+(?:\s*[,;]\s*[0-9]+|\s*-\s*[0-9]+)*\]/g;
  while ((m = numRe.exec(src))) {
    for (const part of m[0].slice(1, -1).split(/\s*[,;]\s*/)) {
      const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (range) {
        let a = Number(range[1]);
        let b = Number(range[2]);
        if (a > b) { const t = a; a = b; b = t; }
        const span = Math.min(b, a + 30);
        for (let n = a; n <= span; n++) ids.add("n:" + n);
        if (b > span) ids.add("n:" + b);
      } else if (/^\d+$/.test(part)) ids.add("n:" + Number(part));
    }
  }
  const ayRe = /\(([A-Z][A-Za-z'\-]{2,})(?:\s+et\s+al\.?)?(?:\s+and\s+[A-Z][A-Za-z'\-]{2,})?,?\s+((?:19|20)\d{2})\)/g;
  while ((m = ayRe.exec(src))) ids.add("y:" + m[1].toLowerCase() + "|" + m[2]);
  return ids;
}
function polishReason(raw, spelling) {
  const s = String(raw || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  const map = {
    grammar: "grammar",
    grammatical: "grammar",
    clarity: "clarity",
    clear: "clarity",
    concision: "concision",
    concise: "concision",
    brevity: "concision",
    "academic tone": "academic tone",
    academic: "academic tone",
    tone: "academic tone",
    "tense consistency": "tense consistency",
    "tense consistent": "tense consistency",
    tense: "tense consistency",
    "british spelling": "British spelling",
    british: "British spelling",
    "american spelling": "American spelling",
    american: "American spelling",
    spelling: spelling === "American" ? "American spelling" : "British spelling",
  };
  const reason = map[s] || "";
  if (reason === "British spelling" && spelling !== "British") return "";
  if (reason === "American spelling" && spelling !== "American") return "";
  return reason;
}
/* Rejects a polish that drops a token, adds a number or citation, or grows
 * past 1.2x. Returns { error } or { polished, changes }. */
function checkPolish(parsed, source, spelling) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return { error: "MaiK did not return a polish draft that could be checked." };
  if (typeof parsed.polished !== "string" || !parsed.polished.trim())
    return { error: "MaiK did not return polished text." };
  const polished = parsed.polished;
  if (!sameBag(tokenBag(source), tokenBag(polished)))
    return { error: "The polish dropped or changed a {{run:...}} token." };
  if (polished.length * 5 > source.length * 6)
    return { error: "The polish is longer than 1.2 times the section." };
  const srcNums = numberBag(source);
  for (const [k, n] of numberBag(polished)) {
    if ((srcNums.get(k) || 0) < n)
      return { error: "The polish added a number that was not in the section." };
  }
  const srcCites = citeIds(source);
  for (const id of citeIds(polished)) {
    if (!srcCites.has(id))
      return { error: "The polish added a citation that was not in the section." };
  }
  if (!Array.isArray(parsed.changes))
    return { error: "MaiK did not return a list of wording changes." };
  if (parsed.changes.length > POLISH_CHANGES_MAX)
    return { error: "Too many changes in one polish." };
  if (!parsed.changes.length && polished !== source)
    return { error: "The polish changed the text without listing the changes." };
  if (parsed.changes.length && polished === source)
    return { error: "The polish listed changes but the text is unchanged." };
  const changes = [];
  for (const c of parsed.changes) {
    if (!c || typeof c !== "object" || Array.isArray(c))
      return { error: "A wording change is missing before, after or reason." };
    if (typeof c.before !== "string" || typeof c.after !== "string")
      return { error: "A wording change is missing before, after or reason." };
    if (c.before === c.after)
      return { error: "A wording change has the same before and after text." };
    if (c.before && source.indexOf(c.before) < 0)
      return { error: "A change does not match the section text." };
    if (c.after && polished.indexOf(c.after) < 0)
      return { error: "A change does not match the polished text." };
    const reason = polishReason(c.reason, spelling);
    if (!reason) return { error: "A change reason is not allowed for this journal." };
    changes.push({ before: c.before, after: c.after, reason });
  }
  return { polished, changes };
}
async function polishTask(ctx, projectId, input, extraOpts) {
  const { db, requestId, api } = ctx;
  const { err } = api;
  const sectionId = asText(input.sectionId, 80);
  const journalId = asText(input.journalId, 80);
  let text = typeof input.text === "string" ? input.text : "";
  if (!text.trim()) {
    if (!sectionId) return err(400, "invalid_body", "Section text is required.", requestId);
    const version = await db.prepare("SELECT id FROM research_manuscript_versions WHERE project_id=? ORDER BY version DESC LIMIT 1")
      .bind(projectId).first();
    if (!version) return err(404, "manuscript_not_found", "Manuscript not found", requestId);
    const section = await db.prepare("SELECT text FROM research_manuscript_sections WHERE version_id=? AND section_id=?")
      .bind(version.id, sectionId).first();
    if (!section) return err(404, "section_not_found", "Section not found", requestId);
    text = String(section.text || "");
  }
  if (!text.trim()) return err(400, "invalid_body", "Section text is required.", requestId);
  if (text.length > POLISH_TEXT_MAX)
    return err(400, "invalid_body", "Section text must be 5000 characters or fewer.", requestId);
  const spelling = spellingOf(journalId);
  const spellingReason = spelling === "American" ? "American spelling" : "British spelling";
  const system = "You polish the wording of one manuscript section. Return ONLY JSON " +
    "{\"polished\":\"...\",\"changes\":[{\"before\":\"...\",\"after\":\"...\",\"reason\":\"...\"}]}. " +
    "Keep every {{run:...}} token unchanged and in the same count. " +
    "Do not add a number, a citation, or a new claim. Do not change the meaning. " +
    "polished must be at most 1.2 times the length of the section. " +
    "before is an exact phrase from the section. after is an exact phrase from polished. " +
    "reason is exactly one of: grammar, clarity, concision, academic tone, tense consistency, British spelling, American spelling. " +
    "For a spelling change use " + spellingReason + " only.";
  /* The header must not sit against the section. "British" then "Journal"
   * is a capitalised pair, and the PHI gate treats that as a name when the
   * word patient is within 40 characters. */
  const prompt = "Spelling to follow: " + spelling +
    "\nJournal id: " + (journalId || "(none)") +
    "\n\nThe section text is below. Polish only that section.\n\n" + text;
  const out = await oneCall(ctx, projectId, "polish", system, prompt, extraOpts);
  if (out.error) return out.error;
  const checked = checkPolish(extractJson(out.text), text, spelling);
  if (checked.error) return err(422, "invalid_draft", checked.error, requestId);
  const draft = {
    polished: checked.polished,
    changes: checked.changes,
    sectionId,
    journalId,
    spelling,
  };
  const stored = await storeDraft(ctx, projectId, "polish", draft, out.model, out.costInr || 0);
  return respond(ctx, stored, out.model, out.costInr || 0, out.costMt);
}

async function humanizeTask(ctx, projectId, input, extraOpts) {
  const { db, requestId, api } = ctx;
  const { err } = api;
  const sectionId = asText(input.sectionId, 80);
  const sectionHeading = asText(input.sectionHeading, 120);
  const journalId = asText(input.journalId, 80);
  const scope = asText(input.scope, 40) || "section";
  let text = typeof input.text === "string" ? input.text : "";
  if (!text.trim()) {
    if (!sectionId) return err(400, "invalid_body", "Section text is required.", requestId);
    const version = await db.prepare("SELECT id FROM research_manuscript_versions WHERE project_id=? ORDER BY version DESC LIMIT 1")
      .bind(projectId).first();
    if (!version) return err(404, "manuscript_not_found", "Manuscript not found", requestId);
    const section = await db.prepare("SELECT text FROM research_manuscript_sections WHERE version_id=? AND section_id=?")
      .bind(version.id, sectionId).first();
    if (!section) return err(404, "section_not_found", "Section not found", requestId);
    text = String(section.text || "");
  }
  if (!text.trim()) return err(400, "invalid_body", "Section text is required.", requestId);
  if (text.length > HUMANIZE_TEXT_MAX)
    return err(400, "invalid_body", "Text must be 8000 characters or fewer per humanizer pass.", requestId);

  const extraDrugs = Array.isArray(input.drugNames) ? input.drugNames.slice(0, 30).map((d) => asText(d, 80)).filter(Boolean) : [];
  try {
    const pRow = await db.prepare("SELECT content_json FROM research_protocols WHERE project_id=? ORDER BY version DESC LIMIT 1")
      .bind(projectId).first();
    if (pRow && pRow.content_json) {
      const pObj = JSON.parse(pRow.content_json);
      if (pObj && pObj.pico) {
        if (pObj.pico.intervention) extraDrugs.push(String(pObj.pico.intervention));
        if (pObj.pico.comparison) extraDrugs.push(String(pObj.pico.comparison));
      }
    }
  } catch (e) {}

  const spelling = spellingOf(journalId);
  const locked = HUMANIZER.lockParagraphs(text, { extraDrugs });
  const system = HUMANIZER.buildSystemPrompt(spelling);
  const prompt = HUMANIZER.buildUserPrompt(locked, { sectionId, sectionHeading, journalId });
  const out = await oneCall(ctx, projectId, "humanize", system, prompt, extraOpts);
  if (out.error) return out.error;
  const parsed = extractJson(out.text);
  const verified = HUMANIZER.restoreAndVerify(locked, parsed, { extraDrugs });
  if (!verified.ok) {
    return err(422, "invalid_draft", verified.error || "Humanizer output failed locked-value verification.", requestId);
  }
  if (verified.text.length > Math.ceil(text.length * 1.35) + 120) {
    return err(422, "invalid_draft", "The humanizer expanded the text past the allowed length.", requestId);
  }
  const paragraphs = locked.paragraphs.map((lp, idx) => {
    const after = verified.paragraphs[idx];
    const tells = (verified.tellsByParagraph && verified.tellsByParagraph[idx]) || [];
    return {
      index: idx,
      before: lp.original,
      after,
      changed: after !== lp.original,
      tellsRemoved: tells,
    };
  });
  const draft = {
    humanized: verified.text,
    paragraphs,
    sectionId,
    sectionHeading,
    scope,
    journalId,
    spelling,
    attribution: HUMANIZER.ATTRIBUTION,
  };
  const stored = await storeDraft(ctx, projectId, "humanize", draft, out.model, out.costInr || 0);
  return respond(ctx, stored, out.model, out.costInr || 0, out.costMt);
}

function tokenList(run) {
  if (!run) return [];
  let result = {};
  try { result = JSON.parse(run.result_json || "{}"); } catch (e) { result = {}; }
  return Object.keys(result).filter((k) => /^[A-Za-z0-9_]+$/.test(k)).map((k) => "{{run:" + run.id + "." + k + "}}");
}
function runParticipantInfo(run, studies) {
  if (!run) return { totalTrials: 0, reportedCount: 0, missingCount: 0, knownTotal: 0, allReported: false };
  let result = {};
  let manifest = {};
  try { result = JSON.parse(run.result_json || "{}"); } catch (e) { result = {}; }
  try { manifest = JSON.parse(run.manifest_json || "{}"); } catch (e) { manifest = {}; }
  const inputs = Array.isArray(manifest && manifest.inputs) ? manifest.inputs : [];
  if (!inputs.length) return { totalTrials: 0, reportedCount: 0, missingCount: 0, knownTotal: 0, allReported: false };
  const excluded = new Set((Array.isArray(result && result.excluded) ? result.excluded : [])
    .map((e) => String(e && typeof e === "object" ? e.id : e)));
  const studyById = new Map((Array.isArray(studies) ? studies : []).map((s) => [s.id, s]));
  const analysed = inputs.filter((inp) => inp && !excluded.has(String(inp.id)));
  let knownTotal = 0;
  let reportedCount = 0;
  let missingCount = 0;
  for (const inp of analysed) {
    let v = inp && inp.values && typeof inp.values === "object" ? inp.values : {};
    if (v.n1 == null || v.n2 == null) {
      const st = studyById.get(inp.id);
      if (st && st.inputs_json) {
        try {
          const stVals = JSON.parse(st.inputs_json || "{}");
          if (stVals && typeof stVals === "object") v = Object.assign({}, stVals, v);
        } catch (e) {}
      }
    }
    const n1 = v.n1 != null ? Number(v.n1) : (v.total1 != null ? Number(v.total1) : NaN);
    const n2 = v.n2 != null ? Number(v.n2) : (v.total2 != null ? Number(v.total2) : NaN);
    if (Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0) {
      knownTotal += Math.round(n1 + n2);
      reportedCount++;
    } else {
      missingCount++;
    }
  }
  const totalTrials = analysed.length;
  const allReported = totalTrials > 0 && missingCount === 0 && knownTotal > 0;
  return { totalTrials, reportedCount, missingCount, knownTotal, allReported };
}
function runTotalParticipants(run, studies) {
  const info = runParticipantInfo(run, studies);
  return info.allReported ? info.knownTotal : null;
}
function studyInputsSummary(study) {
  if (!study) return "";
  let inp = {};
  try { inp = JSON.parse(study.inputs_json || "{}"); } catch (e) { inp = {}; }
  if (!inp || typeof inp !== "object") return "";
  const m = String(study.measure || "RR").toUpperCase();
  const parts = [];
  if (inp.events1 != null && inp.n1 != null && inp.events2 != null && inp.n2 != null) {
    parts.push("counts " + inp.events1 + "/" + inp.n1 + " vs " + inp.events2 + "/" + inp.n2);
  } else if (inp.mean1 != null && inp.sd1 != null && inp.n1 != null && inp.mean2 != null && inp.sd2 != null && inp.n2 != null) {
    parts.push("means " + inp.mean1 + " (SD " + inp.sd1 + ", n=" + inp.n1 + ") vs " + inp.mean2 + " (SD " + inp.sd2 + ", n=" + inp.n2 + ")");
  }
  if (inp.effect != null && Number.isFinite(Number(inp.effect))) {
    let eff = m + " " + inp.effect;
    if (inp.ciLower != null && inp.ciUpper != null) eff += " (95% CI " + inp.ciLower + " to " + inp.ciUpper + ")";
    parts.push(eff);
  }
  return parts.join("; ");
}
function studyInputNumbersText(study) {
  if (!study || !study.inputs_json) return "";
  let inp = {};
  try { inp = JSON.parse(study.inputs_json || "{}"); } catch (e) { inp = {}; }
  return Object.values(inp).filter((v) => typeof v === "number" && Number.isFinite(v)).join(" ");
}
function manuscriptTokenList(run, studies) {
  if (!run) return [];
  let result = {};
  try { result = JSON.parse(run.result_json || "{}"); } catch (e) { result = {}; }
  const out = [];
  const seen = new Set();
  const add = (field) => {
    const tok = "{{run:" + run.id + "." + field + "}}";
    if (!seen.has(tok)) { seen.add(tok); out.push(tok); }
  };
  for (const k of Object.keys(result)) {
    if (/^[A-Za-z0-9_]+$/.test(k) && typeof result[k] !== "object") add(k);
  }
  if (result.pooled && typeof result.pooled === "object") {
    for (const k of ["estimate", "effect", "ciLower", "ciUpper", "p"]) {
      if (result.pooled[k] != null || (k === "estimate" && result.pooled.effect != null)) add(k);
    }
  }
  if (result.heterogeneity && typeof result.heterogeneity === "object") {
    for (const k of ["i2", "tau2", "q", "df"]) {
      if (result.heterogeneity[k] != null) add(k);
    }
  }
  if (Array.isArray(result.weights)) add("k");
  if (runTotalParticipants(run, studies) != null) add("n");
  return out;
}

function monthYearLabel(dateStr, ts) {
  const s = String(dateStr || "").trim();
  const m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
  if (m) {
    const mi = parseInt(m[2], 10);
    return (mi >= 1 && mi <= 12 ? MONTH_NAMES[mi - 1] + " " : "") + m[1];
  }
  const n = Number(ts);
  if (Number.isFinite(n) && n > 0) {
    const d = new Date(n);
    if (!Number.isNaN(d.getTime())) {
      return MONTH_NAMES[d.getUTCMonth()] + " " + d.getUTCFullYear();
    }
  }
  return "";
}

function buildPrismaFlowSummary(bits) {
  const p = bits && bits.prisma;
  const hasPrisma = !!(p && (p.recordsIdentified > 0 || p.recordsScreened > 0 || p.studiesIncluded > 0 || (Array.isArray(p.excludedByReason) && p.excludedByReason.length > 0)));
  const lines = [];
  const nums = [];
  const revN = Number(bits && bits.reviewerCount) || 0;
  const revMode = revN >= 2
    ? ("independent screening by " + revN + " reviewers with conflict resolution")
    : "single-reviewer screening";
  if (hasPrisma) {
    lines.push(
      "PRISMA 2020 selection flow (" + revMode + "): " +
      p.recordsIdentified + " records identified (databases: " + p.recordsFromDatabases +
      (p.recordsFromOtherSources ? ", other sources: " + p.recordsFromOtherSources : "") + "), " +
      p.recordsDuplicatesRemoved + " duplicates removed, " +
      p.recordsScreened + " records screened, " +
      p.recordsExcluded + " excluded at title/abstract, " +
      p.reportsSought + " full-text reports sought (" + p.reportsNotRetrieved + " not retrieved), " +
      p.reportsAssessed + " assessed for eligibility, " +
      p.reportsExcluded + " excluded after full-text review, and " +
      p.studiesIncluded + " studies included in the review."
    );
    if (Array.isArray(p.excludedByReason) && p.excludedByReason.length) {
      lines.push("Full-text exclusion reasons: " + p.excludedByReason.map((r) => r.reasonCode + " (" + r.count + ")").join(", ") + ".");
      for (const r of p.excludedByReason) nums.push(String(r.count));
    }
    for (const k of [
      "recordsIdentified", "recordsFromDatabases", "recordsFromOtherSources",
      "recordsDuplicatesRemoved", "recordsScreened", "recordsExcluded",
      "reportsSought", "reportsNotRetrieved", "reportsAssessed",
      "reportsExcluded", "studiesIncluded",
    ]) {
      if (typeof p[k] === "number" && Number.isFinite(p[k])) nums.push(String(p[k]));
    }
  } else if (revN > 0) {
    lines.push("Screening process: " + revMode + ".");
  }
  return { summaryText: lines.join(" "), allowedNums: nums };
}

function buildRobDetailedSummary(bits, refsContext) {
  const seen = new Set();
  const perStudy = [];
  const counts = { low: 0, some_concerns: 0, high: 0 };
  const domainNames = {
    d1: "D1 randomisation",
    d2: "D2 deviations from intended interventions",
    d3: "D3 missing outcome data",
    d4: "D4 outcome measurement",
    d5: "D5 selection of reported result",
  };
  for (const r of (bits.rob || [])) {
    if (!r || !r.overall) continue;
    const dedupKey = String(r.study_id || r.label || "") + "|" + String(r.tool || "");
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    if (counts[r.overall] != null) counts[r.overall]++;
    const refKey = refsContext && refsContext.studyKeyById ? refsContext.studyKeyById.get(r.study_id) : "";
    let domText = "";
    try {
      const doms = JSON.parse(r.domains_json || "[]");
      if (Array.isArray(doms) && doms.length) {
        const parts = doms.filter((d) => d && d.key && d.judgement).map((d) => (domainNames[d.key] || d.key) + ": " + d.judgement);
        if (parts.length) domText = " [" + parts.join(", ") + "]";
      }
    } catch (e) {}
    perStudy.push((r.label || "Study") + ": " + r.overall + (r.tool ? " (" + r.tool + ")" : "") + (refKey ? " [@" + refKey + "]" : "") + domText);
  }
  const total = counts.low + counts.some_concerns + counts.high;
  const nums = total > 0 ? [String(total), String(counts.low), String(counts.some_concerns), String(counts.high)] : [];
  const overview = total > 0
    ? ("Overall RoB counts across " + total + " assessed studies: " + counts.low + " low risk, " + counts.some_concerns + " some concerns, " + counts.high + " high risk. ")
    : "";
  return {
    summaryText: perStudy.length ? (overview + perStudy.join("; ")) : "",
    allowedNums: nums,
  };
}

function buildGradeDetailedSummary(bits, input) {
  const domainLabels = {
    riskOfBias: "risk of bias",
    inconsistency: "inconsistency",
    indirectness: "indirectness",
    imprecision: "imprecision",
    publicationBias: "publication bias",
  };
  const nums = [];
  const collectDomainReasons = (doms) => {
    const reasons = [];
    if (!doms || typeof doms !== "object") return reasons;
    for (const dk of Object.keys(domainLabels)) {
      const d = doms[dk];
      const rating = d && typeof d === "object" ? (d.rating || d.level || d.downgrade) : d;
      const norm = String(rating == null ? "" : rating).trim().toLowerCase();
      if (norm && norm !== "no" && norm !== "none" && norm !== "not_serious" && norm !== "0" && norm !== "false") {
        reasons.push(domainLabels[dk] + " (" + norm.replace(/_/g, " ") + (d && d.reason ? ": " + String(d.reason).slice(0, 120) : "") + ")");
      }
    }
    return reasons;
  };
  const dbGradeItems = (bits.grade || []).map((g) => {
    let resObj = {};
    let inpObj = {};
    try { resObj = JSON.parse(g.result_json || "{}"); } catch (e) {}
    try { inpObj = JSON.parse(g.input_json || "{}"); } catch (e) {}
    const cert = resObj.certainty || "";
    if (!g.outcome || !cert) return null;
    let reasons = collectDomainReasons(inpObj.domains || resObj.domains || inpObj || {});
    if (!reasons.length && Array.isArray(resObj.downgrades)) {
      reasons = resObj.downgrades
        .filter((dw) => dw && (dw.label || dw.domain))
        .map((dw) => {
          const lbl = String(dw.label || dw.domain).toLowerCase();
          const sev = Number(dw.levels) >= 2 ? "very serious" : "serious";
          return lbl + " (" + sev + (dw.reason ? ": " + String(dw.reason).slice(0, 120) : "") + ")";
        });
    }
    if (typeof g.baseline_risk === "number" && Number.isFinite(g.baseline_risk)) nums.push(String(g.baseline_risk));
    return {
      outcome: g.outcome,
      certainty: cert,
      reasons,
      baselineRisk: g.baseline_risk,
    };
  }).filter(Boolean);
  const inputGradeItems = Array.isArray(input.grade)
    ? input.grade.map((g) => {
        if (!g || !g.outcome || !g.certainty) return null;
        const br = g.baselineRisk != null && Number.isFinite(Number(g.baselineRisk)) ? Number(g.baselineRisk) : null;
        if (br != null) nums.push(String(br));
        return {
          outcome: asText(g.outcome, 200),
          certainty: asText(g.certainty, 40),
          reasons: collectDomainReasons(g.domains),
          baselineRisk: br,
        };
      }).filter(Boolean)
    : [];
  const items = dbGradeItems.length ? dbGradeItems : inputGradeItems;
  const text = items.map((g) => {
    let s = g.outcome + ": " + g.certainty + " certainty";
    if (g.reasons && g.reasons.length) s += " (downgraded for " + g.reasons.join("; ") + ")";
    return s;
  }).join("; ");
  return { summaryText: text, allowedNums: nums };
}

function buildSensitivityAndBiasContext(bits, refsContext) {
  if (!bits || !bits.run || !ENGINE || typeof ENGINE.run !== "function") {
    return { summaryText: "", allowedNums: [] };
  }
  const run = bits.run;
  let resultObj = {};
  let manifestObj = {};
  try { resultObj = JSON.parse(run.result_json || "{}"); } catch (e) {}
  try { manifestObj = JSON.parse(run.manifest_json || "{}"); } catch (e) {}
  const excluded = new Set((Array.isArray(resultObj.excluded) ? resultObj.excluded : []).map((e) => String(e && typeof e === "object" ? e.id : e)));
  const studyById = new Map((bits.studies || []).map((s) => [s.id, s]));
  const manifestInputs = Array.isArray(manifestObj.inputs) ? manifestObj.inputs : [];
  const engineStudies = [];
  for (const inp of manifestInputs) {
    if (!inp || excluded.has(String(inp.id))) continue;
    const st = studyById.get(inp.id);
    let vals = (inp.values && typeof inp.values === "object") ? inp.values : null;
    if (!vals && st && st.inputs_json) {
      try { vals = JSON.parse(st.inputs_json || "{}"); } catch (e) { vals = null; }
    }
    if (vals && typeof vals === "object") {
      engineStudies.push(Object.assign({ id: inp.id, label: (st && st.label) || inp.id, verified: true }, vals));
    }
  }
  const k = engineStudies.length;
  if (k < 2) return { summaryText: "", allowedNums: [] };

  const measure = String(run.measure || "RR").toUpperCase();
  const isRatio = ["OR", "RR", "HR", "ROM", "IRR", "RRR"].indexOf(measure) >= 0;
  const scale = (v) => (isRatio ? Math.exp(v) : v);
  const fmt = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "");
  const nums = [];
  const pushNum = (v) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return;
    nums.push(v.toFixed(1), v.toFixed(2), v.toFixed(3));
  };
  const lines = [];
  try {
    const fx = ENGINE.run({ measure, model: "fixed", test: "wald", level: run.level || 0.95, studies: engineStudies });
    if (fx && fx.pooled) {
      const est = scale(fx.pooled.effect);
      const lo = scale(fx.pooled.ciLower);
      const hi = scale(fx.pooled.ciUpper);
      const i2 = fx.heterogeneity ? fx.heterogeneity.i2 : null;
      pushNum(est); pushNum(lo); pushNum(hi); pushNum(fx.pooled.p);
      if (i2 != null) pushNum(i2);
      lines.push("Fixed-effect sensitivity analysis: " + measure + " " + fmt(est, 3) + " (95% CI " + fmt(lo, 3) + " to " + fmt(hi, 3) + (i2 != null ? ", I^2 = " + fmt(i2, 1) + "%" : "") + ").");
    }
  } catch (e) {}

  if (k >= 3 && typeof ENGINE.leaveOneOut === "function") {
    try {
      const loo = ENGINE.leaveOneOut({ measure, model: run.model || "random_reml", test: run.test || "knha", level: run.level || 0.95, studies: engineStudies });
      let minEst = Infinity, maxEst = -Infinity, crosses = 0;
      const details = [];
      for (const row of loo) {
        const est = scale(row.effect);
        const lo = scale(row.ciLower);
        const hi = scale(row.ciUpper);
        pushNum(est); pushNum(lo); pushNum(hi); pushNum(row.i2);
        if (est < minEst) minEst = est;
        if (est > maxEst) maxEst = est;
        const nullVal = isRatio ? 1 : 0;
        if (lo <= nullVal && hi >= nullVal) crosses++;
        const rk = refsContext && refsContext.studyKeyById ? refsContext.studyKeyById.get(row.id) : "";
        const lbl = (studyById.get(row.id) && studyById.get(row.id).label) || row.id;
        details.push("omitting " + lbl + (rk ? " [@" + rk + "]" : "") + ": " + measure + " " + fmt(est, 3) + " (95% CI " + fmt(lo, 3) + " to " + fmt(hi, 3) + ", I^2 " + fmt(row.i2, 1) + "%)");
      }
      nums.push(String(loo.length), String(crosses));
      lines.push("Leave-one-out sensitivity (" + loo.length + " refits, " + crosses + " of " + loo.length + " cross no effect; pooled " + measure + " ranged from " + fmt(minEst, 3) + " to " + fmt(maxEst, 3) + "): " + details.join("; ") + ".");
    } catch (e) {}
  }

  if (k >= 10 && typeof ENGINE.egger === "function") {
    try {
      const eg = ENGINE.egger({ measure, model: run.model || "random_reml", test: run.test || "knha", level: run.level || 0.95, studies: engineStudies });
      if (eg) {
        pushNum(eg.est); pushNum(eg.t); pushNum(eg.p);
        if (eg.df != null) nums.push(String(eg.df));
        lines.push("Reporting bias (Egger regression test): intercept " + fmt(eg.est, 3) + " (t = " + fmt(eg.t, 2) + ", df = " + eg.df + ", p = " + fmt(eg.p, 3) + ").");
      }
    } catch (e) {}
  } else {
    lines.push("Reporting bias: funnel plot asymmetry and Egger regression test were not conducted because fewer than 10 studies (k = " + k + ") were available for quantitative pooling.");
  }

  return { summaryText: lines.join("\n"), allowedNums: nums };
}

function buildMetaAppendixText(bits, refsContext) {
  const sections = [];
  const searches = Array.isArray(bits.searches) ? bits.searches : [];
  const DB_LABELS = {
    pubmed: "PubMed",
    europe_pmc: "Europe PMC",
    crossref: "Crossref",
    semantic_scholar: "Semantic Scholar",
    openalex: "OpenAlex",
    cochrane: "Cochrane Library",
    clinicaltrials: "ClinicalTrials.gov",
  };
  if (searches.length) {
    const sLines = ["Appendix A. Full Database Search Strategies"];
    for (const s of searches) {
      const rawDb = String(s.database || "").trim();
      const dbName = DB_LABELS[rawDb.toLowerCase()] || rawDb || "Database";
      const when = monthYearLabel(s.date_to, s.created_ts);
      const count = s.result_count != null ? (s.result_count + " records") : "";
      const meta = [when ? ("searched " + when) : "", count].filter(Boolean).join(", ");
      const query = String(s.query || "").trim() || "(search string not recorded)";
      sLines.push(dbName + (meta ? " (" + meta + ")" : "") + ": " + query);
    }
    sections.push(sLines.join("\n"));
  }
  const robByStudy = new Map();
  for (const r of (bits.rob || [])) {
    if (r && r.study_id && r.overall && !robByStudy.has(r.study_id)) {
      robByStudy.set(r.study_id, r.overall + (r.tool ? " (" + r.tool + ")" : ""));
    }
  }
  const charLines = ["Appendix B. Characteristics of Included Studies"];
  const seenKeys = new Set();
  for (const s of (bits.studies || [])) {
    const key = refsContext && refsContext.studyKeyById ? (refsContext.studyKeyById.get(s.id) || s.id) : s.id;
    seenKeys.add(key);
    const refObj = refsContext && refsContext.byKey ? refsContext.byKey.get(key) : null;
    const cite = refObj ? refObj.citation : (s.label || s.id);
    const extracted = studyInputsSummary(s);
    const rob = robByStudy.get(s.id) || "";
    const parts = ["[@" + key + "] " + cite];
    if (extracted) parts.push("Extracted data: " + extracted);
    if (rob) parts.push("Risk of bias: " + rob);
    charLines.push(parts.join(" | "));
  }
  for (const r of (bits.includedRecords || [])) {
    const key = refsContext && refsContext.recKeyById ? refsContext.recKeyById.get(r.record_id) : "";
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const refObj = refsContext && refsContext.byKey ? refsContext.byKey.get(key) : null;
    if (refObj) charLines.push("[@" + key + "] " + refObj.citation + " | Included in qualitative synthesis");
  }
  if (charLines.length > 1) sections.push(charLines.join("\n"));
  return sections.join("\n\n");
}

function masterChartPctStrings(savedResults) {
  const txt = String(savedResults || "");
  if (!txt) return "";
  const out = [];
  const re = /\bn\s*=\s*(\d+)\s*,\s*events\s*=\s*(\d+)/gi;
  let m;
  while ((m = re.exec(txt)) !== null) {
    const n = Number(m[1]), ev = Number(m[2]);
    if (n > 0 && ev >= 0 && ev <= n) {
      const pct = (ev / n) * 100;
      out.push(pct.toFixed(1) + "%", pct.toFixed(2) + "%", String(Math.round(pct)) + "%");
    }
  }
  return out.join(" ");
}

function buildFallbackDeclarations(isMeta, isTrial, datasetSourceLine, iecJson) {
  const ethicsLine = isMeta
    ? "Ethics approval and consent to participate: Not applicable, as this systematic review and meta-analysis synthesised aggregate data from previously published studies."
    : (isTrial
      ? ("Ethics approval and consent to participate: " + (iecJson ? ("Ethics committee details (" + iecJson + "). [Author: confirm IEC approval number and participant consent statement]") : "[Author: insert institutional ethics committee approval number and participant informed consent statement]"))
      : (datasetSourceLine
        ? ("Ethics approval and consent to participate: This observational analysis used a public de-identified clinical dataset (" + datasetSourceLine + "). [Author: confirm institutional ethics exemption or approval reference if required]")
        : ("Ethics approval and consent to participate: " + (iecJson ? ("Institutional ethics committee details (" + iecJson + ") and written informed consent from participants.") : "[Author: insert institutional ethics committee approval number and participant informed consent statement]"))));
  const dataLine = isMeta
    ? "Availability of data and materials: All extracted study data, search strategies, and analytic code inputs are included in the manuscript and appendix."
    : ("Availability of data and materials: " + (datasetSourceLine ? ("Analysed dataset source: " + datasetSourceLine + ".") : "De-identified participant data supporting the conclusions of this article are available from the corresponding author on reasonable request."));
  return [
    ethicsLine,
    "Funding: [Author: state funding sources or 'This study received no external funding.']",
    "Competing interests: [Author: declare competing interests or 'The authors declare that they have no competing interests.']",
    dataLine,
    "Authors and affiliations: [Author: insert full author names, degrees, and institutional affiliations.]",
    "Authors' contributions: [Author: insert CRediT author contributions after listing author names and affiliations.]",
  ].join("\n");
}

function formatMasterchartContext(mc) {
  if (!mc || typeof mc !== "object") return "";
  const lines = [];
  if (mc.rowCount) {
    var exTxt = (mc.excludedIdColumns > 0) ? (" (" + mc.excludedIdColumns + " identifier column(s) excluded from analysis)") : "";
    lines.push("Cohort sample size: n = " + mc.rowCount + " participants across " + (mc.columnCount || (Array.isArray(mc.variables) ? mc.variables.length : 0)) + " recorded variables" + exTxt + ".");
  }
  if (mc.followUpRange && typeof mc.followUpRange === "object") {
    const fu = mc.followUpRange;
    const unit = fu.unit ? (" " + fu.unit) : "";
    lines.push("Follow-up duration (" + (fu.label || "follow-up") + "): range " + fu.min + " to " + fu.max + unit + (fu.median != null ? (", median " + fu.median + unit) : "") + ".");
  }
  if (Array.isArray(mc.variables) && mc.variables.length) {
    const varLines = [];
    let totalMissing = 0;
    for (const v of mc.variables.slice(0, 30)) {
      if (!v || !v.name) continue;
      const lbl = (v.label || v.name) + (v.unit ? " (" + v.unit + ")" : "");
      const miss = Number(v.missing) || 0;
      totalMissing += miss;
      let valStr = "";
      if (v.valueLabels && typeof v.valueLabels === "object") {
        const ks = Object.keys(v.valueLabels);
        if (ks.length) valStr = ", coded as " + ks.map((k) => k + "=" + v.valueLabels[k]).join(", ");
      }
      varLines.push(lbl + " [" + (v.type || "unknown") + ", " + miss + " missing" + valStr + "]");
    }
    lines.push("Variables (with definitions, units, and missingness; total missing cells = " + totalMissing + "): " + varLines.join("; ") + ".");
  }
  if (mc.software) lines.push("Statistical software: " + asText(mc.software, 200) + ".");
  return lines.join("\n");
}

function extractExpandSections(parsed) {
  let root = parsed;
  if (Array.isArray(root)) root = root.length ? root[0] : null;
  if (root && typeof root === "object" && !Array.isArray(root) && !root.sections) {
    const inner = root.manuscript || root.draft || root.data;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) root = inner;
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) return [];
  const EXPAND_IDS = ["introduction", "methods", "results", "discussion"];
  const out = [];
  if (Array.isArray(root.sections)) {
    for (const es of root.sections) {
      if (!es || !es.id || typeof es.text !== "string") continue;
      const eid = String(es.id).trim().toLowerCase();
      if (EXPAND_IDS.indexOf(eid) >= 0 && es.text.trim()) out.push({ id: eid, text: es.text });
    }
  } else if (root.sections && typeof root.sections === "object") {
    for (const eid of EXPAND_IDS) {
      if (typeof root.sections[eid] === "string" && root.sections[eid].trim()) {
        out.push({ id: eid, text: root.sections[eid] });
      }
    }
  }
  for (const eid of EXPAND_IDS) {
    if (!out.some((x) => x.id === eid) && typeof root[eid] === "string" && root[eid].trim()) {
      out.push({ id: eid, text: root[eid] });
    }
  }
  return out;
}

function unwrapDraftRoot(parsed) {
  let root = parsed;
  if (Array.isArray(root)) root = root.length ? root[0] : null;
  if (root && typeof root === "object" && !Array.isArray(root) && !Array.isArray(root.sections)) {
    const inner = root.manuscript || root.draft || root.data;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) root = inner;
  }
  return (root && typeof root === "object" && !Array.isArray(root)) ? root : null;
}

function extractDraftSectionMap(parsed) {
  const root = unwrapDraftRoot(parsed);
  if (!root) return null;
  const byId = new Map();
  if (Array.isArray(root.sections)) {
    for (const s of root.sections) {
      if (!s || typeof s !== "object") continue;
      const id = String(s.id || s.sectionId || "").trim().toLowerCase();
      if (id && typeof s.text === "string" && s.text.trim()) byId.set(id, s.text);
    }
  } else if (root.sections && typeof root.sections === "object") {
    for (const [k, v] of Object.entries(root.sections)) {
      if (typeof v === "string" && v.trim()) byId.set(String(k).trim().toLowerCase(), v);
    }
  }
  for (const id of ["abstract", "introduction", "methods", "results", "discussion", "conclusion", "declarations"]) {
    if (!byId.has(id) && typeof root[id] === "string" && root[id].trim()) {
      byId.set(id, root[id]);
    }
  }
  return byId.size ? byId : null;
}

async function resolveAiDraftOption(db, input) {
  const src = (input && typeof input === "object") ? input : {};
  const raw = (src.draftOption && typeof src.draftOption === "object") ? src.draftOption : {};
  const lengthMode = raw.lengthMode || raw.mode || raw.draftMode || src.lengthMode || src.draftMode || "";
  const journalId = asText(raw.journalId || src.journalId, 80);
  const articleType = asText(raw.articleType || src.articleType, 80);
  const sectionId = asText(raw.sectionId || src.sectionId, 60);
  let jSpec = (raw.journalSpec && typeof raw.journalSpec === "object") ? raw.journalSpec : null;
  if (!jSpec && journalId) {
    jSpec = await loadJournalDraftSpec(db, journalId);
  }
  return DRAFT_OPTIONS.normalizeDraftOption({
    lengthMode: lengthMode || (journalId ? "journal" : "balanced"),
    journalId,
    articleType,
    sectionId,
    journalSpec: jSpec,
  });
}

const REAL_PAPER_BRAND_HYGIENE_RULE =
  "Publication authenticity rules: state 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).' ONCE inside Methods -> Statistical analysis (never repeat internal version codenames like 'rod2'). " +
  "Do NOT mention 'ResearchMD', 'StewardMD', 'MaiK', 'supplied dataset', 'supplied study inputs', 'supplied materials', 'saved analysis', or 'master chart' anywhere in the Title, Abstract, Introduction, Results, Discussion, or Declarations. " +
  "Use standard peer-reviewed journal phrasing ('clinical dataset', 'study cohort', 'data collection sheet', 'primary analysis', 'prespecified variables'). ";

function manuscriptExpandSys(isMeta, directives, expFlags) {
  const citeScope = isMeta
    ? "Use {{run:...}} tokens where referencing pooled meta-analysis estimates. In Discussion, ensure every sentence stating or discussing a clinical effect, direction, or association (including any form of reduce, reduction, decrease, increase, improve, worsen, significant, associated, superior, inferior, benefit) includes a [@key] citation or {{run:...}} token (unless stating an objective with 'whether' or 'aimed to'). "
    : "Cite [@key] ONLY for external prior literature or once when identifying the dataset source; NEVER append the dataset source [@dataset_...] citation to sentences reporting or interpreting this study's own statistical comparisons or regression results. ";
  const d = directives || {};
  const fl = expFlags || {};
  const introMin = d.expandIntroMin || 350;
  const introMax = d.expandIntroMax || 550;
  const introAim = Math.round((introMin + introMax) / 2);
  const methMin = d.expandMethodsMin || 650;
  const methMax = d.expandMethodsMax || 1050;
  const resMin = d.expandResultsMin || 550;
  const resMax = d.expandResultsMax || 950;
  const discMin = d.expandDiscMin || 950;
  const discMax = d.expandDiscMax || 1350;
  const discAim = Math.round((discMin + discMax) / 2);
  const introParas = (d.option && d.option.targets && d.option.targets.introduction && d.option.targets.introduction.paragraphs) || "2 to 4";
  const methParas = (d.option && d.option.targets && d.option.targets.methods && d.option.targets.methods.paragraphs) || "5 to 8";
  const resParas = (d.option && d.option.targets && d.option.targets.results && d.option.targets.results.paragraphs) || "5 to 8";
  const discParas = (d.option && d.option.targets && d.option.targets.discussion && d.option.targets.discussion.paragraphs) || "4 to 6";
  const wantMeth = !!fl.expandMethods;
  const wantRes = !!fl.expandResults;
  const secSchema = [
    "{id:'introduction',heading:'Introduction',text:'...'}",
    ...(wantMeth ? ["{id:'methods',heading:'Methods',text:'...'}"] : []),
    ...(wantRes ? ["{id:'results',heading:'Results',text:'...'}"] : []),
    "{id:'discussion',heading:'Discussion',text:'...'}",
  ].join(",");
  return "You expand sections of an academic medical manuscript into full publication-grade IMRaD depth comparable to leading peer-reviewed journals (The BMJ, PLOS Medicine, JAMA, Lancet). " +
    "Return ONLY JSON {sections:[" + secSchema + "]}. " +
    "Introduction MUST be " + introMin + " to " + introMax + " words (aim for ~" + introAim + " words), structured into " + introParas + " clear paragraphs separated by blank lines (\\n\\n) citing 8 to 15 relevant PubMed studies using [@key]. " +
    (wantMeth ? ("Methods MUST be expanded to " + methMin + " to " + methMax + " words (" + methParas + " well-structured paragraphs separated by blank lines (\\n\\n)) organised with markdown subheadings (`### Study design and setting`, `### Participants and eligibility criteria`, `### Variables, exposures, and outcomes`, `### Sample size`, `### Statistical analysis`) detailing all protocol/study methods and stating 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).' once under Statistical analysis. ") : "") +
    (wantRes ? ("Results MUST be expanded to " + resMin + " to " + resMax + " words (" + resParas + " clear paragraphs separated by blank lines (\\n\\n)) organised with markdown subheadings (`### Participant flow and baseline characteristics`, `### Primary outcome`, `### Secondary and multivariable analyses`) reporting participant flow, a clean markdown Table 1 of baseline characteristics (`| Characteristic | ... |`), outcome counts, subgroup comparisons, and multivariable estimates using ONLY exact numbers or {{run:...}} tokens already present in the context (ALWAYS format zero p-values as `p < 0.001`, never `p = 0.000`). ") : "") +
    "Discussion MUST be " + discMin + " to " + discMax + " words (aim for ~" + discAim + " words), structured into " + discParas + " clear paragraphs separated by blank lines (\\n\\n) under the 5 BMJ/ICMJE markdown subheadings (`### Principal findings`, `### Comparison with existing literature`, `### Mechanisms and clinical implications`, `### Strengths and limitations`, `### Conclusions`), integrating verified [@key] literature citations throughout. " +
    (d.depthRule || "") +
    (d.journalRule || "") +
    REAL_PAPER_BRAND_HYGIENE_RULE +
    "Cite studies, dataset sources, and background references ONLY using the listed [@key] tokens. " +
    citeScope +
    "Never invent citations, numbers, p-values, sample sizes, or claims. Never write negative boilerplate.";
}

async function fetchBackgroundRefsForTopic(titleSeed, questionSeed, env, opts) {
  if (!env || !env.RESEARCH_CONTACT_EMAIL) return [];
  const o = opts && typeof opts === "object" ? opts : {};
  const targetCount = Math.max(6, Math.min(24, Number(o.targetCount) || 18));
  const perQueryLimit = Math.max(10, Math.min(25, Number(o.limit) || 20));
  const queries = buildPubmedQueryFallbacks(titleSeed || questionSeed, questionSeed || titleSeed);
  if (!queries.length) {
    const fallback = extractPubmedQueryFromClaim(titleSeed || questionSeed, questionSeed || titleSeed);
    if (fallback) queries.push(fallback);
  }
  const out = [];
  const seenPmid = new Set();
  const start = Date.now();
  const budgetMs = Number(o.budgetMs) || 6500;
  for (const q of queries) {
    if (out.length >= targetCount || Date.now() - start > budgetMs) break;
    try {
      const hits = await searchPubmedReferences(q, {
        contactEmail: env.RESEARCH_CONTACT_EMAIL,
        env,
        limit: perQueryLimit,
        deadline: Date.now() + 3800,
        timeoutMs: 3000,
        maxRetries: 1,
      });
      for (const h of hits) {
        if (!h || !h.pmid || seenPmid.has(h.pmid)) continue;
        seenPmid.add(h.pmid);
        out.push(h);
        if (out.length >= targetCount) break;
      }
    } catch (e) {}
  }
  return out;
}

function computeDraftAllowedNumbers(bits, input, manuscriptDraftCtx, project) {
  const dbResSec = (bits.sections || []).find((s) => s && s.section_id === "results" && s.text && s.text.trim());
  return extractAllowedNumbers([
    input.title,
    input.researchQuestion,
    input.notes,
    input.note,
    !(manuscriptDraftCtx && manuscriptDraftCtx.isMeta && manuscriptDraftCtx.tokens && manuscriptDraftCtx.tokens.length && !input.savedResults) ? (input.resultsText || input.results) : "",
    input.savedResults,
    masterChartPctStrings(input.savedResults),
    masterChartPctStrings(input.resultsText || input.results),
    cleanPromptObj(input.plan, 3000),
    planProportionPctStrings(input.plan),
    cleanPromptObj(input.protocol, 2500),
    cleanPromptObj(input.randomise, 1500),
    cleanPromptObj(input.consort, 1500),
    cleanPromptObj(input.iec, 1000),
    cleanPromptObj(input.ctri, 1500),
    formatMasterchartContext(input.masterchart),
    project && project.title,
    project && project.research_question,
    bits.protocol ? JSON.stringify(bits.protocol) : "",
    !(bits && bits.run) && dbResSec ? dbResSec.text : "",
    ...(bits.studies || []).map((s) => (s.label || "") + " " + (s.quote || "") + " " + (s.locator_json || "") + " " + studyInputNumbersText(s)),
    ...(bits.searches || []).map((s) => s.result_count != null ? String(s.result_count) : ""),
    ...((manuscriptDraftCtx && manuscriptDraftCtx.prismaNums) || []),
    ...((manuscriptDraftCtx && manuscriptDraftCtx.robNums) || []),
    ...((manuscriptDraftCtx && manuscriptDraftCtx.gradeNums) || []),
    ...((manuscriptDraftCtx && manuscriptDraftCtx.sensNums) || []),
    (() => {
      const pi = runParticipantInfo(bits.run, bits.studies);
      return pi.knownTotal > 0 ? [pi.knownTotal, pi.reportedCount, pi.totalTrials].join(" ") : "";
    })(),
    (() => {
      let r = {};
      try { r = bits.run ? JSON.parse(bits.run.result_json || "{}") : {}; } catch (e) { r = {}; }
      const h = (r && r.heterogeneity) || {};
      const p = (r && r.pooled) || {};
      const parts = [];
      if (typeof r.k === "number" && Number.isFinite(r.k)) parts.push(String(Math.round(r.k)));
      if (Array.isArray(r.weights) && r.weights.length) parts.push(String(r.weights.length));
      if (typeof p.p === "number" && Number.isFinite(p.p)) parts.push(p.p.toFixed(1), p.p.toFixed(2), p.p.toFixed(3));
      const isRatioRun = /^(?:RR|OR|HR)$/i.test(String((bits.run && bits.run.measure) || "")) && r.scale !== "ratio";
      for (const pv of [p.effect, p.ciLower, p.ciUpper]) {
        if (typeof pv === "number" && Number.isFinite(pv)) {
          const disp = isRatioRun ? Math.exp(pv) : pv;
          if (Number.isFinite(disp)) parts.push(disp.toFixed(2), disp.toFixed(3));
        }
      }
      const q = Number(h.q), df = Number(h.df), hp = Number(h.p), i2 = Number(h.i2), tau2 = Number(h.tau2);
      if (Number.isFinite(q)) parts.push(q.toFixed(2), String(q));
      if (Number.isFinite(df)) parts.push(String(Math.round(df)));
      if (Number.isFinite(i2)) parts.push(i2.toFixed(1) + "%", String(i2));
      if (Number.isFinite(tau2)) parts.push(tau2.toFixed(2), tau2.toFixed(3), String(tau2));
      if (Number.isFinite(q) && q > 0 && Number.isFinite(df) && df > 0) parts.push(Math.max(0, ((q - df) / q) * 100).toFixed(1) + "%");
      if (h.p != null && Number.isFinite(hp)) parts.push(hp.toFixed(1), hp.toFixed(2), hp.toFixed(3));
      return parts.join(" ");
    })(),
  ]);
}

function buildManuscriptExpandPrompt(ctx) {
  return "Title: " + (ctx.titleText || "") +
    "\nStudy type: " + (ctx.studyType || "") +
    "\nResearch question: " + (ctx.question || "") +
    (ctx.notes ? "\nProtocol and study design details:\n" + String(ctx.notes).slice(0, 3500) : "") +
    (ctx.protocolNote ? "\nProtocol details:\n" + String(ctx.protocolNote).slice(0, 2500) : "") +
    (ctx.initialIntro ? "\nInitial Introduction:\n" + String(ctx.initialIntro).slice(0, 2500) : "") +
    (ctx.draftedMethods ? "\nDrafted Methods:\n" + String(ctx.draftedMethods).slice(0, 5000) : "") +
    (ctx.draftedResults ? "\nDrafted Results:\n" + String(ctx.draftedResults).slice(0, 6000) : "") +
    (ctx.initialDiscussion ? "\nInitial Discussion:\n" + String(ctx.initialDiscussion).slice(0, 2500) : "") +
    (ctx.prismaSummary ? "\n" + ctx.prismaSummary : "") +
    (ctx.runSummaryLine ? "\n" + ctx.runSummaryLine : "") +
    (ctx.heterogeneityNote ? "\n" + ctx.heterogeneityNote : "") +
    (ctx.robSummary ? "\nRisk of bias: " + ctx.robSummary : "") +
    (ctx.gradeSummary ? "\nGRADE certainty: " + ctx.gradeSummary : "") +
    (ctx.sensSummary ? "\nSensitivity & reporting bias:\n" + ctx.sensSummary : "") +
    (ctx.mcContext ? "\nCohort dataset variable summary:\n" + ctx.mcContext : "") +
    (ctx.tokens && ctx.tokens.length ? "\nAllowed result tokens: " + ctx.tokens.join(", ") : "") +
    (ctx.datasetSourceLine ? "\nDataset source: " + ctx.datasetSourceLine : "") +
    (ctx.studyList ? "\nIncluded studies:\n" + String(ctx.studyList).slice(0, 8000) : "") +
    (ctx.otherIncludedList ? "\nAdditional included records:\n" + ctx.otherIncludedList : "") +
    (ctx.backgroundList ? "\nVerified PubMed background references (cite in Introduction and Discussion with [@key]):\n" + ctx.backgroundList : "");
}

function buildManuscriptSharedContext(bits, input, manuscriptRefsContext) {
  const tokens = manuscriptTokenList(bits.run, bits.studies);
  const titleText = asText(input.title || (bits.project && bits.project.title), 300);
  const studyType = asText(input.studyType || (bits.project && bits.project.study_type), 120);
  const question = asText(input.researchQuestion || (bits.project && bits.project.research_question), 1000);
  const rid = bits.run && bits.run.id ? bits.run.id : "";
  const partInfo = runParticipantInfo(bits.run, bits.studies);
  const runN = partInfo.allReported ? partInfo.knownTotal : null;
  const partPromptNote = runN != null
    ? ("total pooled participants N = {{run:" + rid + ".n}}, ")
    : (partInfo.knownTotal > 0
      ? ("participant totals were not reported for all trials (known total across " + partInfo.reportedCount + " of " + partInfo.totalTrials + " trials with reported arm counts: " + partInfo.knownTotal + "; state 'participant totals were not reported for all trials' and report " + partInfo.knownTotal + " only for those " + partInfo.reportedCount + " trials), ")
      : "participant totals were not reported for all trials (do not invent N), ");
  const runSummaryLine = (bits.run && rid && tokens.length)
    ? ("Saved primary meta-analysis run IS PRESENT (ALWAYS cite using these exact tokens in Abstract, Results, and Discussion; NEVER claim the pooled estimate is unavailable): " +
        "k = {{run:" + rid + ".k}} pooled trials, " +
        partPromptNote +
        "measure = " + (bits.run.measure || "RR") + ", model = {{run:" + rid + ".model}} (note: {{run:" + rid + ".model}} already expands to 'random-effects (REML)' or 'fixed-effect', so write 'The pooled {{run:" + rid + ".model}} estimate was' instead of repeating 'random-effects'), test = {{run:" + rid + ".test}}, " +
        "pooled estimate = {{run:" + rid + ".estimate}} (95% CI {{run:" + rid + ".ciLower}} to {{run:" + rid + ".ciUpper}}), " +
        "Cochran's Q = {{run:" + rid + ".q}} (df = {{run:" + rid + ".df}}), REML I^2 = {{run:" + rid + ".i2}}%, tau^2 = {{run:" + rid + ".tau2}}. " +
        "When a trial only has an extracted RR/OR/HR and 95% CI without arm denominators, NEVER write 'events/approximately' or fabricate denominators; report its event counts/percentages as quoted and/or its extracted estimate and 95% CI.")
    : "";
  const studyList = bits.studies.slice(0, 50)
    .map((s) => {
      const refKey = manuscriptRefsContext.studyKeyById.get(s.id) || s.id;
      const refObj = manuscriptRefsContext.byKey.get(refKey);
      const fullCite = refObj ? refObj.citation.slice(0, 260) : "";
      const extracted = studyInputsSummary(s);
      const quoteText = String(s.quote || "").slice(0, 2000);
      return "[@" + refKey + "] " + (s.label || "Study") + (fullCite ? " [" + fullCite + "]" : "") +
        (extracted ? " (Verified extraction: " + extracted + ")" : "") +
        (quoteText ? ": " + quoteText : "");
    })
    .join("\n");
  const otherIncludedList = (bits.includedRecords || [])
    .map((r) => {
      const refKey = manuscriptRefsContext.recKeyById.get(r.record_id) || "";
      if (!refKey || bits.studies.some((s) => manuscriptRefsContext.studyKeyById.get(s.id) === refKey)) return "";
      const refObj = manuscriptRefsContext.byKey.get(refKey);
      return refObj ? ("[@" + refKey + "] " + refObj.citation.slice(0, 260)) : "";
    })
    .filter(Boolean)
    .slice(0, 40)
    .join("\n");
  const datasetSourceLine = manuscriptRefsContext.datasetRef
    ? ("[@" + manuscriptRefsContext.datasetRef.key + "] " + manuscriptRefsContext.datasetRef.citation)
    : "";
  const backgroundList = (manuscriptRefsContext.bgList || [])
    .map((r) => "[@" + r.key + "] " + r.citation.slice(0, 260))
    .join("\n");
  const prismaCtx = buildPrismaFlowSummary(bits);
  const robCtx = buildRobDetailedSummary(bits, manuscriptRefsContext);
  const gradeCtx = buildGradeDetailedSummary(bits, input);
  const sensCtx = buildSensitivityAndBiasContext(bits, manuscriptRefsContext);
  const mcContext = formatMasterchartContext(input.masterchart);
  let runResultObj = {};
  try { runResultObj = bits.run ? JSON.parse(bits.run.result_json || "{}") : {}; } catch (e) { runResultObj = {}; }
  const hetObj = (runResultObj && runResultObj.heterogeneity) || {};
  const qVal = Number(hetObj.q);
  const dfVal = Number(hetObj.df);
  const feQBasedI2 = (Number.isFinite(qVal) && qVal > 0 && Number.isFinite(dfVal) && dfVal > 0)
    ? Math.max(0, ((qVal - dfVal) / qVal) * 100)
    : null;
  const tau2Est = String(hetObj.tau2Estimator || (runResultObj.model === "random_reml" ? "REML" : "DL"));
  const heterogeneityNote = (bits.run && hetObj.i2 != null)
    ? ("Heterogeneity definition: Higgins-Thompson I^2 = tau^2 / (tau^2 + s^2) using " + tau2Est + " tau^2 and typical within-study variance s^2 from fixed-effect inverse-variance weights (reported I^2 = " + Number(hetObj.i2).toFixed(1) + "%)." +
       (feQBasedI2 != null ? (" Q-based/fixed-effect sensitivity I^2 = max(0, (Q - df) / Q) = " + feQBasedI2.toFixed(1) + "% (differs from REML I^2 when REML tau^2 differs from DerSimonian-Laird tau^2 = max(0, (Q - df)/C)).") : ""))
    : "";
  return {
    tokens,
    titleText,
    studyType,
    question,
    studyList,
    otherIncludedList,
    datasetSourceLine,
    backgroundList,
    prismaCtx,
    robCtx,
    gradeCtx,
    sensCtx,
    mcContext,
    heterogeneityNote,
    feQBasedI2,
    runSummaryLine,
  };
}

export async function aiDraft(ctx, projectId, body) {
  const { db, uid, requestId, api } = ctx;
  const env = (ctx && ctx.env) || {};
  const { err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, gate.status === 404 ? "Project not found" : "Ask MaiK needs an owner, editor or analyst role", requestId);
  const task = body && typeof body.task === "string" ? body.task : "";
  if (TASKS.indexOf(task) < 0)
    return err(400, "invalid_task", "Unknown task. Use protocol, search_query, rob, checklist, title_abstract, thesis_to_paper, polish, humanize, iec_application, consent_form, ctri_fields, publication_consent, case_report_draft, manuscript_draft or manuscript_expand.", requestId);
  const input = inputOf(body);
  const canOverride = overrideEnabled(ctx.env);
  const phiOverrideRequest = parsePhiOverrideRequest(body);
  const overrideArgs = overrideOpts(canOverride, phiOverrideRequest);
  if (task === "thesis_to_paper") return thesisTask(ctx, projectId, input);
  if (task === "polish") return polishTask(ctx, projectId, input, overrideArgs);
  if (task === "humanize") return humanizeTask(ctx, projectId, input, overrideArgs);
  if (task === "case_report_draft") {
    const caseText = typeof input.caseText === "string" ? input.caseText : "";
    if (!caseText.trim()) {
      return err(400, "invalid_body", "Case text is required.", requestId);
    }
    const report = scan(caseText, { mode: "user" });
    if (report.blocked) {
      const decision = evaluatePhiOverride(report.hits, phiOverrideRequest, canOverride);
      if (!decision.accepted) {
        await api.audit(db, projectId, uid, "ai_phi_blocked", "case_report_draft",
          { categories: decision.categories, purpose: "case_report_draft" });
        return ctx.api.json({
          error: { code: "phi_blocked", message: "Patient identifiers detected in case text.", requestId },
          categories: decision.categories,
          overridable: decision.overridable,
          allowedConditions: decision.allowedConditions,
        }, 422, { "x-request-id": requestId });
      }
    }
    /* With a valid override the request-level scan in runUserAi writes the
     * single ai_phi_override audit; the call proceeds below. */
  }

  const bits = await loadProjectBits(db, projectId, api && api.prismaCounts);
  const project = bits.project || {};
  let system = "";
  let prompt = "";
  let manuscriptRefsContext = null;
  let manuscriptDraftCtx = null;
  let caseReportDraftOpt = null;
  let caseReportRefsContext = null;
  let protocolRefsOut = [];
  let expandIsMeta = false;
  const draftStartMs = Date.now();
  if (task === "protocol") {
    const added = (Array.isArray(input.studies) ? input.studies : []).map((s) => {
      const title = asText(s && s.title, 300);
      const abstract = asText(s && s.abstract, 500);
      return title ? title + ": " + abstract : "";
    }).filter(Boolean);
    const stored = bits.studies.map((s) => (s.label || "Study") + ": " + String(s.quote || "").slice(0, 400));
    const protoType = String(project.study_type || "").toLowerCase();
    const isPrimaryProto = !!protoType &&
      protoType.indexOf("systematic") < 0 &&
      protoType.indexOf("meta-analysis") < 0 &&
      protoType.indexOf("meta analysis") < 0 &&
      protoType.indexOf("synthesis") < 0 &&
      protoType.indexOf("diagnostic accuracy review") < 0;
    const isObsProto = isPrimaryProto && protoType.indexOf("rct") < 0 && protoType.indexOf("randomized") < 0 && protoType.indexOf("randomised") < 0 && protoType.indexOf("trial") < 0;
    const wantRichProto = input.richSynopsis === true;
    const richSchemaHint = wantRichProto
      ? (" ALSO include rich Indian postgraduate Plan for Dissertation / thesis protocol fields in the same JSON: introduction (3-4 cohesive paragraphs covering global and Indian disease burden, pathophysiological rationale, local knowledge gap, and study hypothesis), rationale (1-2 paragraphs clinical justification), literatureReview ({narrative: '3-5 paragraph thematic synthesis of existing evidence across global and Indian studies', summaryTable: [{authorYear, designPopulation, keyFindings, conclusion}]} with 8-12 named studies from the supplied studies or verified literature), primaryObjective, secondaryObjectives (array of 3-5 specific clinical/prognostic bullets), inclusionCriteria (array of specific clinical/demographic criteria), exclusionCriteria (array of specific exclusions), methodology (detailed step-by-step clinical/lab recruitment, sampling, measurement/analyzer details, and follow-up schedule), routineInvestigations (array of standard baseline tests), specialInvestigations (array of study-specific biomarkers/imaging/assays), operationalDefinitions (array of {term, definition}), sampleSize ({targetN, method, formula, workingExample, justification}), statisticalPlan (specific tests matched to variables, multivariable/ROC modeling, software, and 'p < 0.05'), ethicsNotes, limitations, and dataVariables (array of 10-16 {key, label, type, unit, coding, sample} variables tailored to this thesis for the Excel Master Chart).")
      : "";
    system = isPrimaryProto
      ? ("You draft a primary clinical study protocol for " + (project.study_type || "an observational study") + ". Return ONLY JSON with title, pico {population, intervention, comparison, outcome}, " +
        "peco " + (isObsProto ? "{population, exposure, comparison, outcome}" : "or null") + ", eligibility (array of participant-level inclusion and exclusion criteria strings), outcomes {primary, secondary}, analysis {measure, model}." + richSchemaHint + " " +
        "Populate population, " + (isObsProto ? "exposure (in both pico.intervention and peco.exposure), " : "intervention, ") + "comparison, and outcome directly from the supplied Question; never write 'Not applicable' when an exposure, comparator, or outcome is provided. Write participant-level eligibility criteria, never 'Include studies...'. measure is RR, OR, HR, MD or SMD. Do not invent results.")
      : ("You draft a review protocol. Return ONLY JSON with title, pico {population, intervention, comparison, outcome}, " +
        "peco or null, eligibility (array of strings), outcomes {primary, secondary}, analysis {measure, model}." + richSchemaHint + " " +
        "measure is RR, OR, HR, MD or SMD. Do not invent results.");
    if (wantRichProto && input.fetchBackgroundRefs !== false && env.RESEARCH_CONTACT_EMAIL) {
      const pSeed = asText(input.title || project.title || project.research_question, 300);
      if (pSeed) {
        protocolRefsOut = await fetchBackgroundRefsForTopic(pSeed, asText(input.researchQuestion || project.research_question, 500), env, { targetCount: 14, limit: 18, budgetMs: 4200 });
      }
    }
    prompt = "Title: " + (project.title || input.title || "") +
      "\nPaper type: " + (project.study_type || "") +
      "\nQuestion: " + (project.research_question || input.researchQuestion || "") +
      (input.sampleSizeNote ? ("\nTarget sample size basis: " + asText(input.sampleSizeNote, 800)) : "") +
      "\nOutcome notes: " + JSON.stringify(bits.protocol.outcomes || {}) +
      (stored.length || added.length ? ("\nStudies:\n" + stored.concat(added).slice(0, 30).join("\n")) : "");
  } else if (task === "search_query") {
    const pico = bits.protocol.pico || {};
    system = "You write a PubMed search and a Europe PMC variant. Return ONLY JSON {pubmed, europePmc}. " +
      "The PubMed query must have balanced round and square brackets and only PubMed field tags such as [tiab], [mh], [mesh], [au], [pt], [ti], [tw]. " +
      "Use MeSH (medical subject headings) and keywords. Keep the query focused with study-design terms when the study type is known (for example trials or cohorts) so it avoids returning tens of thousands of unrelated hits.";
    prompt = "Title: " + (project.title || "") +
      "\nStudy design: " + (project.study_type || "") +
      "\nPopulation (who was studied): " + (pico.population || project.research_question || project.title || "") +
      "\nIntervention: " + (pico.intervention || "") +
      "\nComparison: " + (pico.comparison || "") +
      "\nOutcome: " + ((bits.protocol.outcomes && bits.protocol.outcomes.primary) || pico.outcome || "");
  } else if (task === "rob") {
    const studies = studySnippets(bits, input);
    if (!studies.length) return err(422, "invalid_draft", "Add a study before asking for a Risk of Bias 2 (RoB 2) (could the study design have skewed its result) draft.", requestId);
    system = "You draft Risk of Bias 2 (RoB 2) domain judgements. Return ONLY JSON {studies:[{studyId, domains:[{key, judgement, reason, quote}]}]}. " +
      "keys are d1, d2, d3, d4, d5. judgement is low, some_concerns or high. " +
      "quote must be copied exactly from that study's snippet. If you cannot support a domain, leave judgement and quote empty.";
    prompt = studies.map((s) => "studyId: " + s.studyId + "\nLabel: " + s.label + "\nSnippet: " + s.snippet).join("\n\n");
    const out = await oneCall(ctx, projectId, task, system, prompt, overrideArgs);
    if (out.error) return out.error;
    const draft = robDraft(extractJson(out.text), studies);
    if (!draft) return err(422, "invalid_draft", "MaiK did not return a Risk of Bias 2 (RoB 2) draft that could be checked.", requestId);
    const stored = await storeDraft(ctx, projectId, task, draft, out.model, out.costInr || 0);
    return respond(ctx, stored, out.model, out.costInr || 0, out.costMt);
  } else if (task === "checklist") {
    const guide = checklistItems(input.guidelineId || input.guideline || "strobe");
    if (!guide) return err(400, "invalid_body", "Unknown checklist. Use CARE, SPIRIT, PRISMA, STROBE or CONSORT.", requestId);
    const headings = bits.sections.map((s) => s.heading || s.section_id);
    if (bits.protocol && Object.keys(bits.protocol).length) headings.push("protocol");
    const brief = guide.items.slice(0, 40).map((item) => item.itemNum + " " + item.topic).join("\n");
    const manuscript = bits.sections.map((s) => (s.heading || s.section_id) + ": " + String(s.text || "").slice(0, 400)).join("\n");
    system = "You mark reporting-checklist items. Return ONLY JSON {items:[{itemNum, status, section}]}. " +
      "status is covered or missing. section is the manuscript heading or protocol when status is covered. " +
      "If you cannot point at a section, status is missing.";
    prompt = "Checklist: " + guide.name + "\nItems:\n" + brief +
      "\n\nProtocol: " + JSON.stringify(bits.protocol).slice(0, 2000) +
      "\n\nManuscript:\n" + manuscript;
    const out = await oneCall(ctx, projectId, task, system, prompt, overrideArgs);
    if (out.error) return out.error;
    const draft = checklistDraft(extractJson(out.text), guide, headings);
    if (!draft) return err(422, "invalid_draft", "MaiK did not return a checklist draft that could be checked.", requestId);
    const stored = await storeDraft(ctx, projectId, task, draft, out.model, out.costInr || 0);
    return respond(ctx, stored, out.model, out.costInr || 0, out.costMt);
  } else if (task === "title_abstract") {
    const tokens = tokenList(bits.run);
    system = "You draft a paper title and a structured abstract. Return ONLY JSON {title, abstract:{background, methods, results, conclusions}}. " +
      "Any result number must be one of the allowed {{run:...}} tokens. Do not write any other digit.";
    prompt = "Title: " + (project.title || "") +
      "\nProtocol: " + JSON.stringify(bits.protocol).slice(0, 2000) +
      "\nAllowed tokens (use these exact strings, do not invent numbers): " + (tokens.join(", ") || "(none saved yet)");
  } else if (task === "iec_application") {
    const proto = bits.protocol || {};
    const ss = input.sampleSize ? JSON.stringify(input.sampleSize) : "";
    const notes = asText(input.notes || input.note, 2000);
    system = "You draft an Institutional Ethics Committee (IEC) application following ICMR National Ethical Guidelines (2017). " +
      "Return ONLY JSON with title, investigators (array of strings), background, objectives (array of strings), design, setting, duration, sampleSize, inclusion (array of strings), exclusion (array of strings), methodology, statisticalAnalysis, risks, benefits, confidentiality, compensation, conflictOfInterest, funding, consentProcess, vulnerablePopulations. " +
      "Use plain clear English. Do not invent investigator names, phone numbers or emails. If not provided, leave investigators as an empty array [].";
    prompt = "Title: " + (project.title || "") +
      "\nStudy type: " + (project.study_type || "") +
      "\nQuestion: " + (project.research_question || "") +
      "\nProtocol: " + JSON.stringify(proto).slice(0, 3000) +
      (ss ? "\nSample size: " + ss : "") +
      (notes ? "\nNotes: " + notes : "");
  } else if (task === "consent_form") {
    const proto = bits.protocol || {};
    const reqLower = String(input.language || "").trim().toLowerCase();
    const lang = LANG_MAP[reqLower] || input.language || "English";
    const code = CODE_BY_NAME[reqLower] || CODE_BY_NAME[lang.toLowerCase()] || "en";
    const notes = asText(input.notes || input.note, 2000);
    const langObj = CONSENT_LANGUAGES_LIST.find((item) => item.code === code) || { name: lang, script: "local script" };
    system = "You draft an informed consent document including a Participant Information Sheet (PIS) and Informed Consent Form (ICF) according to ICMR ethical guidelines. " +
      "Reading level: simple short sentences for participants. Use numbers in Western digits (0-9). For medical terms, write the medical term followed by the plain local word in brackets. " +
      "Return ONLY JSON {participantInformationSheet:{title, purpose, procedures, duration, risks, benefits, alternatives, confidentiality, voluntary, contact}, consentForm:{statements:[string], signatureBlock:string}, language:string}. " +
      "Do not invent contact phone numbers or emails. Leave contact empty or 'Fill this in'. " +
      (code !== "en"
        ? "Since the language is " + lang + ", return BOTH englishVersion and translatedVersion objects in the JSON, each of the same {participantInformationSheet, consentForm, language} shape. " +
          "translatedVersion must be written in " + lang + " using " + langObj.script + " script (at least 60% of letters from the target script's Unicode block), simple short sentences, numbers in Western digits."
        : "");
    prompt = "Title: " + (project.title || "") +
      "\nStudy type: " + (project.study_type || "") +
      "\nQuestion: " + (project.research_question || "") +
      "\nLanguage: " + lang + " (" + code + ")" +
      (notes ? "\nNotes: " + notes : "") +
      "\nProtocol: " + JSON.stringify(proto).slice(0, 3000);
  } else if (task === "ctri_fields") {
    const proto = bits.protocol || {};
    const ss = input.sampleSize ? JSON.stringify(input.sampleSize) : "";
    const notes = asText(input.notes || input.note, 2000);
    system = "You draft Clinical Trials Registry - India (CTRI) registration fields. Return ONLY a single valid JSON object (no markdown fences, no commentary) with exact camelCase keys: " +
      "publicTitle (string, required), scientificTitle (string, required), studyType (string), phase (string), condition (string), intervention (string), comparator (string), inclusion (string), exclusion (string), " +
      "primaryOutcome (object {\"outcome\": string, \"timepoint\": string}, outcome required), secondaryOutcomes (array of strings), targetSampleSize (number or string), sites (string), recruitmentStatus (string), ethicsCommittee (string), regulatoryClearance (string), fundingSource (string), briefSummary (string). " +
      "briefSummary must be at most 300 words. recruitmentStatus must be 'Not Yet Recruiting'. " +
      "If Question or Protocol is sparse, infer sensible clinical trial placeholders from Title, Study type, and Sample size so publicTitle, scientificTitle, and primaryOutcome.outcome are always non-empty. " +
      "Do not invent investigator names, phone numbers, emails, ethics committee approval numbers or regulatory clearance numbers. Leave ethicsCommittee and regulatoryClearance as empty string ''.";
    prompt = "Title: " + (project.title || "") +
      "\nStudy type: " + (project.study_type || "") +
      "\nQuestion: " + (project.research_question || "") +
      "\nProtocol: " + JSON.stringify(proto).slice(0, 3000) +
      (ss ? "\nSample size: " + ss : "") +
      (notes ? "\nNotes: " + notes : "");
  } else if (task === "publication_consent") {
    const reqLower = String(input.language || "").trim().toLowerCase();
    const lang = LANG_MAP[reqLower] || input.language || "English";
    const code = CODE_BY_NAME[reqLower] || CODE_BY_NAME[lang.toLowerCase()] || "en";
    const includesImages = !!input.includesImages;
    const journalName = asText(input.journalName, 200);
    const langObj = CONSENT_LANGUAGES_LIST.find((item) => item.code === code) || { name: lang, script: "local script" };
    system = "You draft a formal patient consent for publication document for a medical case report according to international guidelines (COPE and ICMJE). " +
      "Reading level: clear and respectful for patients or their representatives. Simple short sentences. Numbers in Western digits (0-9). Medical terms followed by the plain local word in brackets. " +
      "Return ONLY JSON {english: string, local: string, languageName: string}. " +
      "The document must cover all required elements in both English and " + lang + " (written in " + langObj.script + " script): " +
      "1) What will be published (text, clinical details, and " + (includesImages ? "clinical images" : "images if any") + "); " +
      "2) May be read worldwide including online access; " +
      "3) Name will not be used, but someone may still recognise the case; " +
      "4) Patient can withdraw consent at any time before publication; " +
      "5) Medical care and treatment will not be affected in any way; " +
      "6) Signature or thumb impression with witness; " +
      "7) Date; " +
      "8) Next of kin or legally acceptable representative option (if patient is unable to sign); " +
      "9) List of images included. " +
      "Also include the note: 'Get the patient or next of kin to sign this before you submit. Some journals insist on their own form; check the journal\\'s instructions.' " +
      "Do not invent contact phone numbers or emails. Leave contact lines empty or as blank lines. " +
      (code !== "en" ? "The local field must be written in " + lang + " script (at least 60% of letters from the target script's Unicode block), with simple short sentences, numbers in Western digits, medical terms followed by the plain local word." : "");
    prompt = "Title: " + (project.title || "") +
      "\nStudy type: " + (project.study_type || "case-report") +
      "\nLanguage: " + lang + " (" + code + ")" +
      (journalName ? "\nJournal: " + journalName : "") +
      "\nIncludes images: " + includesImages;
  } else if (task === "case_report_draft") {
    const caseText = typeof input.caseText === "string" ? input.caseText : "";
    const isCaseSeries = /case[\s_-]?series/i.test(String(project.study_type || "")) ||
      /case[\s_-]?series/i.test(String(input.articleType || "")) ||
      (/\bPatient\s+1\b/i.test(caseText) && /\bPatient\s+2\b/i.test(caseText));
    caseReportDraftOpt = await resolveAiDraftOption(db, input);
    const rawCrProjTitle = asText(input.title || project.title, 300);
    const isGenericCrTitle = !rawCrProjTitle || /^(?:(?:my|new|untitled)\s+)?(?:case\s+(?:report|series)|study|project|research)$/i.test(rawCrProjTitle.trim());
    const diagMatch = caseText.match(/(?:^|\n)\s*(?:Final\s+)?Diagnosis\s*[:=-]\s*([^\n.;]{4,180})/i) ||
      caseText.match(/(?:^|\n)\s*Presenting[^:\n]*[:=-]\s*([^\n.;]{4,180})/i);
    const extractedCrSeed = diagMatch ? diagMatch[1].trim() : caseText.split(/[.!?\n]/)[0].trim().slice(0, 180);
    const crTitleSeed = (!isGenericCrTitle ? rawCrProjTitle : extractedCrSeed) || rawCrProjTitle || extractedCrSeed;
    let crBgRefs = Array.isArray(input.backgroundRefs) ? input.backgroundRefs : [];
    if (!crBgRefs.length && input.fetchBackgroundRefs === true && env.RESEARCH_CONTACT_EMAIL && crTitleSeed) {
      crBgRefs = await fetchBackgroundRefsForTopic(crTitleSeed, asText(project.research_question, 500), env, { targetCount: 10, limit: 12, budgetMs: 4200 });
    }
    caseReportRefsContext = (crBgRefs.length || (bits.includedRecords && bits.includedRecords.length) || (bits.studies && bits.studies.length))
      ? buildProjectReferences(bits, { backgroundRefs: crBgRefs })
      : null;
    const crRefsPrompt = caseReportRefsContext && caseReportRefsContext.bgList && caseReportRefsContext.bgList.length
      ? ("\nVerified PubMed references for Introduction and Discussion (cite relevant ones inline using exact [@key] tokens):\n" +
          caseReportRefsContext.bgList.map((r) => "[@" + r.key + "] " + r.citation.slice(0, 260)).join("\n"))
      : "";
    const crHasRefs = !!(caseReportRefsContext && caseReportRefsContext.byKey && caseReportRefsContext.byKey.size > 0);
    const crDir = DRAFT_OPTIONS && typeof DRAFT_OPTIONS.buildAskMaikDirectives === "function"
      ? DRAFT_OPTIONS.buildAskMaikDirectives(caseReportDraftOpt, { isCaseReport: true })
      : { lengthRule: "", journalRule: "" };
    system = (isCaseSeries
      ? ("You draft a clinical case series manuscript from de-identified multi-patient case notes following CARE and peer-reviewed case-series reporting standards (comparable to Cureus or Oxford Medical Case Reports). " +
        "Return ONLY JSON {sections:{title, keywords, abstract, introduction, casePresentation, timeline, discussion, conclusion, patientPerspective, learningPoints}}. " +
        "title must identify the series as a Case Series. keywords must be an array of 3 to 6 short medical terms including 'Case Series'. " +
        "casePresentation must present every patient clearly (`### Case 1`, `### Case 2`, ..., each covering presentation, investigations, treatment, and outcome) PLUS a concise markdown summary table comparing demographics, key investigations, treatment, and outcomes across all patients as well as series-level summary counts. " +
        "timeline must summarize chronological Day N events across the patients in the series. ")
      : ("You draft a clinical case report manuscript from de-identified case notes following CARE guidelines and peer-reviewed clinical case report standards (comparable to Cureus or Oxford Medical Case Reports). " +
        "Return ONLY JSON {sections:{title, keywords, abstract, introduction, casePresentation, timeline, discussion, conclusion, patientPerspective, learningPoints}}. " +
        "keywords must be an array of 3 to 6 short medical terms including 'Case Report'. " +
        "Organize casePresentation with clear markdown subheadings (`### Initial presentation`, `### Investigations and differential diagnosis`, `### Treatment and follow-up`). ")) +
      "Organize discussion with clear clinical subheadings (`### Diagnostic reasoning and clinical significance`, `### Comparison with published cases`, `### Strengths, limitations, and clinical takeaway`). " +
      "learningPoints must be an array of 3 to 5 concise clinical takeaway strings. patientPerspective is a string or empty string ''. " +
      "Include all clinical findings, investigation values, dates/Day N timeline events, and follow-up details present in the case notes. " +
      (crHasRefs
        ? "Cite 5 to 10 verified PubMed references from the list below in Introduction and Discussion using exact [@key] tokens. Never invent any citation key not listed below, and never fabricate PMIDs or DOIs. "
        : "Do not invent facts, numbers, dates, patient names, hospital numbers, citations, authors, DOIs, or PMIDs, and never emit placeholder tokens such as [@key]. ") +
      "All clinical facts and numbers must come directly from the case text. NEVER mention 'ResearchMD', 'StewardMD', 'MaiK', or 'Master Chart' in any section. " +
      (crDir.lengthRule ? " " + crDir.lengthRule : "") +
      (crDir.journalRule ? " " + crDir.journalRule : "");
    prompt = "Project title: " + (project.title || "") +
      (isCaseSeries ? "\nStudy design: Case Series" : "") +
      (caseReportDraftOpt.journalSpec ? "\nTarget journal: " + (caseReportDraftOpt.journalSpec.name || caseReportDraftOpt.journalId) +
        (caseReportDraftOpt.articleType ? " (" + caseReportDraftOpt.articleType + ")" : "") : "") +
      "\nCase notes:\n" + caseText +
      crRefsPrompt;
  } else if (task === "manuscript_expand") {
    const datasetSource = (input.datasetSource && typeof input.datasetSource === "object") ? input.datasetSource : null;
    const titleSeedExp = asText(input.title || project.title, 300);
    const questionSeedExp = asText(input.researchQuestion || project.research_question, 1000);
    let backgroundRefs = Array.isArray(input.backgroundRefs) ? input.backgroundRefs : [];
    if (!backgroundRefs.length && input.fetchBackgroundRefs === true && env.RESEARCH_CONTACT_EMAIL) {
      backgroundRefs = await fetchBackgroundRefsForTopic(titleSeedExp, questionSeedExp, env);
    }
    manuscriptRefsContext = buildProjectReferences(bits, { datasetSource, backgroundRefs });
    const shared = buildManuscriptSharedContext(bits, input, manuscriptRefsContext);
    expandIsMeta = /\b(systematic|meta-?analysis)\b/i.test(shared.studyType) || !!shared.tokens.length || bits.studies.length > 0;
    const expDraftOpt = await resolveAiDraftOption(db, input);
    const expDirectives = DRAFT_OPTIONS.buildAskMaikDirectives(expDraftOpt, {
      isMeta: expandIsMeta,
      isTrial: /\b(rct|randomi[sz]ed|clinical.?trial)\b/i.test(shared.studyType),
    });
    const expTargets = (input.expandTargets && typeof input.expandTargets === "object") ? input.expandTargets : null;
    const curMethW = wordCount(input.methods || "");
    const curResW = wordCount(input.results || "");
    const wantMeth = expTargets ? !!expTargets.methods : (curMethW > 0 && curMethW < (expDirectives.expandMethodsTrigger || 420));
    const wantRes = expTargets ? !!expTargets.results : (curResW > 0 && curResW < (expDirectives.expandResultsTrigger || 380));
    const protoObjExp = (bits.protocol && Object.keys(bits.protocol).length) ? cleanPromptObj(bits.protocol, 2500) : cleanPromptObj(input.protocol, 2500);
    const notesExp = scrubFullDatesForPrompt(asText(input.notes || input.note, 3000));
    system = manuscriptExpandSys(expandIsMeta, expDirectives, { expandMethods: wantMeth, expandResults: wantRes });
    prompt = buildManuscriptExpandPrompt({
      titleText: shared.titleText,
      studyType: shared.studyType,
      question: shared.question,
      notes: notesExp,
      protocolNote: protoObjExp,
      initialIntro: asText(input.introduction, 3000),
      draftedMethods: asText(input.methods, 5000),
      draftedResults: asText(input.results, 6000),
      initialDiscussion: asText(input.discussion, 3000),
      prismaSummary: shared.prismaCtx.summaryText,
      runSummaryLine: shared.runSummaryLine,
      heterogeneityNote: shared.heterogeneityNote,
      robSummary: shared.robCtx.summaryText,
      gradeSummary: shared.gradeCtx.summaryText,
      sensSummary: shared.sensCtx.summaryText,
      mcContext: shared.mcContext,
      tokens: shared.tokens,
      datasetSourceLine: shared.datasetSourceLine,
      studyList: shared.studyList,
      otherIncludedList: shared.otherIncludedList,
      backgroundList: shared.backgroundList,
    }) + (expDraftOpt.journalSpec ? ("\nTarget journal: " + expDraftOpt.journalSpec.name + (expDraftOpt.articleType ? " (" + expDraftOpt.articleType + ")" : "")) : "");
    manuscriptDraftCtx = {
      isMeta: expandIsMeta,
      tokens: shared.tokens,
      prismaNums: shared.prismaCtx.allowedNums,
      robNums: shared.robCtx.allowedNums,
      gradeNums: shared.gradeCtx.allowedNums,
      sensNums: shared.sensCtx.allowedNums,
    };
  } else if (task === "manuscript_draft") {
    const notes = scrubFullDatesForPrompt(asText(input.notes || input.note, 3000));
    const draftOpt = await resolveAiDraftOption(db, input);
    const journalId = draftOpt.journalId || asText(input.journalId, 80);
    const dbResultsSec = (bits.sections || []).find((s) => s && s.section_id === "results" && s.text && s.text.trim());
    const savedResults = asText(input.resultsText || input.savedResults || (dbResultsSec ? dbResultsSec.text : ""), 10000);
    const planJson = cleanPromptObj(input.plan, 3000);
    const protoObj = (input.protocol && typeof input.protocol === "object") ? input.protocol : null;
    const mergedProto = (bits.protocol && Object.keys(bits.protocol).length)
      ? cleanPromptObj(bits.protocol, 2500)
      : cleanPromptObj(protoObj, 2500);
    const randJson = cleanPromptObj(input.randomise, 1500);
    const consortJson = cleanPromptObj(input.consort, 1500);
    const strobeJson = cleanPromptObj(input.strobe, 1500);
    const iecJson = cleanPromptObj(input.iec, 1000);
    const ctriJson = cleanPromptObj(input.ctri, 1500);
    const datasetSource = (input.datasetSource && typeof input.datasetSource === "object") ? input.datasetSource : null;
    let backgroundRefs = Array.isArray(input.backgroundRefs) ? input.backgroundRefs : [];
    const titleSeed = asText(input.title || project.title, 300);
    const questionSeed = asText(input.researchQuestion || project.research_question, 1000);
    const reqSecSet = (Array.isArray(input.sectionIds) && input.sectionIds.length)
      ? new Set(input.sectionIds.map((x) => String(x || "").trim().toLowerCase()))
      : (input.draftOption && input.draftOption.sectionId
        ? new Set([String(input.draftOption.sectionId).trim().toLowerCase()])
        : null);
    const needsBgRefs = !reqSecSet || reqSecSet.has("introduction") || reqSecSet.has("discussion");
    if (needsBgRefs && !backgroundRefs.length && input.fetchBackgroundRefs === true && env.RESEARCH_CONTACT_EMAIL) {
      backgroundRefs = await fetchBackgroundRefsForTopic(titleSeed, questionSeed, env, { targetCount: 10, limit: 12, budgetMs: 2600 });
    }
    manuscriptRefsContext = buildProjectReferences(bits, { datasetSource, backgroundRefs });
    const shared = buildManuscriptSharedContext(bits, input, manuscriptRefsContext);
    const {
      tokens, titleText, studyType, question, studyList, otherIncludedList,
      datasetSourceLine, backgroundList, prismaCtx, robCtx, gradeCtx, sensCtx,
      mcContext, heterogeneityNote, runSummaryLine,
    } = shared;
    const robSummary = robCtx.summaryText;
    const gradeSummary = gradeCtx.summaryText;
    const searchSummary = (bits.searches || []).length
      ? bits.searches.map((s) => {
          const when = monthYearLabel(s.date_to, s.created_ts);
          return (s.database || "database") + (s.result_count != null ? " (" + s.result_count + " records)" : "") + (when ? " [searched " + when + "]" : "");
        }).join(", ")
      : "";
    const partInfo = runParticipantInfo(bits.run, bits.studies);
    const runN = partInfo.allReported ? partInfo.knownTotal : null;
    const numberRule = tokens.length
      ? "For Abstract and Results, any statistical result must be one of the allowed {{run:...}} tokens. Do not invent or compute numbers. Never pair test and estimate tokens with '=' (never write {{run:id.test}}={{run:id.estimate}} or {{run:id.model}}={{run:id.estimate}}); write e.g. '{{run:id.test}} adjusted " + (bits.run && bits.run.measure ? bits.run.measure + " " : "") + "{{run:id.estimate}} (95% CI {{run:id.ciLower}} to {{run:id.ciUpper}})' using a {{run:id.model}} model. "
      : (savedResults
        ? "For Abstract and Results, report ONLY the exact values from the provided study inputs and saved analysis results below. Every number in every section must exist in the provided inputs; do not invent or alter any number. "
        : "Every number in every section must exist in the provided inputs; do not invent or compute statistical numbers if no analysis results are provided. ");
    const citationRule = (manuscriptRefsContext.list.length || manuscriptRefsContext.bgList.length)
      ? "To cite any study, dataset source, or background reference inline, write its exact [@key] token from the lists below (for example [@st_123] or [@rec_456]). Never write raw author-year citations instead of [@key] and never invent a key not listed below. " +
        (otherIncludedList ? "Cite ALL included studies and records using their exact [@key] tokens across Methods, Results, and Discussion. " : "") +
        (datasetSourceLine ? "Cite the dataset source using [@" + manuscriptRefsContext.datasetRef.key + "] in Methods and Discussion. " : "")
      : "";
    const isTrial = /\b(rct|randomi[sz]ed|clinical.?trial)\b/i.test(studyType) || !!(randJson || consortJson || ctriJson);
    const isMeta = /\b(systematic(?:[_-]review)?|meta-?analysis)\b/i.test(studyType) || !!tokens.length || bits.studies.length > 0;
    const isDiagnostic = !isTrial && !isMeta && /\bdiagnostic\b/i.test(studyType) && !/\breview\b|\bsynthesis\b/i.test(studyType);
    const prosperoObj = (bits.protocol && bits.protocol.prospero && typeof bits.protocol.prospero === "object") ? bits.protocol.prospero : null;
    const prosperoId = (prosperoObj && (prosperoObj.registrationNumber || prosperoObj.prosperoId || prosperoObj.id)) || "";
    const prosperoNotReg = !!(prosperoObj && prosperoObj.notRegistered && !prosperoId);
    const protoStatusNote = bits.protocolMeta
      ? ("Protocol version " + bits.protocolMeta.version + " (" + bits.protocolMeta.status + (bits.protocolMeta.lockedMonthYear ? ", locked " + bits.protocolMeta.lockedMonthYear : "") + ")" + (prosperoId ? ", registration " + prosperoId : (prosperoNotReg ? ", not registered in PROSPERO (do not contradict this with a registration placeholder)" : "")))
      : "";
    const boilerplateRule = "NEVER write negative boilerplate or defensive disclaimers such as 'No additional protocol, sample-size, randomisation or blinding, study-flow, ethics, or trial-registration details are asserted here' or 'The supplied study inputs did not include...'. " +
      "For metadata only the author can supply that is absent below (author names, affiliations, PROSPERO registration number, ethics approval number, funding, competing interests), use a clearly marked fill-in placeholder such as [Author: insert PROSPERO registration number] rather than inventing values. ";
    const hasSurvivalAnalysis = /\b(?:cox|kaplan[- ]meier|log-rank|schoenfeld|hazard ratio|time[- ]to[- ]event)\b/i.test(savedResults || "") ||
      !!(input.masterchart && input.masterchart.followUpRange && !/\bcross[- ]sectional\b|\bsurvey\b/i.test(studyType));
    const directives = DRAFT_OPTIONS.buildAskMaikDirectives(draftOpt, {
      isMeta,
      isTrial,
      hasMcSavedResults: !!(!isMeta && !isTrial && mcContext && savedResults),
      hasSurvival: hasSurvivalAnalysis,
    });
    const lengthRule = directives.lengthRule;
    const existingSecsContext = draftOpt.sectionId
      ? (Array.isArray(input.existingSections) && input.existingSections.length
        ? input.existingSections
        : (bits.sections || []).map((s) => ({ id: s.section_id, heading: s.heading, text: s.text })))
          .filter((s) => s && s.id && String(s.id).toLowerCase() !== draftOpt.sectionId && String(s.text || "").trim())
          .map((s) => "[" + (s.heading || s.id) + "]: " + String(s.text).slice(0, 350))
          .join("\n")
      : "";
    const hasLogisticInResults = /\blogistic regression\b|\bodds ratio\b|\bOR\s+\d/i.test(savedResults || "");
    const hasKaplanMeierInResults = /\b(?:kaplan[- ]meier|log-rank)\b/i.test(savedResults || "");
    const hasCoxInResults = /\bcox\b/i.test(savedResults || "");
    const hasForestPlotInResults = /\blogistic regression\b|\bcox\b/i.test(savedResults || "");
    const statMethodsGuidance = hasSurvivalAnalysis
      ? "statistical methods under `### Statistical analysis` (explicitly naming Mann-Whitney U or t-test for continuous variables and chi-square or Fisher's exact test for categorical variables rather than vague phrasing like 'tests underlying Table 1', " + (hasLogisticInResults ? "multivariable logistic and Cox regression with Efron approximation for ties, explicitly explaining why the adjustment covariates were selected and why logistic and Cox share the same adjustment set" : "multivariable Cox proportional-hazards regression with Efron approximation for ties, explicitly explaining why the adjustment covariates were selected") + ", Schoenfeld proportional-hazards check using Kaplan-Meier time transformation, and ending with the exact single sentence 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).' — never write internal version codenames like 'rod2' or StewardMD/MaiK)"
      : "statistical methods under `### Statistical analysis` (explicitly naming the exact tests used in the primary analysis such as Mann-Whitney U or t-test, chi-square or Fisher's exact test, multivariable logistic regression, linear regression, or Spearman/Pearson correlation, explaining why adjustment covariates were selected, and ending with the exact single sentence 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).' — never write internal version codenames like 'rod2' or StewardMD/MaiK; do NOT mention or apologise for missing Cox regression, survival analysis, or Schoenfeld checks)";
    const declObsGuidance = datasetSourceLine
      ? "Include a Declarations section with an explicit public de-identified dataset ethics statement (plus [Author: confirm institutional ethics exemption if required]), funding, competing interests, data availability, and author contributions ([Author: ...] placeholders). "
      : "Include a Declarations section covering institutional ethics committee approval and participant informed consent (using the supplied IEC details or [Author: insert IEC approval number]), funding, competing interests, data availability, and author contributions ([Author: ...] placeholders); do NOT claim the data came from a public dataset. ";
    const designGuidance = isTrial
      ? "Follow CONSORT 2025 reporting for randomised controlled trials using all study details provided in Plan, Sample Size, Protocol, Randomisation & Blinding, CONSORT flow, Ethics (IEC), Trial Registration (CTRI), and Notes. " +
        "In the Abstract (structured: Background, Methods, Results, Conclusions), state trial design, randomisation/blinding, intervention vs comparator, primary outcome, exact numbers randomised and analysed per arm, primary and key secondary outcomes with effect estimates/CIs/p-values, and trial registration number if supplied. " +
        "In Methods, organize with markdown subheadings (`### Trial design and setting`, `### Participants and eligibility criteria`, `### Intervention and outcomes`, `### Sample size`, `### Randomisation and blinding`, `### Statistical analysis`) covering: (1) trial design and allocation ratio; (2) setting, locations, and participant eligibility criteria (or [Author: insert setting and recruitment dates] if not supplied); (3) intervention and comparator dosing, schedule, and co-interventions; (4) prespecified primary and secondary outcomes with timepoints; (5) sample size determination using the supplied inputs; (6) random sequence generation (method, block sizes, allocation ratio, and strata from Randomisation); (7) allocation concealment mechanism (sequentially numbered opaque sealed envelopes or central concealment from Randomisation); (8) randomisation implementation (independent list keeper generating sequence vs clinicians enrolling and assigning participants); (9) exact groups blinded and masking method (never vague labels alone); and (10) " + statMethodsGuidance + ", plus analysis population (intention-to-treat vs per-protocol) and harms assessment. " +
        "In Results, organize with markdown subheadings (`### Participant flow`, `### Baseline characteristics`, `### Primary and secondary outcomes`, `### Harms and adverse events`) covering: CONSORT participant flow with exact screened, excluded, randomised, allocated, lost/discontinued, and analysed counts" + (consortJson ? " (referencing Figure 1)" : "") + ", a clean markdown pipe Table 1 for baseline demographic and clinical balance by arm, primary and secondary outcomes reporting counts, medians/means, effect measures (RR/OR/mean or median difference) with 95% CIs and p-values (format as p < 0.001 rather than p = 0.000), adjusted regression results" + (hasForestPlotInResults ? " (Table 2 and Figure " + (consortJson ? "2" : "1") + ")" : "") + ", and adverse events/harms (or state that systematic adverse-event data were not captured in the clinical dataset). " +
        "In Discussion, organize with the 5 BMJ/ICMJE markdown subheadings (`### Principal findings`, `### Comparison with existing literature`, `### Mechanisms and clinical implications`, `### Strengths and limitations`, `### Conclusions`) interpreting findings in context of prior trials (citing [@key]), limitations, and generalisability. " +
        "Include a Declarations section with Ethics approval (IEC), Trial registration (CTRI), Informed consent, Funding, Competing interests, Data availability (de-identified participant data availability statement; never omit Data availability), Authors and affiliations, and Author contributions (using [Author: ...] placeholders only for unsupplied metadata). "
      : (isMeta
        ? "Follow PRISMA 2020 reporting for systematic reviews and meta-analyses. Do NOT report missing randomisation, blinding, CONSORT flow, or CTRI trial registration unless supplied. Use all study details provided in Protocol, Searches, PRISMA Flow, Studies, Risk of Bias, GRADE certainty, Sensitivity/Reporting Bias, Ethics, and Notes. " +
          "In the Abstract (structured: Background, Objectives, Methods, Results, Conclusion), ALWAYS include both the database search month AND four-digit year (e.g. November 2026), number of pooled trials (e.g. 'four trials', WITHOUT putting ({{run:id.k}}) in parentheses after it) and total included studies, total pooled participants ({{run:id.n}} when available; if participant totals were not reported for all trials, state 'participant totals were not reported for all trials' and give the known total for those that reported them, without claiming the pooled estimate is missing), pooled estimate with 95% CI using the exact {{run:...}} tokens (do not repeat 'random-effects' before {{run:id.model}}), heterogeneity, GRADE certainty, and NO [@key] citations. " +
          "In Methods, organize with markdown subheadings (`### Protocol and eligibility criteria`, `### Information sources and search strategy`, `### Selection and data collection`, `### Risk of bias and certainty assessment`, `### Statistical synthesis`) covering: (1) protocol & registration (cite protocol status/PROSPERO ID or [Author: insert PROSPERO registration number]); (2) PICO eligibility criteria; (3) information sources with search dates (month/year) and note that full search strings are in the Appendix; (4) selection process (deduplication, screening workflow); (5) data collection & data items; (6) RoB 2 assessment across 5 domains; (7) effect measures and synthesis (REML + Knapp-Hartung, Cochran's Q, and exact Higgins-Thompson I^2 = tau^2 / (tau^2 + s^2) vs Q-based fixed-effect I^2 = max(0, (Q - df)/Q); state when trial-level CIs or directional standardisations are computed from extracted 2x2 counts via Wald log-RR or reciprocal RR, and cite software ONCE as 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).'); (8) sensitivity analyses (leave-one-out, fixed-effect comparison); (9) reporting bias assessment (Egger/funnel threshold k >= 10); and (10) GRADE certainty assessment across 5 domains. " +
          "In Results, cover: PRISMA selection flow, study characteristics summary (referencing Appendix and explicitly stating why non-pooled included studies were summarised qualitatively rather than pooled, e.g. missing extractable dichotomous primary-outcome data), RoB 2 domain and overall results, individual trial and pooled outcome results (using the exact {{run:...}} tokens; never say the primary pooled estimate is unavailable when a saved run is present; if a trial quote includes event counts or percentages without arm denominators, include those quoted event counts/percentages consistently in Results; when a trial's pooled/Table-1 effect (e.g. RR 0.266, 95% CI 0.09 to 0.788) is the directional standardisation of a paper-printed opposite-direction RR (e.g. 3.76) or uses exact Wald 2x2 CIs, explicitly state BOTH the direction-standardised pooled value and the paper-printed value so Results never contradict Table 1 or Figure 4), leave-one-out and fixed-effect sensitivity results, reporting bias (or why omitted when k < 10), and GRADE Summary of Findings prose. " +
          "Include a Declarations section covering ethics (aggregate published data), funding, competing interests, data availability, authors and affiliations, and author contributions (with [Author: ...] fill-in placeholders where needed). "
        : (isDiagnostic
          ? "This is a primary diagnostic accuracy study (" + (studyType || "Diagnostic Accuracy Study") + ") following STARD 2015 reporting principles. Do NOT expect or mention randomisation, blinding of treatment allocation, CONSORT flow, or PROSPERO registration unless provided below. " +
            "Use all supplied details from Plan, Sample Size, Protocol, Master Chart Variable Summary, Ethics (IEC), and Notes. " +
            "In Abstract (structured: Background, Methods, Results, Conclusion), identify the report as a diagnostic accuracy study, name the index test(s) and reference standard, state total sample size and reference-positive count, and report AUC (95% CI), Youden cut-offs, sensitivity, and specificity. " +
            "In Methods, organize with markdown subheadings (`### Study design and setting`, `### Participants and eligibility criteria`, `### Index test and reference standard`, `### Sample size`, `### Statistical analysis`) covering STARD Items 5-18: prospective vs retrospective design, consecutive/random sampling, setting and enrolment dates, eligibility criteria, technical details of index test(s) and reference standard (plus rationale for the reference standard), whether index and reference readers were blinded to each other's results, pre-specified vs exploratory Youden cut-offs, handling of indeterminate/missing results, sample size calculation (Buderer formula), and statistical methods (ROC curves with DeLong 95% CIs, paired DeLong comparison if multiple tests, Clopper-Pearson exact 95% CIs for sensitivity/specificity, PPV/NPV, likelihood ratios LR+/LR-, and ending with 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).'). " +
            "In Results, cover STARD Items 19-25: participant flow" + (input.strobe ? " (referencing Figure 1, STARD participant flow diagram)" : "") + ", baseline demographic and clinical characteristics (Table 1), disease severity and alternative diagnoses, time interval between index test and reference standard, 2x2 cross-tabulation (TP, FP, FN, TN) and diagnostic accuracy estimates with 95% CIs (Table 2), ROC curve (Figure " + (input.strobe ? "2" : "1") + "), and any adverse events (or state that none occurred). Preserve ALL exact counts, AUCs, cut-offs, CIs, sensitivities, specificities, PPV/NPV, LR+/LR-, and DeLong p-values from the primary analyses. " +
            "In Discussion, organize with the 5 BMJ/ICMJE subheadings (`### Principal findings`, `### Comparison with existing literature`, `### Mechanisms and clinical implications`, `### Strengths and limitations`, `### Conclusions`) covering spectrum bias, exploratory Youden cut-off optimism, single-centre setting, comparison with prior studies (using [@key]), and triage/rule-in/rule-out utility. Always format exact zero p-values as p < 0.001, never p = 0.000. " +
            declObsGuidance + "Include protocol access and registration details (or note non-registration). "
          : "This is an observational study (" + (studyType || "observational") + ") following STROBE reporting principles. Do NOT expect or mention randomisation, blinding, CONSORT flow, or CTRI trial registration as missing, and do NOT include PROSPERO registration, unless provided below. " +
            "Use all study details from Plan, Sample Size, Protocol, Cohort Variable Summary, Dataset Source, Ethics (IEC), and Notes. " +
            "In Methods, organize with markdown subheadings (`### Study design and setting`, `### Participants and eligibility criteria`, `### Variables, data sources, and outcomes`, `### Sample size`, `### Statistical analysis`) covering STROBE items: setting and dates/follow-up (or [Author: insert setting and enrolment dates] if not supplied), eligibility criteria, " + (datasetSourceLine ? ("data source (cite [@" + manuscriptRefsContext.datasetRef.key + "])") : "data source") + ", exact variable definitions with units (never raw snake_case), sources of bias, sample size and events per variable (EPV), missing-data handling (exact missing counts), and " + statMethodsGuidance + ". " +
            "In Results, organize with markdown subheadings (`### Participant flow and baseline characteristics`, `### Primary and multivariable analyses`" + (hasSurvivalAnalysis ? ", `### Survival and sensitivity analyses`" : "") + ") covering: participants" + (hasSurvivalAnalysis ? " and follow-up duration" : "") + ", a clean markdown pipe Table 1 for descriptive baseline characteristics, outcome counts, main results reporting BOTH unadjusted (bivariable/crude) and adjusted estimates with 95% CIs and p-values (ALWAYS format as p < 0.001, never p = 0.000)" + (hasCoxInResults ? " (Table 2)" : "") + ", " + (hasSurvivalAnalysis ? "proportional hazards check, and sensitivity/other analyses. Preserve ALL variables, counts, unadjusted and adjusted estimates, confidence intervals, p-values, EPV, and Schoenfeld results from the primary analysis results without omitting rows or covariates. " : "and sensitivity/other analyses. Preserve ALL variables, counts, unadjusted and adjusted estimates, confidence intervals, p-values, and EPV from the primary analysis results without omitting rows or covariates. ") + (input.strobe ? "Reference Figure 1 (STROBE participant flow diagram) in Results. " : "") + (hasForestPlotInResults ? ("Reference Figure " + (input.strobe ? "2" : "1") + " (Forest plot of adjusted effect estimates) in Results. ") : "") + (hasKaplanMeierInResults ? ("Reference Figure " + ((input.strobe ? 1 : 0) + (hasForestPlotInResults ? 1 : 0) + 1) + " (Kaplan-Meier survival curve with numbers at risk) in Results. ") : "") +
            "In Discussion, organize with the 5 BMJ/ICMJE markdown subheadings (`### Principal findings`, `### Comparison with existing literature`, `### Mechanisms and clinical implications`, `### Strengths and limitations`, `### Conclusions`) covering key results, comparison with prior studies (using [@key]), limitations, cautious non-causal interpretation, and generalisability. " +
            declObsGuidance + "Do NOT include PROSPERO registration or clinical trial registration in Declarations. "));
    system = "You draft an IMRaD medical research manuscript (Abstract, Introduction, Methods, Results, Discussion, Declarations) formatted to top-tier peer-reviewed journal standards (The BMJ, PLOS Medicine, JAMA). " +
      (Array.isArray(input.sectionIds) && input.sectionIds.length
        ? ("Return ONLY JSON {title, keywords, keyPoints, sections:[{id, heading, text}]} including ONLY the requested section ids: " + input.sectionIds.join(", ") + ". Keep each requested section complete and substantive, omitting unrequested section ids. ")
        : "Return ONLY JSON {title, keywords, keyPoints, sections:[{id, heading, text}]} where keywords is an array of 3 to 6 short MeSH-style terms, keyPoints is an array of 3 concise clinical takeaway bullets grounded in the exact study results, and id is one of abstract, introduction, methods, results, discussion, declarations. ") +
      designGuidance +
      REAL_PAPER_BRAND_HYGIENE_RULE +
      directives.depthRule +
      directives.journalRule +
      directives.sectionFocusRule +
      lengthRule +
      boilerplateRule +
      citationRule +
      "Cite 10 to 20 verified PubMed references in Introduction and Discussion when provided below. Never write that details were not provided when those fields are supplied below. " +
      numberRule +
      "Do not invent citations, patient identifiers, or unverified claims.";
    const needResultsInPrompt = !reqSecSet || reqSecSet.has("results");
    const promptSavedResults = (savedResults && !(isMeta && tokens.length && !input.savedResults))
      ? (needResultsInPrompt ? savedResults : asText(savedResults, 3500))
      : "";
    prompt = "Title: " + titleText +
      "\nStudy type: " + studyType +
      "\nResearch question: " + question +
      "\nDrafting option: " + draftOpt.label +
      (journalId ? "\nTarget journal: " + (draftOpt.journalSpec ? draftOpt.journalSpec.name : journalId) + (draftOpt.articleType ? " (" + draftOpt.articleType + ")" : "") : "") +
      (existingSecsContext ? "\nExisting manuscript sections (for consistency):\n" + existingSecsContext : "") +
      (protoStatusNote ? "\nProtocol status: " + protoStatusNote : "") +
      (planJson ? "\nPlan & sample size: " + planJson : "") +
      (mergedProto && mergedProto !== "{}" ? "\nProtocol: " + mergedProto : "") +
      (randJson ? "\nRandomisation & blinding: " + randJson : "") +
      (consortJson ? "\nCONSORT participant flow: " + consortJson : "") +
      (strobeJson ? "\nSTROBE participant flow: " + strobeJson : "") +
      (iecJson ? "\nEthics approval (IEC): " + iecJson : "") +
      (ctriJson ? "\nTrial registration (CTRI): " + ctriJson : "") +
      (searchSummary ? "\nDatabase searches: " + searchSummary : "") +
      (prismaCtx.summaryText ? "\n" + prismaCtx.summaryText : "") +
      (robSummary ? "\nRisk of bias summary: " + robSummary : "") +
      (gradeSummary ? "\nGRADE certainty summary: " + gradeSummary : "") +
      (runSummaryLine ? "\n" + runSummaryLine : "") +
      (runN != null ? "\nTotal pooled participants across analysed trials: " + runN : "") +
      (heterogeneityNote ? "\n" + heterogeneityNote : "") +
      (sensCtx.summaryText ? "\n" + sensCtx.summaryText : "") +
      (mcContext && (needResultsInPrompt || !promptSavedResults) ? "\nCohort variable summary:\n" + mcContext : "") +
      (datasetSourceLine ? "\nDataset source (cite using its [@key]):\n" + datasetSourceLine : "") +
      (notes ? "\nAdditional study notes: " + notes : "") +
      "\nAllowed result tokens (use these exact strings, do not invent numbers): " + (tokens.join(", ") || "(none saved yet)") +
      (promptSavedResults ? "\nPrimary statistical analysis outputs:\n" + promptSavedResults : "") +
      (studyList ? "\nExtracted included studies (cite by [@key]):\n" + studyList : "") +
      (otherIncludedList ? "\nAdditional included records in review (cite by [@key]):\n" + otherIncludedList : "") +
      (backgroundList ? "\nVerified PubMed background references for Introduction/Discussion (cite by [@key]):\n" + backgroundList : "");
    manuscriptDraftCtx = {
      isMeta,
      isTrial,
      studyType,
      titleText,
      question,
      datasetSourceLine,
      iecJson,
      tokens,
      mcContext,
      heterogeneityNote,
      prismaSummary: prismaCtx.summaryText,
      runSummaryLine,
      robSummary,
      gradeSummary,
      sensSummary: sensCtx.summaryText,
      studyList,
      otherIncludedList,
      backgroundList,
      prismaNums: prismaCtx.allowedNums,
      robNums: robCtx.allowedNums,
      gradeNums: gradeCtx.allowedNums,
      sensNums: sensCtx.allowedNums,
      appendixText: isMeta ? buildMetaAppendixText(bits, manuscriptRefsContext) : "",
      fallbackDeclarations: buildFallbackDeclarations(isMeta, isTrial, datasetSourceLine, iecJson),
      draftOption: draftOpt,
      directives,
    };
  }

  const hasSectionSplit = task === "manuscript_draft" && (
    (Array.isArray(input.sectionIds) && input.sectionIds.length > 0) ||
    Boolean(input.draftOption && input.draftOption.sectionId)
  );
  const callArgs = (task === "manuscript_draft" || task === "manuscript_expand")
    ? Object.assign({
        tier: "T2",
        maxOutputTokens: 4000,
        deadlineMs: task === "manuscript_draft"
          ? Math.max(8500, (hasSectionSplit ? 12500 : 14500) - (Date.now() - draftStartMs))
          : 25000,
      }, overrideArgs)
    : (task === "protocol" && input.richSynopsis === true
      ? Object.assign({ tier: "T2", maxOutputTokens: 5000 }, overrideArgs)
      : (task === "case_report_draft"
        ? Object.assign({ tier: "T2", maxOutputTokens: 4000, deadlineMs: 14500 }, overrideArgs)
        : overrideArgs));
  let out = await oneCall(ctx, projectId, task, system, prompt, callArgs);
  const canT1Fallback = out.error && (task === "manuscript_draft" || task === "case_report_draft") && !overrideArgs.model &&
    (out.error.status === 502 || out.error.status === 408 || out.error.status === 504 || out.error.status === 524) &&
    (Date.now() - draftStartMs) < 18000;
  if (canT1Fallback) {
    const leftMs = Math.max(9000, 26500 - (Date.now() - draftStartMs));
    out = await oneCall(ctx, projectId, task, system, prompt, Object.assign({}, overrideArgs, {
      tier: "T1",
      maxOutputTokens: 3200,
      deadlineMs: leftMs,
    }));
  }
  if (out.error) return out.error;
  let totalCostInr = out.costInr || 0;
  let totalCostMt = out.costMt != null ? out.costMt : inrToMt(totalCostInr);
  let usedModel = out.model;
  let parsed = extractJson(out.text);
  let draft = null;
  if (task === "protocol") {
    draft = protocolDraft(parsed);
    if (!draft) {
      const pRepair = prompt + "\n\nYour previous reply did not include all required JSON keys. Return ONLY one compact valid JSON object containing: title (non-empty string), pico: {population, intervention, comparison, outcome}, peco: null, eligibility (array of 2-6 strings), outcomes: {primary, secondary: []}, analysis: {measure, model}.";
      const pRetry = await oneCall(ctx, projectId, task, system, pRepair, Object.assign({ tier: "T1", maxOutputTokens: 1800 }, overrideArgs));
      if (!pRetry.error) {
        totalCostInr += pRetry.costInr || 0;
        totalCostMt += pRetry.costMt != null ? pRetry.costMt : inrToMt(pRetry.costInr || 0);
        usedModel = pRetry.model || usedModel;
        draft = protocolDraft(extractJson(pRetry.text));
      }
    }
    if (draft && Array.isArray(protocolRefsOut) && protocolRefsOut.length) {
      draft.references = protocolRefsOut.slice(0, 15);
    }
  }
  else if (task === "search_query") draft = searchDraft(parsed);
  else if (task === "title_abstract") draft = titleDraft(parsed);
  else if (task === "iec_application") draft = iecDraft(parsed);
  else if (task === "consent_form") draft = consentDraft(parsed, input.language);
  else if (task === "ctri_fields") {
    draft = ctriDraft(parsed);
    if (!draft) {
      const repairPrompt = prompt + "\n\nYour previous response did not match the required JSON shape. Return ONLY one valid JSON object with non-empty strings for publicTitle, scientificTitle, and primaryOutcome: {\"outcome\": \"...\", \"timepoint\": \"...\"}.";
      const retryOut = await oneCall(ctx, projectId, task, system, repairPrompt, overrideArgs);
      if (retryOut.error) return retryOut.error;
      totalCostInr += retryOut.costInr || 0;
      totalCostMt += retryOut.costMt != null ? retryOut.costMt : inrToMt(retryOut.costInr || 0);
      usedModel = retryOut.model || usedModel;
      draft = ctriDraft(extractJson(retryOut.text));
    }
  }
  else if (task === "publication_consent") draft = publicationConsentDraft(parsed, input.language);
  else if (task === "case_report_draft") {
    draft = caseReportDraft(parsed, caseReportRefsContext);
    if (!draft) {
      const crRepairPrompt = prompt + "\n\nYour previous JSON response was incomplete or truncated before closing all required keys. Return ONLY one COMPLETE valid JSON object {sections:{title, keywords, abstract, introduction, casePresentation, timeline, discussion, conclusion, patientPerspective, learningPoints}} keeping prose focused so the entire JSON fits well inside 3,200 output tokens with non-empty strings for title, abstract, introduction, casePresentation, discussion, and conclusion.";
      const crRetry = await oneCall(ctx, projectId, task, system, crRepairPrompt, Object.assign({ tier: "T2", maxOutputTokens: 3800, deadlineMs: 24000 }, overrideArgs));
      if (!crRetry.error) {
        totalCostInr += crRetry.costInr || 0;
        totalCostMt += crRetry.costMt != null ? crRetry.costMt : inrToMt(crRetry.costInr || 0);
        usedModel = crRetry.model || usedModel;
        draft = caseReportDraft(extractJson(crRetry.text), caseReportRefsContext);
      }
    }
    if (draft && caseReportRefsContext && caseReportRefsContext.bgList && caseReportRefsContext.bgList.length) {
      const crCited = new Set();
      for (const k of ["introduction", "casePresentation", "timeline", "discussion", "conclusion"]) {
        for (const cid of citeIds(draft.sections[k] || "")) crCited.add(cid);
      }
      const crRefsOut = [];
      for (const bg of caseReportRefsContext.bgList) {
        if (crCited.has(bg.key) || crCited.has("k:" + bg.key)) crRefsOut.push(bg);
      }
      if (crRefsOut.length) draft.references = crRefsOut;
    }
    if (draft && caseReportDraftOpt) {
      draft.draftOption = {
        lengthMode: caseReportDraftOpt.lengthMode,
        journalId: caseReportDraftOpt.journalId || "",
        articleType: caseReportDraftOpt.articleType || "",
        sectionId: caseReportDraftOpt.sectionId || "",
      };
      if (caseReportDraftOpt.journalSpec && DRAFT_OPTIONS && typeof DRAFT_OPTIONS.checkJournalLimits === "function") {
        const crLim = DRAFT_OPTIONS.checkJournalLimits({
          sections: [
            { id: "abstract", text: draft.sections.abstract || "" },
            { id: "introduction", text: draft.sections.introduction || "" },
            { id: "casePresentation", text: draft.sections.casePresentation || "" },
            { id: "discussion", text: draft.sections.discussion || "" },
            { id: "conclusion", text: draft.sections.conclusion || "" },
          ],
          references: Array.isArray(draft.references) ? draft.references : [],
        }, caseReportDraftOpt.journalSpec, caseReportDraftOpt.articleType);
        if (crLim && crLim.warnings && crLim.warnings.length) {
          draft.warnings = crLim.warnings;
        }
      }
    }
  }
  else if (task === "manuscript_expand") {
    const expArr = extractExpandSections(parsed);
    const expSections = [];
    const hasKnownRefs = !!(manuscriptRefsContext && manuscriptRefsContext.byKey && manuscriptRefsContext.byKey.size);
    const measureByRunId = bits.run && bits.run.id && bits.run.measure ? { [bits.run.id]: bits.run.measure } : {};
    const expAllowedNums = expArr.some((es) => es.id === "results")
      ? computeDraftAllowedNumbers(bits, input, manuscriptDraftCtx, project)
      : null;
    const EXPAND_HEADINGS = { introduction: "Introduction", methods: "Methods", results: "Results", discussion: "Discussion" };
    for (const es of expArr) {
      const eid = es.id;
      const norm = normalizePairedRunTokens(es.text, measureByRunId);
      const rawSafe = asText(norm, 16000);
      const numChecked = (eid === "results" && expAllowedNums) ? stripBareNumbers(rawSafe, expAllowedNums) : rawSafe;
      const cleanedBase = noEmDash(stripDraftBoilerplate(numChecked));
      const sanitized = hasKnownRefs ? sanitizeDraftCitations(cleanedBase, manuscriptRefsContext.byKey) : cleanedBase;
      const cleaned = limitRepeatedSectionCitations(sanitized, {
        isMeta: expandIsMeta,
        datasetKey: manuscriptRefsContext && manuscriptRefsContext.datasetRef ? manuscriptRefsContext.datasetRef.key : "",
        sectionId: eid,
      });
      if (cleaned) {
        expSections.push({
          id: eid,
          heading: EXPAND_HEADINGS[eid] || "Discussion",
          text: cleaned,
        });
      }
    }
    if (expSections.length) {
      const refsOut = manuscriptRefsContext && Array.isArray(manuscriptRefsContext.list)
        ? manuscriptRefsContext.list.slice()
        : [];
      const seenK = new Set(refsOut.map((r) => r.key));
      const cited = new Set();
      for (const sec of expSections) {
        for (const k of citeIds(sec.text)) cited.add(k);
      }
      for (const bg of ((manuscriptRefsContext && manuscriptRefsContext.bgList) || [])) {
        if ((cited.has(bg.key) || cited.has("k:" + bg.key)) && !seenK.has(bg.key)) {
          seenK.add(bg.key);
          refsOut.push(bg);
        }
      }
      draft = { sections: expSections, ...(refsOut.length ? { references: refsOut } : {}) };
    }
  }
  else if (task === "manuscript_draft") {
    let needsClientExpand = false;
    let expandTargetsObj = null;
    const pMap = extractDraftSectionMap(parsed);
    const ctxDraftOpt = manuscriptDraftCtx && manuscriptDraftCtx.draftOption;
    const ctxDirectives = manuscriptDraftCtx && manuscriptDraftCtx.directives;
    const allowExpand = !(Array.isArray(input.sectionIds) && input.sectionIds.length) && !(ctxDraftOpt && (ctxDraftOpt.sectionId || !ctxDraftOpt.needsExpand));
    const introTrig = (ctxDirectives && ctxDirectives.expandIntroTrigger) || 350;
    const methTrig = (ctxDirectives && ctxDirectives.expandMethodsTrigger) || 450;
    const resTrig = (ctxDirectives && ctxDirectives.expandResultsTrigger) || 380;
    const discTrig = (ctxDirectives && ctxDirectives.expandDiscTrigger) || 950;
    const introMinAccept = Math.max(200, introTrig - 20);
    const discMinAccept = Math.max(500, discTrig - 50);
    if (allowExpand && pMap && manuscriptDraftCtx) {
      let introW = wordCount(pMap.get("introduction") || "");
      let methW = wordCount(pMap.get("methods") || "");
      let resW = wordCount(pMap.get("results") || "");
      let discW = wordCount(pMap.get("discussion") || "");
      let totW = 0;
      for (const txt of pMap.values()) totW += wordCount(txt);
      const needMeth = methW > 0 && methW < methTrig;
      const needRes = resW > 0 && resW < resTrig;
      if (totW >= 120 && (introW < introTrig || discW < discTrig || needMeth || needRes)) {
        expandTargetsObj = {
          introduction: introW < introTrig,
          methods: needMeth,
          results: needRes,
          discussion: discW < discTrig,
        };
        /* Guard against Cloudflare Pages ~30s origin timeout: only run a second
         * LLM call inline when Call 1 finished near-instantly (< 2s, e.g. unit
         * tests); in live calls let the client issue manuscript_expand in its
         * own 30s request window. */
        const elapsedMs = Date.now() - draftStartMs;
        if (elapsedMs < 2000) {
          const expPrompt = buildManuscriptExpandPrompt({
            titleText: manuscriptDraftCtx.titleText,
            studyType: manuscriptDraftCtx.studyType,
            question: manuscriptDraftCtx.question,
            initialIntro: pMap.get("introduction") || "",
            draftedMethods: pMap.get("methods") || "",
            draftedResults: pMap.get("results") || "",
            initialDiscussion: pMap.get("discussion") || "",
            prismaSummary: manuscriptDraftCtx.prismaSummary,
            runSummaryLine: manuscriptDraftCtx.runSummaryLine,
            heterogeneityNote: manuscriptDraftCtx.heterogeneityNote,
            robSummary: manuscriptDraftCtx.robSummary,
            gradeSummary: manuscriptDraftCtx.gradeSummary,
            sensSummary: manuscriptDraftCtx.sensSummary,
            mcContext: manuscriptDraftCtx.mcContext,
            tokens: manuscriptDraftCtx.tokens,
            datasetSourceLine: manuscriptDraftCtx.datasetSourceLine,
            studyList: manuscriptDraftCtx.studyList,
            otherIncludedList: manuscriptDraftCtx.otherIncludedList,
            backgroundList: manuscriptDraftCtx.backgroundList,
          });
          const expArgs = Object.assign({}, callArgs, { deadlineMs: Math.max(8000, 22000 - elapsedMs) });
          const expOut = await oneCall(ctx, projectId, task, manuscriptExpandSys(manuscriptDraftCtx.isMeta, ctxDirectives, { expandMethods: needMeth, expandResults: needRes }), expPrompt, expArgs);
          if (!expOut.error) {
            totalCostInr += expOut.costInr || 0;
            totalCostMt += expOut.costMt != null ? expOut.costMt : inrToMt(expOut.costInr || 0);
            usedModel = expOut.model || usedModel;
            const expSections = extractExpandSections(extractJson(expOut.text));
            if (expSections.length) {
              const root = unwrapDraftRoot(parsed);
              const HMAP = { introduction: "Introduction", methods: "Methods", results: "Results", discussion: "Discussion" };
              for (const es of expSections) {
                const eid = es.id;
                if (wordCount(es.text) > wordCount(pMap.get(eid) || "")) {
                  pMap.set(eid, es.text);
                  if (root && Array.isArray(root.sections)) {
                    const oldSec = root.sections.find((s) => s && String(s.id).toLowerCase() === eid);
                    if (oldSec) oldSec.text = es.text;
                    else root.sections.push({ id: eid, heading: HMAP[eid] || "Discussion", text: es.text });
                  } else if (root && root.sections && typeof root.sections === "object") {
                    root.sections[eid] = es.text;
                  } else if (root) {
                    root[eid] = es.text;
                  }
                }
              }
              introW = wordCount(pMap.get("introduction") || "");
              methW = wordCount(pMap.get("methods") || "");
              resW = wordCount(pMap.get("results") || "");
              discW = wordCount(pMap.get("discussion") || "");
              if (introW < introMinAccept || discW < discMinAccept) needsClientExpand = true;
            } else {
              needsClientExpand = true;
            }
          } else {
            needsClientExpand = true;
          }
        } else {
          needsClientExpand = true;
        }
      }
    }
    const allowedNumbers = computeDraftAllowedNumbers(bits, input, manuscriptDraftCtx, project);
    const measureByRunId = bits.run && bits.run.id && bits.run.measure ? { [bits.run.id]: bits.run.measure } : {};
    const searchYearSet = new Set();
    for (const bs of (bits.searches || [])) {
      const when = monthYearLabel(bs.date_to, bs.created_ts);
      const ym = when ? when.match(/\b(20\d{2})\b/) : null;
      if (ym) searchYearSet.add(ym[1]);
    }
    const singleSearchYear = searchYearSet.size === 1 ? Array.from(searchYearSet)[0] : "";
    draft = manuscriptDraft(parsed, project.title || input.title || "", allowedNumbers, manuscriptRefsContext || buildProjectReferences(bits), measureByRunId, {
      isMeta: !!(manuscriptDraftCtx && manuscriptDraftCtx.isMeta),
      searchYear: singleSearchYear,
      declarations: manuscriptDraftCtx ? manuscriptDraftCtx.fallbackDeclarations : "",
      appendix: manuscriptDraftCtx ? manuscriptDraftCtx.appendixText : "",
      appendixHeading: "Appendix: Search Strategies and Study Characteristics",
      stripProspero: !!(manuscriptDraftCtx && !manuscriptDraftCtx.isMeta && !manuscriptDraftCtx.isTrial),
      singleSectionId: ctxDraftOpt && ctxDraftOpt.sectionId ? ctxDraftOpt.sectionId : "",
      onlySectionIds: Array.isArray(input.sectionIds) && input.sectionIds.length ? input.sectionIds : null,
      draftOption: ctxDraftOpt || null,
    });
    if (!draft && (Date.now() - draftStartMs) < 18500) {
      const mdLeft = Math.max(8000, 26500 - (Date.now() - draftStartMs));
      const reqIdsNote = Array.isArray(input.sectionIds) && input.sectionIds.length
        ? input.sectionIds.join(", ")
        : (ctxDraftOpt && ctxDraftOpt.sectionId ? ctxDraftOpt.sectionId : "abstract, introduction, methods, results, discussion, declarations");
      const mdRepairPrompt = prompt + "\n\nYour previous reply did not return a complete valid JSON draft. Return ONLY one COMPLETE valid JSON object {title, keywords, keyPoints, sections:[{id, heading, text}]} containing non-empty text for: " + reqIdsNote + ", keeping JSON concise so it fits inside 3,000 output tokens.";
      const mdRetry = await oneCall(ctx, projectId, task, system, mdRepairPrompt, Object.assign({ tier: "T1", maxOutputTokens: 3200, deadlineMs: mdLeft }, overrideArgs));
      if (!mdRetry.error) {
        totalCostInr += mdRetry.costInr || 0;
        totalCostMt += mdRetry.costMt != null ? mdRetry.costMt : inrToMt(mdRetry.costInr || 0);
        usedModel = mdRetry.model || usedModel;
        const mdParsed2 = extractJson(mdRetry.text);
        if (mdParsed2) {
          draft = manuscriptDraft(mdParsed2, project.title || input.title || "", allowedNumbers, manuscriptRefsContext || buildProjectReferences(bits), measureByRunId, {
            isMeta: !!(manuscriptDraftCtx && manuscriptDraftCtx.isMeta),
            searchYear: singleSearchYear,
            declarations: manuscriptDraftCtx ? manuscriptDraftCtx.fallbackDeclarations : "",
            appendix: manuscriptDraftCtx ? manuscriptDraftCtx.appendixText : "",
            appendixHeading: "Appendix: Search Strategies and Study Characteristics",
            stripProspero: !!(manuscriptDraftCtx && !manuscriptDraftCtx.isMeta && !manuscriptDraftCtx.isTrial),
            singleSectionId: ctxDraftOpt && ctxDraftOpt.sectionId ? ctxDraftOpt.sectionId : "",
            onlySectionIds: Array.isArray(input.sectionIds) && input.sectionIds.length ? input.sectionIds : null,
            draftOption: ctxDraftOpt || null,
          });
        }
      }
    }
    if (draft && (needsClientExpand || (Array.isArray(input.sectionIds) && input.sectionIds.length))) {
      if (needsClientExpand) draft.needsExpansion = true;
      if (expandTargetsObj) draft.expandTargets = expandTargetsObj;
      draft.backgroundRefs = (manuscriptRefsContext && manuscriptRefsContext.bgList) || [];
    }
    if (draft && ctxDraftOpt) {
      draft.draftOption = {
        lengthMode: ctxDraftOpt.lengthMode,
        journalId: ctxDraftOpt.journalId || "",
        articleType: ctxDraftOpt.articleType || "",
        sectionId: ctxDraftOpt.sectionId || "",
      };
    }
  }
  if (!draft) return err(422, "invalid_draft", "MaiK did not return a draft that matched the required fields.", requestId);
  const stored = await storeDraft(ctx, projectId, task, draft, usedModel, totalCostInr);
  return respond(ctx, stored, usedModel, totalCostInr, totalCostMt);
}
