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
 * Health authorities, regulators, major journals, guideline bodies, PubMed/PMC, and (broadened from
 * the 2026-09-04 "no general news" rule on the owner's request 2026-12-02) MEDICAL news / daily
 * infectious disease & regulatory press release outlets ONLY - still no general news or forums. */
export const TRUSTED_MEDICAL_DOMAINS = [
  // Health authorities, regulators, libraries
  "ncbi.nlm.nih.gov", "pubmed.ncbi.nlm.nih.gov", "nih.gov", "who.int", "cdc.gov", "fda.gov",
  "ema.europa.eu", "nice.org.uk", "sign.ac.uk", "cochranelibrary.com", "medlineplus.gov", "clinicaltrials.gov",
  "icmr.gov.in", "mohfw.gov.in", "cdsco.gov.in", "pib.gov.in", "ncdc.gov.in", "nmc.org.in",
  "ecdc.europa.eu", "mhra.gov.uk", "tga.gov.au",
  // Daily medical / infectious disease news (owner 2026-12-02: medical news only, never general news)
  "cidrap.umn.edu", "statnews.com", "medpagetoday.com", "healio.com",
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

const RECENCY_TODAY_RE = /\b(?:today|this\s+week|breaking)\b/i;
const RECENCY_FRESH_RE = /\b(?:latest|new|recent(?:ly)?|news|update[sd]?|approved|approval|recall(?:ed|s)?|alert|outbreak|2026)\b/i;

/* TinySearch `recency_minutes` (docs.tinyfish.ai/tinysearch/api/search.md): integer 1..5256000.
 * Returns minutes when the question asks for fresh/recent/2026 updates, else 0. */
export function detectRecencyMinutes(question) {
  const q = String(question || "");
  if (!q) return 0;
  if (RECENCY_TODAY_RE.test(q)) return 10080;    // 7 days (safe window across timezones / same-day press releases)
  if (RECENCY_FRESH_RE.test(q)) return 129600;   // 90 days (covers recent approvals/recalls/2026 updates)
  return 0;
}

async function tinyfishRaw(env, query, restrict, opts) {
  const key = env && env.TINYFISH_API_KEY;
  const rec = opts && Number(opts.recencyMinutes) > 0 ? Math.min(5256000, Math.floor(Number(opts.recencyMinutes))) : 0;
  const url = "https://api.search.tinyfish.ai?query=" + encodeURIComponent(String(query).slice(0, 300)) +
    (restrict ? "&include_domains=" + encodeURIComponent(TRUSTED_MEDICAL_DOMAINS.join(",")) : "") +
    (rec ? "&recency_minutes=" + rec : "");
  const r = await fetchWithTimeout(url, { headers: { "X-API-Key": key }, redirect: "follow" });
  if (!r.ok) return [];
  const j = await r.json();
  return ((j && j.results) || []).map((x) => ({
    title: String(x.title || "").slice(0, 200),
    snippet: String(x.snippet || "").slice(0, 400),
    url: String(x.url || "").slice(0, 500),
    site: String(x.site_name || "").slice(0, 120),
    date: String(x.date || "").slice(0, 60),
  })).filter((x) => x.title || x.snippet);
}

/* Trusted-only search. First with TinyFish's `include_domains` (server-side allow-list); if that
 * comes back EMPTY, once more without it and filtered here by isTrustedUrl(), so the guarantee is
 * the same either way: nothing outside the list is ever returned. Added 2026-09-18 after the live
 * check found every restricted query returning nothing (include_domains is undocumented upstream
 * and the 87-domain list may exceed what it honours); the fallback costs one extra call only on a
 * miss, and TinyFish search does not consume API credits. */
export async function tinyfishSearch(env, query, opts) {
  const key = env && env.TINYFISH_API_KEY;
  if (!key || !query) return [];
  try {
    const first = (await tinyfishRaw(env, query, true, opts)).filter((x) => isTrustedUrl(x.url));
    if (first.length) return first.slice(0, 8);
    const second = await tinyfishRaw(env, query, false, opts);
    const trusted = second.filter((x) => isTrustedUrl(x.url));
    if (trusted.length) return trusted.slice(0, 8);
    if (opts && opts.recencyMinutes) {
      const wider = await tinyfishRaw(env, query, false, null);
      return wider.filter((x) => isTrustedUrl(x.url)).slice(0, 8);
    }
    return [];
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

const JUNK_INTERSTITIAL_RE = /\b(?:checking\s+your\s+browser|just\s+a\s+moment|enable\s+javascript|javascript\s+(?:is\s+)?(?:disabled|required)|access\s+denied|not\s+automatically\s+redirected|click\s+here\s+if\s+you\s+are\s+not|403\s+forbidden|404\s+not\s+found|502\s+bad\s+gateway|503\s+service\s+unavailable|error\s+403|cookies\s+are\s+disabled|please\s+enable\s+cookies|verify\s+you\s+are\s+human|are\s+you\s+a\s+robot|re?captcha|hcaptcha|turnstile|attention\s+required!\s*\|\s*cloudflare|you\s+don'?t\s+have\s+permission\s+to\s+access)\b/i;

export function isJunkWebPage(raw) {
  const txt = String(raw == null ? "" : raw)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!txt) return true;
  if (JUNK_INTERSTITIAL_RE.test(txt) && txt.length < 2500) return true;
  if (/\b(?:checking\s+your\s+browser|not\s+automatically\s+redirected|attention\s+required!\s*\|\s*cloudflare)\b/i.test(txt)) return true;
  return false;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatWebDate(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s]|$)/);
  if (iso) {
    const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return d + " " + MONTHS_SHORT[m - 1] + " " + y;
  }
  const dt = new Date(s);
  if (!isNaN(dt.getTime()) && /\d{4}/.test(s)) {
    return dt.getUTCDate() + " " + MONTHS_SHORT[dt.getUTCMonth()] + " " + dt.getUTCFullYear();
  }
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 32);
}

const ADULT_POP_RE = /\b(?:adults?|elderly|geriatric|older\s+adults?|men|women|male|female)\b/i;
// Bodies that publish guidelines (and the guideline-grade references clinicians use). Used for ranking only.
const GUIDELINE_HOST_RE = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:idsociety\.org|nice\.org\.uk|who\.int|cdc\.gov|nih\.gov\/.*guideline|mohfw\.gov\.in|icmr\.gov\.in|ncdc\.gov\.in|sign\.ac\.uk|escardio\.org|acc\.org|heart\.org|thoracic\.org|ginasthma\.org|goldcopd\.org|kdigo\.org|diabetes\.org|aasld\.org|acog\.org|rcog\.org\.uk|aap\.org|nccn\.org|esmo\.org|escmid\.org|sccm\.org|resus\.org\.uk|ilcor\.org|uptodate\.com|msdmanuals\.com)\//i;
const PED_POP_RE = /\b(?:p[ae]diatric|child(?:ren)?|kids?|infants?|neonat(?:e|es|al)|newborns?|toddlers?|adolescents?)\b/i;
const PREG_POP_RE = /\b(?:pregnan(?:t|cy)|gestation(?:al)?|trimester|maternal|antenatal|perinatal|obstetric|lactat(?:ing|ion)|breastfeeding)\b/i;

