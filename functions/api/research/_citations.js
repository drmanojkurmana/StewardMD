/* ResearchMD verified Vancouver citations and PubMed citation suggestions.
 * Every reference comes from stored PubMed / Europe PMC / CrossRef metadata
 * or a live PubMed esearch + esummary lookup. Never invents authors, years,
 * journals, DOIs, or PMIDs.
 */
import { fetchWithRetry, readJson, requireContactEmail } from "./_connectors/_http.js";
import * as pubmed from "./_connectors/pubmed.js";

const NCBI_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const TOOL = "StewardMD_ResearchMD";
const READ_ROLES = ["owner", "editor", "analyst", "reviewer", "viewer"];

const CLAIM_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "been", "have", "has", "had", "not", "but", "into", "more", "than", "after",
  "before", "during", "between", "among", "amongst", "within", "without", "can",
  "may", "might", "could", "should", "would", "also", "such", "these", "those",
  "their", "there", "which", "when", "where", "while", "both", "each", "other",
  "studies", "study", "trial", "trials", "patients", "patient", "women", "men",
  "associated", "significant", "significantly", "increased", "decreased",
  "reduced", "higher", "lower", "remains", "important", "common", "risk",
  "outcome", "outcomes", "clinical", "rate", "rates", "effect",
  "effects", "reported", "shown", "demonstrated", "evidence", "data",
  "amongst", "adult", "adults", "opd", "ward", "wards", "attending", "outpatient",
  "inpatient", "hospital", "tertiary", "centre", "center", "clinic", "clinics",
  "department", "medicine", "defined", "association", "correlation", "relationship",
  "whether", "evaluate", "evaluating", "assess", "assessing", "determine", "compare",
  "comparing", "versus", "predictors", "predictor", "role", "using", "based", "type",
]);

const QUERY_EXPANSIONS = {
  nlr: "neutrophil lymphocyte ratio",
  uacr: "albuminuria",
  t2dm: "type 2 diabetes",
  t2d: "type 2 diabetes",
  dm: "diabetes",
  aki: "acute kidney injury",
  ckd: "chronic kidney disease",
  hf: "heart failure",
  ami: "myocardial infarction",
  cad: "coronary artery disease",
  copd: "chronic obstructive pulmonary disease",
  crp: "C-reactive protein",
  esr: "erythrocyte sedimentation rate",
  hba1c: "HbA1c",
};

function cleanStr(v, max) {
  const s = String(v == null ? "" : v).replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
  return max ? s.slice(0, max) : s;
}

function collectQueryTerms(claim, fallbackTopic, limitTerms) {
  const src = cleanStr(claim, 600).replace(/\{\{run:[^}]+\}\}|\[@[^\]]+\]|\\cite\{[^}]+\}/g, " ");
  const words = src
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !CLAIM_STOPWORDS.has(w.toLowerCase()));
  const picked = [];
  const seen = new Set();
  for (const w of words) {
    const low = w.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    picked.push(w);
    if (picked.length >= (limitTerms || 4)) break;
  }
  const topicWords = cleanStr(fallbackTopic, 200)
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !CLAIM_STOPWORDS.has(w.toLowerCase()) && !seen.has(w.toLowerCase()));
  for (const w of topicWords) {
    if (picked.length >= (limitTerms || 4) + 1) break;
    seen.add(w.toLowerCase());
    picked.push(w);
  }
  return picked;
}

export function extractPubmedQueryFromClaim(claim, fallbackTopic) {
  return collectQueryTerms(claim, fallbackTopic, 4).join(" ").trim();
}

export function buildPubmedQueryFallbacks(claim, fallbackTopic) {
  const terms = collectQueryTerms(claim, fallbackTopic, 5);
  if (!terms.length) return [];
  const expanded = terms.map((w) => QUERY_EXPANSIONS[w.toLowerCase()] || w);
  const queries = [];
  const seenQ = new Set();
  const addQ = (q) => {
    const cleanQ = String(q || "").replace(/\s+/g, " ").trim();
    if (cleanQ && !seenQ.has(cleanQ.toLowerCase())) {
      seenQ.add(cleanQ.toLowerCase());
      queries.push(cleanQ);
    }
  };
  addQ(terms.slice(0, 4).join(" "));
  addQ(expanded.slice(0, 3).join(" "));
  if (terms.length >= 3) addQ([expanded[0], expanded[expanded.length - 1]].join(" "));
  return queries;
}

export function formatCrossRefAuthor(a) {
  if (!a) return "";
  if (typeof a === "string") return cleanStr(a, 120);
  const family = cleanStr(a.family, 80);
  const given = cleanStr(a.given, 80);
  if (family && given) {
    const initials = given
      .split(/[\s-]+/)
      .map((part) => part.replace(/[^A-Za-z]/g, "").charAt(0).toUpperCase())
      .filter(Boolean)
      .join("");
    return initials ? (family + " " + initials) : family;
  }
  return family || cleanStr(a.name, 120);
}

