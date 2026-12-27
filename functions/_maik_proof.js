/* functions/_maik_proof.js — free lexical sentence-level source attribution for MaiK.
 *
 * Reuses kb/ai/maik-freecheck.js (drug/dose extraction, unit normalization, StewardMD drug lexicon)
 * and kb/ai/maik-grounding.js (clinical term stemming) — zero paid model calls, zero network calls.
 * Produces:
 *   sentences: [{ text, sources: [id], supported: bool }]
 *   sources:   [{ id, title, passages: [{ text, section, ref, page }] }]
 */
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";
import MaiKGround from "../kb/ai/maik-grounding.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const PROOF_APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: null };

const MAIK_NAMED_SRC = /\b(idsa|ats|kdigo|ada|aha|acc|esc|surviving sepsis|gold|gina|who|baveno|aasld|ncs|acr|eular|icmr|amrsn|sanford|aao|heds|nice|uspstf|kdoqi|pocket book|ppp|cdc|ecil|niv|nccn)\b/i;
const CITE_RE = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
const FOLLOWUP_LINE_RE = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi;

const LEX_STOP = new Set([
  "about", "above", "after", "again", "against", "also", "among", "another", "before", "being",
  "below", "between", "both", "could", "during", "each", "either", "every", "first", "found",
  "from", "further", "given", "have", "having", "here", "however", "include", "includes",
  "including", "into", "itself", "large", "likely", "many", "might", "more", "most", "much",
  "must", "neither", "never", "next", "none", "only", "other", "others", "over", "patient",
  "patients", "adult", "adults", "same", "several", "should", "since", "some", "such", "than",
  "that", "their", "them", "then", "there", "these", "they", "this", "those", "through",
  "thus", "under", "until", "used", "using", "usually", "very", "well", "were", "what", "when",
  "where", "which", "while", "with", "within", "without", "would", "your", "dose", "doses",
  "daily", "days", "week", "weeks", "month", "months", "year", "years", "clinical", "consider",
  "considered", "recommended", "recommend", "treatment", "therapy", "management"
]);

function isDispositionRef(s) {
  const t = String(s || "").trim();
  return /^(urgent|emergency|admit|refer|review|same-day|immediate|escalat|transfer|call|repeat|observe|discharge)\b/i.test(t) ||
    /;\s*(admit|refer|admission)/i.test(t) || /\b(admit|referral now|NOW)\.?$/i.test(t);
}

export function sourceTitle(ref, section) {
  const r = String(ref || "").trim();
  const sec = String(section || "");
  if (MAIK_NAMED_SRC.test(r) && !isDispositionRef(r)) {
    return r.replace(/\s*·.*$/, "").replace(/\.\s*$/, "").trim();
  }
  if (/harrison/i.test(r)) return "Standard internal-medicine reference";
  if (/drug index/i.test(r)) return "StewardMD Drug Index";
  if (/stewardmd|management|stewardship|protocol/i.test(r) || /^management/.test(sec) || isDispositionRef(r)) {
    return "StewardMD management protocol";
  }
  return "StewardMD Knowledge Base";
}

function formatDosingLine(d) {
  if (!d || !d.drug) return "";
  const parts = [d.dose, d.route, d.freq, d.duration && ("for " + d.duration)].filter(Boolean);
  return d.drug + (parts.length ? ": " + parts.join(" ") : "") +
    (d.coverage ? " (covers " + d.coverage + ")" : "") +
    (d.why ? " - " + d.why : "");
}

