/* StewardMD — web-search enrichment (TinyFish).
 *
 * Shared by the admin AI push box (manual publish) and the daily crawler pipeline, so both can turn
 * a thin headline or a bare drug/guideline name into rich, authoritative context (prescribing info,
 * indications, doses, official links) before the Gemini summarizer runs.
 *
 * Key is a Cloudflare secret (env.TINYFISH_API_KEY) — never hardcoded. Best-effort: no key, or any
 * network/parse error, returns [] and the caller proceeds without enrichment. Never throws.
 */
import { fetchWithTimeout } from "./_fetch.js";

/* TRUSTED MEDICAL DOMAINS ONLY (owner, 2026-09-04): "mk sure tinyfish uses trusted medical
 * resources". Every caller of this file is medical (Research on the web, the Medical-Updates
 * crawler, the admin publish box), so the restriction is applied here once rather than per caller.
 * TinyFish's `include_domains` param (comma-separated) hard-restricts results server-side — this is
 * an allow-list, not a ranking hint, so nothing outside it is ever returned as a "web result".
 * Health authorities, major journals, guideline bodies, and PubMed/PMC; no general news or forums. */
export const TRUSTED_MEDICAL_DOMAINS = [
  // Health authorities, regulators, libraries
  "ncbi.nlm.nih.gov", "pubmed.ncbi.nlm.nih.gov", "nih.gov", "who.int", "cdc.gov", "fda.gov",
  "ema.europa.eu", "nice.org.uk", "sign.ac.uk", "cochranelibrary.com", "medlineplus.gov", "clinicaltrials.gov",
  "icmr.gov.in", "mohfw.gov.in",
  // Reference works and teaching sites clinicians already use
  "mayoclinic.org", "uptodate.com", "medscape.com", "drugs.com", "msdmanuals.com", "radiopaedia.org",
  "litfl.com", "aafp.org", "acponline.org",
  // Journals
  "nejm.org", "thelancet.com", "jamanetwork.com", "bmj.com", "ahajournals.org", "ashpublications.org",
  // Specialty societies and guideline bodies (owner, 2026-09-18: "images from ALL trusted sources",
  // a melena question should surface AASLD / ACG / AGA figures). Guideline publishers by specialty:
  // GI and hepatology
  "aasld.org", "gastro.org", "gi.org", "asge.org", "esge.com", "bsg.org.uk", "easl.eu", "worldgastroenterology.org",
  // Cardiology and stroke
  "acc.org", "escardio.org", "heart.org", "stroke.org", "hrsonline.org",
  // Respiratory, critical care, emergency, resuscitation
  "thoracic.org", "chestnet.org", "ersnet.org", "brit-thoracic.org.uk", "goldcopd.org", "ginasthma.org",
  "sccm.org", "esicm.org", "acep.org", "resus.org.uk", "cprguidelines.eu", "ilcor.org",
  // Infectious disease, endocrine, renal
  "idsociety.org", "escmid.org", "diabetes.org", "endocrine.org", "easd.org", "kidney.org", "kdigo.org", "asn-online.org",
  // Oncology and haematology
  "cancer.gov", "cancer.org", "asco.org", "esmo.org", "nccn.org", "hematology.org",
  // Neurology, rheumatology, obstetrics, paediatrics
  "aan.com", "rheumatology.org", "eular.org", "acog.org", "rcog.org.uk", "aap.org", "publications.aap.org",
  // Surgery, urology, dermatology, radiology, ENT, ophthalmology, psychiatry, anaesthesia
  "facs.org", "sages.org", "auanet.org", "uroweb.org", "aad.org", "rsna.org", "acr.org",
  "entnet.org", "aao.org", "psychiatry.org", "asahq.org"
];

/* True when a URL is on a trusted domain (or an academic .edu / .ac.xx host). The post-filter
 * behind the fallback below, and reused by functions/_figures.js. */