export function formatAuthorsVancouver(authorsList, hasMore) {
  const list = Array.isArray(authorsList) ? authorsList : [];
  const clean = list.map((a) => formatCrossRefAuthor(a)).filter(Boolean);
  if (!clean.length) return "";
  if (clean.length > 6) return clean.slice(0, 6).join(", ") + ", et al.";
  if (hasMore) return clean.join(", ") + ", et al.";
  return clean.join(", ");
}

function cleanPages(rawPages) {
  const p = cleanStr(rawPages, 60);
  if (!p || /^doi:/i.test(p)) return "";
  return p.replace(/^pp?\.\s*/i, "");
}

export function formatVancouverCitation(fields) {
  if (!fields || typeof fields !== "object") return "";
  const authors = formatAuthorsVancouver(fields.authors, !!fields.hasMoreAuthors);
  const title = cleanStr(fields.title, 400).replace(/\.+$/, "");
  let journal = cleanStr(fields.journal, 180).replace(/\.+$/, "");
  if (/^PPR$/i.test(journal)) {
    const pub = cleanStr(fields.publisher, 120);
    journal = pub ? (pub + " (Preprint)") : "Preprint";
  }
  const yearMatch = String(fields.year == null ? "" : fields.year).match(/\d{4}/);
  const year = yearMatch ? yearMatch[0] : "";
  const volume = cleanStr(fields.volume, 30);
  const issue = cleanStr(fields.issue, 30);
  const pages = cleanPages(fields.pages);
  const doi = cleanStr(fields.doi, 160).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").replace(/\.+$/, "");
  const pmid = /^\d+$/.test(String(fields.pmid || "").trim()) ? String(fields.pmid).trim() : "";

  const parts = [];
  if (authors) parts.push(authors.replace(/\.+$/, "") + ".");
  if (title) parts.push(title + ".");
  if (journal) parts.push(journal + ".");
  let bib = "";
  if (year && volume) {
    bib = year + ";" + volume + (issue ? "(" + issue + ")" : "") + (pages ? ":" + pages : "");
  } else if (year && pages) {
    bib = year + ":" + pages;
  } else if (year) {
    bib = year;
  } else if (volume) {
    bib = volume + (issue ? "(" + issue + ")" : "") + (pages ? ":" + pages : "");
  }
  if (bib) parts.push(bib + ".");
  if (doi) parts.push("doi:" + doi + ".");
  if (pmid) parts.push("PMID " + pmid + ".");
  return parts.join(" ").trim();
}

export function recordToVancouverMeta(rec) {
  if (!rec || typeof rec !== "object") return null;
  let meta = {};
  if (rec.metadata && typeof rec.metadata === "object") meta = rec.metadata;
  else {
    try { meta = JSON.parse(rec.metadata_json || "{}"); } catch (e) { meta = {}; }
  }
  let authors = [];
  if (Array.isArray(meta.author) && meta.author.length && typeof meta.author[0] === "object") {
    authors = meta.author.map(formatCrossRefAuthor).filter(Boolean);
  } else if (Array.isArray(rec.authors)) {
    authors = rec.authors.map((a) => cleanStr(a, 120)).filter(Boolean);
  } else {
    try {
      const parsedAuthors = JSON.parse(rec.authors_json || "[]");
      if (Array.isArray(parsedAuthors)) authors = parsedAuthors.map((a) => cleanStr(a, 120)).filter(Boolean);
    } catch (e) { authors = []; }
  }
  const jInfo = (meta.journalInfo && typeof meta.journalInfo === "object") ? meta.journalInfo : {};
  const jObj = (jInfo.journal && typeof jInfo.journal === "object") ? jInfo.journal : {};
  const publisher = cleanStr((meta.bookOrReportDetails && meta.bookOrReportDetails.publisher) || meta.publisher, 120);
  const journal = cleanStr(
    meta.journalAbbrev ||
    meta.source ||
    jObj.medlineAbbreviation ||
    jObj.isoAbbreviation ||
    jObj.title ||
    meta.journalTitle ||
    (Array.isArray(meta["container-title"]) ? meta["container-title"][0] : meta["container-title"]) ||
    meta.journal ||
    meta.venue ||
    meta.fulljournalname,
    180
  );
  let year = rec.year != null ? Number(rec.year) : null;
  if (!year || !Number.isFinite(year)) {
    const ym = cleanStr(meta.pubdate || meta.pubYear || "", 20).match(/\d{4}/);
    if (ym) year = Number(ym[0]);
    else if (meta.published && Array.isArray(meta.published["date-parts"]) && meta.published["date-parts"][0]) {
      year = Number(meta.published["date-parts"][0][0]) || null;
    }
  }
  const volume = cleanStr(meta.volume || jInfo.volume, 30);
  const issue = cleanStr(meta.issue || jInfo.issue, 30);
  const pages = cleanPages(meta.pages || meta.pageInfo || meta.page || meta["article-number"]);
  const doi = cleanStr(rec.doi || meta.doi, 160);
  const ext = String(rec.external_id || rec.externalId || "").trim();
  const pmid = (String(rec.source || "").toLowerCase() === "pubmed" && /^\d+$/.test(ext))
    ? ext
    : ( /^\d+$/.test(String(meta.pmid || "").trim()) ? String(meta.pmid).trim() : "" );
  const title = cleanStr(rec.title || meta.title, 400);
  const fields = {
    authors,
    hasMoreAuthors: !!meta.hasMoreAuthors,
    title,
    journal,
    publisher,
    year: Number.isFinite(year) ? year : null,
    volume,
    issue,
    pages,
    doi,
    pmid,
  };
  return {
    ...fields,
    citation: formatVancouverCitation(fields),
  };
}

