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

/* Strip HTML/markdown leftovers, entities, nav/cookie/boilerplate, code blocks, raw JSON, and
 * trailing "..." from a fetched web page or snippet, then trim cleanly at a sentence boundary. */
export function cleanWebText(raw, maxChars) {
  const limit = Number(maxChars) > 0 ? Number(maxChars) : 2000;
  let s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  if (/^[\[{]/.test(s)) {
    try { JSON.parse(s); return ""; } catch (e) {}
  }
  s = s
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/~~~[\s\S]*?~~~/g, "\n")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "\n")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "\n")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, "\n")
    .replace(/<header\b[\s\S]*?<\/header>/gi, "\n")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, "\n")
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
