/* ResearchMD thesis topic discovery (ES module, server side).
 * One AI task proposes 3 to 5 candidate topics from a short intake. Every
 * candidate is then checked against Europe PMC: how many studies exist, how
 * many in the last 5 years, whether Indian data exists, and the closest real
 * PMIDs. A candidate with fewer than two verified PMIDs is dropped, so the
 * app never shows a gap statement backed only by a model's memory.
 *
 * Feasibility uses the same sample-size module as the Plan screen
 * (research-samplesize.js at the repo root, CommonJS). Journal suggestions use
 * the deterministic seed in _journals.js, not model-invented journal names.
 */
import sampleSize from "../../../research-samplesize.js";
import { runUserAi, extractJson } from "./_suggest.js";
import { countAndTop } from "./_connectors/europepmc.js";
import {
  countAndTop as pubmedCountAndTop,
  fetchRecords as pubmedSummaries,
} from "./_connectors/pubmed.js";
import { JOURNALS_CATALOGUE } from "./_journals.js";

const MAX_TOPICS = 5;
const MIN_TOPICS = 3;
const MAX_QUERY = 180;
const MIN_PAPERS = 2;

function str(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function bool(v) { return v === true; }
function intIn(v, lo, hi, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  const i = Math.round(n);
  return i >= lo && i <= hi ? i : dflt;
}

export function sanitizeIntake(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const res = r.resources && typeof r.resources === "object" ? r.resources : {};
  const exposure = Array.isArray(r.exposure)
    ? r.exposure.filter((x) => typeof x === "string" && x.trim()).map((x) => str(x, 40)).slice(0, 8)
    : [];
  return {
    course: str(r.course, 60),
    speciality: str(r.speciality, 80),
    subInterest: str(r.subInterest, 120),
    exposure,
    setting: str(r.setting, 40),
    monthlyCases: intIn(r.monthlyCases, 1, 100000, 0),
    resources: {
      lab: bool(res.lab),
      imaging: bool(res.imaging),
      followUp: bool(res.followUp),
      statistician: bool(res.statistician),
      funding: ["none", "small"].indexOf(res.funding) >= 0 ? res.funding : "none",
    },
    monthsLeft: intIn(r.monthsLeft, 1, 60, 12),
    preferredDesign: str(r.preferredDesign, 40) || "any",
    freeText: str(r.freeText, 600),
  };
}

export function intakeProblem(intake) {
  if (!intake.speciality) return "Add your speciality or the subject you are studying.";
  if (!intake.monthsLeft) return "Add how many months you have before submission.";
  if (!intake.monthlyCases) return "Add how many patients with these conditions you see in a month.";
  return "";
}

function intakeLines(intake) {
  return [
    "Course: " + (intake.course || "not given"),
    "Speciality: " + intake.speciality,
    "Sub-interest: " + (intake.subInterest || "not given"),
    "Clinical exposure: " + (intake.exposure.length ? intake.exposure.join(", ") : "not given"),
    "Setting: " + (intake.setting || "not given"),
    "Eligible patients per month: " + intake.monthlyCases,
    "Resources: lab " + (intake.resources.lab ? "yes" : "no") +
      ", imaging " + (intake.resources.imaging ? "yes" : "no") +
      ", follow-up " + (intake.resources.followUp ? "yes" : "no") +
      ", statistician " + (intake.resources.statistician ? "yes" : "no") +
      ", funding " + intake.resources.funding,
    "Months before submission: " + intake.monthsLeft,
    "Preferred design: " + intake.preferredDesign,
    "Own words: " + (intake.freeText || "none"),
  ];
}

/* The patient count is a hard ceiling, and resources are not negotiable. The
 * guide rejects a topic that needs tests the student cannot order or more
 * patients than they can see before submission, so the model is told the
 * arithmetic before it proposes anything. */
function feasibilityRule(intake) {
  const capacity = intake.monthlyCases * intake.monthsLeft;
  return "You can see about " + capacity + " patients in " + intake.monthsLeft + " months. " +
    "Do not propose a sample that needs more than that. " +
    (intake.monthsLeft < 6
      ? "With less than 6 months left, prefer a short cross-sectional study and choose a precision that fits these numbers. "
      : "") +
    (intake.resources.lab ? "" : "No lab tests are available: do not build the question on blood tests, cultures, histopathology or other laboratory results. ") +
    (intake.resources.imaging ? "" : "No imaging is available: do not require scans. ") +
    (intake.resources.funding === "none" ? "There is no funding: do not require paid tests or equipment. " : "") +
    "monthsNeeded must fit inside the time left.";
}

export function buildPrompt(intake) {
  return "Intake:\n" + intakeLines(intake).join("\n") +
    "\n\nPropose " + MIN_TOPICS + " feasible thesis topics (a fourth or fifth only if each stays short). " +
    "Each must be answerable with the patients and resources above in the time left. " +
    feasibilityRule(intake) + " " +
    "Use plain English. Do not name any paper, author, journal, DOI or PMID: the server verifies the literature separately. " +
    "searchQuery must be 3 to 8 plain literature keywords only (no quotes, brackets, boolean words, dates or names). " +
    "sample must use one kind: singleProportion {p, precision}, twoProportions {p1, p2}, caseControl {p0, or}, correlation {r}, or diagnosticAccuracy {sensitivity, specificity, prevalence, precision}. " +
    "Values must be realistic for this setting. ethicsRisk and costRisk are low, moderate or high.";
}

/* One top-up pass after the literature check. Candidates that were rejected
 * must not come back, and accepted titles are repeated so the model does not
 * waste the extra call on the same idea. Queries stay broader here: the usual
 * reason a candidate is dropped is that its keywords were too narrow to find
 * two real papers. */
export function buildTopUpPrompt(intake, acceptedTitles, rejectedTitles, need) {
  const avoid = []
    .concat((acceptedTitles || []).map((t) => "Already accepted: " + t))
    .concat((rejectedTitles || []).map((t) => "Rejected by the paper check: " + t));
  return "Intake:\n" + intakeLines(intake).join("\n") +
    "\n\n" + avoid.join("\n") +
    "\n\nPropose exactly " + Math.max(1, need) + " new feasible thesis topics. " +
    "Do not repeat any title above and do not suggest a near copy of a rejected title. " +
    "Use broader but still specific literature keywords so real papers exist, and use words likely to appear in paper titles. " +
    "Each must be answerable with the patients and resources above in the time left. " +
    feasibilityRule(intake) + " " +
    "Use plain English. Do not name any paper, author, journal, DOI or PMID: the server verifies the literature separately. " +
    "searchQuery must be 2 to 5 plain literature keywords only (no quotes, brackets, boolean words, dates or names). " +
    "sample must use one kind: singleProportion {p, precision}, twoProportions {p1, p2}, caseControl {p0, or}, correlation {r}, or diagnosticAccuracy {sensitivity, specificity, prevalence, precision}. " +
    "Values must be realistic for this setting. ethicsRisk and costRisk are low, moderate or high.";
}

const REFINE_MODES = ["narrower", "broader", "outcome"];

/* One refine call changes exactly one thing, so the student can see what the
 * change did to feasibility and novelty. The model still returns candidates
 * only; the same Europe PMC and PubMed checks run before anything is shown. */
export function buildRefinePrompt(intake, topic, mode, newOutcome) {
  const current = [
    "Current topic: " + topic.title,
    "Design: " + topic.design,
    "Population: " + (topic.population || "not given"),
    "Exposure: " + (topic.exposure || "not given"),
    "Comparator: " + (topic.comparator || "not given"),
    "Outcome: " + (topic.outcome || topic.primaryOutcome || "not given"),
    "Literature keywords: " + topic.searchQuery,
    "Gap: " + (topic.gap || "not given"),
  ].join("\n");
  let change = "";
  if (mode === "narrower") {
    change = "Make it narrower: one subgroup, one age band or one setting that this person can actually reach. " +
      "Keep the same question type and outcome. Do not make the population so small that data collection fails.";
  } else if (mode === "broader") {
    change = "Make it broader: widen the population or the setting so enough patients exist in the time left. " +
      "Keep the same question type and outcome. Do not turn it into a vague review.";
  } else {
    change = "Keep the population, exposure and design but replace the primary outcome with: " + newOutcome + ". " +
      "The new outcome must be measurable from the data this person can collect.";
  }
  return "Intake:\n" + intakeLines(intake).join("\n") +
    "\n\n" + current +
    "\n\n" + change +
    "\n\nPropose 1 or 2 refined topics. Each must be answerable with the patients and resources above in the time left. " +
    feasibilityRule(intake) + " " +
    "Use plain English. Do not name any paper, author, journal, DOI or PMID: the server verifies the literature separately. " +
    "searchQuery must be 3 to 8 plain literature keywords only (no quotes, brackets, boolean words, dates or names). " +
    "sample must use one kind: singleProportion {p, precision}, twoProportions {p1, p2}, caseControl {p0, or}, correlation {r}, or diagnosticAccuracy {sensitivity, specificity, prevalence, precision}. " +
    "Values must be realistic for this setting. ethicsRisk and costRisk are low, moderate or high.";
}

export function refineMode(mode) {
  const m = String(mode || "").toLowerCase();
  return REFINE_MODES.indexOf(m) >= 0 ? m : "";
}

export function titleKey(title) {
  return String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
}

export function dedupeCandidates(candidates, existingTitles) {
  const seen = {};
  for (const t of existingTitles || []) seen[titleKey(t)] = true;
  const out = [];
  for (const c of candidates || []) {
    const k = titleKey(c && c.title);
    if (!k || seen[k]) continue;
    seen[k] = true;
    out.push(c);
  }
  return out;
}

export const AI_SYSTEM = "You are a research guide for an Indian medical student or resident with little research experience. " +
  "Return ONLY JSON in the shape {\"topics\":[{\"title\",\"design\",\"population\",\"exposure\",\"comparator\",\"outcome\"," +
  "\"primaryOutcome\",\"searchQuery\",\"gap\",\"why\",\"monthsNeeded\",\"dataToCollect\",\"iecNeeds\"," +
  "\"ethicsRisk\",\"vulnerable\",\"intervention\",\"costRisk\",\"risks\",\"sample\"}]}. " +
  "title is a PICO or PECO style question, not a label. design is one of cross-sectional, cohort, case-control, " +
  "diagnostic accuracy, randomised trial, qualitative. gap is one short sentence on what is not yet known. " +
  "why is one short sentence explaining why it fits this person, in plain words. dataToCollect and risks are arrays " +
  "of short strings. monthsNeeded is an integer. Never invent a citation, number, author or DOI.";

function normDesign(d) {
  const t = String(d || "").toLowerCase();
  if (t.indexOf("random") >= 0 || t.indexOf("trial") >= 0) return "rct";
  if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return "case_control";
  if (t.indexOf("cohort") >= 0) return "cohort";
  if (t.indexOf("diagnostic") >= 0) return "diagnostic_accuracy";
  if (t.indexOf("qualitative") >= 0) return "qualitative";
  return "cross_sectional";
}

export function studyTypeFor(design) {
  const d = normDesign(design);
  if (d === "rct") return "Randomized Controlled Trial";
  if (d === "case_control") return "Case-control study";
  if (d === "cohort") return "Cohort study";
  return "Observational Study";
}

function riskScore(risk) {
  const r = String(risk || "").toLowerCase();
  if (r === "high") return 40;
  if (r === "moderate" || r === "medium") return 65;
  return 85;
}

/* The sample-size module is the single source of truth used by the Plan
 * screen. Invalid assumptions return null rather than a guessed number. */
export function sampleSizeFor(sample) {
  const s = sample && typeof sample === "object" ? sample : {};
  const kind = String(s.kind || "").trim();
  try {
    let out = null;
    if (kind === "twoProportions") {
      out = sampleSize.twoProportions({ p1: Number(s.p1), p2: Number(s.p2), dropout: 0.1 });
      return { needed: out.totalWithDropout || out.total, paragraph: out.paragraph, method: out.formula };
    }
    if (kind === "caseControl") {
      out = sampleSize.caseControl({ p0: Number(s.p0), or: Number(s.or), dropout: 0.1 });
      if (!out || !out.ok) return null;
      return { needed: out.total, paragraph: out.cases + " cases and " + out.controls + " controls are needed.", method: out.method };
    }
    if (kind === "correlation") {
      out = sampleSize.correlation({ r: Number(s.r), dropout: 0.1 });
      return { needed: out.totalWithDropout || out.n, paragraph: out.paragraph, method: out.formula };
    }
    if (kind === "singleMean") {
      out = sampleSize.singleMean({ sd: Number(s.sd), precision: Number(s.precision), dropout: 0.1 });
      return { needed: out.totalWithDropout || out.n, paragraph: out.paragraph, method: out.formula };
    }
    if (kind === "diagnosticAccuracy" || kind === "diagnosticROC" || kind === "diagnostic_accuracy") {
      if (typeof sampleSize.diagnosticAccuracy === "function") {
        out = sampleSize.diagnosticAccuracy({
          sensitivity: Number(s.sensitivity != null ? s.sensitivity : (s.sens != null ? s.sens : 0.85)),
          specificity: Number(s.specificity != null ? s.specificity : (s.spec != null ? s.spec : 0.85)),
          prevalence: Number(s.prevalence != null ? s.prevalence : (s.prev != null ? s.prev : 0.30)),
          precision: Number(s.precision != null ? s.precision : 0.05),
          dropout: 0.1,
        });
        if (!out || !out.ok) return null;
        return { needed: out.totalWithDropout || out.n, paragraph: out.paragraph, method: out.method };
      }
    }
    out = sampleSize.singleProportion({ p: Number(s.p), precision: Number(s.precision), dropout: 0.1 });
    return { needed: out.totalWithDropout || out.n, paragraph: out.paragraph, method: out.formula };
  } catch (e) {
    return null;
  }
}

export function noveltyScore(last5) {
  const n = Number(last5);
  if (!Number.isFinite(n)) return 45;
  if (n <= 2) return 92;
  if (n <= 10) return 78;
  if (n <= 30) return 60;
  if (n <= 100) return 42;
  return 25;
}

export function feasibilityScore(needed, capacity) {
  if (!(needed > 0) || !(capacity > 0)) return 45;
  const ratio = needed / capacity;
  if (ratio <= 0.6) return 92;
  if (ratio <= 0.85) return 80;
  if (ratio <= 1) return 65;
  if (ratio <= 1.3) return 45;
  if (ratio <= 2) return 28;
  return 12;
}

/* Journals a first-time Indian thesis author can realistically target. The
 * catalogue is the same record set the Journals screen uses. Top-tier general
 * journals are excluded: a beginner's 200-patient ward study is desk-rejected
 * there, and a guide would call that suggestion naive. Indian, PubMed-indexed,
 * free-to-publish journals come first, with specialty matching on the journal
 * specialty field. */
const JOURNAL_STOP = {
  medicine: true, medical: true, health: true, care: true, general: true, journal: true,
  research: true, study: true, clinical: true, patient: true, patients: true, disease: true,
  diseases: true, hospital: true, indian: true, thesis: true, project: true, want: true,
  need: true, data: true, local: true, limited: true, available: true, district: true,
  tertiary: true, private: true,
};
const HIGH_TIER = { nejm: true, thelancet: true, jama: true, thebmj: true, annals_internal_med: true };

function journalWords(intake, gap) {
  const text = (String(intake.speciality || "") + " " + String(intake.subInterest || "") + " " +
    String(intake.freeText || "") + " " + String(gap || ""))
    .toLowerCase().replace(/paediatr/g, "pediatr").replace(/[^a-z0-9]+/g, " ");
  const seen = {};
  return text.split(" ").filter((w) => {
    if (w.length < 4 || JOURNAL_STOP[w] || seen[w]) return false;
    seen[w] = true;
    return true;
  });
}

export function pickJournals(design, intake, gap, limit = 3) {
  const d = normDesign(design);
  const words = journalWords(intake, gap);
  const scored = [];
  JOURNALS_CATALOGUE.forEach((j, idx) => {
    if (HIGH_TIER[j.id] || j.indexedPubMed !== true) return;
    const spec = String(j.specialty || "").toLowerCase().replace(/paediatr/g, "pediatr");
    let specHits = 0;
    for (const w of words) {
      if (spec.indexOf(w) >= 0) specHits++;
    }
    const broad = /general|internal|family/.test(spec);
    /* A cardiology or critical care journal is not a target for an unmatched
     * topic; broad-scope journals are the honest fallback. */
    if (!specHits && !broad) return;
    let score = specHits * 5;
    if (broad) score += 1;
    if (j.isIndian) score += 4;
    if (j.noFee) score += 2;
    if (j.openAccess) score += 1;
    if (j.indexedPubMed) score += 1;
    const types = (j.articleTypes || []).join(" ").toLowerCase();
    const wantsTrial = d === "rct" || d === "systematic_review";
    if (wantsTrial ? /trial|research|original/.test(types) : /original|research|observational|study/.test(types)) score += 2;
    scored.push({ name: j.name, score, idx });
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, limit).map((x) => x.name);
}

/* Search ranking sometimes puts unrelated case reports in the top rows. A
 * reading list is only useful if the titles are about the question, so at
 * least half of the plain query words (minimum two) must appear in the title.
 * This is a relevance filter on the same search, never a second search. */
const STOP_WORDS = {
  the: true, and: true, with: true, for: true, does: true, do: true, did: true,
  "in": true, of: true, on: true, to: true, at: true, by: true, from: true,
  vs: true, versus: true, among: true, between: true, after: true, before: true,
  is: true, are: true, was: true, were: true, a: true, an: true, or: true,
  how: true, what: true, whether: true, its: true, their: true,
};

export function queryWords(query) {
  const seen = {};
  return String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => {
    if (w.length < 3 || STOP_WORDS[w] || seen[w]) return false;
    seen[w] = true;
    return true;
  });
}

export function relevantRecords(query, records) {
  const words = queryWords(query);
  if (!words.length) return [];
  const need = Math.max(2, Math.ceil(words.length * 0.5));
  const scored = [];
  (records || []).forEach((r, i) => {
    const title = String((r && r.title) || "").toLowerCase().replace(/<[^>]*>/g, " ");
    let hits = 0;
    for (const w of words) {
      if (title.indexOf(w) >= 0) hits++;
    }
    if (hits >= need) scored.push({ r, hits, i });
  });
  scored.sort((a, b) => b.hits - a.hits || a.i - b.i);
  return scored.map((x) => x.r);
}

function cleanTitle(s) {
  return str(s, 300).replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function paperOf(r) {
  if (!r || typeof r !== "object") return null;
  const pmid = String(r.pmid || r.uid || "").trim();
  if (!pmid) return null;
  const isPubmed = !r.pmid && !!r.uid;
  let year = parseInt(r.pubYear, 10);
  if (!Number.isFinite(year) && isPubmed) {
    const ym = String(r.pubdate || r.epubdate || "").match(/[0-9]{4}/);
    if (ym) year = parseInt(ym[0], 10);
  }
  const authors = Array.isArray(r.authors)
    ? r.authors.map((a) => String((a && a.name) || "").trim()).filter(Boolean)
    : String(r.authorString || "").split(",").map((s) => s.trim()).filter(Boolean);
  let doi = str(r.doi, 120);
  if (!doi && isPubmed && Array.isArray(r.articleids)) {
    const hit = r.articleids.find((a) => a && a.idtype === "doi");
    if (hit) doi = str(hit.value, 120);
  }
  return {
    pmid,
    title: cleanTitle(r.title) || "Untitled record",
    journal: str(r.journalTitle || r.source || r.fulljournalname, 120),
    year: Number.isFinite(year) ? year : null,
    doi: doi.replace(/[.,;]+$/, ""),
    authors: authors.slice(0, 3),
  };
}

function cleanTopic(raw) {
  const t = raw && typeof raw === "object" ? raw : {};
  const title = str(t.title, 300);
  const gap = str(t.gap, 500);
  const searchQuery = str(t.searchQuery, MAX_QUERY)
    .replace(/[()\[\]"]/g, " ")
    .replace(/\b(AND|OR|NOT)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!title || !searchQuery || !gap) return null;
  const design = str(t.design, 60) || "cross-sectional";
  const sample = t.sample && typeof t.sample === "object" ? t.sample : {};
  return {
    title,
    design,
    population: str(t.population, 300),
    exposure: str(t.exposure, 300),
    comparator: str(t.comparator, 300),
    outcome: str(t.outcome, 300),
    primaryOutcome: str(t.primaryOutcome, 300),
    searchQuery,
    gap,
    why: str(t.why, 500),
    monthsNeeded: intIn(t.monthsNeeded, 1, 60, 12),
    dataToCollect: Array.isArray(t.dataToCollect) ? t.dataToCollect.map((x) => str(x, 120)).filter(Boolean).slice(0, 8) : [],
    iecNeeds: str(t.iecNeeds, 300),
    ethicsRisk: ["low", "moderate", "high"].indexOf(String(t.ethicsRisk || "").toLowerCase()) >= 0
      ? String(t.ethicsRisk).toLowerCase() : "moderate",
    vulnerable: bool(t.vulnerable),
    intervention: bool(t.intervention),
    costRisk: ["low", "moderate", "high"].indexOf(String(t.costRisk || "").toLowerCase()) >= 0
      ? String(t.costRisk).toLowerCase() : "moderate",
    risks: Array.isArray(t.risks) ? t.risks.map((x) => str(x, 200)).filter(Boolean).slice(0, 5) : [],
    sample,
  };
}

function epmcOpts(env, maxWaitMs) {
  const cap = Number.isFinite(maxWaitMs) ? Math.max(1200, maxWaitMs) : 4500;
  return {
    contactEmail: env.RESEARCH_CONTACT_EMAIL,
    timeoutMs: Math.min(3500, cap),
    maxRetries: 0,
    deadline: Date.now() + cap,
  };
}

function pmOpts(env, maxWaitMs) {
  const cap = Number.isFinite(maxWaitMs) ? Math.max(1500, maxWaitMs) : 5500;
  return {
    env,
    contactEmail: env.RESEARCH_CONTACT_EMAIL,
    timeoutMs: Math.min(4200, cap),
    maxRetries: 0,
    deadline: Date.now() + cap,
  };
}

/* Europe PMC already supplied these PMIDs, so this map is a second,
 * independent existence check through PubMed esummary, not a second search.
 * Free text the model wrote is never used here. */
export function verifyPapersAgainstPubmed(papers, records) {
  const uidSeen = {};
  for (const r of records || []) {
    const uid = String((r && r.uid) || "").trim();
    if (uid) uidSeen[uid] = true;
  }
  let hits = 0;
  const out = (papers || []).map((p) => {
    const ok = !!(p && p.pmid && uidSeen[String(p.pmid)]);
    if (ok) hits++;
    return Object.assign({}, p, { pubmedVerified: ok });
  });
  return { papers: out, hits };
}

async function checkPubmed(papers, env, pmFetch = pubmedSummaries) {
  if (!papers.length) return { papers, hits: 0, checked: false, source: "europepmc" };
  try {
    const recs = await pmFetch(papers.map((p) => p.pmid), pmOpts(env));
    const checked = verifyPapersAgainstPubmed(papers, recs);
    return {
      papers: checked.papers,
      hits: checked.hits,
      checked: true,
      source: checked.hits === papers.length ? "pubmed" : "europepmc",
    };
  } catch (e) {
    /* A PubMed outage must not hide real Europe PMC records, but the card
     * states plainly that only one database confirmed the PMIDs. */
    return {
      papers: papers.map((p) => Object.assign({}, p, { pubmedVerified: false })),
      hits: 0,
      checked: false,
      source: "europepmc",
    };
  }
}

function takePapers(records) {
  const papers = [];
  const seen = {};
  for (const r of records || []) {
    const p = paperOf(r);
    if (p && !seen[p.pmid]) { seen[p.pmid] = true; papers.push(p); }
    if (papers.length >= 3) break;
  }
  return papers;
}

export async function checkLiterature(topic, env, state = {}, io = {}) {
  const epmc = io.epmcCountAndTop || countAndTop;
  const pm = io.pmCountAndTop || pubmedCountAndTop;
  const pmFetch = io.pmSummaries || pubmedSummaries;
  const recentFrom = new Date(Date.now() - 5 * 365.25 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  let total = null;
  let last5 = null;
  let india = null;
  let epmcFailed = !!(state && state.epmcDown);
  let records = [];

  if (!epmcFailed) {
    const opts = epmcOpts(env, 4500);
    try {
      const head = await epmc(topic.searchQuery, {}, opts, 10);
      total = head.totalCount;
      records = relevantRecords(topic.searchQuery, head.records);
      if (records.length >= MIN_PAPERS) {
        const papers = takePapers(records);
        const [last5Res, indiaRes, pubmed] = await Promise.all([
          epmc(topic.searchQuery, { dateFrom: recentFrom }, epmcOpts(env, 3200), 1).catch(() => null),
          epmc(topic.searchQuery + ' AND AFF:"India"', {}, epmcOpts(env, 3200), 1).catch(() => null),
          checkPubmed(papers, env, pmFetch),
        ]);
        last5 = last5Res ? last5Res.totalCount : null;
        india = indiaRes ? indiaRes.totalCount : null;
        return {
          total, last5, india,
          papers: pubmed.papers,
          pmidCheck: pubmed.source,
          pubmedChecked: pubmed.checked,
          pubmedHits: pubmed.hits,
        };
      }
    } catch (e) {
      epmcFailed = true;
      if (state && typeof state === "object") state.epmcDown = true;
    }
  }

  /* Fallback to PubMed esearch + esummary when Europe PMC is unreachable or
   * its top-10 ranking lacked enough title-matching papers. */
  try {
    const pmHead = await pm(topic.searchQuery, {}, pmOpts(env, 5000), 10);
    const pmRecords = relevantRecords(topic.searchQuery, pmHead.records);
    const pmPapers = takePapers(pmRecords);
    if (pmPapers.length >= MIN_PAPERS || epmcFailed) {
      total = pmHead.totalCount;
      const [last5Res, indiaRes] = await Promise.all([
        pm(topic.searchQuery, { dateFrom: recentFrom }, pmOpts(env, 3500), 0).catch(() => null),
        pm(topic.searchQuery + " AND India[Affiliation]", {}, pmOpts(env, 3500), 0).catch(() => null),
      ]);
      last5 = last5Res ? last5Res.totalCount : null;
      india = indiaRes ? indiaRes.totalCount : null;
      const checked = verifyPapersAgainstPubmed(pmPapers, pmRecords);
      return {
        total, last5, india,
        papers: checked.papers,
        pmidCheck: epmcFailed ? "pubmed_only" : "pubmed",
        pubmedChecked: true,
        pubmedHits: checked.hits,
      };
    }
  } catch (e) {
    if (epmcFailed) return null;
  }

  const papers = takePapers(records);
  const pubmed = await checkPubmed(papers, env, pmFetch);
  return {
    total, last5, india,
    papers: pubmed.papers,
    pmidCheck: pubmed.source,
    pubmedChecked: pubmed.checked,
    pubmedHits: pubmed.hits,
  };
}

export function scoreTopic(topic, evidence, intake) {
  const ss = sampleSizeFor(topic.sample);
  const capacity = intake.monthlyCases * intake.monthsLeft;
  const feasibility = feasibilityScore(ss && ss.needed, capacity);
  const novelty = noveltyScore(evidence.last5);
  const ethics = riskScore(topic.ethicsRisk) - (topic.vulnerable ? 10 : 0) - (topic.intervention ? 15 : 0);
  const cost = 100 - (topic.costRisk === "high" ? 55 : topic.costRisk === "moderate" ? 25 : 0) -
    (intake.resources.funding === "none" && topic.costRisk === "high" ? 15 : 0);
  const time = topic.monthsNeeded <= intake.monthsLeft
    ? (topic.monthsNeeded <= intake.monthsLeft * 0.7 ? 90 : 72) : 35;
  const design = normDesign(topic.design);
  const journals = pickJournals(topic.design, intake, topic.gap);
  const publishability = Math.min(90, 45 + journals.length * 9 + (design === "rct" ? 4 : 0));
  const overall = Math.round(
    feasibility * 0.28 + novelty * 0.22 + Math.max(0, ethics) * 0.16 +
    Math.max(0, cost) * 0.10 + time * 0.12 + publishability * 0.12
  );
  return {
    scores: {
      feasibility,
      novelty,
      ethics: Math.max(0, ethics),
      cost: Math.max(0, cost),
      time,
      publishability,
      overall,
    },
    sampleSize: ss ? {
      needed: ss.needed,
      capacity,
      ratio: capacity > 0 ? Math.round((ss.needed / capacity) * 100) / 100 : null,
      feasible: !!(ss.needed && capacity >= ss.needed),
      paragraph: ss.paragraph,
      method: ss.method,
      assumptions: topic.sample,
    } : {
      needed: null, capacity, ratio: null, feasible: false,
      paragraph: "Sample size could not be calculated from the assumptions. Use the sample size calculator on the Plan screen.",
      method: "", assumptions: topic.sample,
    },
    journals,
  };
}

const LAB_TEST = /\b(serum|plasma|culture|biopsy|histopatholog|haematolog|hematolog|elisa|pcr|blood test|urine test|swab)\b/i;
const IMAGING = /\b(x-ray|ultrasound|computed tomography|ct scan|mri|imaging|radiograph)\b/i;

function needsResource(items, pattern) {
  return (items || []).some((x) => pattern.test(String(x || "")));
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.min(Math.max(1, limit), items.length);
  const workers = [];
  for (let i = 0; i < n; i++) workers.push(worker());
  await Promise.all(workers);
  return out;
}

async function gradeCandidates(candidates, intake, check, litState) {
  const topics = [];
  const dropped = [];
  const relaxed = [];
  const state = litState || {};
  const checkedList = await mapLimit(candidates, 5, async (topic) => {
    const evidence = await check(topic, state);
    return { topic, evidence };
  });
  for (const item of checkedList) {
    const topic = item.topic;
    const evidence = item.evidence;
    if (!evidence || evidence.papers.length < MIN_PAPERS) {
      dropped.push({ title: topic.title, reason: "Fewer than two verified PMIDs matched the search." });
      continue;
    }
    if (evidence.pubmedChecked && evidence.pubmedHits < MIN_PAPERS) {
      dropped.push({ title: topic.title, reason: "PubMed did not confirm two of the PMIDs Europe PMC returned." });
      continue;
    }
    const scored = scoreTopic(topic, evidence, intake);
    const enriched = Object.assign({}, topic, {
      studyType: studyTypeFor(topic.design),
      evidence,
      scores: scored.scores,
      sampleSize: scored.sampleSize,
      journals: scored.journals,
    });
    /* Two guide-level rejections happen here, before the card is shown: a
     * topic with no usable sample size, and one that needs more patients than
     * this person can see before submission. */
    if (!scored.sampleSize || !scored.sampleSize.needed) {
      dropped.push({ title: topic.title, reason: "No usable sample size could be calculated from the assumptions." });
      continue;
    }
    if (scored.sampleSize.capacity && scored.sampleSize.needed > scored.sampleSize.capacity) {
      dropped.push({
        title: topic.title,
        reason: "Needs " + scored.sampleSize.needed + " patients but only " + scored.sampleSize.capacity + " are likely in the time left.",
      });
      relaxed.push(enriched);
      continue;
    }
    if (!intake.resources.lab && needsResource(topic.dataToCollect, LAB_TEST)) {
      dropped.push({ title: topic.title, reason: "Needs a lab test that you said is not available." });
      relaxed.push(enriched);
      continue;
    }
    if (!intake.resources.imaging && needsResource(topic.dataToCollect, IMAGING)) {
      dropped.push({ title: topic.title, reason: "Needs imaging that you said is not available." });
      relaxed.push(enriched);
      continue;
    }
    topics.push(enriched);
  }
  return { topics, dropped, relaxed };
}

function topicsFromText(text) {
  const parsed = extractJson(text);
  const raw = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.topics) ? parsed.topics : []);
  return raw.map(cleanTopic).filter(Boolean).slice(0, MAX_TOPICS);
}

/* deps.runAi(prompt, refId) -> {text, model, costInr, costMt} or {error};
 * deps.check(topic) -> evidence or null; deps.uuid(prefix) -> a reference id. */
/* One refine AI call. At most two refined candidates are checked; a candidate
 * that still cannot show two verified PMIDs is dropped exactly like the first
 * generation. */
export async function refineVerifiedTopics(intake, topic, mode, newOutcome, deps) {
  const call = await deps.runAi(buildRefinePrompt(intake, topic, mode, newOutcome), deps.uuid("tpr_"));
  if (call.error) return { fatal: call.error };
  const cleaned = dedupeCandidates(topicsFromText(call.text), [topic.title]).slice(0, 2);
  const graded = await gradeCandidates(cleaned, intake, deps.check, deps.litState);
  return {
    topics: graded.topics,
    dropped: graded.dropped,
    costInr: call.costInr || 0,
    costMt: call.costMt || 0,
    model: call.model || "",
  };
}

/* The retry is one extra call at most and only when verified topics are short. */
export async function generateVerifiedTopics(intake, deps) {
  const first = await deps.runAi(buildPrompt(intake), deps.uuid("tpc_"));
  if (first.error) return { fatal: first.error };

  const litState = deps.litState || {};
  const cleaned = topicsFromText(first.text);
  const graded = await gradeCandidates(cleaned, intake, deps.check, litState);
  let topics = graded.topics;
  let dropped = graded.dropped;
  let relaxed = graded.relaxed || [];
  let passes = 1;
  let proposed = cleaned.length;
  let costInr = first.costInr || 0;
  let costMt = first.costMt || 0;
  let model = first.model || "";

  /* The extra call is covered by the task's two-call quote and its cost is
   * added to the response, never hidden. Skip top-up if request deadline budget
   * leaves < 6s so Cloudflare Pages never times out at ~30s. */
  const hasTimeForTopUp = !deps.deadlineAt || (Date.now() + 6000 < deps.deadlineAt);
  if (topics.length < MIN_TOPICS && hasTimeForTopUp) {
    const need = Math.min(3, MIN_TOPICS - topics.length + 1);
    const retryPrompt = buildTopUpPrompt(
      intake,
      topics.map((t) => t.title),
      dropped.map((d) => d.title),
      need
    );
    const again = await deps.runAi(retryPrompt, deps.uuid("tpc_"), { pass: 2 });
    if (!again.error) {
      passes = 2;
      costInr += again.costInr || 0;
      costMt += again.costMt || 0;
      if (again.model) model = again.model;
      const more = dedupeCandidates(
        topicsFromText(again.text),
        cleaned.map((t) => t.title).concat(dropped.map((d) => d.title))
      );
      proposed += more.length;
      const graded2 = await gradeCandidates(more, intake, deps.check, litState);
      topics = topics.concat(graded2.topics).slice(0, MAX_TOPICS);
      dropped = dropped.concat(graded2.dropped);
      relaxed = relaxed.concat(graded2.relaxed || []);
    }
  }
  return { topics, dropped, relaxed, passes, proposed, costInr, costMt, model };
}

export async function thesisTopics(ctx, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err } = api;
  const intake = sanitizeIntake(body && body.intake);
  const problem = intakeProblem(intake);
  if (problem) return err(400, "invalid_intake", problem, requestId);
  if (!env.RESEARCH_CONTACT_EMAIL)
    return err(503, "search_unconfigured", "Research database contact is not configured", requestId);

  /* Credits and the daily AI cap are project scoped. Use the active project
   * when the caller sends one, else the most recent project they own. */
  let projectId = body && typeof body.projectId === "string" ? body.projectId : "";
  if (projectId) {
    const gate = await api.projectGate(db, projectId, uid, ["owner", "editor", "analyst"]);
    if (gate.status) return api.gateErr(gate, "Finding topics needs an owner, editor or analyst role", requestId);
  } else {
    const owned = await db.prepare(
      "SELECT p.id FROM research_projects p JOIN research_members m ON m.project_id=p.id " +
      "WHERE m.uid=? AND m.role IN ('owner','editor','analyst') AND p.status!='deleted' " +
      "ORDER BY p.updated_ts DESC LIMIT 1"
    ).bind(uid).first();
    if (!owned || !owned.id)
      return err(400, "no_project", "Create a project first so the topic search has a place to save its cost record.", requestId);
    projectId = owned.id;
  }

  const deadlineAt = Date.now() + 21500;
  const baseAiOpts = {
    phiMode: "user",
    temperature: 0.35,
    maxOutputTokens: 1900,
    insufficientMessage: "Not enough MaiK Tokens to find topics. Your intake is saved.",
  };
  const refId = api.uuid("tpc_");
  const gen = await generateVerifiedTopics(intake, {
    deadlineAt,
    uuid: api.uuid,
    runAi: (prompt, callRef, meta) => {
      const rem = Math.max(5000, deadlineAt - Date.now() - 4000);
      const passCap = meta && meta.pass === 2 ? Math.min(8000, rem) : Math.min(12500, rem);
      return runUserAi(ctx, projectId, "thesis_topics", AI_SYSTEM, prompt, callRef,
        Object.assign({}, baseAiOpts, { deadlineMs: passCap }));
    },
    check: (topic, litState) => checkLiterature(topic, env, litState),
  });
  if (gen.fatal) return gen.fatal;

  let topics = gen.topics;
  let notice = topics.length < MIN_TOPICS
    ? "Only " + topics.length + " " + (topics.length === 1 ? "topic" : "topics") + " passed every strict check. Widen the intake or resources to see more."
    : "";
  if (!topics.length && gen.relaxed && gen.relaxed.length) {
    topics = gen.relaxed.slice(0, MAX_TOPICS);
    notice = "Showing literature-verified topics that exceed your strict patient/resource filter (confirm feasibility, lab/imaging access, or sample size with your guide).";
  }
  if (!topics.length) {
    return err(422, "no_verified_topics",
      "We could not verify enough published papers for any proposed topic. Widen your sub-interest or try again.",
      requestId);
  }
  await api.audit(db, projectId, uid, "thesis_topics_suggested", refId, {
    proposed: gen.proposed, verified: topics.length, dropped: gen.dropped.length,
    passes: gen.passes, model: gen.model,
  });
  return json({
    topics,
    dropped: gen.dropped,
    intake,
    aiPasses: gen.passes,
    costInr: gen.costInr,
    costMt: gen.costMt,
    model: gen.model,
    notice,
    requestId,
  }, 200, { "x-request-id": requestId });
}

/* Refine one shown topic. The intake is unchanged, and the source topic is
 * re-sanitised on the server so a tampered client cannot inject free text
 * beyond the fields the finder already allows. */
export async function refineThesisTopic(ctx, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err } = api;
  const intake = sanitizeIntake(body && body.intake);
  const problem = intakeProblem(intake);
  if (problem) return err(400, "invalid_intake", problem, requestId);
  const mode = refineMode(body && body.mode);
  if (!mode) return err(400, "invalid_mode", "Choose narrower, broader or a new outcome.", requestId);
  const source = cleanTopic(body && body.topic);
  if (!source) return err(400, "invalid_topic", "The topic to refine is missing. Find topics again.", requestId);
  const newOutcome = mode === "outcome" ? str(body && body.newOutcome, 300) : "";
  if (mode === "outcome" && newOutcome.length < 3)
    return err(400, "invalid_outcome", "Write the new outcome you want to measure.", requestId);
  if (!env.RESEARCH_CONTACT_EMAIL)
    return err(503, "search_unconfigured", "Research database contact is not configured", requestId);

  let projectId = body && typeof body.projectId === "string" ? body.projectId : "";
  if (projectId) {
    const gate = await api.projectGate(db, projectId, uid, ["owner", "editor", "analyst"]);
    if (gate.status) return api.gateErr(gate, "Refining a topic needs an owner, editor or analyst role", requestId);
  } else {
    const owned = await db.prepare(
      "SELECT p.id FROM research_projects p JOIN research_members m ON m.project_id=p.id " +
      "WHERE m.uid=? AND m.role IN ('owner','editor','analyst') AND p.status!='deleted' " +
      "ORDER BY p.updated_ts DESC LIMIT 1"
    ).bind(uid).first();
    if (!owned || !owned.id)
      return err(400, "no_project", "Create a project first so the refined topic has a place to save its cost record.", requestId);
    projectId = owned.id;
  }

  const aiOpts = {
    phiMode: "user",
    temperature: 0.3,
    maxOutputTokens: 1500,
    insufficientMessage: "Not enough MaiK Tokens to refine this topic. The topic is unchanged.",
  };
  const refId = api.uuid("tpr_");
  const gen = await refineVerifiedTopics(intake, source, mode, newOutcome, {
    uuid: api.uuid,
    runAi: (prompt, callRef) =>
      runUserAi(ctx, projectId, "thesis_refine", AI_SYSTEM, prompt, callRef, aiOpts),
    check: (topic, litState) => checkLiterature(topic, env, litState),
  });
  if (gen.fatal) return gen.fatal;
  if (!gen.topics.length) {
    return err(422, "no_verified_refine",
      "The refined topic did not pass the published-paper check. Try a different change or keep the current topic.",
      requestId);
  }
  await api.audit(db, projectId, uid, "thesis_topic_refined", refId, {
    mode, verified: gen.topics.length, dropped: gen.dropped.length, model: gen.model,
  });
  return json({
    topics: gen.topics,
    dropped: gen.dropped,
    mode,
    newOutcome,
    costInr: gen.costInr,
    costMt: gen.costMt,
    model: gen.model,
    requestId,
  }, 200, { "x-request-id": requestId });
}
