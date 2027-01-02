/* ResearchMD Phase 1.4 OpenAlex connector (ES module).
 * Terms: docs/research/research-2.0b-database-terms.md section 8.
 * - Server side only. Outbound requests carry DOIs or PMIDs, never case text.
 * - Key read from env.OPENALEX_API_KEY by the route and passed in; it is sent
 *   as the documented `api_key` query parameter. A missing key makes the
 *   feature unavailable (the app hides it) and never reaches the network.
 * - Batch lookup uses the documented OR filter (`doi:a|b|c`, `pmid:1|2`).
 *   Same-field OR is supported; mixing filters with `|` is not, so DOIs and
 *   PMIDs are requested separately. At most 50 values per request (the
 *   documented OR limit is 100; 50 keeps URLs short).
 * - Every work is cached for 7 days in the Cloudflare Cache API, keyed by the
 *   normalised DOI or PMID that was looked up.
 * - Attribution "Data: OpenAlex" is a UI duty. https://openalex.org terms.
 */
import { ConnectorError, createBucket, fetchWithRetry, readJson, isIsoDate } from "./_http.js";

const WORKS_URL = "https://api.openalex.org/works";
const SELECT = "id,doi,ids,title,publication_year,cited_by_count,open_access,best_oa_location,related_works,locations";
const SELECT_SEARCH = "id,doi,ids,title,publication_year,authorships,primary_location,open_access,best_oa_location,abstract_inverted_index";
const SELECT_RELATED = "id,title,publication_year,doi";
const BUCKET = createBucket(5);
const BATCH = 50;
const TTL_SECONDS = 7 * 24 * 60 * 60;
const SEARCH_CACHE_TTL_SECONDS = 24 * 60 * 60;
const MAX_RELATED = 5;
const SOURCE = "OpenAlex";

function optsOf(opts = {}) {
  const apiKey = String(opts.apiKey || "").trim();
  if (!apiKey) throw new ConnectorError("unavailable", "OpenAlex is not configured");
  return {
    apiKey,
    mailto: String(opts.contactEmail || "").trim(),
    fetchImpl: opts.fetch,
    sleep: opts.sleep,
    random: opts.random,
    now: opts.now || Date.now,
    deadline: opts.deadline === undefined ? Infinity : opts.deadline,
    timeoutMs: opts.timeoutMs === undefined ? 30000 : opts.timeoutMs,
    maxRetries: opts.maxRetries === undefined ? 5 : opts.maxRetries,
    signal: opts.signal || null,
    bucket: opts.bucket || BUCKET,
    cache: opts.cache === undefined ? defaultCache() : opts.cache,
  };
}

function transport(o) {
  return {
    fetchImpl: o.fetchImpl, sleep: o.sleep, random: o.random, now: o.now,
    deadline: o.deadline, timeoutMs: o.timeoutMs, maxRetries: o.maxRetries, signal: o.signal,
    bucket: o.bucket, failFastOnDailyQuota: true,
  };
}

export function nextUtcMidnightIso(nowMs = Date.now()) {
  const d = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now());
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0)).toISOString();
}

export function buildQuotaGuidance(nowMs = Date.now()) {
  const baseMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const retryAfterUtc = nextUtcMidnightIso(baseMs);
  const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(retryAfterUtc) - baseMs) / 1000));
  return {
    code: "openalex_quota_exhausted",
    quotaExhausted: true,
    retryAfterUtc,
    retryAfterSeconds,
    userGuidance: "OpenAlex refreshes daily at 00:00 UTC. You can keep working right now with PubMed, Europe PMC, or Crossref, or import a RIS/CSV file, and retry OpenAlex after 00:00 UTC.",
    fallbackDatabases: ["pubmed", "europe_pmc", "crossref"],
  };
}