/* Population match + question-overlap ranking for trusted results (Task 10). */
export function rankTrustedResults(results, question) {
  const list = Array.isArray(results) ? results.filter((r) => r && r.url) : [];
  if (!list.length) return [];
  const q = String(question || "");
  const qAdult = ADULT_POP_RE.test(q);
  const qPed = PED_POP_RE.test(q);
  const qPreg = PREG_POP_RE.test(q);

  const filtered = list.filter((r) => {
    const tu = String(r.title || "") + " " + String(r.url || "");
    if (qAdult && !qPed && PED_POP_RE.test(tu) && !/\badults?\b/i.test(tu)) return false;
    if (qPed && !qAdult && ADULT_POP_RE.test(tu) && !PED_POP_RE.test(tu)) return false;
    if (!qPreg && PREG_POP_RE.test(tu)) return false;
    if (qPreg && PED_POP_RE.test(tu) && !PREG_POP_RE.test(tu)) return false;
    return true;
  });

  const qStems = webContentStems(q);
  const qDecision = /\b(vs|versus|or|better|preferred|choice|treat\w*|manage\w*|mx|tx|therapy|regimen|first[- ]?line|empiric\w*|dose|dosing|antibiotic\w*|abx|drug of choice)\b/i.test(q);
  return filtered.map((r, idx) => {
    const tu = String(r.title || "") + " " + String(r.url || "");
    const bodyStems = new Set(webContentStems(tu + " " + String(r.snippet || "")));
    const titleStems = new Set(webContentStems(r.title || ""));
    let score = (filtered.length - idx) * 6;
    for (let i = 0; i < qStems.length; i++) {
      if (titleStems.has(qStems[i])) score += 8;
      else if (bodyStems.has(qStems[i])) score += 4;
    }
    if (qAdult && ADULT_POP_RE.test(tu + " " + (r.snippet || ""))) score += 15;
    if (qPed && PED_POP_RE.test(tu + " " + (r.snippet || ""))) score += 15;
    if (qPreg && PREG_POP_RE.test(tu + " " + (r.snippet || ""))) score += 15;
    // Evidence level (iPhone 2026-12-02): "esbl bacteremia meropenem vs pip taz" was answered "similar
    // outcomes" from a numbered conference abstract, against MERINO and IDSA. Guideline bodies and
    // guideline/review pages lead; abstracts, posters and single observational studies drop.
    // Only for treatment / comparison questions: for "who is the father of medicine" a guideline host is
    // no more relevant than any other page, and boosting it pushed an off-topic page first.
    if (qDecision) {
      if (GUIDELINE_HOST_RE.test(String(r.url || "")) || /\b(guideline|guidance|recommendation|consensus|practice guideline|protocol)\b/i.test(r.title || "")) score += 30;
      else if (/\b(review|overview|management of|treatment of)\b/i.test(r.title || "")) score += 10;
      if (/^\s*\d{1,4}\.\s|\b(abstract|poster|conference|meeting|supplement)\b/i.test(r.title || "")) score -= 40;
      else if (/\b(retrospective|observational|cohort|case report|single[- ]cent(?:er|re))\b/i.test(r.title || "")) score -= 15;
      // A single patient's case report ("A 66-Year-Old Man Presenting with...") is not an answer to a treatment question.
      if (/\b\d{1,3}[\s-]*year[\s-]*old\b|\bcase report\b|\bpresenting with\b/i.test(r.title || "")) score -= 30;
    }
    return { r, idx, score };
  }).sort((a, b) => (b.score - a.score) || (a.idx - b.idx)).map((x) => x.r);
}

