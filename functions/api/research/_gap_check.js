/* ResearchMD Phase 1 Gap Finder (server-side, deterministic, 0 MaiK tokens).
 * Checks real server evidence ONLY:
 *   1. Existing SR/MA via PubMed E-utilities + Europe PMC (real PMID, title, year, journal, URL).
 *   2. PROSPERO registered records via fragile cached HTML check with honest deep-link fallback (never crashes, never invents CRD IDs).
 *   3. Primary study pool count + new primary studies since latest SR/MA year (real PubMed count).
 * Verdict: already_done | registered_in_progress | outdated_update | true_gap
 */

const EUTILS_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const EUROPE_PMC_BASE = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const PROSPERO_SEARCH_BASE = "https://www.crd.york.ac.uk/prospero/";
const PROSPERO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const _prosperoCache = new Map();

function cleanTerm(v, maxLen = 140) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function buildGapQuery(input) {
  const area = cleanTerm(input?.area, 180);
  const p = cleanTerm(input?.population, 120);
  const i = cleanTerm(input?.intervention, 120);
  const c = cleanTerm(input?.comparator, 120);
  const o = cleanTerm(input?.outcome, 120);
  const picoParts = [p, i, c, o].filter(Boolean);
  const baseTerms = picoParts.length ? picoParts : (area ? [area] : []);
  const coreQuery = baseTerms.length === 1
    ? baseTerms[0]
    : baseTerms.map((t) => `(${t})`).join(" AND ");
  const displayQuery = area || picoParts.join(" · ");
  const srPubmedTerm = `(${coreQuery}) AND (systematic review[pt] OR meta-analysis[pt] OR "systematic review"[ti] OR "meta-analysis"[ti])`;
  const primaryPubmedTerm = `(${coreQuery}) AND (randomized controlled trial[pt] OR controlled clinical trial[pt] OR clinical trial[pt] OR cohort[tiab] OR "case-control"[tiab]) NOT (systematic review[pt] OR meta-analysis[pt])`;
  const europePmcQuery = `(${coreQuery}) AND (TITLE:"systematic review" OR TITLE:"meta-analysis")`;
  const prosperoQuery = (i && o) ? `${i} ${o}` : (area || picoParts.join(" "));
  const prosperoDeepLink = `${PROSPERO_SEARCH_BASE}#searchadvanced?q=${encodeURIComponent(prosperoQuery)}`;
  return {
    area,
    pico: { population: p, intervention: i, comparator: c, outcome: o },
    coreQuery,
    displayQuery,
    srPubmedTerm,
    primaryPubmedTerm,
    europePmcQuery,
    prosperoQuery,
    prosperoDeepLink
  };
}