async function searchCacheKey(spec) {
  const canonical = JSON.stringify({
    kind: (spec && spec.kind) || "search",
    query: String((spec && spec.query) || "").trim().toLowerCase(),
    filters: (spec && spec.filters) || {},
    dateTo: (spec && spec.dateTo) || null,
    limit: (spec && spec.limit) || 20,
  });
  let digest = "";
  try {
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
      digest = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch (e) {
    digest = "";
  }
  const suffix = digest || encodeURIComponent(canonical.slice(0, 180));
  return "https://stewardmd.in/__research_cache/openalex/search/v1/" + suffix;
}

function defaultCache() {
  try {
    return typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
  } catch (e) {
    return null;
  }
}

function cacheKey(kind, id) {
  return "https://stewardmd.in/__research_cache/openalex/work/v1/" + kind + "/" + encodeURIComponent(id);
}

async function cacheRead(cache, key) {
  if (!cache || typeof cache.match !== "function") return null;
  try {
    const res = await cache.match(key);
    if (!res) return null;
    const body = await res.json();
    return body && typeof body === "object" ? body : null;
  } catch (e) {
    return null;
  }
}

async function cacheWrite(cache, key, value, ttlSeconds = TTL_SECONDS) {
  if (!cache || typeof cache.put !== "function") return;
  try {
    await cache.put(key, new Response(JSON.stringify(value), {
      headers: { "content-type": "application/json", "cache-control": "max-age=" + ttlSeconds },
    }));
  } catch (e) {
    /* Cache API is an optimisation; a write failure never fails the lookup. */
  }
}

function normDoi(value) {
  let d = String(value || "").trim().toLowerCase();
  d = d.replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");
  d = d.replace(/[.,;:\s]+$/, "");
  return d.indexOf("10.") === 0 ? d : "";
}

function shortId(value) {
  const s = String(value || "");
  return s.slice(s.lastIndexOf("/") + 1);
}

function pmidOf(raw) {
  const ids = (raw && raw.ids) || {};
  const m = String(ids.pmid || "").match(/(\d+)\s*$/);
  return m ? m[1] : "";
}

function workOf(raw) {
  const r = raw || {};
  const oa = r.open_access || {};
  const best = r.best_oa_location || null;
  const bestUrl = String(oa.oa_url || (best && (best.pdf_url || best.landing_page_url)) || "");
  return {
    source: SOURCE,
    id: shortId(r.id),
    doi: normDoi(r.doi),
    pmid: pmidOf(r),
    title: String(r.title || r.display_name || ""),
    year: Number.isInteger(r.publication_year) ? r.publication_year : null,
    citedByCount: Number.isFinite(r.cited_by_count) ? r.cited_by_count : 0,
    oaStatus: String(oa.oa_status || "closed"),
    bestOaUrl: /^https:\/\//i.test(bestUrl) ? bestUrl : "",
    relatedWorks: [],
    __rawRelated: Array.isArray(r.related_works) ? r.related_works : [],
  };
}

async function fetchWorks(field, ids, o) {
  const p = new URLSearchParams();
  p.set("filter", field + ":" + ids.join("|"));
  p.set("per_page", "100");
  p.set("select", SELECT);
  p.set("api_key", o.apiKey);
  if (o.mailto) p.set("mailto", o.mailto);
  const body = await readJson(await fetchWithRetry(WORKS_URL + "?" + p.toString(), transport(o)));
  return (body && Array.isArray(body.results) ? body.results : []);
}

async function fetchRelated(ids, o) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH);
    const p = new URLSearchParams();
    p.set("filter", "openalex_id:" + chunk.join("|"));
    p.set("per_page", "100");
    p.set("select", SELECT_RELATED);
    p.set("api_key", o.apiKey);
    if (o.mailto) p.set("mailto", o.mailto);
    const body = await readJson(await fetchWithRetry(WORKS_URL + "?" + p.toString(), transport(o)));
    for (const raw of (body && Array.isArray(body.results) ? body.results : [])) {
      const id = shortId(raw && raw.id);
      if (!id) continue;
      out.set(id, {
        id,
        title: String((raw && (raw.title || raw.display_name)) || ""),
        year: Number.isInteger(raw && raw.publication_year) ? raw.publication_year : null,
        doi: normDoi(raw && raw.doi),
      });
    }
  }
  return out;
}