export function collectSources(pkg) {
  if (!pkg || typeof pkg !== "object") return [];
  const byTitle = new Map();
  const list = [];

  function ensureSource(title, preferredId) {
    const t = String(title || "StewardMD Knowledge Base").trim();
    if (byTitle.has(t)) return byTitle.get(t);
    const id = (typeof preferredId === "number" && preferredId > 0) ? preferredId : (list.length + 1);
    const entry = { id, title: t, passages: [], _seen: new Set() };
    byTitle.set(t, entry);
    list.push(entry);
    return entry;
  }

  // Honor pkg.sources numbering first so IDs match the client's [n] list 1:1.
  if (Array.isArray(pkg.sources)) {
    pkg.sources.forEach((s, idx) => {
      if (!s || !s.title) return;
      ensureSource(s.title, Number(s.n) || (idx + 1));
    });
  }

  function addPassage(ref, section, text, page, name) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length < 10) return;
    const title = sourceTitle(ref, section);
    const src = ensureSource(title);
    const key = clean.slice(0, 120).toLowerCase();
    if (src._seen.has(key)) return;
    src._seen.add(key);
    const p = { text: clean.slice(0, 600) };
    if (section) p.section = String(section).slice(0, 60);
    if (name) p.name = String(name).slice(0, 180);   // the real source (nameSources); the raw ref would hide it on installed apps
    else if (ref && !isDispositionRef(ref)) p.ref = String(ref).slice(0, 140);
    if (page) p.page = String(page).slice(0, 40);
    src.passages.push(p);
  }

  (pkg.grounding || []).forEach((g) => {
    if (!g) return;
    const fallbackRef = (Array.isArray(g.provenance) && g.provenance[0]) || g.name || "";
    (g.knowledge || []).forEach((k) => {
      if (!k || !k.text) return;
      const ref = (k.source && k.source.ref) || fallbackRef;
      const page = k.source && k.source.page;
      addPassage(ref, k.section || "", k.text, page, k.source && k.source.name);
    });
  });

  (pkg.retrieved || []).forEach((c) => {
    if (!c || !c.text) return;
    const ref = (c.source && c.source.ref) || "";
    const page = c.source && c.source.page;
    addPassage(ref, c.section || "", c.text, page, c.source && c.source.name);
  });

  if (pkg.treatment && typeof pkg.treatment === "object") {
    const t = pkg.treatment;
    const addRegimen = (reg) => {
      if (!reg) return;
      const chunks = [];
      if (reg.line) chunks.push(reg.line);
      if (Array.isArray(reg.steps) && reg.steps.length) chunks.push(reg.steps.slice(0, 8).join("; "));
      if (Array.isArray(reg.dosing) && reg.dosing.length) {
        const dLines = reg.dosing.slice(0, 8).map(formatDosingLine).filter(Boolean);
        if (dLines.length) chunks.push(dLines.join("; "));
      }
      if (chunks.length) addPassage(reg.source || "StewardMD management protocol", "management", chunks.join(". "), "", t.sourceName);
    };
    addRegimen(t.default);
    (t.alternatives || []).slice(0, 4).forEach(addRegimen);
  }

  if (pkg.protocol && pkg.protocol.summary) {
    const pText = (pkg.protocol.title ? pkg.protocol.title + ": " : "") + pkg.protocol.summary;
    addPassage("StewardMD clinical protocol", "protocol", pText, "");
  }

  if (pkg.evidenceBundle && Array.isArray(pkg.evidenceBundle.claims)) {
    pkg.evidenceBundle.claims.slice(0, 20).forEach((c) => {
      if (!c || !c.text) return;
      const firstSrc = Array.isArray(c.sources) && c.sources[0];
      if (firstSrc && firstSrc.source === "kb") return;
      const ref = (firstSrc && firstSrc.ref) || "";
      addPassage(ref, "guideline", c.text, "");
    });
  }

  // Same numbering as the phone's list; only the shown name changes (nameSources).
  return list
    .sort((a, b) => a.id - b.id)
    .map((s) => ({ id: s.id, title: realTitle(s), passages: s.passages }));
}

function realTitle(s) {
  const names = [];
  s.passages.forEach((p) => String(p.name || "").split("; ").forEach((n) => { if (n && names.indexOf(n) < 0) names.push(n); }));
  return names.slice(0, 4).join("; ") || s.title;
}

/* The names behind the phone's numbered list, same order: shown when the citation check fails. */
export function sourceNamesFor(pkg) {
  const n = pkg && Array.isArray(pkg.sources) ? pkg.sources.length : 0;
  if (!n) return [];
  const all = collectSources(pkg), any = (all.find((s) => s.passages.some((p) => p.name)) || {}).title || "";
  return all.slice(0, n).map((s) => (/^stewardmd (?:knowledge base|management protocol|drug index)$|^standard internal/i.test(s.title) && any) || s.title);
}

export function stripFollowups(md) {
  return String(md == null ? "" : md)
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/\s+$/, "");
}