const TREAT_INTENT_RE = /\b(?:treat(?:ment|ing)?|manage(?:ment)?|first[-\s]?line|second[-\s]?line|empiric|therapy|regimen|dose|dosing|dosage|antidote|how\s+to\s+(?:treat|manage))\b/i;
const WEB_DOSE_UNIT_RE = /\b\d+(?:[.,]\d+)?\s*(?:mg|g|mcg|µg|ug|ml|l|dl|iu|units?|mmol|meq|\/kg|\/h|\/hr|\/day|q\d+h|tid|bid|qid|tablets?|capsules?|times\s+(?:a|per)\s+day)\b/i;
const WEB_DRUG_RE = /\b(?:[a-z]{4,}(?:cillin|mycin|micin|cycline|azole|oxacin|floxacin|pril|sartan|statin|olol|dipine|parin|prazole|triptan|mab|nib|tinib|ciclovir|vir|navir|cept|gliptin|glitazone|barbital|azepam|zolam|caine|tidine|semide|thiazide)|atropine|pralidoxime|paracetamol|acetaminophen|insulin|warfarin|heparin|enoxaparin|aspirin|clopidogrel|metformin|ibuprofen|naproxen|diclofenac|naloxone|flumazenil|acetylcysteine|epinephrine|adrenaline|norepinephrine|noradrenaline|dopamine|dobutamine|amiodarone|digoxin|furosemide|frusemide|spironolactone|salbutamol|albuterol|ipratropium|budesonide|dexamethasone|hydrocortisone|prednisolone|prednisone|methylprednisolone|morphine|fentanyl|tramadol|ondansetron|metoclopramide|lidocaine|propofol|ketamine|midazolam|diazepam|lorazepam|phenytoin|levetiracetam|valproate|carbamazepine|lithium|haloperidol|olanzapine|risperidone|sertraline|fluoxetine|levothyroxine|methimazole|propylthiouracil|allopurinol|colchicine|semaglutide|tirzepatide|liraglutide|orlistat|crystalloid|normal\s+saline|lactated\s+ringer|macrolide|carbapenem|fluoroquinolone|cephalosporin)\b/i;
const POINTER_INTRO_RE = /\b(?:table\s+below\s+outlines|following\s+table|below\s+outlines|click\s+here\s+(?:for|to)|see\s+table\s+\d)\b/i;