function yearFromPubDate(raw) {
  const m = String(raw || "").match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

function indexedYearFromHistory(rec) {
  if (!rec || !Array.isArray(rec.history)) return null;
  for (const status of ["pubmed", "entrez", "medline", "pmc-release"]) {
    const h = rec.history.find((x) => x && x.pubstatus === status && x.date);
    if (h) {
      const y = yearFromPubDate(h.date);
      if (y) return y;
    }
  }
  return null;
}

function formatReviewRecencyLabel(latestReviewYear, currentYear, hasAheadOfPrint) {
  if (latestReviewYear == null) return "";
  if (latestReviewYear > currentYear || hasAheadOfPrint) {
    return `${latestReviewYear} journal issue, already published online ahead of print`;
  }
  return String(latestReviewYear);
}

async function fetchJsonTimeout(fetchFn, url, timeoutMs = 6000) {
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, timeoutMs) : null;
  try {
    const res = await fetchFn(url, ctrl ? { signal: ctrl.signal, headers: { Accept: "application/json" } } : { headers: { Accept: "application/json" } });
    if (!res || !res.ok) return { ok: false, status: res ? res.status : 0, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (e) {
    return { ok: false, status: 0, error: String(e?.message || "network"), data: null };
  } finally {
    if (tid != null) clearTimeout(tid);
  }
}

async function searchPubMedSr(fetchFn, q, email, apiKey) {
  const keyPart = apiKey ? `&api_key=${encodeURIComponent(apiKey)}` : "";
  const mailPart = email ? `&email=${encodeURIComponent(email)}` : "";
  const sUrl = `${EUTILS_BASE}/esearch.fcgi?db=pubmed&retmode=json&retmax=8&sort=pub+date&term=${encodeURIComponent(q.srPubmedTerm)}${mailPart}${keyPart}`;
  const srRes = await fetchJsonTimeout(fetchFn, sUrl, 6000);
  if (!srRes.ok || !srRes.data?.esearchresult) {
    return { ok: false, status: srRes.status || 0, count: 0, items: [] };
  }
  const count = Number(srRes.data.esearchresult.count) || 0;
  const ids = Array.isArray(srRes.data.esearchresult.idlist) ? srRes.data.esearchresult.idlist.slice(0, 8) : [];
  if (!ids.length) return { ok: true, status: srRes.status, count, items: [] };
  const sumUrl = `${EUTILS_BASE}/esummary.fcgi?db=pubmed&retmode=json&id=${encodeURIComponent(ids.join(","))}${mailPart}${keyPart}`;
  const sumRes = await fetchJsonTimeout(fetchFn, sumUrl, 6000);
  const result = sumRes.data?.result || {};
  const items = [];
  for (const id of ids) {
    const rec = result[id];
    if (!rec || !rec.title) continue;
    const issueYear = yearFromPubDate(rec.pubdate || rec.sortpubdate);
    const epubYear = yearFromPubDate(rec.epubdate);
    const indexedYear = indexedYearFromHistory(rec);
    const nowYear = new Date().getUTCFullYear();
    const aheadOfPrint = Boolean(issueYear && issueYear > nowYear);
    items.push({
      pmid: String(id),
      title: String(rec.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(),
      year: issueYear,
      indexedYear: epubYear || indexedYear || issueYear,
      aheadOfPrint,
      journal: String(rec.fulljournalname || rec.source || "").trim(),
      source: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(String(id))}/`
    });
  }
  return { ok: true, status: srRes.status, count, items };
}

async function searchEuropePmcSr(fetchFn, q) {
  const url = `${EUROPE_PMC_BASE}?query=${encodeURIComponent(q.europePmcQuery)}&format=json&pageSize=6&sort=P_PDATE_D%20desc`;
  const res = await fetchJsonTimeout(fetchFn, url, 6000);
  if (!res.ok || !res.data?.resultList) {
    return { ok: false, status: res.status || 0, count: 0, items: [] };
  }
  const count = Number(res.data.hitCount) || 0;
  const raw = Array.isArray(res.data.resultList.result) ? res.data.resultList.result : [];
  const items = raw.filter((r) => r && r.title).map((r) => ({
    pmid: r.pmid ? String(r.pmid) : "",
    doi: r.doi ? String(r.doi) : "",
    title: String(r.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(),
    year: yearFromPubDate(r.pubYear || r.firstPublicationDate),
    journal: String(r.journalTitle || "").trim(),
    source: "Europe PMC",
    url: r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(String(r.pmid))}/`
      : (r.doi ? `https://doi.org/${encodeURIComponent(String(r.doi))}` : "")
  }));
  return { ok: true, status: res.status, count, items };
}

async function searchPrimaryPool(fetchFn, q, email, apiKey, sinceYear) {
  const keyPart = apiKey ? `&api_key=${encodeURIComponent(apiKey)}` : "";
  const mailPart = email ? `&email=${encodeURIComponent(email)}` : "";
  const totalUrl = `${EUTILS_BASE}/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=pub+date&term=${encodeURIComponent(q.primaryPubmedTerm)}${mailPart}${keyPart}`;
  const totalRes = await fetchJsonTimeout(fetchFn, totalUrl, 6000);
  if (!totalRes.ok || !totalRes.data?.esearchresult) {
    return { ok: false, status: totalRes.status || 0, totalCount: 0, newSinceLastReview: 0, latestReviewYear: sinceYear || null, candidates: [] };
  }
  const totalCount = Number(totalRes.data.esearchresult.count) || 0;
  const ids = Array.isArray(totalRes.data.esearchresult.idlist) ? totalRes.data.esearchresult.idlist.slice(0, 5) : [];
  let candidates = [];
  if (ids.length) {
    const sumUrl = `${EUTILS_BASE}/esummary.fcgi?db=pubmed&retmode=json&id=${encodeURIComponent(ids.join(","))}${mailPart}${keyPart}`;
    const sumRes = await fetchJsonTimeout(fetchFn, sumUrl, 6000);
    const result = sumRes.data?.result || {};
    candidates = ids.map((id) => {
      const rec = result[id];
      if (!rec || !rec.title) return null;
      return {
        pmid: String(id),
        title: String(rec.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(),
        year: yearFromPubDate(rec.pubdate || rec.sortpubdate),
        journal: String(rec.fulljournalname || rec.source || "").trim(),
        source: "PubMed",
        url: `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(String(id))}/`
      };
    }).filter(Boolean);
  }
  let newSinceLastReview = 0;
  if (sinceYear && sinceYear >= 1990) {
    const nextYear = sinceYear + 1;
    const newTerm = `${q.primaryPubmedTerm} AND ("${nextYear}"[PDAT] : "3000"[PDAT])`;
    const newUrl = `${EUTILS_BASE}/esearch.fcgi?db=pubmed&retmode=json&retmax=0&term=${encodeURIComponent(newTerm)}${mailPart}${keyPart}`;
    const newRes = await fetchJsonTimeout(fetchFn, newUrl, 5000);
    if (newRes.ok && newRes.data?.esearchresult) {
      newSinceLastReview = Number(newRes.data.esearchresult.count) || 0;
    }
  }
  return { ok: true, status: totalRes.status, totalCount, newSinceLastReview, latestReviewYear: sinceYear || null, candidates };
}

async function checkProsperoFragile(fetchFn, q, nowMs, skipCache) {
  const cacheKey = q.prosperoQuery.toLowerCase();
  if (!skipCache && _prosperoCache.has(cacheKey)) {
    const entry = _prosperoCache.get(cacheKey);
    if (nowMs - entry.at < PROSPERO_CACHE_TTL_MS) {
      return { ...entry.value, cached: true };
    }
  }
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, 4000) : null;
  try {
    const url = `${PROSPERO_SEARCH_BASE}display_record.php?Search=${encodeURIComponent(q.prosperoQuery)}`;
    const res = await fetchFn(url, ctrl ? { signal: ctrl.signal, headers: { Accept: "text/html" } } : { headers: { Accept: "text/html" } });
    if (!res || !res.ok) {
      const fb = {
        status: "FALLBACK_DEEP_LINK",
        httpStatus: res ? res.status : 0,
        records: [],
        registeredCount: 0,
        deepLink: q.prosperoDeepLink,
        note: "PROSPERO could not be queried automatically right now. Tap the link below to verify directly — never invent a CRD ID.",
        cached: false
      };
      _prosperoCache.set(cacheKey, { at: nowMs, value: fb });
      return fb;
    }
    const html = await res.text();
    const crds = Array.from(new Set(String(html || "").match(/\bCRD\d{11}\b/g) || [])).slice(0, 5);
    const val = {
      status: crds.length ? "MATCHED_LIVE" : "CHECKED_NONE_FOUND",
      httpStatus: res.status,
      records: crds.map((id) => ({
        crdId: id,
        status: "registered",
        url: `${PROSPERO_SEARCH_BASE}display_record.php?ID=${encodeURIComponent(id)}`
      })),
      registeredCount: crds.length,
      deepLink: q.prosperoDeepLink,
      note: crds.length
        ? `Found ${crds.length} matching PROSPERO record(s). Open each link to confirm scope and registration date.`
        : "No matching PROSPERO IDs appeared in the live check. Open PROSPERO to double-check before registering.",
      cached: false
    };
    _prosperoCache.set(cacheKey, { at: nowMs, value: val });
    return val;
  } catch (e) {
    const fb = {
      status: "FALLBACK_DEEP_LINK",
      httpStatus: 0,
      records: [],
      registeredCount: 0,
      deepLink: q.prosperoDeepLink,
      note: "PROSPERO live check timed out or was blocked. Open PROSPERO directly to verify — never invent a CRD ID.",
      cached: false
    };
    return fb;
  } finally {
    if (tid != null) clearTimeout(tid);
  }
}

export function computeGapVerdict({ existingReviews, prospero, primaryPool, currentYear }) {
  const yr = currentYear || new Date().getUTCFullYear();
  const srCount = Array.isArray(existingReviews) ? existingReviews.length : 0;
  const reviews = Array.isArray(existingReviews) ? existingReviews : [];
  const effectiveYears = reviews
    .map((r) => {
      const issue = Number(r.year);
      const indexed = Number(r.indexedYear);
      // Use the actual online/indexed year when a journal assigns a future cover-issue year (ahead of print).
      if (issue > yr && indexed >= 1900 && indexed <= yr) return indexed;
      return issue;
    })
    .filter((y) => y >= 1900 && y <= yr + 1);
  const rawYears = reviews.map((r) => Number(r.year)).filter((y) => y >= 1900 && y <= yr + 1);
  const latestReviewYear = effectiveYears.length ? Math.max(...effectiveYears) : null;
  const latestIssueYear = rawYears.length ? Math.max(...rawYears) : null;
  const hasAheadOfPrint = Boolean(latestIssueYear != null && latestIssueYear > yr);
  const ageYears = latestReviewYear != null ? (yr - latestReviewYear) : null;
  const newPrimary = Number(primaryPool?.newSinceLastReview) || 0;
  const totalPrimary = Number(primaryPool?.totalCount) || 0;
  const regCount = Number(prospero?.registeredCount) || 0;

  if (regCount > 0 && srCount === 0) {
    return {
      verdict: "registered_in_progress",
      verdictLabel: "Registered in progress",
      summary: `${regCount} matching PROSPERO record(s) found. Verify their exact PICO and dates before starting a duplicate review.`
    };
  }
  if (srCount > 0 && latestReviewYear != null && ageYears <= 3 && newPrimary < 5) {
    const recency = hasAheadOfPrint
      ? `${latestIssueYear} issue, already published online ahead of print in ${latestReviewYear}`
      : `${latestReviewYear}`;
    const newLabel = newPrimary === 1 ? "1 primary study" : `${newPrimary} primary studies`;
    const newerClause = newPrimary > 0
      ? (latestReviewYear >= yr
          ? `with ${newLabel} carrying a ${latestReviewYear + 1}+ journal issue date (ahead of print)`
          : `with ${newLabel} indexed after ${latestReviewYear}`)
      : `with no newer primary studies indexed after it`;
    return {
      verdict: "already_done",
      verdictLabel: "Already done",
      summary: `A recent review (${recency}) exists ${newerClause}. Consider narrowing your PICO or checking a different outcome.`
    };
  }
  if (srCount > 0 && ((ageYears != null && ageYears > 3) || newPrimary >= 5)) {
    const yearTxt = formatReviewRecencyLabel(latestReviewYear, yr, false);
    const why = ageYears != null && ageYears > 3
      ? `latest review is from ${yearTxt} (${ageYears} years old)`
      : `${newPrimary === 1 ? "1 newer primary study" : `${newPrimary} newer primary studies`} found after ${yearTxt}`;
    return {
      verdict: "outdated_update",
      verdictLabel: "Outdated — update opportunity",
      summary: `Existing review(s) found, and ${why}. This may support an updated systematic review or living update.`
    };
  }
  if (regCount > 0) {
    return {
      verdict: "registered_in_progress",
      verdictLabel: "Registered in progress",
      summary: `${regCount} matching PROSPERO record(s) found. Check their scope before registering.`
    };
  }
  return {
    verdict: "true_gap",
    verdictLabel: "True gap",
    summary: totalPrimary > 0
      ? `No matching published systematic review found; ${totalPrimary} primary study(ies) indexed. Double-check PROSPERO via the link below before starting.`
      : "No matching systematic review or primary pool found for this phrasing. Try broader terms or verify manually on PubMed and PROSPERO."
  };
}

export async function runGapCheck(input, opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const nowMs = opts.nowMs || Date.now();
  const checkedDate = new Date(nowMs).toISOString().slice(0, 10);
  const currentYear = new Date(nowMs).getUTCFullYear();
  const q = buildGapQuery(input || {});
  if (!q.coreQuery) {
    return { ok: false, code: "missing_query", message: "Enter a clinical topic or at least one PICO field." };
  }
  const email = opts.email || "research@stewardmd.in";
  const apiKey = opts.ncbiApiKey || "";

  const [pmSr, epSr, prospero] = await Promise.all([
    searchPubMedSr(fetchFn, q, email, apiKey),
    searchEuropePmcSr(fetchFn, q),
    checkProsperoFragile(fetchFn, q, nowMs, Boolean(opts.refresh))
  ]);

  // Deduplicate existing SR/MAs by PMID or normalized title
  const seen = new Set();
  const existingReviews = [];
  for (const it of [...pmSr.items, ...epSr.items]) {
    const key = it.pmid ? `pmid:${it.pmid}` : `t:${it.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    existingReviews.push(it);
  }
  existingReviews.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));

  const latestYr = existingReviews
    .map((r) => {
      const issue = Number(r.year);
      const indexed = Number(r.indexedYear);
      return (issue > currentYear && indexed >= 1900 && indexed <= currentYear) ? indexed : issue;
    })
    .filter((y) => y >= 1900)
    .sort((a, b) => b - a)[0] || null;
  const primaryPool = await searchPrimaryPool(fetchFn, q, email, apiKey, latestYr);
  const v = computeGapVerdict({ existingReviews, prospero, primaryPool, currentYear });
  primaryPool.newCountScope = latestYr && latestYr >= currentYear ? "ahead_of_print_cover_year" : "later_pub_year";

  return {
    ok: true,
    ...v,
    checkedDate,
    checkedAt: new Date(nowMs).toISOString(),
    tokenCost: 0,
    tokenLabel: "0 MaiK tokens (free server check)",
    queryText: q.displayQuery,
    pubmedQuery: q.srPubmedTerm,
    suggestedPico: {
      population: q.pico.population || (q.area ? `Patients with/in ${q.area}` : ""),
      intervention: q.pico.intervention || "",
      comparator: q.pico.comparator || "Standard care or placebo",
      outcome: q.pico.outcome || ""
    },
    existingReviews: existingReviews.slice(0, 10),
    existingReviewCountReported: Math.max(pmSr.count, epSr.count, existingReviews.length),
    prospero,
    primaryPool,
    candidates: primaryPool.candidates,
    recheckAllowed: true,
    sourcesStatus: {
      pubmedSr: pmSr.ok ? "OK" : "UNAVAILABLE",
      europePmcSr: epSr.ok ? "OK" : "UNAVAILABLE",
      pubmedPrimary: primaryPool.ok ? "OK" : "UNAVAILABLE",
      prospero: prospero.status
    }
  };
}

export async function gapCheckRoute(ctx, body) {
  const { env, requestId, api } = ctx;
  const out = await runGapCheck(body || {}, {
    email: (env && env.RESEARCH_CONTACT_EMAIL) || "research@stewardmd.in",
    ncbiApiKey: (env && (env.RESEARCH_NCBI_API_KEY || env.NCBI_API_KEY)) || ""
  });
  if (!out.ok) {
    if (api && typeof api.err === "function") {
      return api.err(400, out.code || "missing_query", out.message || "Enter a clinical topic first.", requestId);
    }
    return new Response(JSON.stringify({ error: { code: out.code || "missing_query", message: out.message || "Enter a clinical topic first.", requestId } }), {
      status: 400,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId || "" }
    });
  }
  if (api && typeof api.json === "function") {
    return api.json(out, 200, { "x-request-id": requestId || "" });
  }
  return new Response(JSON.stringify(out), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId || "" }
  });
}
