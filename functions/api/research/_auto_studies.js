/* ResearchMD find-and-add studies (ES module, server side).
 * Contract: docs/research/contracts/phase-5/auto-studies.md.
 *
 * Routes (Firebase claims + project role, hooked in [[path]].js):
 *   POST /v1/projects/{pid}/find-studies
 *     body { q, limit? }  limit defaults to 20, max 50
 *     200 { results: [{ pmid, doi, title, authors, year, journal,
 *            abstract, freeFullText, source }] }
 *     Read role (owner, editor, analyst, reviewer, viewer). No AI, no charge.
 *   POST /v1/projects/{pid}/studies/auto-add
 *     body { items: [{ pmid?, doi? }], outcome, measure? }
 *     measure is RR, OR, HR, MD or SMD. Default is protocol content.measure
 *     or content.outcomes.measure when that is one of those five, else RR.
 *     200 { results: [{ status, study, fields, quote, location, method, message? }] }
 *     status is "filled", "needs_pdf" or "failed".
 *     method is "cache", "parser", "ai" or "" .
 *     study is the research_studies shape (verified false) or null.
 *     fields is { events1, total1, events2, total2 } or
 *     { estimate, ciLower, ciUpper } or null.
 *     Write role (owner, editor, analyst). A 402 or 422 from the AI step
 *     aborts the request. Other AI failures mark that item failed.
 *
 * Cache key (shared across users, research_paper_numbers):
 *   sha256( pmid + "||" + doi + "|" + normalisedOutcome + "|" + measure )
 *   doi is the normalised DOI (lowercase, no resolver prefix). pmid is digits
 *   or "". normalisedOutcome is lowercase, punctuation collapsed to spaces.
 *
 * Search is capped at `limit` records per source. pubmed.search and
 * europepmc.search archive every hit, so this route does one esearch
 * (retmax=limit) and one Europe PMC page, then reuses fetchRecords,
 * normalise, efetchAbstracts and dedupRecords.
 *
 * No DOCX and no new provider client. Full text is fetched only from the
 * fixed Europe PMC host when the PMC id matches PMC plus digits and the
 * record is open access with a commercial-reuse licence (cc by, cc by-sa,
 * cc0 or public domain). Any NC or ND term, a missing licence or an unknown
 * licence blocks the fetch.
 */
import * as pubmed from "./_connectors/pubmed.js";
import * as europepmc from "./_connectors/europepmc.js";
import * as crossref from "./_connectors/crossref.js";
import { searchWorks as openalexSearchWorks } from "./_connectors/openalex.js";
import { efetchAbstracts } from "./_connectors/pubmed_efetch.js";
import { fetchWithRetry, readJson, politeUserAgent, requireContactEmail, createBucket, ConnectorError } from "./_connectors/_http.js";
import { dedupRecords, normaliseDoi, firstAuthorKey } from "./_dedup.js";
import { fullTextAllowed } from "./_fulltext_licence.js";
import { runUserAi, extractJson } from "./_suggest.js";
import { scan, phiCategories } from "./_phi.js";

export { fullTextAllowed };

const READ_ROLES = ["owner", "editor", "analyst", "reviewer", "viewer"];
const WRITE_ROLES = ["owner", "editor", "analyst"];
const MEASURES = ["RR", "OR", "HR", "MD", "SMD"];
const COUNT_MEASURES = { RR: 1, OR: 1 };
const KEPT_CAP = 24000;
const ABSTRACT_CAP = 1200;
const AI_MAX_OUT = 300;
const TOKENS_MESSAGE = "You need more MaiK tokens";
const ESEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi";
const EPMC_SEARCH = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const EPMC_XML = "https://www.ebi.ac.uk/europepmc/webservices/rest/";
const CROSSREF_WORKS = "https://api.crossref.org/works";
const CROSSREF_SELECT = "DOI,title,author,published,abstract,URL,container-title";
const TOOL = "StewardMD_ResearchMD";
const BUCKET = createBucket(8);

const MEASURE_WORDS = {
  RR: ["risk ratio", "rr"],
  OR: ["odds ratio", "or"],
  HR: ["hazard ratio", "hr"],
  MD: ["mean difference", "md"],
  SMD: ["standardised mean difference", "standardized mean difference", "smd"],
  RD: ["risk difference", "rd"],
};
const FINDING_MEASURES = ["RR", "OR", "HR", "MD", "SMD", "RD"];
const STOP = new Set(["with", "from", "that", "this", "were", "have", "been", "into", "over", "under", "than", "then", "them", "they", "their", "about", "after", "before", "between", "among", "using", "used", "study", "trial", "patients", "patient"]);

const DEFAULT_SOURCE_TIMEOUT_MS = 10000;
const SOURCE_LABELS = { pubmed: "PubMed", europe_pmc: "Europe PMC", crossref: "Crossref", openalex: "OpenAlex" };

function defaultCache() {
  try {
    return typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
  } catch (e) {
    return null;
  }
}