/* Clinical abbreviations spelled out BEFORE the web search. "first line antibiotic for outpatient CAP
 * in adults" searched the bare letters "CAP" and the top trusted pages were about cystitis, so the
 * phone answered a pneumonia question with nitrofurantoin (iPhone 2026-12-02). */
const WEB_ABBR = {
  cap: "community acquired pneumonia", hap: "hospital acquired pneumonia", vap: "ventilator associated pneumonia",
  uti: "urinary tract infection", copd: "chronic obstructive pulmonary disease", dka: "diabetic ketoacidosis",
  hhs: "hyperosmolar hyperglycemic state", aki: "acute kidney injury", ckd: "chronic kidney disease",
  ami: "acute myocardial infarction", stemi: "ST elevation myocardial infarction", nstemi: "non ST elevation myocardial infarction",
  acs: "acute coronary syndrome", af: "atrial fibrillation", afib: "atrial fibrillation", chf: "heart failure", hf: "heart failure",
  pe: "pulmonary embolism", dvt: "deep vein thrombosis", vte: "venous thromboembolism", ards: "acute respiratory distress syndrome",
  tb: "tuberculosis", gerd: "gastroesophageal reflux disease", ibd: "inflammatory bowel disease", sle: "systemic lupus erythematosus",
  htn: "hypertension", dm: "diabetes mellitus", t2dm: "type 2 diabetes", t1dm: "type 1 diabetes", ugib: "upper gastrointestinal bleeding",
  sbp: "spontaneous bacterial peritonitis", pid: "pelvic inflammatory disease", ttp: "thrombotic thrombocytopenic purpura",
  esbl: "extended spectrum beta lactamase", mrsa: "methicillin resistant staphylococcus aureus", hit: "heparin induced thrombocytopenia",
  abx: "antibiotics", mx: "management", tx: "treatment", op: "organophosphate", asv: "anti snake venom"
};
export function expandClinicalAbbr(q) {
  // The abbreviation stays (pages and follow-up topics use it) and its spelled-out form is added.
  return String(q || "").replace(/\b[A-Za-z][A-Za-z0-9]{1,5}\b/g, function (w) {
    const e = WEB_ABBR[w.toLowerCase()];
    return e ? (w + " " + e) : w;
  });
}

/* Words that never identify the condition asked about: a page that shares only these with the question
 * ("adults", "outpatient", "antibiotic") is not about it. */
const NOT_A_TOPIC = new Set(("adult adults child children paediatric pediatric outpatient outpatients inpatient patients patient " +
  "first line second treatment treat treating management manage therapy regimen dose dosing doses drug drugs antibiotic antibiotics " +
  "empiric acute chronic severe mild moderate emergency latest recent new guideline guidelines recommended recommendation " +
  "community hospital acquired associated disease syndrome infection infections " +
  "approval approved approvals recall recalls alert alerts update updates news warning warnings safety communication label " +
  "today week month year outbreak outbreaks").split(" "));
/* The condition words of a question (after expansion). Empty = nothing to guard on, keep every source. */
export function topicTerms(q) {
  const out = [];
  String(expandClinicalAbbr(q) || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).forEach(function (w) {
    if (w.length >= 4 && !NOT_A_TOPIC.has(w) && out.indexOf(w) < 0 && !/^(what|which|when|where|with|without|from|about|that|this|does|should|first|best|give|tell|need|used|using|given)$/.test(w)) out.push(w);
  });
  return out;
}
/* A fetched page is on topic only if its title or selected text names a condition word of the question.
 * Word stems, so "pneumonia" matches "pneumonias" and "poisoning" matches "poisoned". */
