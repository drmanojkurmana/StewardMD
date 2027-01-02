/* functions/_maik_evidence.js — quoted-phrase literature search for MaiK evidence/cite.
 * Disease = ONE quoted phrase (+ KB aliases OR-ed in title/abstract), AND one intent-or-drug
 * focus word, AND a publication-type filter. PubMed + Europe PMC start together; one esearch
 * (+ one no-focus retry under 3 ids) and one efetch each. Rank: phrase in title, then
 * guideline/meta/systematic/trial, then newer. No digits ever reach PubMed. */
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";
import { stripIdentifiers } from "./_deid.js";
import { ncbiFetch, parsePubmedXml, params as ncbiParams } from "./_pubmed.js";
import { buildQueryPrompt, readQuery } from "./_maik_judge.js";
if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: {} };
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const UA = "StewardMD/1.0 (+https://stewardmd.in)";
export const ABSTRACT_MAX = 3000;
const MAX_PASSAGE = 480, TIMEOUT_MS = 12000;
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref|inc|ltd)$/i;
const DEFAULT_FILTER = '(Practice Guideline[ptyp] OR Guideline[ptyp] OR "Systematic Review"[ptyp] OR "Meta-Analysis"[ptyp] OR "Randomized Controlled Trial"[ptyp] OR Review[ptyp])';
const INTENT_WORDS = [[/screen/i, "screening"], [/diagnos|which test|work[- ]?up|imaging/i, "diagnosis"], [/prognos|mortality|survival|life expectancy/i, "prognosis"], [/prophylax|prevent/i, "prophylaxis"], [/dose|dosing|how much/i, "dosing"], [/treat|manage|therap|first[- ]?line|regimen|empiric/i, "management"]];

// Trailing framing words that make a clean topic miss the literature ("Diabetic ketoacidosis
// (adult)", "... in India", "... international guideline"): dropped from the END of a search
// phrase only, so a name that merely contains one mid-phrase is untouched.
const TAIL_DROP = new Set(["adult", "adults", "india", "indian", "international"]);
export function cleanPhrase(s, maxWords) {
  const t = stripIdentifiers(String(s || "")).replace(/[’]/g, "'").replace(/[^a-zA-Z\s]+/g, " ").replace(/\d+/g, " ").toLowerCase().replace(/\s+/g, " ").trim();
  const words = t.split(/\s+/).filter(Boolean);
  while (words.length > 1 && TAIL_DROP.has(words[words.length - 1])) words.pop();
  return words.slice(0, maxWords || 8).join(" ");
}
/* Short names mean other things ("AGE" for gastroenteritis is also in "management" and "gestational age"), so they
 * are used only when a condition has no longer name, and a name must stand as whole words. */