function configOf(env) {
  const rawTimeout = env && env.RESEARCH_SOURCE_TIMEOUT_MS ? parseInt(env.RESEARCH_SOURCE_TIMEOUT_MS, 10) : NaN;
  const sourceTimeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_SOURCE_TIMEOUT_MS;
  return {
    contactEmail: env.RESEARCH_CONTACT_EMAIL,
    apiKey: pubmed.resolveNcbiApiKey(env),
    openAlexApiKey: String((env && env.OPENALEX_API_KEY) || "").trim(),
    plusToken: env.RESEARCH_CROSSREF_TOKEN,
    cache: defaultCache(),
    sourceTimeoutMs,
    timeoutMs: sourceTimeoutMs,
    maxRetries: 1,
    deadline: Date.now() + Math.max(sourceTimeoutMs * 2, 25000),
    bucket: BUCKET,
  };
}
function transport(config, headers) {
  return {
    headers: headers || {},
    deadline: config.deadline,
    timeoutMs: config.timeoutMs || DEFAULT_SOURCE_TIMEOUT_MS,
    maxRetries: config.maxRetries === undefined ? 1 : config.maxRetries,
    signal: config.signal || null,
    bucket: config.bucket,
  };
}
function capAbstract(s) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > ABSTRACT_CAP ? t.slice(0, ABSTRACT_CAP) : t;
}
const TAG_RE = /<(?:!--[\s\S]*?--|[!?][^>]*|\/?[a-zA-Z][a-zA-Z0-9:_-]*(?:\s[^>]*)?\/?)>/g;
function stripTags(s) {
  return String(s || "").replace(TAG_RE, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}
function resultListOf(body) {
  const rl = body && body.resultList;
  if (Array.isArray(rl)) return rl;
  if (rl && Array.isArray(rl.result)) return rl.result;
  return [];
}
function pubmedFree(raw) {
  const ids = raw && Array.isArray(raw.articleids) ? raw.articleids : [];
  return ids.some((a) => a && (a.idtype === "pmc" || a.idtype === "pmcid"));
}
function epmcFree(raw) {
  return String(raw && raw.isOpenAccess || "").toUpperCase() === "Y" || raw && raw.isOpenAccess === true;
}
function epmcJournal(raw) {
  if (!raw) return "";
  if (raw.journalTitle) return String(raw.journalTitle);
  const info = raw.journalInfo && raw.journalInfo.journal;
  return info && info.title ? String(info.title) : "";
}
function pubmedResult(rec, raw, abstracts) {
  const art = abstracts.get(rec.externalId) || {};
  const doi = normaliseDoi(rec.doi) || String(rec.doi || "");
  return {
    id: "pm_" + rec.externalId,
    source: "pubmed",
    pmid: rec.externalId,
    doi,
    title: rec.title || "",
    authors: rec.authors || [],
    year: rec.year,
    journal: String((raw && (raw.fulljournalname || raw.source)) || art.venue || ""),
    abstract: capAbstract(art.abstract || ""),
    freeFullText: pubmedFree(raw),
    createdTs: 0,
  };
}
function epmcPdfUrl(raw) {
  if (!raw || !epmcFree(raw)) return "";
  const pmcid = String(raw.pmcid || "").trim();
  if (/^PMC\d+$/.test(pmcid)) {
    return "https://europepmc.org/backend/ptpmcrender.fcgi?accid=" + pmcid + "&blobtype=pdf";
  }
  const urls = raw.fullTextUrlList && Array.isArray(raw.fullTextUrlList.fullTextUrl) ? raw.fullTextUrlList.fullTextUrl : [];
  for (const u of urls) {
    if (u && u.url && String(u.documentStyle || "").toLowerCase() === "pdf" && String(u.availabilityCode || "").toUpperCase() === "OA") {
      return String(u.url);
    }
  }
  return "";
}
function epmcResult(rec, raw) {
  const pmcid = String((raw && raw.pmcid) || "").trim();
  const oaPdfUrl = epmcPdfUrl(raw);
  return {
    id: "ep_" + rec.externalId,
    source: "europe_pmc",
    pmid: String((raw && raw.pmid) || ""),
    doi: normaliseDoi(rec.doi) || "",
    pmcid: /^PMC\d+$/.test(pmcid) ? pmcid : "",
    oaPdfUrl,
    title: rec.title || "",
    authors: rec.authors || [],
    year: rec.year,
    journal: epmcJournal(raw),
    abstract: capAbstract(stripTags(raw && raw.abstractText)),
    freeFullText: !!(epmcFree(raw) || oaPdfUrl),
    createdTs: 1,
  };
}
function crossrefResult(rec, raw) {
  const container = raw && Array.isArray(raw["container-title"]) ? raw["container-title"][0] : "";
  return {
    id: "cr_" + rec.externalId,
    source: "crossref",
    pmid: "",
    doi: normaliseDoi(rec.doi) || String(rec.doi || ""),
    title: rec.title || "",
    authors: rec.authors || [],
    year: rec.year,
    journal: String(container || ""),
    abstract: capAbstract(stripTags(raw && raw.abstract)),
    freeFullText: false,
    createdTs: 2,
  };
}
function publicResult(r) {
  return {
    pmid: r.pmid || "",
    doi: r.doi || "",
    pmcid: r.pmcid || "",
    oaPdfUrl: r.oaPdfUrl || "",
    title: r.title || "",
    authors: Array.isArray(r.authors) ? r.authors.slice(0, 30) : [],
    year: r.year == null ? null : r.year,
    journal: r.journal || "",
    abstract: r.abstract || "",
    freeFullText: !!r.freeFullText,
    source: r.source,
    sources: Array.isArray(r.sources) && r.sources.length ? r.sources : [r.source],
  };
}
function mergeDedup(records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const { groups } = dedupRecords(records.map((r) => ({
    id: r.id,
    source: r.source === "europe_pmc" ? "europe_pmc" : (r.source === "crossref" ? "crossref" : (r.source === "openalex" ? "openalex" : "pubmed")),
    externalId: r.pmid || r.doi || r.id, title: r.title, authors: r.authors, year: r.year,
    doi: r.doi, pmid: r.pmid, createdTs: r.createdTs,
  })));
  const grouped = new Set();
  const out = [];
  for (const g of groups) {
    for (const id of g.memberIds) grouped.add(id);
    const canon = byId.get(g.canonicalRecordId);
    const merged = Object.assign({}, canon, { sources: canon && canon.source ? [canon.source] : [] });
    for (const id of g.memberIds) {
      const m = byId.get(id);
      if (!m) continue;
      if (m.source && merged.sources.indexOf(m.source) < 0) merged.sources.push(m.source);
      if (!merged.abstract && m.abstract) merged.abstract = m.abstract;
      if (!merged.freeFullText && m.freeFullText) merged.freeFullText = true;
      if (!merged.doi && m.doi) merged.doi = m.doi;
      if (!merged.pmid && m.pmid) merged.pmid = m.pmid;
      if (!merged.journal && m.journal) merged.journal = m.journal;
      if (!merged.title && m.title) merged.title = m.title;
      if (!merged.pmcid && m.pmcid) merged.pmcid = m.pmcid;
      if (!merged.oaPdfUrl && m.oaPdfUrl) merged.oaPdfUrl = m.oaPdfUrl;
    }
    out.push(merged);
  }
  const tailBySource = { pubmed: [], europe_pmc: [], crossref: [], openalex: [] };
  for (const r of records) {
    if (grouped.has(r.id)) continue;
    const key = tailBySource[r.source] ? r.source : "pubmed";
    tailBySource[key].push(Object.assign({}, r, { sources: [r.source] }));
  }
  const buckets = [tailBySource.pubmed, tailBySource.europe_pmc, tailBySource.crossref, tailBySource.openalex];
  let idx = 0;
  for (;;) {
    let added = false;
    for (const b of buckets) {
      if (idx < b.length) {
        out.push(b[idx]);
        added = true;
      }
    }
    if (!added) break;
    idx++;
  }
  return out;
}

async function pubmedLimited(query, limit, config) {
  const p = new URLSearchParams();
  p.set("tool", TOOL);
  p.set("email", config.contactEmail);
  if (config.apiKey) p.set("api_key", config.apiKey);
  p.set("db", "pubmed");
  p.set("term", query);
  p.set("retmax", String(limit));
  p.set("retmode", "json");
  p.set("sort", "relevance");
  const head = await readJson(await fetchWithRetry(ESEARCH + "?" + p.toString(), transport(config)));
  const ids = (((head || {}).esearchresult || {}).idlist || []).map(String).filter((id) => /^\d+$/.test(id)).slice(0, limit);
  if (!ids.length) return [];
  const raws = await pubmed.fetchRecords(ids, config);
  let abstracts = new Map();
  try { abstracts = await efetchAbstracts(ids, config); } catch (e) { abstracts = new Map(); }
  const out = [];
  for (const raw of raws) {
    try { out.push(pubmedResult(pubmed.normalise(raw), raw, abstracts)); } catch (e) { /* skip a bad record */ }
  }
  return out;
}
async function epmcLimited(query, limit, config) {
  const email = requireContactEmail(config);
  const p = new URLSearchParams();
  p.set("query", query);
  p.set("resultType", "core");
  p.set("format", "json");
  p.set("pageSize", String(Math.min(limit, 1000)));
  p.set("cursorMark", "*");
  const body = await readJson(await fetchWithRetry(EPMC_SEARCH + "?" + p.toString(), transport(config, {
    "User-Agent": politeUserAgent(email), "Accept": "application/json",
  })));
  const out = [];
  for (const raw of resultListOf(body).slice(0, limit)) {
    try { out.push(epmcResult(europepmc.normalise(raw), raw)); } catch (e) { /* skip */ }
  }
  return out;
}
async function crossrefLimited(query, limit, config) {
  const email = requireContactEmail(config);
  const p = new URLSearchParams();
  p.set("query", query);
  p.set("rows", String(Math.min(limit, 50)));
  p.set("select", CROSSREF_SELECT);
  p.set("mailto", email);
  const headers = { "User-Agent": politeUserAgent(email), "Accept": "application/json" };
  if (config.plusToken) headers["crossref-api-key"] = "Bearer " + String(config.plusToken).trim();
  const body = await readJson(await fetchWithRetry(CROSSREF_WORKS + "?" + p.toString(), transport(config, headers)));
  const items = (body && body.message && Array.isArray(body.message.items)) ? body.message.items : [];
  const out = [];
  for (const raw of items.slice(0, limit)) {
    try { out.push(crossrefResult(crossref.normalise(raw), raw)); } catch (e) { /* skip */ }
  }
  return out;
}

function hasPhiInQuery(q) {
  if (!q) return false;
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(q)) return true;
  if (/\b(?:Aadhar|Aadhaar)(?:\s*(?:Number|No\.?))?\b\s*[:#.]?\s*(?:\d{4}[ -]\d{4}[ -]\d{4}|\d{12}|[Xx*]{4}[ -]?[Xx*]{4}[ -]?\d{4})\b/i.test(q)) return true;
  if (/\b\d{12}\b/.test(q)) return true;
  if (/\b[Xx*]{4}[ -]?[Xx*]{4}[ -]?\d{4}\b/.test(q)) return true;
  const aadhaar444 = /\b\d{4}[ -]\d{4}[ -]\d{4}\b/g;
  let ah;
  while ((ah = aadhaar444.exec(q)) !== null) {
    const parts = ah[0].split(/[ -]/);
    if (parts.length === 3) {
      const y1 = parseInt(parts[0], 10), y2 = parseInt(parts[1], 10), y3 = parseInt(parts[2], 10);
      if (y1 >= 1900 && y1 <= 2099 && y2 >= 1900 && y2 <= 2099 && y3 >= 1900 && y3 <= 2099) {
        continue;
      }
    }
    return true;
  }
  const phoneRe = /(?:\(0\d{2,4}\)[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}|\b0\d{2,4}[\s.\-]\d{3,4}[\s.\-]?\d{3,4}\b|\b0\d{2,4}[\-]\d{6,8}\b|(?:\+91[\s.\-]?)?\b(?:0[\s.\-]?)?[6-9]\d{2,4}[\s.\-]?\d{2,4}[\s.\-]?\d{2,4}\b)/g;
  let m;
  while ((m = phoneRe.exec(q)) !== null) {
    const raw = m[0].replace(/\D/g, "");
    if (/^\(0\d{2,4}\)/.test(m[0]) || /^0\d{2,4}[-.\s]/.test(m[0]) || /^0\d{2,4}-\d{6,8}/.test(m[0])) {
      if (raw.length >= 10 && raw.length <= 12) return true;
    } else if (
      (m[0].indexOf("+91") === 0 && raw.length === 12 && /^[6-9]/.test(raw.slice(2))) ||
      (m[0].indexOf("0") === 0 && raw.length === 11 && /^[6-9]/.test(raw.slice(1))) ||
      (raw.length === 10 && /^[6-9]/.test(raw))
    ) {
      return true;
    }
  }
  if (/(?:^|[^0-9.])\b(?:19|20)\d{2}([\/-])(?:0?[1-9]|1[0-2])\1(?:0?[1-9]|[12]\d|3[01])\b(?![0-9.])/.test(q)) return true;
  if (/(?:^|[^0-9.])\b(?:0?[1-9]|[12]\d|3[01])([\/.\\-])(?:0?[1-9]|1[0-2])\1(?:19|20)\d{2}\b(?![0-9.])/.test(q)) return true;
  if (/(?:^|[^0-9.])\b(?:0?[1-9]|[12]\d|3[01])([/.])(?:0?[1-9]|1[0-2])\1\d{2}\b(?![0-9.])/.test(q)) return true;
  const MON = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
  if (new RegExp("\\b(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?[ -]+(?:" + MON + ")[ -]+(?:(?:19|20)\\d{2}|\\d{2})\\b", "i").test(q)) return true;
  if (new RegExp("\\b(?:" + MON + ")[ -]+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,\\s*|[ -]+)(?:(?:19|20)\\d{2}|\\d{2})\\b", "i").test(q)) return true;
  if (new RegExp("\\b(?:" + MON + ")[ -]+(?:19|20)\\d{2}\\b", "i").test(q)) return true;

  const idRe = /\b(?:Registration\s*(?:Number|No\.?)|Hospital\s*(?:Number|No\.?)|Hosp\s*(?:Number|No\.?)|MRN(?:\s*(?:Number|No\.?))?|UHID(?:\s*(?:Number|No\.?))?|UID|IPD\s*(?:Number|No\.?)|IP\s*(?:Number|No\.?)|OPD\s*(?:Number|No\.?)|OP\s*(?:Number|No\.?)|CR\s*(?:Number|No\.?)|Reg\s*(?:Number|No\.?))\b[ \t:#.-]*(?=[A-Za-z0-9\/-]*\d)[A-Za-z0-9\/-]{3,20}\b/i;
  if (idRe.test(q)) return true;
  return false;
}

async function runSourceWithTimeout(name, fn, baseConfig) {
  const timeoutMs = baseConfig.sourceTimeoutMs || DEFAULT_SOURCE_TIMEOUT_MS;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer = null;
  const srcConfig = Object.assign({}, baseConfig, {
    timeoutMs,
    deadline: Math.min(baseConfig.deadline || Infinity, Date.now() + timeoutMs),
    signal: controller ? controller.signal : null,
  });
  const timeoutP = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (controller) try { controller.abort(); } catch (e) {}
      reject(new ConnectorError("search_failed", (SOURCE_LABELS[name] || name) + " timed out"));
    }, timeoutMs);
  });
  try {
    const items = await Promise.race([fn(srcConfig), timeoutP]);
    if (items && !Array.isArray(items) && items.quotaExhausted) {
      return { source: name, ok: false, quotaExhausted: true, guidance: items.guidance || null };
    }
    return { source: name, ok: true, items: Array.isArray(items) ? items : [] };
  } catch (e) {
    return { source: name, ok: false, error: (e && e.message) || String(e || "failed") };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function findStudies(ctx, projectId, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, READ_ROLES);
  if (gate.status) return gateErr(gate, gate.status === 404 ? "Project not found" : "Finding studies needs a project role", requestId);
  const q = body && typeof body.q === "string" ? body.q.trim() : "";
  if (!q || q.length > 4000) return err(400, "invalid_body", "q must be 1-4000 characters", requestId);
  let limit = body && body.limit === undefined ? 20 : body.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50)
    return err(400, "invalid_body", "limit must be an integer from 1 to 50", requestId);
  if (hasPhiInQuery(q))
    return err(400, "phi_in_query", "Query contains personal details. Remove personal identifiers before searching.", requestId);
  if (!env.RESEARCH_CONTACT_EMAIL)
    return err(503, "search_unconfigured", "Research database contact is not configured", requestId);
  const config = configOf(env);
  if (ctx.cache !== undefined) config.cache = ctx.cache;
  const tasks = [
    runSourceWithTimeout("pubmed", (c) => pubmedLimited(q, limit, c), config),
    runSourceWithTimeout("europe_pmc", (c) => epmcLimited(q, limit, c), config),
    runSourceWithTimeout("crossref", (c) => crossrefLimited(q, limit, c), config),
  ];
  if (config.openAlexApiKey) {
    tasks.push(runSourceWithTimeout("openalex", async (c) => {
      const oaRes = await openalexSearchWorks(q, {
        apiKey: config.openAlexApiKey,
        contactEmail: config.contactEmail,
        limit,
        cache: config.cache,
        fetch: ctx.fetch,
        deadline: c.deadline,
        timeoutMs: c.timeoutMs,
        maxRetries: 1,
        guideDontBlock: true,
      });
      if (oaRes && oaRes.quotaExhausted) {
        return { quotaExhausted: true, guidance: oaRes.guidance, items: [] };
      }
      return (oaRes && oaRes.items) || [];
    }, config));
  }
  const outcomes = await Promise.all(tasks);
  const records = [];
  const failedSources = [];
  const okSources = [];
  const sourceGuidance = [];
  for (const o of outcomes) {
    if (o.ok) {
      okSources.push(SOURCE_LABELS[o.source] || o.source);
      records.push(...o.items);
    } else if (o.quotaExhausted) {
      if (o.guidance) sourceGuidance.push(o.guidance);
    } else {
      failedSources.push(o.source);
    }
  }
  if (!okSources.length)
    return err(502, "search_failed", "The literature databases could not be searched. Try again.", requestId);
  const merged = mergeDedup(records).slice(0, limit);
  const out = { results: merged.map(publicResult) };
  if (failedSources.length) {
    const failedNames = failedSources.map((s) => SOURCE_LABELS[s] || s);
    out.partial = true;
    out.failedSources = failedSources;
    out.notice = "Partial results from " + okSources.join(" and ") + " (" + failedNames.join(", ") + " timed out or could not be reached).";
  }
  if (sourceGuidance.length) {
    out.sourceGuidance = sourceGuidance;
    if (!out.notice && sourceGuidance[0] && sourceGuidance[0].userGuidance) {
      out.notice = sourceGuidance[0].userGuidance;
    }
  }
  return json(out, 200, { "x-request-id": requestId });
}