export function pageOnTopic(question, title, text) {
  const terms = topicTerms(question);
  if (!terms.length) return true;
  const hay = expandClinicalAbbr(String(title || "") + " " + String(text || "")).toLowerCase();   // a page that says "CAP" is about pneumonia
  return terms.some(function (t) { return hay.indexOf(t.length > 6 ? t.slice(0, t.length - 2) : t) >= 0; });
}

/* A case-style question ("66-year-old man has metastatic gastric adenocarcinoma... HER2 ... Which targeted agent
 * is standard ...?") was searched by its first dozen words: age and history, never the marker or the ask, so a case
 * report about a 66-year-old man ranked first (iPhone 2026-12-04). For a long question that ends in a question
 * sentence: test markers (HER2, PD-L1, EGFR, BRAF V600E) first, then the question sentence, then the findings with
 * age, sex and narrative words removed. Short questions are returned unchanged. */
export function caseQuestionFirst(q) {
  const s = String(q || "").replace(/\s+/g, " ").trim();
  if (s.split(" ").length < 25) return s;
  const sents = s.match(/[^.?!]+[.?!]*/g) || [s];
  let qi = -1;
  for (let i = sents.length - 1; i >= 0; i--) {
    if (/\?\s*$/.test(sents[i]) || /^\s*(?:which|what|how|when|who|is|are|should|does|do|can)\b/i.test(sents[i])) { qi = i; break; }
  }
  if (qi < 1) return s;
  const ask = sents[qi].trim();
  const rest = sents.filter(function (_, i) { return i !== qi; }).join(" ")
    .replace(/\b\d{1,3}[\s-]*(?:year|yr|month|day|week)s?[\s-]*old\b/gi, " ")
    .replace(/\b(?:a|an|the|man|woman|male|female|boy|girl|gentleman|lady|patient|presents?|presented|presenting|with|has|had|have|shows?|showed|reveals?|revealed|history|of|in|most|is|was|are|were)\b/gi, " ");
  const markers = (s.match(/\b(?:[A-Z]{2,}[0-9][A-Z0-9-]*|[A-Z]{2,}-?[A-Z]?[0-9]+|[A-Z]{3,}(?:\s+V\d{3}[A-Z])?|PD-?L1|MSI-H|dMMR)\b/g) || [])
    .filter(function (m, i, a) { return a.indexOf(m) === i; });
  return (markers.join(" ") + " " + ask + " " + rest).replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim();
}