export function extractFollowups(md) {
  const s = String(md == null ? "" : md);
  let lastMatch = null;
  let m;
  FOLLOWUP_LINE_RE.lastIndex = 0;
  while ((m = FOLLOWUP_LINE_RE.exec(s)) !== null) {
    if (m[1] && m[1].trim()) lastMatch = m[1];
  }
  if (!lastMatch) return [];
  const raw = lastMatch.split(/\r?\n/)[0].split("|");
  const seen = new Set();
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
      .trim()
      .replace(/^(?:\d+[.)]\s*|[-*•]\s*)/, "")
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!item || item.length < 4 || item.length > 140) continue;
    if (/^(?:none|n\/a|not applicable)$/i.test(item)) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 3) break;
  }
  return out;
}

export function splitAnswerSentences(md) {
  const cleaned = String(md == null ? "" : md)
    .replace(/\r/g, "")
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/@@REFINE:[\s\S]*$/i, "")
    .replace(/@@\s*MORE\s*@@/gi, "\n");
  const lines = cleaned.split("\n");
  const out = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^#{1,6}\s+/.test(trimmed)) continue;           // markdown heading
    if (/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(trimmed)) continue; // framing assumption line
    if (/^```/.test(trimmed)) continue;                   // code fence
    if (/^\s*\|.*\|\s*$/.test(trimmed)) continue;         // markdown table row / separator
    if (/^[-*_]{3,}$/.test(trimmed)) continue;            // horizontal rule

    const mBullet = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line);
    const body = (mBullet ? line.slice(mBullet[1].length) : line).replace(/^#+\s*/, "").trim();
    if (!body) continue;

    // Sentence boundaries (matches kb/ai/maik-grounding.js splitClaims, no lookbehind)
    const parts = [];
    let start = 0;
    for (let i = 1; i < body.length - 1; i++) {
      const decimalGap = body[i] === "." && /\d/.test(body[i - 1]) && body[i + 1] === " " && /\d/.test(body[i + 2] || "");
      if (/[.!?]/.test(body[i]) && /\s/.test(body[i + 1]) && i + 2 < body.length && /[A-Z0-9"(]/.test(body[i + 2]) && !decimalGap &&
          !/\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i.test(body.slice(Math.max(0, i - 8), i))) {
        parts.push(body.slice(start, i + 1));
        start = i + 1;
      }
    }
    parts.push(body.slice(start));

    for (let p = 0; p < parts.length; p++) {
      const s = parts[p].trim();
      if (!s) continue;
      const noCites = s.replace(CITE_RE, " ").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
      const plain = noCites
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\*\*|__|`/g, "")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/(^|\s)_([^_]+)_(\s|[.,;:!?]|$)/g, "$1$2$3")
        .trim();
      if (!plain || !/[a-z0-9]{2,}/i.test(plain)) continue;
      out.push(plain);
    }
  }
  return out;
}

function rawLexTokens(text) {
  const m = String(text || "").toLowerCase().match(/[a-z0-9]{4,}/g) || [];
  const set = new Set();
  for (let i = 0; i < m.length; i++) {
    if (!LEX_STOP.has(m[i])) set.add(m[i]);
  }
  return set;
}

function addDrugForms(set, canon) {
  if (!canon) return;
  set.add(canon);
  if (canon.indexOf(" + ") >= 0) {
    canon.split(" + ").forEach((p) => { if (p) set.add(p); });
  }
  if (canon.indexOf("-") >= 0) {
    canon.split("-").forEach((p) => { if (p.length >= 4) set.add(p); });
  }
}

function fcFamMatch(a, b) {
  if (a === b) return true;
  return (a === "mass/kg/dose" && b === "mass/kg") || (a === "mass/kg" && b === "mass/kg/dose");
}

function fcItemMatchesList(item, passItems) {
  if (!item || !passItems || !passItems.length) return false;
  for (let i = 0; i < passItems.length; i++) {
    const p = passItems[i];
    if (item.kind === "single") {
      if (p.kind === "single" && fcFamMatch(item.fam, p.fam) && item.v === p.v) return true;
      if (p.kind === "range" && fcFamMatch(item.fam, p.fam) && item.v >= p.lo && item.v <= p.hi) return true;
      if (item.daily && p.daily && fcFamMatch(item.daily.fam, p.daily.fam) && item.daily.v === p.daily.v) return true;
      if (item.daily && p.kind === "single" && fcFamMatch(item.daily.fam, p.fam) && item.daily.v === p.v) return true;
    } else if (item.kind === "range") {
      if (p.kind === "range" && fcFamMatch(item.fam, p.fam) && item.lo >= p.lo && item.hi <= p.hi) return true;
      if (item.daily && p.daily && fcFamMatch(item.daily.fam, p.daily.fam) && item.daily.lo >= p.daily.lo && item.daily.hi <= p.daily.hi) return true;
    } else if (item.kind === "combo") {
      if (p.kind === "combo" && fcFamMatch(item.fam, p.fam) && item.c1 === p.c1 && item.c2 === p.c2) return true;
    }
  }
  return false;
}