/* ---- auto-add ----------------------------------------------------------- */

function normOutcome(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function outcomeWords(outcome) {
  const raw = String(outcome || "");
  const out = [];
  const seen = new Set();
  const add = (w) => {
    const lw = String(w || "").toLowerCase();
    if (lw && !seen.has(lw)) { seen.add(lw); out.push(lw); }
  };
  for (const w of normOutcome(raw).split(" ")) {
    if (w.length < 4 || STOP.has(w)) continue;
    add(w);
    if (/haem/.test(w)) add(w.replace(/haem/g, "hem"));
    else if (/hem/.test(w)) add(w.replace(/hem/g, "haem"));
    if (/anaem/.test(w)) add(w.replace(/anaem/g, "anem"));
    if (/oedema/.test(w)) add(w.replace(/oedema/g, "edema"));
    if (/tumour/.test(w)) add(w.replace(/tumour/g, "tumor"));
    if (/caesar/.test(w)) add(w.replace(/caesar/g, "cesar"));
  }
  const acronyms = raw.match(/\b[A-Z]{2,4}\b/g) || [];
  for (const ac of acronyms) add(ac);
  if (/\bpostpartum\b/i.test(raw) && /\bha?emorrhag/i.test(raw)) add("pph");
  return out;
}
function sentenceMatches(sentence, words) {
  if (!words.length) return true;
  const s = sentence.toLowerCase();
  return words.some((w) => (w.length <= 3
    ? new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(s)
    : s.indexOf(w) >= 0));
}
function sentencesOf(text) {
  return String(text || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}
function numberPresent(quote, n) {
  /* 0.80 in the sentence and 0.8 in the row are the same number. A dot is part
   * of the number only when a digit follows it, so a sentence-ending period
   * does not hide 90 or 2371. Boundaries still stop 237 matching inside 2373,
   * and 49 matching inside 0.49. */
  const target = Number(n);
  if (!Number.isFinite(target)) return false;
  /* a leading minus (hyphen or unicode minus) belongs to the number, so -0.52 and 0.52 differ */
  const re = /(?<![0-9.])([-\u2212]?)(\d+(?:\.\d+)?)(?![0-9])(?!\.\d)/g;
  const text = String(quote || "");
  let m;
  while ((m = re.exec(text)) !== null) {
    const v = Number(m[2]);
    const signed = m[1] && !isRangeHyphen(text, m.index) ? -v : v;
    if (signed === target) return true;
  }
  return false;
}
/* "0.70-0.91": that hyphen is a range, not a sign on 0.91 */
function isRangeHyphen(text, i) {
  return i > 0 && /[0-9]/.test(text.charAt(i - 1));
}
function rowNumbers(row) {
  if (!row) return [];
  if (row.format === "counts") return [row.events1, row.total1, row.events2, row.total2];
  return [row.estimate, row.ciLower, row.ciUpper];
}
function reciprocalPresent(quote, n) {
  const target = Number(n);
  if (!Number.isFinite(target) || target <= 0) return false;
  const re = /(?<![0-9.])(\d+(?:\.\d+)?)(?![0-9])(?!\.\d)/g;
  const text = String(quote || "");
  let m;
  while ((m = re.exec(text)) !== null) {
    const v = Number(m[1]);
    if (v > 0 && Math.abs((1 / v) - target) <= 0.002) return true;
  }
  return false;
}
function numbersInQuote(row, quote) {
  if (row && row.inverted && row.format === "estimate") {
    return rowNumbers(row).every((n) => numberPresent(quote, n) || reciprocalPresent(quote, n));
  }
  return rowNumbers(row).every((n) => numberPresent(quote, n));
}
function asInt(n) {
  return typeof n === "number" && Number.isInteger(n) ? n : null;
}
function asFin(n) {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function parseCounts(sentence) {
  const gap80 = "(?:[^.!?]|\\.\\d){0,80}?";
  const gap40 = "(?:[^.!?]|\\.\\d){0,40}?";
  const slash = sentence.match(/(\d+)\s*\/\s*(\d+)\s*(?:\(\s*\d+(?:\.\d+)?\s*%\s*\))?\s*(?:vs\.?|versus|compared with|compared to)\s*(\d+)\s*\/\s*(\d+)/i);
  const of = sentence.match(new RegExp("(\\d+)\\s+of\\s+(\\d+)\\b" + gap80 + "\\b(?:versus|vs\\.?|compared with|compared to)\\s+(\\d+)\\s+of\\s+(\\d+)", "i"));
  const ofAnd = sentence.match(new RegExp("(\\d+)\\s+of\\s+(\\d+)\\b" + gap80 + "\\b(?:group|arm)\\b" + gap40 + "\\band(?:\\s+in)?\\s+(\\d+)\\s+of\\s+(\\d+)\\b", "i"));
  const slashAnd = sentence.match(new RegExp("(\\d+)\\s*/\\s*(\\d+)\\s*(?:\\(\\s*\\d+(?:\\.\\d+)?\\s*%\\s*\\))?" + gap80 + "\\b(?:group|arm)\\b" + gap40 + "\\band(?:\\s+in)?\\s+(\\d+)\\s*/\\s*(\\d+)", "i"));
  const tblPct = sentence.match(/Header:\s*[^|]*?\b[Nn]\s*=\s*(\d+)\b[^|]*?\b[Nn]\s*=\s*(\d+)\b[^|]*\|\s*[^|]*?(\d+)\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)\s+(\d+)\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)/);
  const m = slash || of || ofAnd || slashAnd;
  let events1, total1, events2, total2;
  if (m) {
    events1 = Number(m[1]); total1 = Number(m[2]); events2 = Number(m[3]); total2 = Number(m[4]);
  } else if (tblPct) {
    total1 = Number(tblPct[1]); total2 = Number(tblPct[2]); events1 = Number(tblPct[3]); events2 = Number(tblPct[4]);
  } else {
    return null;
  }
  if (![events1, total1, events2, total2].every((n) => Number.isInteger(n))) return null;
  if (total1 < 1 || total2 < 1 || events1 < 0 || events2 < 0) return null;
  if (events1 > total1 || events2 > total2) return null;
  return { format: "counts", events1, total1, events2, total2 };
}
/* Long names match any case; abbreviations only in capitals, so the English
 * word "or" is never read as an odds ratio. */
const MEASURE_ABBR = { RR: ["RR", "RRR"], OR: ["OR", "aOR"], HR: ["HR", "aHR"], MD: ["MD", "WMD"], SMD: ["SMD"], RD: ["RD", "ARD"] };
const MEASURE_NAMES = {
  RR: ["risk ratio", "relative risk", "rate ratio"],
  OR: ["odds ratio"],
  HR: ["hazard ratio"],
  MD: ["mean difference", "difference in means"],
  SMD: ["standardised mean difference", "standardized mean difference"],
  RD: ["risk difference", "absolute risk difference"],
};
const NUM = "([-+]?\\d+(?:\\.\\d+)?)\\s*%?";
/* label, up to 40 words or marks of filler (an outcome name can sit between "hazard ratio for" and the number) (words may hold digits, as HbA1c) ("in HbA1c was", ", 0.74; 95% confidence interval [CI],"), estimate,
 * then the 95% CI in any common journal style, then the two limits. */
const TAIL = "(?:[A-Za-z][A-Za-z0-9]*|[^\\dA-Za-z+\\-]){0,40}?" + NUM +
  "\\s*[,;:(\\[]?\\s*(?:95\\s*%\\s*)?(?:confidence\\s+interval|CI)?\\s*(?:\\[CI\\]|\\(CI\\))?\\s*[,:;]?\\s*" +
  NUM + "\\s*(?:to|-|,|;)\\s*" + NUM;
function estimateRegexes(measure) {
  const out = [];
  const names = MEASURE_NAMES[measure] || [];
  const abbr = MEASURE_ABBR[measure] || [];
  if (names.length) out.push(new RegExp("\\b(?:" + names.join("|") + ")\\b(?:\\s*[\\[(][A-Za-z]{2,4}[\\])])?" + TAIL, "i"));
  if (abbr.length) out.push(new RegExp("\\b(?:" + abbr.join("|") + ")\\b" + TAIL));
  return out;
}
function normaliseDashes(sentence) {
  /* unicode minus is a sign; en and em dashes and the non-breaking hyphen are range separators */
  return String(sentence || "").replace(/\u2212/g, "-").replace(/\s*[\u2013\u2014\u2011]\s*/g, " to ");
}
function parseEstimate(sentence, measure) {
  const text = normaliseDashes(sentence);
  for (const re of estimateRegexes(measure)) {
    const m = text.match(re);
    if (!m) continue;
    const estimate = Number(m[1]), ciLower = Number(m[2]), ciUpper = Number(m[3]);
    if (![estimate, ciLower, ciUpper].every((n) => Number.isFinite(n))) continue;
    if (!(ciLower < estimate && estimate < ciUpper)) continue;
    if ((measure === "RR" || measure === "OR" || measure === "HR") && !(estimate > 0 && ciLower > 0 && ciUpper > 0)) continue;
    return { format: "estimate", estimate, ciLower, ciUpper };
  }
  return null;
}
function hasInvertedRatioWording(sentence) {
  const s = String(sentence || "");
  return /\b(?:lower|fewer|less|reduced|decreased)\b[^.!?]{0,60}?\bin\s+(?:the\s+)?(?:experimental|intervention|treatment|study|active)\b/i.test(s) &&
    /\b(?:compared\s+with|versus|vs\.?)\b[^.!?]{0,60}?\b(?:placebo|control)\b/i.test(s);
}
function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}
export function parseText(text, measure, words, location) {
  const sents = sentencesOf(text);
  const primaryOutcomeMatches = sents.some((s) => /\bprimary\s+(?:outcome|end\s*point)s?\b/i.test(s) && sentenceMatches(s, words));
  let firstEstimate = null;
  for (const sentence of sents) {
    const matched = sentenceMatches(sentence, words) ||
      (primaryOutcomeMatches && /\bprimary\s+(?:outcome|end\s*point)s?\b/i.test(sentence));
    if (!matched) continue;
    const quote = sentence.slice(0, 2000);
    if (COUNT_MEASURES[measure]) {
      const countsRow = parseCounts(sentence);
      if (countsRow && numbersInQuote(countsRow, quote)) {
        return Object.assign({ quote, location: location || "abstract", confidence: 1, measure }, countsRow);
      }
    }
    if (!firstEstimate) {
      let estRow = parseEstimate(sentence, measure);
      if (estRow && numbersInQuote(estRow, quote)) {
        if ((measure === "RR" || measure === "OR" || measure === "HR") &&
            estRow.estimate > 1 && hasInvertedRatioWording(sentence)) {
          estRow = {
            format: "estimate",
            estimate: round3(1 / estRow.estimate),
            ciLower: round3(1 / estRow.ciUpper),
            ciUpper: round3(1 / estRow.ciLower),
            inverted: true,
          };
        }
        firstEstimate = Object.assign({ quote, location: location || "abstract", confidence: 1, measure }, estRow);
        if (!COUNT_MEASURES[measure]) return firstEstimate;
      }
    }
  }
  return firstEstimate;
}