export function usableNames(names) {
  const list = (names || []).filter(Boolean), long = list.filter((n) => n.length > 4);
  return long.length ? long : list;
}
export function nameInText(name, text) {
  const n = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!n) return false;
  return new RegExp("\\b" + n + "(?:s|es)?\\b").test(String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " "));
}
function cleanList(list, cap) {
  const out = [], seen = new Set();
  (Array.isArray(list) ? list : []).forEach((x) => { const p = cleanPhrase(x, 8); if (p && !seen.has(p)) { seen.add(p); out.push(p); } });
  return out.slice(0, cap || 6);
}
// KB record aliases off-device (tests/bench). In Workers callers pass package aliases instead.
async function kbRecord(slugOrName) {
  const slug = String(slugOrName || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!slug || typeof process === "undefined" || !process.versions || !process.versions.node) return null;
  try { const fs = await import("node:fs/promises"); return JSON.parse(await fs.readFile(new URL("../kb/reference/" + slug + ".json", import.meta.url), "utf8")); }
  catch (e) { return null; }
}
function focusFromQuestion(question) {
  try {
    const fc = FreeCheck.extractFacts(cleanPhrase(question, 40), APP_INDEX.lex);
    const drug = cleanPhrase((fc && fc.drugs && fc.drugs[0] && (fc.drugs[0].canon || fc.drugs[0].raw)) || "", 3);
    if (drug && drug.length >= 4) return drug;
  } catch (e) {}
  for (let i = 0; i < INTENT_WORDS.length; i++) if (INTENT_WORDS[i][0].test(question || "")) return INTENT_WORDS[i][1];
  return "";
}
export async function resolveEvidenceQuery(env, topic, opts) {
  opts = opts || {};
  const q = (opts.query && typeof opts.query === "object") ? opts.query : {};
  let condition = cleanPhrase(q.condition, 8), aliases = cleanList(q.aliases || opts.aliases, 6), focus = cleanPhrase(q.focus || "", 3);
  if (opts.kbTopic) {
    const rec = await kbRecord(opts.kbTopic);
    if (rec) { if (!condition && rec.name) condition = cleanPhrase(rec.name, 8); if (!aliases.length) aliases = cleanList(rec.aliases, 6); }
    if (!condition) condition = cleanPhrase(String(opts.kbTopic).replace(/_/g, " "), 8);
  }
  if (!condition) condition = cleanPhrase(topic, 8);
  if (!condition && typeof opts.gen === "function" && opts.question) { // no kbTopic: one small AI query call
    try {
      const qp = buildQueryPrompt(stripIdentifiers(String(opts.question)));
      const rq = readQuery(await opts.gen([{ text: qp.user }], qp.maxTokens, { system: qp.system, temperature: 0, json: true, noTier: true }));
      if (rq) { condition = cleanPhrase(rq.condition, 8); aliases = cleanList(rq.aliases, 6); focus = cleanPhrase(rq.focus || "", 3); }
    } catch (e) {}
  }
  if (!condition && opts.question) condition = cleanPhrase(opts.question, 6);
  if (!focus) focus = focusFromQuestion(opts.question != null ? opts.question : topic);
  const phrases = [];
  usableNames([condition].concat(aliases)).forEach((p) => { if (p && phrases.indexOf(p) < 0) phrases.push(p); });
  return { phrases, focus, condition };
}
function phraseGroup(phrases, pubmed) {
  const parts = phrases.map((p) => pubmed ? '"' + p + '"[tiab]' : 'TITLE_ABS:"' + p + '"');
  return parts.length > 1 ? "(" + parts.join(" OR ") + ")" : (parts[0] || "");
}
function epmcFilter(pubmedFilter) {
  const terms = [];
  String(pubmedFilter || DEFAULT_FILTER).replace(/"([^"]+)"\[ptyp\]/g, (_, t) => { terms.push(t); return ""; }).replace(/([A-Za-z][A-Za-z ]*)\[ptyp\]/g, (_, t) => { terms.push(t.trim()); return ""; });
  const list = terms.length ? terms : ["Practice Guideline", "Guideline", "Systematic Review", "Meta-Analysis", "Randomized Controlled Trial", "Review"];
  return "(" + list.map((t) => 'PUB_TYPE:"' + t + '"').join(" OR ") + ")";
}
export function buildEvidenceQuery(resolved, ptypeFilter, minYear) {
  const filt = ptypeFilter || DEFAULT_FILTER;
  const fromYear = Math.max(1900, Math.min(2100, Number(minYear) || 2013));
  const tail = ' AND English[lang] AND ("' + fromYear + '"[dp] : "3000"[dp]) NOT ("Retracted Publication"[pt] OR "Published Erratum"[pt])';
  const pm = (wf) => phraseGroup(resolved.phrases, true) + (wf && resolved.focus ? ' AND "' + resolved.focus + '"[tiab]' : "") + " AND " + filt + tail;
  const em = (wf) => phraseGroup(resolved.phrases, false) + (wf && resolved.focus ? ' AND TITLE_ABS:"' + resolved.focus + '"' : "") + " AND " + epmcFilter(filt) + " AND LANG:eng AND PUB_YEAR:[" + fromYear + " TO 3000]";
  return { pubmed: pm(true), pubmedNoFocus: pm(false), epmc: em(true), epmcNoFocus: em(false) };
}
// Last-10-years window for the cite2 paper preference (guidelines first, then
// meta-analyses from the last 10 years; the ranking already orders by type).
export function last10YearMinYear(now) {
  return (now ? new Date(now).getUTCFullYear() : new Date().getUTCFullYear()) - 10;
}
function papersCacheKey(material) {
  let h = 0x811c9dc5;
  const s = String(material || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return "maik:papers:v1:" + h.toString(16).padStart(8, "0");
}
export function paperMetaOnly(papers) {
  return (Array.isArray(papers) ? papers : []).map((p) => ({
    title: String(p.title || ""), journal: String(p.journal || ""), year: String(p.year || ""),
    pubtype: String(p.pubtype || ""), pubTypes: normalizePubTypes(p.pubTypes || []),
    url: String(p.url || ""), pmid: String(p.pmid || ""), doi: String(p.doi || "")
  }));
}
export function pubTypeTier(pubTypes) {
  const pts = Array.isArray(pubTypes) ? pubTypes : [pubTypes]; let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = String(pts[i] || "").toLowerCase(); if (!p) continue;
    if (/practice guideline|guideline|consensus development/.test(p)) return 4;
    if (/meta-analysis|systematic review/.test(p)) best = Math.max(best, 3);
    else if (/\breview\b/.test(p) && !/peer review|book review/.test(p)) best = Math.max(best, 2);
    else if (/randomized controlled trial|controlled clinical trial|clinical trial|\brct\b/.test(p)) best = Math.max(best, 1);
  }
  return best;
}
function normalizePubTypes(list) {
  const out = [], seen = new Set();
  (Array.isArray(list) ? list : []).forEach((x) => { const s = String(x || "").replace(/\s+/g, " ").trim(); if (s && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s); } });
  return out;
}
function pickPrimaryPubType(pubTypes) {
  const pts = normalizePubTypes(pubTypes);
  return pts.filter((p) => /practice guideline|guideline/i.test(p))[0] || pts.filter((p) => /systematic review|meta-analysis/i.test(p))[0] || pts.filter((p) => /\breview\b/i.test(p))[0] || pts.filter((p) => /randomized controlled trial|clinical trial/i.test(p))[0] || pts[0] || "";
}
const stripTags = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
async function ncbiRead(url, accept, env, read, timeoutMs) {
  const ctrl = new AbortController(), limit = Math.max(1, Math.min(TIMEOUT_MS, timeoutMs || TIMEOUT_MS));
  let timer;
  const abortPromise = new Promise((_, reject) => { timer = setTimeout(() => { ctrl.abort(); const e = new Error("Aborted"); e.name = "AbortError"; reject(e); }, limit); });
  try {
    // 24h edge cache (cf cacheTtl), same as pubmedGuidelines: a repeat topic is instant.
    const work = (async () => { const r = await ncbiFetch(url, { headers: { "User-Agent": UA, "Accept": accept }, signal: ctrl.signal, cf: { cacheTtl: 86400 } }, env); if (!r.ok) throw new Error("ncbi " + r.status); return await read(r); })();
    work.catch(() => {});
    return await Promise.race([work, abortPromise]);
  } finally { clearTimeout(timer); }
}
async function epmcSearch(query, limit, timeoutMs) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), Math.max(1, timeoutMs));
  try {
    const url = EPMC + "?query=" + encodeURIComponent(query) + "&format=json&resultType=core&pageSize=" + Math.max(limit, 12);
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" }, signal: ctrl.signal, cf: { cacheTtl: 86400 } });
    if (!r.ok) return [];
    const list = (((await r.json()) || {}).resultList || {}).result || [], out = [];
    for (let i = 0; i < list.length; i++) {
      const x = list[i]; if (!x) continue;
      const title = stripTags(x.title).replace(/\.$/, "").trim(); if (!title) continue;
      const pmid = String(x.pmid || "").trim(), doi = String(x.doi || "").trim().toLowerCase();
      const pubTypes = normalizePubTypes((x.pubTypeList && x.pubTypeList.pubType) || []);
      const year = x.pubYear ? String(x.pubYear) : (x.firstPublicationDate ? String(x.firstPublicationDate).slice(0, 4) : "");
      out.push({ title, journal: stripTags((x.journalInfo && x.journalInfo.journal && (x.journalInfo.journal.medlineAbbreviation || x.journalInfo.journal.title)) || x.journalTitle || ""), year: /^\d{4}$/.test(year) ? year : "", pubtype: pickPrimaryPubType(pubTypes), pubTypes, url: pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/" : (doi ? "https://doi.org/" + doi : "https://europepmc.org/article/" + (x.source || "MED") + "/" + x.id), pmid, doi, abstract: stripTags(x.abstractText) });
    }
    return out;
  } catch (e) { return []; } finally { clearTimeout(timer); }
}
async function pubmedSearch(queries, env, cred, fetchCap, remainingMs) {
  const ids = [], seen = new Set(); let lastError = null, succeeded = 0;
  for (let s = 0; s < queries.length; s++) {
    const rem = remainingMs(); if (rem <= 20) break;
    try {
      const ej = await ncbiRead(EUTILS + "esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=" + fetchCap + "&term=" + encodeURIComponent(queries[s]) + cred, "application/json", env, (r) => r.json(), Math.min(rem, 3000));
      if (ej && ej.esearchresult && ej.esearchresult.ERROR) { lastError = new Error("esearch-error"); continue; }
      succeeded++;
      ((ej && ej.esearchresult && ej.esearchresult.idlist) || []).forEach((id) => { const v = String(id || "").trim(); if (v && !seen.has(v)) { seen.add(v); ids.push(v); } });
      if (ids.length >= 3) break;
    } catch (e) { if (e && e.name === "AbortError") break; lastError = e; }
  }
  return { ids, succeeded, lastError };
}
export async function fetchEvidencePapers(env, topic, opts) {
  opts = opts || {};
  const limit = Math.max(1, Math.min(25, opts.limit || 6)), budgetMs = Math.max(1, Number(opts.budgetMs) || 6000);
  const deadline = Date.now() + budgetMs, remainingMs = () => Math.max(0, deadline - Date.now());
  const resolved = await resolveEvidenceQuery(env, topic, opts);
  if (!resolved.phrases.length) return [];
  const queries = buildEvidenceQuery(resolved, opts.ptypeFilter, opts.minYear), cred = ncbiParams(env), fetchCap = Math.min(20, Math.max(limit * 2, 12));
  // Per-topic KV cache (Job L point 7, cite2 callers pass opts.kv): the search RESULT
  // (titles, ids, links, publication types only — never abstracts) is kept 7 days in
  // the existing KV. Abstracts stay only in the 24h edge cache (cf cacheTtl on the
  // NCBI/Europe PMC fetches) and are re-fetched by PMID on a KV hit.
  const kv = (opts.kv && typeof opts.kv.get === "function") ? opts.kv : null;
  const kvKey = kv ? papersCacheKey(resolved.phrases.join("|") + "#" + (resolved.focus || "") + "#" + (opts.ptypeFilter || "") + "#" + (Number(opts.minYear) || 2013) + "#" + limit) : null;
  let kvHit = null;
  if (kv) {
    try {
      const got = await kv.get(kvKey, "json");
      const parsed = typeof got === "string" ? JSON.parse(got) : got;
      if (parsed && Array.isArray(parsed.papers) && parsed.papers.length) kvHit = parsed.papers;
    } catch (e) { kvHit = null; }
  }
  const pmState = { succeeded: 0, lastError: null, efetchError: null, timedOut: false, _kvHit: !!kvHit };
  let kvPapers = null;
  if (kvHit) {
    kvPapers = kvHit.map((m) => Object.assign({}, m, { abstract: "" }));
    const pmids = kvPapers.filter((p) => p.pmid).map((p) => String(p.pmid));
    if (pmids.length && remainingMs() > 20) {
      try {
        const xml = await ncbiRead(EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + pmids.join(",") + cred, "application/xml", env, (r) => r.text(), remainingMs());
        const byId = new Map(); (parsePubmedXml(xml) || []).forEach((r) => { if (r.pmid) byId.set(String(r.pmid), r); });
        kvPapers.forEach((p) => {
          const r = byId.get(String(p.pmid || ""));
          if (r) { p.abstract = r.abstract || ""; if (!p.journal) p.journal = r.journal || ""; if (!p.year && r.ts) p.year = String(new Date(r.ts).getUTCFullYear()); }
        });
        pmState.succeeded = 1;
      } catch (e) { if (e && e.name === "AbortError") pmState.timedOut = true; }
    }
  }
  const epmcPromise = (kvPapers || opts.disableEuropePmc) ? Promise.resolve([]) : (async () => {
    let out = await epmcSearch(queries.epmc, limit, remainingMs());
    if (out.length < 3 && resolved.focus && remainingMs() > 50) { const retry = await epmcSearch(queries.epmcNoFocus, limit, remainingMs()); if (retry.length > out.length) out = retry; }
    return out;
  })();
  epmcPromise.catch(() => {});
  // PubMed runs as its own promise beside Europe PMC. Default callers await both and merge
  // (unchanged). raceFirst callers (cite2 /explain, 1.5s budget) take whichever source
  // answers first with papers; the /cite checker call keeps the full merge, so papers
  // that arrive later still reach it.
  const pubmedPromise = kvPapers ? Promise.resolve(kvPapers) : (async () => {
    const pmQueries = [queries.pubmed]; if (resolved.focus) pmQueries.push(queries.pubmedNoFocus);
    const sr = await pubmedSearch(pmQueries, env, cred, fetchCap, remainingMs);
    pmState.succeeded = sr.succeeded; pmState.lastError = sr.lastError;
    const papers = [];
    const fetchIds = sr.ids.slice(0, fetchCap);
    if (fetchIds.length && remainingMs() > 20) {
      try {
        const xml = await ncbiRead(EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + fetchIds.join(",") + cred, "application/xml", env, (r) => r.text(), remainingMs());
        const byId = new Map(); (parsePubmedXml(xml) || []).forEach((r) => { if (r.pmid) byId.set(String(r.pmid), r); });
        fetchIds.forEach((id) => {
          const r = byId.get(String(id)); if (!r || !r.title) return;
          const pubTypes = normalizePubTypes(r.pubTypes || []);
          papers.push({ title: String(r.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(), journal: r.journal || "", year: r.ts ? String(new Date(r.ts).getUTCFullYear()) : "", pubtype: pickPrimaryPubType(pubTypes), pubTypes, url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/", pmid: String(id), doi: String(r.doi || "").trim().toLowerCase(), abstract: r.abstract || "" });
        });
      } catch (e) { if (e && e.name === "AbortError") pmState.timedOut = true; else pmState.efetchError = e; }
    }
    return papers;
  })();
  pubmedPromise.catch(() => {});
  let ncbiPapers = [], epmcPapers = [];
  if (opts.raceFirst) {
    const winner = await new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, Math.max(0, remainingMs()));
      [pubmedPromise, epmcPromise].forEach((p) => Promise.resolve(p).then((papers) => {
        if (!done && papers && papers.length) { done = true; clearTimeout(timer); resolve(papers); }
      }, () => {}));
    });
    if (winner) ncbiPapers = winner;
  } else {
    ncbiPapers = await pubmedPromise;
    epmcPapers = remainingMs() > 5 ? await Promise.race([epmcPromise, new Promise((res) => setTimeout(() => res([]), remainingMs()))]) : [];
  }
  const { succeeded, lastError, efetchError, timedOut } = pmState;
  const merged = [], byPmid = new Map(), byDoi = new Map();
  function addPaper(p) {
    if (!p || !p.title) return;
    const pmid = String(p.pmid || "").trim(), doi = String(p.doi || "").trim().toLowerCase();
    const existing = (pmid && byPmid.get(pmid)) || (doi && byDoi.get(doi)) || null;
    if (existing) {
      if (!existing.abstract && p.abstract) existing.abstract = p.abstract;
      else if (p.abstract && p.abstract.length > (existing.abstract || "").length) existing.abstract = p.abstract;
      if (!existing.journal && p.journal) existing.journal = p.journal;
      if (!existing.year && p.year) existing.year = p.year;
      if (!existing.doi && doi) existing.doi = doi;
      existing.pubTypes = normalizePubTypes([].concat(existing.pubTypes || [], p.pubTypes || []));
      existing.pubtype = pickPrimaryPubType(existing.pubTypes);
      if (pmid && !byPmid.has(pmid)) byPmid.set(pmid, existing);
      if (doi && !byDoi.has(doi)) byDoi.set(doi, existing);
      return;
    }
    const rec = Object.assign({}, p, { pubTypes: normalizePubTypes(p.pubTypes || []), _idx: merged.length });
    merged.push(rec); if (pmid) byPmid.set(pmid, rec); if (doi) byDoi.set(doi, rec);
  }
  ncbiPapers.forEach(addPaper); epmcPapers.forEach(addPaper);
  const phrases = resolved.phrases;
  const gateWords = (phrases[0] || "").split(/\s+/).filter((w) => w.length >= 3);
  const ranked = merged.filter((p) => {
    const hay = ((p.title || "") + " " + (p.abstract || "")).toLowerCase();
    if (!phrases.length) return !resolved.focus || hay.indexOf(resolved.focus) >= 0;
    if (phrases.some((ph) => nameInText(ph, hay))) return true;
    // Keyword-topic callers (research) pass a word set, not one name: keep papers hitting any of it
    // (the caller applies its own on-topic filter; ranking still puts full-phrase titles first).
    return gateWords.some((w) => hay.indexOf(w) >= 0);
  })
    .map((p) => ({ paper: p, phraseInTitle: phrases.some((ph) => nameInText(ph, p.title)) ? 1 : 0, tier: pubTypeTier(p.pubTypes), year: parseInt(p.year, 10) || 0, idx: p._idx }));
  ranked.sort((a, b) => (b.phraseInTitle - a.phraseInTitle) || (b.tier - a.tier) || (b.year - a.year) || (a.idx - b.idx));
  if (!ranked.length) {
    if (!timedOut && efetchError && !ncbiPapers.length && !epmcPapers.length) throw efetchError;
    if (!timedOut && succeeded === 0 && lastError && !epmcPapers.length) throw lastError;
    return [];
  }
  const out = ranked.slice(0, limit).map((x) => ({ title: x.paper.title, journal: x.paper.journal, year: x.paper.year, pubtype: x.paper.pubtype, pubTypes: x.paper.pubTypes, url: x.paper.url, pmid: x.paper.pmid, abstract: x.paper.abstract }));
  if (kv && !kvHit && out.length) {
    try {
      const put = kv.put(kvKey, JSON.stringify({ papers: paperMetaOnly(out) }), { expirationTtl: 7 * 24 * 60 * 60 });
      if (put && typeof put.catch === "function") put.catch(() => {});
    } catch (e) {}
  }
  return out;
}
/* ---------- Job Q point 3: pre-built protocol paper lists ----------
 * kb/dist/protocol-papers.json holds, per protocol, up to 8 PMIDs with meta
 * (no abstracts). At answer time a picked protocol in that file skips the
 * 3-5s search: its abstracts are fetched by PMID in one efetch call (24h
 * edge cache via ncbiRead). A paper counts only if the condition is in its
 * title — checked again here against the picked record's phrases. */
let _protoPapersMem = { key: undefined, value: null, promise: null };
export async function loadProtocolPapersIndex(env, opts) {
  opts = opts || {};
  if (opts.index) return opts.index;
  const src = (env && env.ASSETS) || null;
  if (_protoPapersMem.key === src) {
    if (_protoPapersMem.value) return _protoPapersMem.value;
    if (_protoPapersMem.promise) return _protoPapersMem.promise;
  }
  _protoPapersMem = { key: src, value: null, promise: null };
  const p = (async () => {
    try {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
        const res = await env.ASSETS.fetch(new Request("https://stewardmd.in/kb/dist/protocol-papers.json", { method: "GET" }));
        if (!res || !res.ok) return null;
        return normProtocolPapersIndex(await res.json());
      }
      if (typeof process !== "undefined" && process.versions && process.versions.node) {
        const fs = await import("node:fs/promises");
        const raw = await fs.readFile(new URL("../kb/dist/protocol-papers.json", import.meta.url), "utf8");
        return normProtocolPapersIndex(JSON.parse(raw));
      }
    } catch (e) { return null; }
    return null;
  })();
  _protoPapersMem.promise = p;
  const v = await p;
  if (v) { _protoPapersMem.value = v; _protoPapersMem.promise = null; return v; }
  _protoPapersMem = { key: undefined, value: null, promise: null };
  return null;
}
function normProtocolPapersIndex(data) {
  const protocols = (data && data.protocols && typeof data.protocols === "object") ? data.protocols : {};
  const out = {};
  Object.keys(protocols).forEach((id) => {
    const entry = protocols[id];
    const papers = (entry && Array.isArray(entry.papers) ? entry.papers : [])
      .filter((x) => x && x.pmid)
      .map((x) => ({
        pmid: String(x.pmid), title: String(x.title || ""), journal: String(x.journal || ""),
        year: String(x.year || ""), pubtype: String(x.pubtype || "")
      }))
      .filter((x) => x.title);
    if (papers.length) out[id] = { title: String((entry && entry.title) || ""), papers: papers.slice(0, 8) };
  });
  return { version: 1, protocols: out };
}
export function protocolPaperEntries(index, protocolId) {
  if (!index || !protocolId) return [];
  const entry = index.protocols && index.protocols[String(protocolId)];
  return entry && Array.isArray(entry.papers) ? entry.papers : [];
}
export function paperTitleMatchesCondition(title, phrases) {
  const t = String(title || "").toLowerCase();
  if (!t || !Array.isArray(phrases) || !phrases.length) return false;
  return usableNames(phrases).some((ph) => {
    const p = String(ph || "").toLowerCase().trim();
    return p.length >= 3 && nameInText(p, t);
  });
}
/* One efetch call for the stored PMIDs. Stored meta fills any field the XML
 * parse misses; the abstract comes from the fresh fetch only. */