function extractCiteIds(raw) {
  const seen = new Set();
  const out = [];
  const s = String(raw || "");
  CITE_RE.lastIndex = 0;
  let m;
  while ((m = CITE_RE.exec(s)) !== null) {
    const nums = m[0].match(/\d+/g) || [];
    for (let i = 0; i < nums.length; i++) {
      const n = parseInt(nums[i], 10);
      if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out;
}

export function splitAnswerSentencesWithCites(md) {
  const cleaned = String(md == null ? "" : md)
    .replace(/\r/g, "")
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/@@REFINE:[\s\S]*$/i, "")
    .replace(/@@\s*MORE\s*@@/gi, "\n");
  const lines = cleaned.split("\n");
  const out = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^#{1,6}\s+/.test(trimmed)) continue;
    if (/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(trimmed)) continue;
    if (/^```/.test(trimmed)) continue;
    if (/^\s*\|.*\|\s*$/.test(trimmed)) continue;
    if (/^[-*_]{3,}$/.test(trimmed)) continue;

    const mBullet = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line);
    const body = (mBullet ? line.slice(mBullet[1].length) : line).replace(/^#+\s*/, "").trim();
    if (!body) continue;

    const parts = [];
    let start = 0;
    for (let i = 1; i < body.length - 1; i++) {
      const decimalGap = body[i] === "." && /\d/.test(body[i - 1]) && body[i + 1] === " " && /\d/.test(body[i + 2] || "");
      if (!/[.!?]/.test(body[i]) || decimalGap) continue;
      if (/\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i.test(body.slice(Math.max(0, i - 8), i))) continue;
      // Keep trailing [n] markers with the preceding sentence (e.g. "... text. [1] Next.").
      let j = i + 1;
      while (j < body.length) {
        const m = /^(\s*\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\])+/.exec(body.slice(j));
        if (m) j += m[0].length;
        else break;
      }
      if (j >= body.length || !/\s/.test(body[j])) continue;
      let k = j;
      while (k < body.length && /\s/.test(body[k])) k++;
      if (k < body.length && /[A-Z0-9"(]/.test(body[k])) {
        parts.push(body.slice(start, j));
        start = k;
        i = k - 1;
      }
    }
    parts.push(body.slice(start));

    for (let p = 0; p < parts.length; p++) {
      const s = parts[p].trim();
      if (!s) continue;
      const cites = extractCiteIds(s);
      const noCites = s.replace(CITE_RE, " ").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
      const plain = noCites
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\*\*|__|`/g, "")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/(^|\s)_([^_]+)_(\s|[.,;:!?]|$)/g, "$1$2$3")
        .trim();
      if (!plain || !/[a-z0-9]{2,}/i.test(plain)) continue;
      out.push({ text: plain, cites });
    }
  }
  return out;
}

export function compileFactEntry(text) {
  const fc = FreeCheck.extractFacts(text, PROOF_APP_INDEX.lex);
  const gf = MaiKGround.facts(text);
  const drugs = new Set();
  const byDrug = new Map();
  const unattached = [];
  for (let i = 0; i < fc.drugs.length; i++) {
    addDrugForms(drugs, fc.drugs[i].canon);
  }
  for (let i = 0; i < fc.items.length; i++) {
    const it = fc.items[i];
    if (it.drug) {
      if (!byDrug.has(it.drug)) byDrug.set(it.drug, []);
      byDrug.get(it.drug).push(it);
    } else {
      unattached.push(it);
    }
  }
  return {
    text,
    fc,
    drugs,
    byDrug,
    unattached,
    terms: gf.terms,
    freq: gf.freq,
    lex: rawLexTokens(text)
  };
}