/* p next to an estimate, kept as the comparison the abstract printed ("<0.001"). */
function pValue(sentence) {
  const m = String(sentence || "").match(/\bp\s*([<=>])\s*(\d*\.\d+|\d+)/i);
  return m ? m[1] + m[2] : "";
}

/* Every counts row and estimate-with-CI that parseCounts / parseEstimate can
 * read, in sentence order, at most 5. The paper card calls this. Auto-add
 * still uses parseText, which returns one row for one measure. */
export function parseFindings(text) {
  const out = [];
  const seen = new Set();
  for (const sentence of sentencesOf(text)) {
    const quote = sentence.slice(0, 2000);
    const counts = parseCounts(sentence);
    if (counts && numbersInQuote(counts, quote)) {
      const key = "c:" + counts.events1 + ":" + counts.total1 + ":" + counts.events2 + ":" + counts.total2;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          format: "counts", events1: counts.events1, total1: counts.total1,
          events2: counts.events2, total2: counts.total2, quote,
        });
        if (out.length >= 5) return out;
      }
    }
    for (let i = 0; i < FINDING_MEASURES.length; i++) {
      const measure = FINDING_MEASURES[i];
      const est = parseEstimate(sentence, measure);
      if (!est || !numbersInQuote(est, quote)) continue;
      const key = measure + ":" + est.estimate + ":" + est.ciLower + ":" + est.ciUpper;
      if (seen.has(key)) continue;
      seen.add(key);
      const row = {
        measure, format: "estimate", estimate: est.estimate,
        ciLower: est.ciLower, ciUpper: est.ciUpper, quote,
      };
      const p = pValue(sentence);
      if (p) row.p = p;
      out.push(row);
      if (out.length >= 5) return out;
    }
  }
  return out;
}