export function isTrustedUrl(url) {
  let host = "";
  try { host = new URL(String(url || "")).hostname.toLowerCase(); } catch (e) { return false; }
  return TRUSTED_MEDICAL_DOMAINS.some((d) => host === d || host.endsWith("." + d)) || /\.edu$/.test(host) || /\.ac\.[a-z]{2}$/.test(host);
}

async function tinyfishRaw(env, query, restrict) {
  const key = env && env.TINYFISH_API_KEY;
  const url = "https://api.search.tinyfish.ai?query=" + encodeURIComponent(String(query).slice(0, 300)) +
    (restrict ? "&include_domains=" + encodeURIComponent(TRUSTED_MEDICAL_DOMAINS.join(",")) : "");
  const r = await fetchWithTimeout(url, { headers: { "X-API-Key": key }, redirect: "follow" });
  if (!r.ok) return [];
  const j = await r.json();
  return ((j && j.results) || []).map((x) => ({
    title: String(x.title || "").slice(0, 200),
    snippet: String(x.snippet || "").slice(0, 400),
    url: String(x.url || "").slice(0, 500),
    site: String(x.site_name || "").slice(0, 120),
  })).filter((x) => x.title || x.snippet);
}

/* Trusted-only search. First with TinyFish's `include_domains` (server-side allow-list); if that
 * comes back EMPTY, once more without it and filtered here by isTrustedUrl(), so the guarantee is
 * the same either way: nothing outside the list is ever returned. Added 2026-09-18 after the live
 * check found every restricted query returning nothing (include_domains is undocumented upstream
 * and the 87-domain list may exceed what it honours); the fallback costs one extra call only on a
 * miss, and TinyFish search does not consume API credits. */
export async function tinyfishSearch(env, query) {
  const key = env && env.TINYFISH_API_KEY;
  if (!key || !query) return [];
  try {
    const first = (await tinyfishRaw(env, query, true)).filter((x) => isTrustedUrl(x.url));
    if (first.length) return first.slice(0, 8);
    const second = await tinyfishRaw(env, query, false);
    return second.filter((x) => isTrustedUrl(x.url)).slice(0, 8);
  } catch (e) { return []; }
}

const BOILERPLATE_LINE_RE = /^(?:skip to (?:main )?content|skip navigation|menu|search|sign in|log ?in|register|subscribe|newsletter|advertisement|sponsored|related articles?|share(?: this)?|print|feedback|back to top|table of contents|on this page|jump to|breadcrumb|home|previous|next|copyright\b|all rights reserved|privacy policy|terms (?:of use|and conditions)|cookie (?:policy|settings|notice)|accept(?: all)? cookies|manage (?:preferences|cookies)|we use cookies|this website uses cookies|read more|continue reading)\b/i;
const COOKIE_SENTENCE_RE = /\b(?:we use cookies|accept all cookies|cookie preferences|manage your cookie|by continuing to browse|consent to (?:our )?cookies|gdpr)\b/i;

function decodeEntities(s) {
  const named = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "-", mdash: " - ", hellip: "..." };
  return String(s || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (_, tok) => {
    const low = tok.toLowerCase();
    if (low in named) return named[low];
    if (low[0] === "#") {
      const code = low[1] === "x" ? parseInt(low.slice(2), 16) : parseInt(low.slice(1), 10);
      if (code >= 32 && code <= 0x10ffff) return String.fromCodePoint(code);
    }
    return " ";
  });
}

const WEB_SELECT_STOP = new Set((
  "a an the and or nor not of to in into on at by for from with without as " +
  "is are was were be been being do does did done have has had can could may might must shall should will would " +
  "who whom whose what which when where why how whether that this these those it its they them their " +
  "we our you your he she his her me my i us there here then than so if but about " +
  "tell give show explain please state happen happened happens occurring occur occurred"
).split(/\s+/));