function passItemsForDrug(passEntry, drugCanon) {
  const out = [];
  const direct = passEntry.byDrug.get(drugCanon);
  if (direct) out.push(...direct);
  if (drugCanon.indexOf(" + ") >= 0) {
    drugCanon.split(" + ").forEach((p) => {
      const sub = passEntry.byDrug.get(p);
      if (sub) out.push(...sub);
    });
  }
  if (passEntry.unattached.length) out.push(...passEntry.unattached);
  return out;
}

export function passageSupportsSentence(sentEntry, passEntry) {
  const matchedDrugs = [];
  sentEntry.drugs.forEach((d) => { if (passEntry.drugs.has(d)) matchedDrugs.push(d); });

  // If sentence explicitly names drugs, require at least one named drug in the passage,
  // and reject if any dose attached to a matched drug is missing or conflicts in this passage.
  if (sentEntry.drugs.size > 0) {
    if (matchedDrugs.length === 0) return false;
    const matchedSet = new Set(matchedDrugs);
    for (let i = 0; i < sentEntry.fc.items.length; i++) {
      const it = sentEntry.fc.items[i];
      if (!it.isDose || !it.drug) continue;
      // Check whether this item's owning drug (or a component of it) is one of the matched drugs
      let ownerMatched = matchedSet.has(it.drug);
      if (!ownerMatched && it.drug.indexOf(" + ") >= 0) {
        ownerMatched = it.drug.split(" + ").some((p) => matchedSet.has(p));
      }
      if (!ownerMatched) continue;
      const pool = passItemsForDrug(passEntry, it.drug);
      if (!fcItemMatchesList(it, pool)) return false;
    }
  }

  const sTerms = Object.keys(sentEntry.terms);
  const pTermSet = passEntry.terms;
  const matchedTerms = new Set();
  for (let i = 0; i < sTerms.length; i++) {
    if (pTermSet[sTerms[i]]) matchedTerms.add(sTerms[i]);
  }
  // LexicalRank raw 4+ char overlap (catches proper nouns / non-stemmed clinical words)
  let rawHits = 0;
  sentEntry.lex.forEach((tok) => {
    if (passEntry.lex.has(tok) && !matchedTerms.has(tok)) rawHits++;
  });

  let matchedNums = 0;
  for (let i = 0; i < sentEntry.fc.items.length; i++) {
    if (fcItemMatchesList(sentEntry.fc.items[i], passEntry.fc.items)) matchedNums++;
  }

  const sFreqs = new Set(sentEntry.freq);
  const pFreqs = new Set(passEntry.freq);
  let matchedFreqs = 0;
  sFreqs.forEach((k) => { if (pFreqs.has(k)) matchedFreqs++; });

  const totalConcepts = sTerms.length + sentEntry.drugs.size + sentEntry.fc.items.length + sFreqs.size;
  const hits = matchedTerms.size + rawHits + matchedDrugs.length + matchedNums + matchedFreqs;

  if (matchedDrugs.length >= 1 && (matchedNums >= 1 || matchedTerms.size >= 1 || rawHits >= 1)) {
    return true;
  }
  if (totalConcepts <= 0) return false;
  if (hits >= 2 && (hits / totalConcepts) >= 0.35) return true;
  if (totalConcepts <= 3 && hits >= 1 && (matchedNums >= 1 || matchedTerms.size + rawHits >= 2 || (totalConcepts <= 2 && matchedTerms.size + rawHits >= 1))) {
    return true;
  }
  return false;
}

export function buildSentenceProof(answerText, pkg) {
  const sources = collectSources(pkg);
  const rawSentences = splitAnswerSentences(answerText);
  const followups = extractFollowups(answerText);

  if (!rawSentences.length) {
    return { sentences: [], sources, followups };
  }

  const compiledSources = sources.map((s) => ({
    id: s.id,
    passages: s.passages.map((p) => compileFactEntry(p.text))
  }));

  const sentences = rawSentences.map((text) => {
    const sentEntry = compileFactEntry(text);
    const matchedIds = [];
    for (let si = 0; si < compiledSources.length; si++) {
      const src = compiledSources[si];
      let hit = false;
      for (let pi = 0; pi < src.passages.length; pi++) {
        if (passageSupportsSentence(sentEntry, src.passages[pi])) {
          hit = true;
          break;
        }
      }
      if (hit) matchedIds.push(src.id);
    }
    return {
      text,
      sources: matchedIds,
      supported: matchedIds.length > 0
    };
  });

  return { sentences, sources, followups };
}