function emptyItem(status, message, meta) {
  return {
    status,
    study: null,
    fields: null,
    quote: "",
    location: "",
    method: "",
    message: message || "",
    oaPdfUrl: (meta && meta.oaPdfUrl) || "",
    pmcid: (meta && meta.pmcid) || "",
  };
}
function needsPdf(meta) {
  return emptyItem("needs_pdf", "The abstract did not contain a complete result. Upload the PDF (the full paper) so the numbers can be read from a table.", meta);
}
function failedItem(message, meta) {
  return emptyItem("failed", message || "This record could not be read. Check the PMID (PubMed identifier) or DOI (digital object identifier).", meta);
}
function fieldsOf(row) {
  if (!row) return null;
  if (row.format === "counts")
    return { events1: row.events1, total1: row.total1, events2: row.events2, total2: row.total2 };
  return { estimate: row.estimate, ciLower: row.ciLower, ciUpper: row.ciUpper };
}
function inputsOf(row) {
  if (row.format === "counts")
    return { events1: row.events1, n1: row.total1, events2: row.events2, n2: row.total2 };
  return { effect: row.estimate, ciLower: row.ciLower, ciUpper: row.ciUpper };
}
function studyOf(row) {
  return {
    id: row.id, projectId: row.project_id, label: row.label || "", measure: row.measure,
    inputs: JSON.parse(row.inputs_json || "{}"), locator: JSON.parse(row.locator_json || "{}"),
    quote: row.quote || "", verified: row.verified === 1,
    verifiedBy: row.verified_by || "", verifiedAt: row.verified_at == null ? null : row.verified_at,
    version: row.version, createdBy: row.created_by || "",
    createdAt: row.created_ts, updatedAt: row.updated_ts,
  };
}
function labelOf(authors, year, title, pmid) {
  const family = firstAuthorKey(authors);
  const nice = family ? family.charAt(0).toUpperCase() + family.slice(1) : "";
  if (nice && year) return (nice + " " + year).slice(0, 240);
  if (pmid) return ("PMID " + pmid).slice(0, 240);
  return String(title || "Study").slice(0, 240);
}
function citationOf(pmid, doi, title) {
  const parts = [];
  if (pmid) parts.push("PMID " + pmid);
  if (doi) parts.push("DOI " + doi);
  /* A PDF-only study has no PMID or DOI: cite its own title, never a bare "Record". */
  return (parts.join(". ") || String(title || "").trim() || "Untitled study").slice(0, 500);
}
function locationString(loc) {
  if (typeof loc === "string") return loc.trim().slice(0, 200);
  if (loc && typeof loc === "object" && !Array.isArray(loc)) {
    const bits = [];
    if (loc.table) bits.push(String(loc.table));
    if (loc.page !== undefined && loc.page !== null && loc.page !== "") bits.push("page " + loc.page);
    if (loc.section) bits.push(String(loc.section));
    return bits.join(", ").slice(0, 200);
  }
  return "";
}