/* lookupWorks({dois, pmids}, opts) -> [work].
 * work = {source,id,doi,pmid,title,year,citedByCount,oaStatus,bestOaUrl,
 *         relatedWorks:[{id,title,year,doi}]}.
 * A DOI and a PMID from the same work resolve to one entry. */
export async function lookupWorks(input, opts = {}) {
  const o = optsOf(opts);
  const dois = [];
  const pmids = [];
  for (const raw of (Array.isArray(input && input.dois) ? input.dois : [])) {
    const d = normDoi(raw);
    if (d && dois.indexOf(d) < 0) dois.push(d);
  }
  for (const raw of (Array.isArray(input && input.pmids) ? input.pmids : [])) {
    const p = String(raw || "").trim();
    if (/^\d{1,9}$/.test(p) && pmids.indexOf(p) < 0) pmids.push(p);
  }
  if (!dois.length && !pmids.length) return [];

  const cached = new Map();
  const missDois = [];
  const missPmids = [];
  for (const d of dois) {
    const hit = await cacheRead(o.cache, cacheKey("doi", d));
    if (hit && hit.id) cached.set("doi:" + d, hit);
    else missDois.push(d);
  }
  for (const p of pmids) {
    const hit = await cacheRead(o.cache, cacheKey("pmid", p));
    if (hit && hit.id) cached.set("pmid:" + p, hit);
    else missPmids.push(p);
  }

  const fresh = new Map();
  const byDoi = new Map();
  const byPmid = new Map();
  for (let i = 0; i < missDois.length; i += BATCH) {
    const chunk = missDois.slice(i, i + BATCH);
    for (const raw of await fetchWorks("doi", chunk, o)) {
      const work = workOf(raw);
      if (!work.id) continue;
      fresh.set(work.id, work);
      if (work.doi) byDoi.set(work.doi, work);
      for (const u of (Array.isArray(raw && raw.locations) ? raw.locations : [])) {
        const ud = normDoi(u && u.doi);
        if (ud) byDoi.set(ud, work);
      }
    }
  }
  for (let i = 0; i < missPmids.length; i += BATCH) {
    const chunk = missPmids.slice(i, i + BATCH);
    for (const raw of await fetchWorks("pmid", chunk, o)) {
      const work = workOf(raw);
      if (!work.id) continue;
      fresh.set(work.id, work);
      if (work.pmid) byPmid.set(work.pmid, work);
      if (work.doi) byDoi.set(work.doi, work);
    }
  }

  /* Expand related works for newly fetched records. A related-work failure
   * leaves the citation counts usable instead of hiding the whole feature. */
  const relatedIds = [];
  const relatedFor = new Map();
  for (const work of fresh.values()) {
    const sourceRaw = work.__rawRelated;
    if (Array.isArray(sourceRaw)) {
      for (const idUrl of sourceRaw) {
        const id = shortId(idUrl);
        if (id && relatedIds.indexOf(id) < 0) relatedIds.push(id);
      }
    }
  }
  if (relatedIds.length) {
    try {
      const map = await fetchRelated(relatedIds, o);
      for (const [id, item] of map) relatedFor.set(id, item);
    } catch (e) {
      /* best effort */
    }
  }

  const results = [];
  const seen = new Set();
  const addWork = (work, relatedIdsForWork) => {
    if (!work || !work.id || seen.has(work.id)) return;
    seen.add(work.id);
    if (Array.isArray(relatedIdsForWork)) {
      const related = [];
      for (const idUrl of relatedIdsForWork) {
        const id = shortId(idUrl);
        const item = relatedFor.get(id);
        if (item) related.push(item);
        if (related.length >= MAX_RELATED) break;
      }
      work.relatedWorks = related;
    }
    delete work.__rawRelated;
    results.push(work);
  };

  for (const d of missDois) {
    const work = byDoi.get(d);
    if (work) {
      addWork(work, work.__rawRelated);
      await cacheWrite(o.cache, cacheKey("doi", d), work);
    }
  }
  for (const p of missPmids) {
    const work = byPmid.get(p);
    if (work) {
      addWork(work, work.__rawRelated);
      await cacheWrite(o.cache, cacheKey("pmid", p), work);
    }
  }
  for (const hit of cached.values()) {
    if (!seen.has(hit.id)) {
      seen.add(hit.id);
      results.push(hit);
    }
  }
  return results;
}