export async function fetchPapersByPmids(env, entries, opts) {
  opts = opts || {};
  const list = (Array.isArray(entries) ? entries : []).filter(Boolean).slice(0, 8);
  if (!list.length) return [];
  const phrases = Array.isArray(opts.phrases) ? opts.phrases : [];
  const kept = phrases.length ? list.filter((e) => paperTitleMatchesCondition(e.title, phrases)) : list;
  if (!kept.length) return [];
  const pmids = kept.map((e) => String(e.pmid));
  const budgetMs = Math.max(1, Number(opts.budgetMs) || 6000);
  const byId = new Map();
  try {
    const xml = await ncbiRead(EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + pmids.join(",") + ncbiParams(env), "application/xml", env, (r) => r.text(), budgetMs);
    (parsePubmedXml(xml) || []).forEach((r) => { if (r && r.pmid) byId.set(String(r.pmid), r); });
  } catch (e) { return []; }
  const out = [];
  kept.forEach((e) => {
    const r = byId.get(String(e.pmid));
    const pubTypes = normalizePubTypes((r && r.pubTypes) || []);
    out.push({
      title: String((r && r.title) || e.title || "PubMed reference").replace(/\s+/g, " ").replace(/\.$/, "").trim(),
      journal: String((r && r.journal) || e.journal || ""),
      year: String(e.year || (r && r.ts ? new Date(r.ts).getUTCFullYear() : "")),
      pubtype: String(e.pubtype || pickPrimaryPubType(pubTypes)),
      pubTypes,
      url: "https://pubmed.ncbi.nlm.nih.gov/" + e.pmid + "/",
      pmid: String(e.pmid),
      doi: String((r && r.doi) || "").trim().toLowerCase(),
      abstract: String((r && r.abstract) || "")
    });
  });
  return phrases.length ? out.filter((p) => paperTitleMatchesCondition(p.title, phrases)) : out;
}
function splitIntoSentences(text) {
  const out = []; let start = 0;
  for (let i = 1; i < text.length - 1; i++) {
    const ch = text[i];
    if (!/[.!?]/.test(ch) || !/\s/.test(text[i + 1])) continue;
    if (ch === "." && /\d/.test(text[i - 1]) && /\d/.test(text[i + 2] || "")) continue;
    if (ABBR_END_RE.test(text.slice(Math.max(0, i - 8), i))) continue;
    const seg = text.slice(start, i + 1).trim(); if (seg) out.push(seg);
    start = i + 1;
  }
  const tail = text.slice(start).trim(); if (tail) out.push(tail);
  return out;
}
export function splitPassages(abstract) {
  const clean = String(abstract || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const out = []; let buf = "";
  splitIntoSentences(clean).forEach((s) => {
    if (s.length > MAX_PASSAGE) {
      if (buf) { out.push(buf); buf = ""; }
      let rest = s;
      while (rest.length > MAX_PASSAGE) { let cut = rest.lastIndexOf(" ", MAX_PASSAGE); if (cut <= 0) cut = MAX_PASSAGE; out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim(); }
      if (rest) out.push(rest);
    } else if (!buf) buf = s;
    else if (buf.length + 1 + s.length <= MAX_PASSAGE) buf += " " + s;
    else { out.push(buf); buf = s; }
  });
  if (buf) out.push(buf);
  return out;
}