const BIB_PHRASE_RE = /\b(?:translated(?:\s+and\s+edited)?\s+by|printed\s+(?:for|by)|edited\s+by|published\s+(?:by|in)|reprinted\s+(?:by|in)|university\s+press|sydenham\s+society|loeb\s+classical)\b/i;
const BIB_PRESS_YEAR_RE = /\bPress,\s*(?:1[4-9]\d{2}|20\d{2}|[A-Z][a-z]+)|\b(?:Press|Publishers?|Publishing|Society|Edition|Vol\.?|pp\.?)\b[^.\n]{0,45}\b(?:1[4-9]\d{2}|20\d{2})\b/i;
const BIB_CITY_YEAR_RE = /(?:^|[\s.;(])[A-Z][a-zA-Z]{2,20},\s*(?:1[4-9]\d{2}|20\d{2})\b\.?$/;
const BIB_ID_RE = /\b(?:ISBN|ISSN|DOI)\s*[:#]?\s*[0-9a-zA-Z./-]{4,}|10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i;
const BIB_FOOTNOTE_RE = /^\s*(?:\^|\u2191|\[\s*\d+\s*\]|\d+\s*:\s*")|\b(?:Archived from the original|Retrieved\s+(?:on\s+)?(?:[A-Z][a-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]+\s+\d{4}))\b/i;
const BIB_CITY_PUB_RE = /\(\s*(?:1[4-9]\d{2}|20\d{2})\s*\)\s*,.*,\s*[A-Z][a-zA-Z\s]{1,20}:\s*[A-Z]/;
const TITLE_CONNECTORS = new Set("of the and in on for to a an by de et von van with from at".split(" "));

function isBibCitation(s) {
  const txt = String(s || "").trim();
  if (!txt) return false;
  if (BIB_PHRASE_RE.test(txt) || /\bTranslated\b/.test(txt)) return true;
  if (BIB_PRESS_YEAR_RE.test(txt) || BIB_CITY_YEAR_RE.test(txt)) return true;
  if (BIB_ID_RE.test(txt) || BIB_FOOTNOTE_RE.test(txt) || BIB_CITY_PUB_RE.test(txt)) return true;
  const etAls = txt.match(/\bet\s+al\./gi);
  if (etAls && (etAls.length >= 2 || /,\s*[A-Z][a-z]+(?:\s+[A-Z]{1,3})?,\s*et\s+al\.|\b[A-Z][a-z]+\s+[A-Z]{1,3},\s*et\s+al\.|\bet\s+al\.\s*(?:\(\d{4}\)|,?\s*\d{4}|;\s*\d+)/i.test(txt))) {
    return true;
  }
  const yr = txt.match(/^(.*?)[\s,(]+(?:1[4-9]\d{2}|20\d{2})\)?\.?$/);
  if (yr && yr[1]) {
    const words = yr[1].replace(/[.,;:()\[\]"']/g, " ").trim().split(/\s+/).filter(Boolean);
    let content = 0, titled = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (TITLE_CONNECTORS.has(w.toLowerCase())) continue;
      content++;
      if (/^[A-Z]/.test(w)) titled++;
    }
    if (content >= 3 && titled / content >= 0.65) return true;
  }
  return false;
}

function webStem(w) {
  w = String(w || "").toLowerCase();
  if (w.length <= 3) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + "y";
  if (/ing$/.test(w) && w.length > 5) return w.slice(0, -3);
  if (/ed$/.test(w) && w.length > 4) return w.slice(0, -2);
  if (/ly$/.test(w) && w.length > 4) return w.slice(0, -2);
  if (/(?:sh|ch|ss|x|z)es$/.test(w) && w.length > 4) return w.slice(0, -2);
  if (/s$/.test(w) && w.length > 3 && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function webContentStems(text) {
  const out = [];
  const seen = new Set();
  const toks = String(text || "").toLowerCase().split(/[^a-z0-9]+/);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.length < 2 || WEB_SELECT_STOP.has(t)) continue;
    const st = webStem(t);
    if (st.length >= 2 && !seen.has(st)) {
      seen.add(st);
      out.push(st);
    }
  }
  return out;
}

function splitWebSentences(text) {
  const lines = String(text || "").split(/\r?\n+/);
  const out = [];
  const ABBR = /\b(?:dr|mr|mrs|ms|prof|st|vs|approx|c|ca|eg|ie|e\.g|i\.e|fig|no|vol|pp|ed|eds|al|inc|ltd|co|dept|gov|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.$/i;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.length <= 320 && isBibCitation(line)) continue;
    let cur = "", k = 0;
    while (k < line.length) {
      const ch = line.charAt(k);
      cur += ch;
      if ((ch === "." || ch === "!" || ch === "?") && (k + 1 === line.length || /\s/.test(line.charAt(k + 1)))) {
        const trimmed = cur.trim();
        if (!ABBR.test(trimmed) && !/\b[A-Z]\.$/.test(trimmed)) {
          if (trimmed && !isBibCitation(trimmed)) out.push(trimmed);
          cur = "";
          while (k + 1 < line.length && /\s/.test(line.charAt(k + 1))) k++;
        }
      }
      k++;
    }
    const rem = cur.trim();
    if (rem && !isBibCitation(rem)) out.push(rem);
  }
  return out;
}

function trimWebBoundary(s, limit) {
  if (!s) return "";
  if (s.length <= limit) return s;
  const sub = s.slice(0, limit);
  let cut = -1;
  const re = /[.!?](?=\s|$)/g;
  let m;
  while ((m = re.exec(sub)) !== null) cut = m.index + 1;
  if (cut >= Math.floor(limit * 0.4)) return sub.slice(0, cut).trim();
  const ws = sub.lastIndexOf(" ");
  return (ws > Math.floor(limit * 0.5) ? sub.slice(0, ws) : sub).trim();
}

/* Strip HTML/markdown leftovers, entities, nav/cookie/boilerplate, code blocks, raw JSON, and
 * trailing "..." from a fetched web page or snippet, then either select the most question-relevant
 * non-bibliography sentences (when `question` is given) or trim cleanly at a sentence boundary. */
export function cleanWebText(raw, maxChars, question) {
  const limit = Number(maxChars) > 0 ? Number(maxChars) : 2000;
  let s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  if (/^[\[{]/.test(s)) {
    try { JSON.parse(s); return ""; } catch (e) {}
  }
  s = s
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/~~~[\s\S]*?~~~/g, "\n")
    .replace(/<head\b[\s\S]*?<\/head>/gi, "\n")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "\n")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "\n")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, "\n")
    .replace(/<header\b[\s\S]*?<\/header>/gi, "\n")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, "\n")
    .replace(/<sup\b[^>]*class\s*=\s*["'][^"']*reference[^"']*["'][^>]*>[\s\S]*?<\/sup>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|blockquote|table)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  s = decodeEntities(s).replace(/\u00a0/g, " ").replace(/\u2014/g, " - ");
  s = s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, "")
    .replace(/https?:\/\/[^\s)>\]]+/gi, " ")
    .replace(/\[\s*edit\s*\]/gi, " ")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*>\s*/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,;:])/g, "$1$2")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,;:])/g, "$1$2");

  const kept = [];
  for (const rawLine of s.split(/\r?\n/)) {
    let line = rawLine.replace(/\|/g, " ").replace(/[ \t]{2,}/g, " ").trim();
    if (!line) continue;
    line = line.replace(/^[-*•]\s+/, "- ");
    const plain = line.replace(/^-\s+/, "").trim();
    if (!plain) continue;
    if (plain.length < 140 && BOILERPLATE_LINE_RE.test(plain)) continue;
    if (COOKIE_SENTENCE_RE.test(plain)) continue;
    kept.push(line);
  }
  s = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  s = s.replace(/(?:\s*(?:\[\s*(?:\.\.\.|…)\s*\]|\.\.\.|…|read more|continue reading))+\s*$/i, "").trim();
  if (!s) return "";

  const qStr = String(question || "").trim();
  if (!qStr) return trimWebBoundary(s, limit);

  const sents = splitWebSentences(s);
  const nonBib = sents.join(" ").trim();
  const qStems = webContentStems(qStr);
  if (!sents.length || !qStems.length) return trimWebBoundary(nonBib || s, limit);

  const scored = [];
  for (let i = 0; i < sents.length; i++) {
    const st = sents[i];
    const stems = new Set(webContentStems(st));
    let hits = 0;
    for (let j = 0; j < qStems.length; j++) {
      if (stems.has(qStems[j])) hits++;
    }
    if (hits > 0) {
      scored.push({ idx: i, score: hits * 10 + (st.length >= 40 ? 2 : 0), text: st });
    }
  }
  if (!scored.length) return trimWebBoundary(nonBib || s, limit);

  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  const picked = [];
  let used = 0;
  for (let i = 0; i < scored.length; i++) {
    const item = scored[i];
    const add = (used ? 1 : 0) + item.text.length;
    if (used + add <= limit) {
      picked.push(item);
      used += add;
    } else if (!picked.length) {
      picked.push({ idx: item.idx, text: trimWebBoundary(item.text, limit) });
      break;
    }
  }
  picked.sort((a, b) => a.idx - b.idx);
  const out = picked.map((x) => x.text).join(" ").trim();
  return out || trimWebBoundary(nonBib || s, limit);
}