export async function searchPubmedReferences(queryText, opts = {}) {
  const email = requireContactEmail(opts);
  const apiKey = pubmed.resolveNcbiApiKey(opts);
  const q = cleanStr(queryText, 400);
  if (!q) return [];
  const limit = Math.max(1, Math.min(10, Number(opts.limit) || 5));
  const transport = {
    fetchImpl: opts.fetch,
    sleep: opts.sleep,
    random: opts.random,
    now: opts.now || Date.now,
    deadline: opts.deadline === undefined ? Date.now() + 8000 : opts.deadline,
    timeoutMs: opts.timeoutMs === undefined ? 5000 : opts.timeoutMs,
    maxRetries: opts.maxRetries === undefined ? 1 : opts.maxRetries,
    signal: opts.signal || null,
    bucket: opts.bucket || pubmed.selectBucket(apiKey),
  };
  const p = new URLSearchParams();
  p.set("tool", TOOL);
  p.set("email", email);
  if (apiKey) p.set("api_key", apiKey);
  p.set("db", "pubmed");
  p.set("term", q);
  p.set("retmax", String(limit));
  p.set("sort", "relevance");
  p.set("retmode", "json");
  const head = await readJson(await fetchWithRetry(NCBI_BASE + "esearch.fcgi?" + p.toString(), transport));
  const ids = (head && head.esearchresult && Array.isArray(head.esearchresult.idlist))
    ? head.esearchresult.idlist.map((id) => String(id)).filter((id) => /^\d+$/.test(id)).slice(0, limit)
    : [];
  if (!ids.length) return [];
  const rawRecords = await pubmed.fetchRecords(ids, {
    contactEmail: email,
    apiKey,
    fetch: opts.fetch,
    sleep: opts.sleep,
    random: opts.random,
    now: opts.now,
    deadline: transport.deadline,
    timeoutMs: transport.timeoutMs,
    maxRetries: transport.maxRetries,
    signal: transport.signal,
    bucket: transport.bucket,
  });
  const out = [];
  const seen = new Set();
  for (const raw of rawRecords) {
    const norm = pubmed.normalise(raw);
    const meta = recordToVancouverMeta({
      source: "pubmed",
      external_id: norm.externalId,
      title: norm.title,
      authors_json: JSON.stringify(norm.authors),
      year: norm.year,
      doi: norm.doi,
      metadata: raw,
    });
    if (!meta || !meta.citation || !meta.pmid || seen.has(meta.pmid)) continue;
    seen.add(meta.pmid);
    out.push({
      key: "pmid" + meta.pmid,
      citation: meta.citation,
      title: meta.title,
      authors: meta.authors,
      journal: meta.journal,
      year: meta.year,
      volume: meta.volume,
      issue: meta.issue,
      pages: meta.pages,
      doi: meta.doi,
      pmid: meta.pmid,
    });
  }
  return out;
}

export async function suggestPubmedCitations(ctx, projectId, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, "Project access denied", requestId);
  if (!env.RESEARCH_CONTACT_EMAIL) {
    return err(503, "search_unconfigured", "Research database contact is not configured", requestId);
  }
  const project = await db.prepare("SELECT title, research_question FROM research_projects WHERE id=?").bind(projectId).first();
  const rawQuery = cleanStr(body && body.query, 400);
  const rawClaim = cleanStr(body && body.claim, 600);
  const topic = cleanStr((project && (project.research_question || project.title)) || "", 200);
  const term = rawQuery || extractPubmedQueryFromClaim(rawClaim, topic);
  if (!term) {
    return err(400, "invalid_body", "Provide a search query or claim sentence.", requestId);
  }
  const limit = Math.max(1, Math.min(10, Number(body && body.limit) || 5));
  try {
    const references = await searchPubmedReferences(term, {
      contactEmail: env.RESEARCH_CONTACT_EMAIL,
      env,
      limit,
    });
    return json({ query: term, references, requestId }, 200, { "x-request-id": requestId });
  } catch (e) {
    return err(502, "search_failed", "PubMed could not be reached right now. Try again.", requestId);
  }
}