function hasResultNumber(text) {
  return /\d+\s*\/\s*\d+|\d+\s+of\s+\d+|\d+(?:\.\d+)?\s*%|\b(?:RR|OR|HR|MD|SMD)\b|\brisk ratio\b|\bodds ratio\b|\bhazard ratio\b|\bmean difference\b/i.test(text);
}
function snippetsFromXml(xml, words) {
  const out = [];
  const fallback = [];
  const tables = String(xml || "").split(/<table\b/i).slice(1);
  for (const table of tables) {
    const cap = stripTags((table.match(/<caption[\s\S]*?<\/caption>/i) || table.match(/<title[\s\S]*?<\/title>/i) || [""])[0]);
    const tableName = (cap.match(/table\s+\d+[a-z]?/i) || [""])[0];
    const theadText = stripTags((table.match(/<thead[\s\S]*?<\/thead>/i) || [""])[0]);
    const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const headerPrefix = theadText || (rows[0] && /<th\b/i.test(rows[0]) ? stripTags(rows[0]) : "");
    for (const row of rows) {
      const text = stripTags(row);
      if (!text || !hasResultNumber(text)) continue;
      const combined = (headerPrefix && text.indexOf(headerPrefix) < 0)
        ? ("Header: " + headerPrefix + " | " + text)
        : text;
      const entry = { text: combined.slice(0, 1000), location: tableName || "table" };
      if (sentenceMatches(text, words)) out.push(entry);
      else if (fallback.length < 30) fallback.push(entry);
    }
  }
  const paras = String(xml || "").match(/<p[\s\S]*?<\/p>/gi) || [];
  for (const para of paras) {
    const text = stripTags(para);
    for (const sentence of sentencesOf(text)) {
      if (!hasResultNumber(sentence)) continue;
      const entry = { text: sentence.slice(0, 1000), location: "full text" };
      if (sentenceMatches(sentence, words)) out.push(entry);
      else if (fallback.length < 40) fallback.push(entry);
    }
  }
  if (out.length < 3 && fallback.length) {
    for (const fb of fallback) {
      out.push(fb);
      if (out.length >= 40) break;
    }
  }
  return out;
}
function reconstructOpenAlexAbstract(inv) {
  if (!inv || typeof inv !== "object" || Array.isArray(inv)) return "";
  const pairs = [];
  for (const word of Object.keys(inv)) {
    const idxs = inv[word];
    if (!Array.isArray(idxs)) continue;
    for (const pos of idxs) {
      if (typeof pos === "number" && Number.isFinite(pos)) pairs.push([pos, word]);
    }
  }
  if (!pairs.length) return "";
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map((p) => p[1]).join(" ").replace(/\s+/g, " ").trim();
}
function extractPmcId(s) {
  const m = String(s || "").match(/(PMC\d+)/i);
  return m ? m[1].toUpperCase() : "";
}
async function openAlexLookup(pmid, doi, config) {
  const oaKey = config && config.openAlexApiKey ? String(config.openAlexApiKey).trim() : "";
  if (!oaKey) return null;
  const email = config && config.contactEmail ? config.contactEmail : "";
  let pathId = "";
  let cacheUrl = "";
  if (doi && doi.indexOf("10.") === 0) {
    pathId = "https://doi.org/" + doi;
    cacheUrl = "https://stewardmd.in/__research_cache/openalex/lookup/v1/doi/" + encodeURIComponent(doi);
  } else if (pmid && /^\d+$/.test(pmid)) {
    pathId = "pmid:" + pmid;
    cacheUrl = "https://stewardmd.in/__research_cache/openalex/lookup/v1/pmid/" + encodeURIComponent(pmid);
  } else {
    return null;
  }
  const cache = config && config.cache;
  if (cache && typeof cache.match === "function") {
    try {
      const hitRes = await cache.match(cacheUrl);
      if (hitRes) {
        const hitBody = await hitRes.json();
        if (hitBody && typeof hitBody === "object") return hitBody;
      }
    } catch (e) {}
  }
  const p = new URLSearchParams();
  p.set("api_key", oaKey);
  if (email) p.set("mailto", email);
  const url = "https://api.openalex.org/works/" + encodeURIComponent(pathId) + "?" + p.toString();
  const headers = email ? { "User-Agent": politeUserAgent(email), "Accept": "application/json" } : { "Accept": "application/json" };
  let body = null;
  try {
    const tOpts = Object.assign(transport(config, headers), { failFastOnDailyQuota: true });
    body = await readJson(await fetchWithRetry(url, tOpts));
  } catch (e) {
    return null;
  }
  if (!body || typeof body !== "object" || !body.id) return null;
  const bestOa = body.best_oa_location || {};
  const primaryLoc = body.primary_location || {};
  const oa = body.open_access || {};
  const pmcid = extractPmcId(body.ids && body.ids.pmcid);
  const license = String(bestOa.license || primaryLoc.license || "").trim();
  const rawPdf = bestOa.pdf_url || primaryLoc.pdf_url || ((oa.oa_url && /\.pdf(?:$|\?)/i.test(oa.oa_url)) ? oa.oa_url : "");
  const oaPdfUrl = rawPdf
    ? String(rawPdf)
    : ((pmcid && oa.is_oa) ? ("https://europepmc.org/backend/ptpmcrender.fcgi?accid=" + pmcid + "&blobtype=pdf") : "");
  const out = {
    title: body.title ? String(body.title) : "",
    year: typeof body.publication_year === "number" ? body.publication_year : null,
    pmcid,
    isOpenAccess: !!(oa && oa.is_oa),
    license,
    oaPdfUrl,
    abstract: reconstructOpenAlexAbstract(body.abstract_inverted_index),
  };
  if (cache && typeof cache.put === "function") {
    try {
      await cache.put(cacheUrl, new Response(JSON.stringify(out), {
        headers: { "content-type": "application/json", "cache-control": "max-age=" + (7 * 24 * 60 * 60) },
      }));
    } catch (e) {}
  }
  return out;
}
async function epmcLookup(pmid, doi, config) {
  const parts = [];
  if (pmid) parts.push("(EXT_ID:" + pmid + " AND SRC:MED)");
  if (doi) parts.push('DOI:"' + String(doi).replace(/"/g, "") + '"');
  if (!parts.length) return null;
  const email = requireContactEmail(config);
  const p = new URLSearchParams();
  p.set("query", parts.join(" OR "));
  p.set("resultType", "core");
  p.set("format", "json");
  p.set("pageSize", "1");
  const body = await readJson(await fetchWithRetry(EPMC_SEARCH + "?" + p.toString(), transport(config, {
    "User-Agent": politeUserAgent(email), "Accept": "application/json",
  })));
  const list = resultListOf(body);
  return list.length ? list[0] : null;
}
async function oaSnippets(raw, words, config) {
  if (!raw || !fullTextAllowed(raw)) return [];
  const pmcid = String(raw.pmcid || "");
  if (!/^PMC\d+$/.test(pmcid)) return [];
  const res = await fetchWithRetry(EPMC_XML + pmcid + "/fullTextXML", transport(config, {
    "User-Agent": politeUserAgent(config.contactEmail), "Accept": "application/xml",
  }));
  const xml = await res.text();
  return snippetsFromXml(xml, words);
}

const GENERIC_OUTCOME = new Set(["primary", "secondary", "main", "outcome", "outcomes", "endpoint", "endpoints"]);
function aiRowOk(parsed, measure, snippets, words) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (parsed.measure !== measure) return null;
  if (parsed.format !== "counts" && parsed.format !== "estimate") return null;
  const quote = typeof parsed.quote === "string" ? parsed.quote.trim() : "";
  if (!quote || quote.length > 2000) return null;
  if (snippets.indexOf(quote) < 0) return null;
  /* The quote must name the requested outcome, so a baseline or secondary-outcome row is not saved. */
  const specific = (words || []).filter((w) => !GENERIC_OUTCOME.has(w));
  if (specific.length && !sentenceMatches(quote, specific)) return null;
  if (parsed.confidence !== undefined) {
    const c = parsed.confidence;
    if (typeof c !== "number" || c < 0 || c > 1) return null;
  }
  let row;
  if (parsed.format === "counts") {
    if (!COUNT_MEASURES[measure]) return null;
    const events1 = asInt(parsed.events1), total1 = asInt(parsed.total1);
    const events2 = asInt(parsed.events2), total2 = asInt(parsed.total2);
    if (events1 == null || total1 == null || events2 == null || total2 == null) return null;
    if (total1 < 1 || total2 < 1 || events1 < 0 || events2 < 0) return null;
    if (events1 > total1 || events2 > total2) return null;
    row = { format: "counts", events1, total1, events2, total2 };
  } else {
    const estimate = asFin(parsed.estimate), ciLower = asFin(parsed.ciLower), ciUpper = asFin(parsed.ciUpper);
    if (estimate == null || ciLower == null || ciUpper == null) return null;
    if (!(ciLower < estimate && estimate < ciUpper)) return null;
    if ((measure === "RR" || measure === "OR" || measure === "HR") && !(estimate > 0 && ciLower > 0 && ciUpper > 0)) return null;
    row = {
      format: "estimate",
      estimate,
      ciLower,
      ciUpper,
      ...(parsed.inverted || hasInvertedRatioWording(quote) ? { inverted: true } : {}),
    };
  }
  if (!numbersInQuote(row, quote)) return null;
  const location = locationString(parsed.location) || "abstract";
  return Object.assign({ quote, location, confidence: parsed.confidence == null ? null : parsed.confidence, measure }, row);
}

async function cacheKey(api, pmid, doi, outcome, measure) {
  const material = String(pmid || "") + "||" + String(doi || "") + "|" + normOutcome(outcome) + "|" + measure;
  return api.sha256Hex(material);
}
async function readCache(db, key) {
  const row = await db.prepare("SELECT value_json FROM research_paper_numbers WHERE cache_key=?").bind(key).first();
  if (!row) return null;
  try {
    const value = JSON.parse(row.value_json || "");
    if (!value || typeof value !== "object") return null;
    if (!value.quote || (value.format !== "counts" && value.format !== "estimate")) return null;
    return value;
  } catch (e) { return null; }
}
async function writeCache(db, api, uid, projectId, key, pmid, doi, outcome, measure, value) {
  const now = Date.now();
  await db.prepare("INSERT INTO research_paper_numbers (cache_key,pmid,doi,outcome_norm,measure,value_json,created_ts) VALUES (?,?,?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET value_json=excluded.value_json, created_ts=excluded.created_ts")
    .bind(key, pmid || "", doi || "", normOutcome(outcome), measure, JSON.stringify(value), now).run();
  await api.audit(db, projectId, uid, "paper_numbers.stored", key, { measure, method: value.method || "" });
}

async function insertStudy(db, api, uid, projectId, measure, packed, method) {
  const id = api.uuid("st_");
  const now = Date.now();
  const quote = String(packed.quote || "").slice(0, 2000);
  const location = packed.location || "abstract";
  const table = /^table\b/i.test(location) ? location.slice(0, 200) : "";
  const locator = {
    kind: "manual",
    citation: packed.citation || citationOf(packed.pmid, packed.doi, packed.title),
    page: "",
    section: table ? "" : location.slice(0, 200),
    table,
    quote,
    aiSuggested: true,
    method,
  };
  const label = String(packed.label || labelOf(null, null, packed.title, packed.pmid)).slice(0, 240);
  await db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,0,'',NULL,1,?,?,?)")
    .bind(id, projectId, label, measure, JSON.stringify(inputsOf(packed)), JSON.stringify(locator), quote, uid, now, now).run();
  await api.audit(db, projectId, uid, "study.created", id, { measure, method, verified: false });
  await api.audit(db, projectId, uid, "study.auto_added", id, { measure, method, aiSuggested: true });
  const row = await db.prepare("SELECT * FROM research_studies WHERE id=?").bind(id).first();
  return {
    status: "filled",
    study: studyOf(row),
    fields: fieldsOf(packed),
    quote,
    location,
    method,
  };
}