/* Shape the TinyFish search query for treatment/dose/population intent (Task 10). */
export function shapeWebSearchQuery(baseQuery, rawQuestion) {
  let q = String(baseQuery || "").trim();
  const raw = String(rawQuestion || "");
  if (!q) return q;
  if (ADULT_POP_RE.test(raw) && !/\b(?:adult|adults|men|women)\b/i.test(q)) q += " adult";
  else if (PED_POP_RE.test(raw) && !PED_POP_RE.test(q)) q += " pediatric";
  if (PREG_POP_RE.test(raw) && !PREG_POP_RE.test(q)) q += " pregnancy";
  if (/\b(?:dose|dosing|dosage)\b/i.test(raw) && !/\b(?:dose|dosing|dosage)\b/i.test(q)) {
    q += " dose";
  } else if (TREAT_INTENT_RE.test(raw)) {
    if (/\bantidote\b|\bpoisoning\b/i.test(raw) && !/\b(?:antidote|treatment)\b/i.test(q)) q += " antidote treatment";
    else if (/\bfirst[-\s]?line\b/i.test(raw) && !/\b(?:first[-\s]?line|regimen)\b/i.test(q)) q += " first-line regimen";
    else if (!/\b(?:treatment|regimen|therapy|management|dosing|dose|antibiotic|antidote)\b/i.test(q)) q += " treatment regimen";
  }
  return q.slice(0, 200).trim();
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
  if (isJunkWebPage(s)) return "";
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
    .replace(/<td\b[^>]*>([\s\S]*?)<\/td>/gi, (_, inner) => " " + inner.replace(/<\/?(?:p|div|br)\b[^>]*>/gi, " ") + " ")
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
  if (!s || isJunkWebPage(s)) return "";

  const qStr = String(question || "").trim();
  if (!qStr) return trimWebBoundary(s, limit);

  const sents = splitWebSentences(s);
  const nonBib = sents.join(" ").trim();
  const qStems = webContentStems(qStr);
  if (qStems.includes("men") && !qStems.includes("male")) qStems.push("male");
  if (qStems.includes("women") && !qStems.includes("female")) qStems.push("female");
  if (!sents.length || !qStems.length) return trimWebBoundary(nonBib || s, limit);

  const treatMode = TREAT_INTENT_RE.test(qStr);
  const qAdultOnly = ADULT_POP_RE.test(qStr) && !PED_POP_RE.test(qStr);
  const qPedOnly = PED_POP_RE.test(qStr) && !ADULT_POP_RE.test(qStr);
  const scored = [];
  let anyStemHit = false;
  for (let i = 0; i < sents.length; i++) {
    const st = sents[i];
    const stems = new Set(webContentStems(st));
    let hits = 0;
    for (let j = 0; j < qStems.length; j++) {
      if (stems.has(qStems[j])) hits++;
    }
    if (hits > 0) anyStemHit = true;
    const hasDrug = treatMode && WEB_DRUG_RE.test(st);
    const hasDose = treatMode && WEB_DOSE_UNIT_RE.test(st);
    const hasNum = /\d/.test(st);
    if (hits > 0 || (hasDrug && hasDose)) {
      let sc = hits * 10 + (st.length >= 40 ? 2 : 0);
      if (hasDrug) sc += 18;
      if (hasDose) sc += 16;
      if (hasDrug && hasDose) sc += 12;
      if (hasNum && /\b(?:inr|range|target|dose|rate|bolus|infusion|tablets?)\b/i.test(qStr) && /\b(?:inr|range|target|dose|rate|bolus|infusion|tablets?|g\/dl|mg|units?)\b/i.test(st)) sc += 12;
      if (qAdultOnly && (PED_POP_RE.test(st) || /\b\d+\s+months?\s+to\s+\d+\s+(?:months?|years?)\b/i.test(st)) && !ADULT_POP_RE.test(st)) sc -= 20;
      if (qPedOnly && ADULT_POP_RE.test(st) && !PED_POP_RE.test(st)) sc -= 20;
      if (POINTER_INTRO_RE.test(st) && !hasDrug && !hasDose) sc -= 15;
      if (treatMode && !hasDrug && !hasDose && /\b(?:first-line oral antibiotic|first-line antibiotic|antibiotics for treating)\b/i.test(st)) sc -= 10;
      if (sc > 0) scored.push({ idx: i, hits: hits, score: sc, text: st });
    }
  }
  if (!scored.length || (treatMode && !anyStemHit)) return trimWebBoundary(nonBib || s, limit);

  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  const picked = [];
  const pickedIdx = new Set();
  let used = 0;
  for (let i = 0; i < scored.length; i++) {
    const item = scored[i];
    if (pickedIdx.has(item.idx)) continue;
    const add = (used ? 1 : 0) + item.text.length;
    if (used + add <= limit) {
      picked.push(item);
      pickedIdx.add(item.idx);
      used += add;
      if (/:\s*$/.test(item.text)) {
        for (let k = item.idx + 1; k <= item.idx + 3 && k < sents.length; k++) {
          if (pickedIdx.has(k)) continue;
          const nextSt = sents[k];
          if (!nextSt || nextSt.length > 220) break;
          if (/:\s*$/.test(nextSt) && !/\d/.test(nextSt)) break;
          const nAdd = (used ? 1 : 0) + nextSt.length;
          if (used + nAdd > limit) break;
          picked.push({ idx: k, text: nextSt });
          pickedIdx.add(k);
          used += nAdd;
        }
      }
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