function reconstructAbstract(inv) {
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

function authorsFromRaw(raw) {
  const list = raw && Array.isArray(raw.authorships) ? raw.authorships : [];
  return list.map((a) => String((a && a.author && a.author.display_name) || "").trim()).filter(Boolean).slice(0, 30);
}

function journalFromRaw(raw) {
  const prim = raw && raw.primary_location && raw.primary_location.source;
  return String((prim && prim.display_name) || "").trim();
}

function oaPdfFromRaw(raw) {
  const oa = (raw && raw.open_access) || {};
  const best = (raw && raw.best_oa_location) || {};
  const prim = (raw && raw.primary_location) || {};
  const candidate = String(best.pdf_url || prim.pdf_url || oa.oa_url || best.landing_page_url || "").trim();
  return /^https:\/\//i.test(candidate) ? candidate : "";
}

function searchItemOf(raw) {
  const r = raw || {};
  const id = shortId(r.id);
  const doi = normDoi(r.doi);
  const pmid = pmidOf(r);
  const oa = r.open_access || {};
  const oaPdfUrl = oaPdfFromRaw(r);
  const abs = reconstructAbstract(r.abstract_inverted_index);
  return {
    id: "oa_" + (id || doi || pmid || "item"),
    source: "openalex",
    pmid,
    doi,
    pmcid: "",
    oaPdfUrl,
    title: String(r.title || r.display_name || "").trim(),
    authors: authorsFromRaw(r),
    year: Number.isInteger(r.publication_year) ? r.publication_year : null,
    journal: journalFromRaw(r),
    abstract: abs.length > 1200 ? abs.slice(0, 1200) : abs,
    freeFullText: !!(oa.is_oa || oaPdfUrl),
    createdTs: 3,
  };
}

function buildSearchFilter(filters, dateTo) {
  const f = filters || {};
  const parts = [];
  if (f.dateFrom && isIsoDate(f.dateFrom)) parts.push("from_publication_date:" + f.dateFrom);
  if (dateTo && isIsoDate(dateTo)) parts.push("to_publication_date:" + dateTo);
  return parts.join(",");
}

export async function searchWorks(query, opts = {}) {
  if (typeof query !== "string" || !query.trim() || query.length > 4000)
    throw new ConnectorError("invalid_search", "query must be 1-4000 characters");
  const o = optsOf(opts);
  const limit = Math.max(1, Math.min(50, Number.isInteger(opts.limit) ? opts.limit : (parseInt(opts.limit, 10) || 20)));
  const dateTo = opts.dateTo === undefined || opts.dateTo === null ? null : opts.dateTo;
  if (dateTo !== null && !isIsoDate(dateTo))
    throw new ConnectorError("invalid_search", "dateTo must be YYYY-MM-DD");
  const filters = opts.filters && typeof opts.filters === "object" ? opts.filters : {};
  const cKey = await searchCacheKey({ kind: "search", query, filters, dateTo, limit });
  const hit = await cacheRead(o.cache, cKey);
  if (hit && Array.isArray(hit.items)) {
    return {
      ok: true,
      cached: true,
      totalCount: Number.isFinite(Number(hit.totalCount)) ? Number(hit.totalCount) : hit.items.length,
      items: hit.items,
      executedAt: hit.executedAt || new Date(o.now()).toISOString(),
    };
  }
  const p = new URLSearchParams();
  p.set("search", query.trim());
  p.set("per-page", String(limit));
  p.set("select", SELECT_SEARCH);
  const filterStr = buildSearchFilter(filters, dateTo);
  if (filterStr) p.set("filter", filterStr);
  p.set("api_key", o.apiKey);
  if (o.mailto) p.set("mailto", o.mailto);
  const runOpts = Object.assign(transport(o), {
    maxRetries: opts.maxRetries === undefined ? 1 : opts.maxRetries,
  });
  try {
    const body = await readJson(await fetchWithRetry(WORKS_URL + "?" + p.toString(), runOpts));
    const raws = body && Array.isArray(body.results) ? body.results : [];
    const items = raws.slice(0, limit).map(searchItemOf);
    const totalCount = parseInt((body && body.meta && body.meta.count), 10) || items.length;
    const executedAt = new Date(o.now()).toISOString();
    const cachedVal = { totalCount, items, executedAt };
    await cacheWrite(o.cache, cKey, cachedVal, SEARCH_CACHE_TTL_SECONDS);
    return { ok: true, cached: false, totalCount, items, executedAt };
  } catch (e) {
    const isQuota = !!(e && (e.dailyQuotaExhausted || e.code === "search_rate_limited"));
    if (isQuota) {
      const guidance = buildQuotaGuidance(o.now());
      if (opts.guideDontBlock) {
        return {
          ok: false,
          quotaExhausted: true,
          items: [],
          totalCount: 0,
          retryAfterUtc: guidance.retryAfterUtc,
          guidance,
        };
      }
      e.quotaExhausted = true;
      e.retryAfterUtc = guidance.retryAfterUtc;
      e.quotaGuidance = guidance;
    }
    throw e;
  }
}

export async function search(query, filters = {}, dateTo = null, opts = {}) {
  if (typeof query !== "string" || !query.trim() || query.length > 4000)
    throw new ConnectorError("invalid_search", "query must be 1-4000 characters");
  if (dateTo !== null && dateTo !== undefined && !isIsoDate(dateTo))
    throw new ConnectorError("invalid_search", "dateTo must be YYYY-MM-DD");
  const o = optsOf(opts);
  const limit = Math.max(1, Math.min(50, Number.isInteger(opts.limit) ? opts.limit : 25));
  const cKey = await searchCacheKey({ kind: "phase2_search", query, filters, dateTo, limit });
  const cached = await cacheRead(o.cache, cKey);
  if (cached && Array.isArray(cached.ids)) {
    return {
      ids: cached.ids,
      totalCount: Number(cached.totalCount) || cached.ids.length,
      metadata: cached.metadata || { apiVersion: "works-v1", executedAt: new Date(o.now()).toISOString(), queryEcho: query.trim() },
      records: Array.isArray(cached.records) ? cached.records : undefined,
      cached: true,
    };
  }
  const p = new URLSearchParams();
  p.set("search", query.trim());
  p.set("per-page", String(limit));
  p.set("select", SELECT_SEARCH);
  const filterStr = buildSearchFilter(filters, dateTo);
  if (filterStr) p.set("filter", filterStr);
  p.set("api_key", o.apiKey);
  if (o.mailto) p.set("mailto", o.mailto);
  try {
    const body = await readJson(await fetchWithRetry(WORKS_URL + "?" + p.toString(), transport(o)));
    const raws = body && Array.isArray(body.results) ? body.results : [];
    const ids = [];
    for (const raw of raws) {
      const id = shortId(raw && raw.id);
      if (!id) continue;
      ids.push(id);
      if (raws.length <= 10) await cacheWrite(o.cache, cacheKey("openalex_id", id), raw, TTL_SECONDS);
    }
    const totalCount = parseInt((body && body.meta && body.meta.count), 10) || ids.length;
    const executedAt = new Date(o.now()).toISOString();
    const out = {
      ids,
      totalCount,
      metadata: { apiVersion: "works-v1", executedAt, queryEcho: query.trim() },
      records: raws,
    };
    await cacheWrite(o.cache, cKey, out, SEARCH_CACHE_TTL_SECONDS);
    return out;
  } catch (e) {
    if (e && (e.dailyQuotaExhausted || e.code === "search_rate_limited")) {
      const guidance = buildQuotaGuidance(o.now());
      e.quotaExhausted = true;
      e.retryAfterUtc = guidance.retryAfterUtc;
      e.quotaGuidance = guidance;
    }
    throw e;
  }
}

export async function fetchRecords(ids, opts = {}) {
  const o = optsOf(opts);
  const list = Array.isArray(ids) ? ids.map((x) => shortId(x)).filter(Boolean) : [];
  if (!list.length) return [];
  const out = [];
  const misses = [];
  const cachedById = new Map();
  const usePerIdCache = list.length <= 10;
  for (const id of list) {
    const hit = usePerIdCache ? await cacheRead(o.cache, cacheKey("openalex_id", id)) : null;
    if (hit && hit.id) cachedById.set(id, hit);
    else misses.push(id);
  }
  const freshById = new Map();
  for (let i = 0; i < misses.length; i += BATCH) {
    const chunk = misses.slice(i, i + BATCH);
    const p = new URLSearchParams();
    p.set("filter", "openalex_id:" + chunk.join("|"));
    p.set("per-page", "50");
    p.set("select", SELECT_SEARCH);
    p.set("api_key", o.apiKey);
    if (o.mailto) p.set("mailto", o.mailto);
    try {
      const body = await readJson(await fetchWithRetry(WORKS_URL + "?" + p.toString(), transport(o)));
      for (const raw of (body && Array.isArray(body.results) ? body.results : [])) {
        const id = shortId(raw && raw.id);
        if (!id) continue;
        freshById.set(id, raw);
        if (usePerIdCache) await cacheWrite(o.cache, cacheKey("openalex_id", id), raw, TTL_SECONDS);
      }
    } catch (e) {
      if (e && (e.dailyQuotaExhausted || e.code === "search_rate_limited")) {
        const guidance = buildQuotaGuidance(o.now());
        e.quotaExhausted = true;
        e.retryAfterUtc = guidance.retryAfterUtc;
        e.quotaGuidance = guidance;
      }
      throw e;
    }
  }
  for (const id of list) {
    const rec = cachedById.get(id) || freshById.get(id);
    if (rec) out.push(rec);
  }
  return out;
}

export function normalise(raw) {
  const id = shortId(raw && raw.id);
  const doi = normDoi(raw && raw.doi);
  const pmid = pmidOf(raw);
  const externalId = id || doi || pmid;
  if (!externalId) throw new ConnectorError("invalid_search", "OpenAlex record has no external id");
  const abs = reconstructAbstract(raw && raw.abstract_inverted_index);
  return {
    source: "openalex",
    externalId,
    title: String((raw && (raw.title || raw.display_name)) || "").trim(),
    authors: authorsFromRaw(raw),
    year: Number.isInteger(raw && raw.publication_year) ? raw.publication_year : null,
    doi,
    pmid,
    extra: Object.assign({}, raw || {}, {
      pmid,
      abstract: abs,
      journal: journalFromRaw(raw),
    }),
  };
}

/* Exported for route/tests: cache and source constants. */
export const cacheTtlSeconds = TTL_SECONDS;
export const searchCacheTtlSeconds = SEARCH_CACHE_TTL_SECONDS;
export const sourceLabel = SOURCE;