async function defaultMeasure(db, projectId, requested) {
  if (requested !== undefined && requested !== null && requested !== "") {
    return MEASURES.indexOf(requested) >= 0 ? requested : null;
  }
  const protocol = await db.prepare("SELECT content_json FROM research_protocols WHERE project_id=? ORDER BY version DESC LIMIT 1")
    .bind(projectId).first();
  if (protocol) {
    try {
      const content = JSON.parse(protocol.content_json || "{}");
      const from = content && (content.measure || (content.outcomes && content.outcomes.measure));
      if (MEASURES.indexOf(from) >= 0) return from;
    } catch (e) { /* default RR */ }
  }
  return "RR";
}

async function loadRecord(item, config) {
  const pmid = typeof item.pmid === "string" ? item.pmid.trim() : "";
  const doi = normaliseDoi(item.doi) || (typeof item.doi === "string" ? item.doi.trim() : "");
  if (pmid && !/^\d{1,12}$/.test(pmid)) return { error: "bad_id" };
  let abstract = "";
  let title = typeof item.title === "string" ? item.title.trim() : "";
  let authors = [];
  let year = null;
  let resolvedDoi = doi && doi.indexOf("10.") === 0 ? doi : "";
  let resolvedPmid = /^\d+$/.test(pmid) ? pmid : "";
  if (resolvedPmid) {
    const abstracts = await efetchAbstracts([resolvedPmid], config);
    const art = abstracts.get(resolvedPmid);
    if (art) abstract = art.abstract || "";
    try {
      const raws = await pubmed.fetchRecords([resolvedPmid], config);
      if (raws[0]) {
        const rec = pubmed.normalise(raws[0]);
        title = rec.title || title;
        authors = rec.authors || [];
        year = rec.year;
        if (!resolvedDoi) resolvedDoi = normaliseDoi(rec.doi) || "";
      }
    } catch (e) { /* abstract can still be enough */ }
  }
  let epmc = null;
  try { epmc = await epmcLookup(resolvedPmid, resolvedDoi, config); } catch (e) { epmc = null; }
  if (epmc) {
    if (!abstract) abstract = stripTags(epmc.abstractText || "");
    if (!title) title = String(epmc.title || "");
    if (!resolvedPmid && epmc.pmid) resolvedPmid = String(epmc.pmid);
    if (!resolvedDoi) resolvedDoi = normaliseDoi(epmc.doi) || "";
    if (year == null) {
      const y = parseInt(epmc.pubYear, 10);
      if (Number.isFinite(y)) year = y;
    }
  }
  let oaPdfUrl = epmc ? epmcPdfUrl(epmc) : "";
  let pmcid = extractPmcId(epmc && epmc.pmcid);
  const needOaEnrich = (resolvedDoi || resolvedPmid) && (!abstract || !pmcid || !oaPdfUrl || !(epmc && (epmc.license || epmc.licence)));
  if (needOaEnrich) {
    let oaRec = null;
    try { oaRec = await openAlexLookup(resolvedPmid, resolvedDoi, config); } catch (e) { oaRec = null; }
    if (oaRec) {
      if (!abstract && oaRec.abstract) abstract = oaRec.abstract;
      if (!title && oaRec.title) title = oaRec.title;
      if (year == null && oaRec.year != null) year = oaRec.year;
      if (!pmcid && oaRec.pmcid) pmcid = oaRec.pmcid;
      if (!oaPdfUrl && oaRec.oaPdfUrl) oaPdfUrl = oaRec.oaPdfUrl;
      if (!epmc) {
        epmc = {
          pmcid: oaRec.pmcid || "",
          isOpenAccess: oaRec.isOpenAccess ? "Y" : "N",
          license: oaRec.license || "",
        };
      } else {
        if (!epmc.pmcid && oaRec.pmcid) epmc.pmcid = oaRec.pmcid;
        if (!epmc.isOpenAccess && oaRec.isOpenAccess) epmc.isOpenAccess = "Y";
        if (!epmc.license && !epmc.licence && oaRec.license) epmc.license = oaRec.license;
      }
    }
  }
  return { pmid: resolvedPmid, doi: resolvedDoi, pmcid, oaPdfUrl, abstract, title, authors, year, epmc };
}