/* TinyFish FETCH (free, like search; 150 URLs a minute on the free tier; docs.tinyfish.ai/fetch-api/reference):
 * POST https://api.fetch.tinyfish.ai { urls (max 10), format } -> { results: [{ url, final_url, title, text, ... }], errors }.
 * It reads PDFs and renders JavaScript pages, so the Medical Updates pipeline uses it to read regulator PDFs
 * (CDSCO new-drug lists, FDA approval letters) without spending Workers AI. Same key as search. Never throws:
 * no key or any failure returns { results: [], errors } and the caller falls back. Only fetch URLs the caller
 * already trusts (these are regulator documents, not open web). */
export async function tinyfishFetch(env, urls, opts) {
  const key = env && env.TINYFISH_API_KEY;
  const list = (Array.isArray(urls) ? urls : [urls]).map((u) => String(u || "")).filter((u) => /^https:\/\//i.test(u)).slice(0, 10);
  if (!key || !list.length) return { results: [], errors: [{ error: key ? "no-urls" : "no-key" }] };
  opts = opts || {};
  try {
    const body = { urls: list, format: opts.format === "html" ? "html" : "markdown" };
    if (opts.imageLinks) body.image_links = true;
    if (opts.ttl != null) body.ttl = opts.ttl;
    if (opts.perUrlTimeoutMs) body.per_url_timeout_ms = opts.perUrlTimeoutMs;
    const r = await fetchWithTimeout("https://api.fetch.tinyfish.ai", {
      method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }, opts.timeoutMs || 150000);
    if (!r.ok) return { results: [], errors: [{ error: "http-" + r.status }] };
    const j = await r.json();
    const results = ((j && j.results) || []).map((x) => ({
      url: String(x.url || ""), final_url: String(x.final_url || x.url || ""), title: String(x.title || ""),
      text: typeof x.text === "string" ? x.text : (x.text ? JSON.stringify(x.text) : ""), published_date: x.published_date || null,
      image_links: Array.isArray(x.image_links) ? x.image_links.filter((u) => /^https:\/\//i.test(String(u))).slice(0, 200) : [],
    })).filter((x) => x.text || x.image_links.length);
    return { results, errors: (j && j.errors) || [] };
  } catch (e) { return { results: [], errors: [{ error: String((e && e.message) || e).slice(0, 80) }] }; }
}