export async function autoAddStudies(ctx, projectId, body) {
  const { env, db, uid, requestId, api } = ctx;
  const { json, err, projectGate, gateErr } = api;
  const gate = await projectGate(db, projectId, uid, WRITE_ROLES);
  if (gate.status) return gateErr(gate, gate.status === 404 ? "Project not found" : "Adding studies needs an owner, editor or analyst role", requestId);
  const items = body && body.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 20)
    return err(400, "invalid_body", "items must list 1 to 20 records", requestId);
  const outcome = body && typeof body.outcome === "string" ? body.outcome.trim() : "";
  if (!outcome || outcome.length > 500) return err(400, "invalid_body", "outcome must be 1-500 characters", requestId);
  const measure = await defaultMeasure(db, projectId, body && body.measure);
  if (!measure) return err(400, "invalid_body", "measure must be RR, OR, HR, MD or SMD", requestId);
  const words = outcomeWords(outcome);
  const results = [];
  let totalCostInr = 0;
  let totalCostMt = 0;
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      results.push(failedItem("Each item needs a PMID (PubMed identifier) or a DOI (digital object identifier)."));
      continue;
    }
    const pmidIn = typeof item.pmid === "string" ? item.pmid.trim() : "";
    const doiIn = normaliseDoi(item.doi) || "";
    const clientPdfText = typeof item.pdfText === "string" ? item.pdfText.replace(/\s+/g, " ").trim().slice(0, KEPT_CAP) : "";
    const clientTitle = typeof item.title === "string" ? item.title.trim().slice(0, 400) : "";
    if (!pmidIn && !doiIn && !(clientPdfText && clientTitle)) {
      results.push(failedItem("Each item needs a PMID (PubMed identifier) or a DOI (digital object identifier)."));
      continue;
    }
    /* Uploaded study PDFs are published papers read on the phone: no PHI gate (owner 2026-12-03). */
    const requestPmid = /^\d+$/.test(pmidIn) ? pmidIn : "";
    const key = (requestPmid || doiIn) ? await cacheKey(api, requestPmid, doiIn, outcome, measure) : "";
    const cached = (!clientPdfText && key) ? await readCache(db, key) : null;
    if (cached && cached.measure === measure && numbersInQuote(cached, cached.quote)) {
      if (COUNT_MEASURES[measure] && cached.format === "estimate") {
        const upgradedCounts = parseCounts(cached.quote || "");
        if (upgradedCounts && numbersInQuote(upgradedCounts, cached.quote)) {
          const upgraded = Object.assign({}, cached, upgradedCounts, { countsChecked: true });
          await writeCache(db, api, uid, projectId, key, requestPmid, doiIn, outcome, measure, upgraded);
          results.push(await insertStudy(db, api, uid, projectId, measure, upgraded, "cache"));
          continue;
        }
        if (cached.countsChecked) {
          results.push(await insertStudy(db, api, uid, projectId, measure, cached, "cache"));
          continue;
        }
      } else {
        results.push(await insertStudy(db, api, uid, projectId, measure, cached, "cache"));
        continue;
      }
    }
    if (!env.RESEARCH_CONTACT_EMAIL)
      return err(503, "search_unconfigured", "Research database contact is not configured", requestId);
    let loaded;
    if (clientPdfText && !requestPmid && !doiIn) {
      loaded = { pmid: "", doi: "", pmcid: "", oaPdfUrl: "", abstract: "", title: clientTitle, authors: [], year: null, epmc: null };
    } else {
      try { loaded = await loadRecord(item, configOf(env)); }
      catch (e) {
        const code = e instanceof ConnectorError ? e.code : "";
        results.push(failedItem(code === "invalid_search"
          ? "This record could not be read. Check the PMID (PubMed identifier) or DOI (digital object identifier)."
          : "The literature databases could not be reached. Try again."));
        continue;
      }
    }
    if (loaded.error) {
      results.push(failedItem());
      continue;
    }
    if (!loaded.title && clientTitle) loaded.title = clientTitle;
    let extra = [];
    if (!clientPdfText) {
      try { extra = await oaSnippets(loaded.epmc, words, configOf(env)); }
      catch (e) { extra = []; }
    }
    let kept = String(loaded.abstract || "").trim();
    const pieces = kept ? [{ text: kept, location: "abstract" }] : [];
    if (clientPdfText) {
      const pdfBudget = Math.max(0, KEPT_CAP - kept.length - 1);
      const pdfClip = clientPdfText.slice(0, pdfBudget);
      if (pdfClip) {
        kept = kept ? kept + "\n" + pdfClip : pdfClip;
        const pdfSents = sentencesOf(pdfClip);
        for (const ps of pdfSents) {
          if (hasResultNumber(ps)) pieces.push({ text: ps.slice(0, 1000), location: "pdf" });
        }
        if (!pieces.length) pieces.push({ text: pdfClip.slice(0, 4000), location: "pdf" });
      }
    }
    for (const snip of extra) {
      if ((kept.length + snip.text.length) > KEPT_CAP) break;
      kept = kept ? kept + "\n" + snip.text : snip.text;
      pieces.push(snip);
    }
    kept = kept.slice(0, KEPT_CAP);
    if (!kept) {
      results.push(needsPdf(loaded));
      continue;
    }
    let parsed = null;
    /* A read PDF goes straight to MaiK AI; the regex parser is for abstracts only. */
    for (const piece of (clientPdfText ? [] : pieces)) {
      const hit = parseText(piece.text, measure, words, piece.location);
      if (!hit) continue;
      if (!parsed || (COUNT_MEASURES[measure] && parsed.format !== "counts" && hit.format === "counts")) {
        parsed = hit;
      }
      if (!COUNT_MEASURES[measure] || parsed.format === "counts") break;
    }
    let method = "parser";
    if (!parsed) {
      const countPref = COUNT_MEASURES[measure]
        ? "For " + measure + ", if raw event counts and arm totals (events1, total1, events2, total2) appear in the snippets (including table headers with N = ...), ALWAYS prefer format=\"counts\" over format=\"estimate\". "
        : "";
      const system = "You extract one result from the snippets for the outcome the user names. " +
        "Return ONLY a JSON object {measure, format, events1, total1, events2, total2, estimate, ciLower, ciUpper, quote, location, confidence}. " +
        "format is \"counts\" or \"estimate\". measure is " + measure + ". " +
        countPref +
        "quote is copied exactly from the snippets. location is a short place such as abstract or a table name. " +
        "confidence is from 0 to 1. Do not invent a number. If the snippets do not contain a complete " + measure + " result, return {\"measure\":\"" + measure + "\",\"format\":\"estimate\",\"quote\":\"\",\"location\":\"\",\"confidence\":0}.";
      const prompt = "Outcome: " + outcome + "\nMeasure: " + measure + "\n\nSnippets:\n" + kept;
      const refId = api.uuid("aut_");
      const userScan = scan(outcome + "\n" + measure);
      if (userScan.blocked) {
        const categories = phiCategories(userScan.hits);
        await api.audit(db, projectId, uid, "ai_phi_blocked", refId, { categories, purpose: "study_auto_add" });
        return json({ error: { code: "phi_blocked", message: "Patient identifiers detected; the AI call was blocked.", requestId },
          categories }, 422, { "x-request-id": requestId });
      }
      const out = await runUserAi(ctx, projectId, "study_auto_add", system, prompt, refId, {
        temperature: 0, maxOutputTokens: AI_MAX_OUT, insufficientMessage: TOKENS_MESSAGE,
        publicLiterature: true,
      });
      if (out.error) {
        const status = out.error.status;
        if (status === 402 || status === 422) return out.error;
        results.push(failedItem("The AI service could not complete this request. Try again."));
        continue;
      }
      parsed = aiRowOk(extractJson(out.text), measure, kept, words);
      method = "ai";
      totalCostInr += Number(out.costInr) || 0;
      totalCostMt += Number(out.costMt) || 0;
      if (!parsed) {
        results.push(needsPdf(loaded));
        continue;
      }
    }
    const packed = Object.assign({}, parsed, {
      pmid: loaded.pmid, doi: loaded.doi, title: loaded.title,
      label: labelOf(loaded.authors, loaded.year, loaded.title, loaded.pmid),
      citation: citationOf(loaded.pmid, loaded.doi, loaded.title),
      method,
      countsChecked: true,
    });
    const filled = await insertStudy(db, api, uid, projectId, measure, packed, method);
    if (!clientPdfText) {
      const cacheValue = Object.assign({}, packed, { method });
      if (key) await writeCache(db, api, uid, projectId, key, requestPmid, doiIn, outcome, measure, cacheValue);
      const loadedKey = (loaded.pmid || loaded.doi) ? await cacheKey(api, loaded.pmid, loaded.doi, outcome, measure) : "";
      if (loadedKey && loadedKey !== key)
        await writeCache(db, api, uid, projectId, loadedKey, loaded.pmid, loaded.doi, outcome, measure, cacheValue);
    }
    results.push(filled);
  }
  return json({ results, costInr: Math.round(totalCostInr * 100) / 100, costMt: Math.round(totalCostMt) }, 200, { "x-request-id": requestId });
}
