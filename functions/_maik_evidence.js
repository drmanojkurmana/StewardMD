import { ncbiFetch, parsePubmedXml, params as ncbiParams } from "./_pubmed.js";
import { splitAnswerSentencesWithCites, passageSupportsSentence, compileFactEntry } from "./_maik_proof.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const UA = "StewardMD/1.0 (+https://stewardmd.in)";
const DEFAULT_FILTER = "(Practice Guideline[ptyp] OR Guideline[ptyp] OR systematic review[ptyp] OR Review[ptyp])";
const CLOSING_LINE = "This is an evidence summary, not a substitute for clinical judgment.";
const MAX_PASSAGE = 480;
const MAX_PASSAGES_PER_SOURCE = 6;
const MAX_SOURCES_PER_SENTENCE = 3;
const TIMEOUT_MS = 12000;
// One limit for what the model reads and what a citation may quote; long enough to keep the conclusion.
export const ABSTRACT_MAX = 3000;
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref|inc|ltd)$/i;

// The timer stays armed across the body read: fetch() resolves on headers, and a stalled body would hang the review.
async function ncbiRead(url, accept, env, read) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await ncbiFetch(url, { headers: { "User-Agent": UA, "Accept": accept }, signal: ctrl.signal }, env);
    if (!r.ok) throw new Error("ncbi " + r.status);
    return await read(r);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchEvidencePapers(env, topic, opts) {
  opts = opts || {};
  const limit = Math.max(1, Math.min(25, opts.limit || 6));
  const filt = opts.ptypeFilter || DEFAULT_FILTER;
  const q = "(" + String(topic || "") + " AND " + filt + ' AND English[lang] AND ("2013"[dp] : "3000"[dp])) NOT ("Retracted Publication"[pt] OR "Published Erratum"[pt])';
  const cred = ncbiParams(env);
  const ej = await ncbiRead(
    EUTILS + "esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=" + limit + "&term=" + encodeURIComponent(q) + cred,
    "application/json", env, (r) => r.json()
  );
  if (ej && ej.esearchresult && ej.esearchresult.ERROR) throw new Error("esearch-error");
  const ids = ((ej && ej.esearchresult && ej.esearchresult.idlist) || []).slice(0, limit);
  if (!ids.length) return [];

  const recs = parsePubmedXml(await ncbiRead(
    EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + ids.join(",") + cred,
    "application/xml", env, (r) => r.text()
  ));
  const byId = new Map();
  for (let i = 0; i < recs.length; i++) {
    if (recs[i] && recs[i].pmid) byId.set(String(recs[i].pmid), recs[i]);
  }
  const results = [];
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i]);
    const r = byId.get(id);
    if (!r || !r.title) continue;
    const pts = r.pubTypes || [];
    results.push({
      title: String(r.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(),
      journal: r.journal || "",
      year: r.ts ? String(new Date(r.ts).getUTCFullYear()) : "",
      pubtype: pts.filter((p) => /guideline|systematic review|meta-analysis/i.test(p))[0] || pts[0] || "",
      url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/",
      pmid: id,
      abstract: r.abstract || ""
    });
  }
  if (!results.length) throw new Error("efetch-empty");
  return results;
}

function splitIntoSentences(text) {
  const out = [];
  let start = 0;
  for (let i = 1; i < text.length - 1; i++) {
    const ch = text[i];
    if (!/[.!?]/.test(ch)) continue;
    if (!/\s/.test(text[i + 1])) continue;
    if (ch === "." && /\d/.test(text[i - 1]) && /\d/.test(text[i + 2] || "")) continue;
    if (ABBR_END_RE.test(text.slice(Math.max(0, i - 8), i))) continue;
    const seg = text.slice(start, i + 1).trim();
    if (seg) out.push(seg);
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function cutLongSentence(s, maxLen) {
  const chunks = [];
  let rest = s;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(" ", maxLen);
    // Avoid breaking across a spaced decimal such as "2. 5".
    while (cut > 0 && /\d\.$/.test(rest.slice(Math.max(0, cut - 2), cut)) && /^\d/.test(rest.slice(cut + 1))) {
      cut = rest.lastIndexOf(" ", cut - 1);
    }
    if (cut <= 0) cut = maxLen;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function splitPassages(abstract) {
  const clean = String(abstract || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sents = splitIntoSentences(clean);
  const out = [];
  let buf = "";
  for (let i = 0; i < sents.length; i++) {
    const s = sents[i];
    if (!s) continue;
    if (s.length > MAX_PASSAGE) {
      if (buf) { out.push(buf); buf = ""; }
      const parts = cutLongSentence(s, MAX_PASSAGE);
      for (let j = 0; j < parts.length; j++) out.push(parts[j]);
      continue;
    }
    if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= MAX_PASSAGE) {
      buf += " " + s;
    } else {
      out.push(buf);
      buf = s;
    }
  }
  if (buf) out.push(buf);
  return out;
}

function scoreSupport(sentEntry, passEntry) {
  let score = 0;
  sentEntry.drugs.forEach((d) => { if (passEntry.drugs.has(d)) score += 3; });
  const sTerms = Object.keys(sentEntry.terms);
  const matchedTerms = new Set();
  for (let i = 0; i < sTerms.length; i++) {
    if (passEntry.terms[sTerms[i]]) { matchedTerms.add(sTerms[i]); score += 1; }
  }
  sentEntry.lex.forEach((tok) => {
    if (passEntry.lex.has(tok) && !matchedTerms.has(tok)) score += 1;
  });
  const pFreqs = new Set(passEntry.freq);
  for (let i = 0; i < sentEntry.freq.length; i++) {
    if (pFreqs.has(sentEntry.freq[i])) score += 1;
  }
  return score;
}

function bestMatchForSource(sentEntry, compiledSrc) {
  let bestScore = -1;
  let bestIdx = -1;
  for (let pi = 0; pi < compiledSrc.passages.length; pi++) {
    const entry = compiledSrc.passages[pi].entry;
    if (!passageSupportsSentence(sentEntry, entry)) continue;
    const sc = scoreSupport(sentEntry, entry);
    if (sc > bestScore) { bestScore = sc; bestIdx = pi; }
  }
  return bestIdx >= 0 ? { id: compiledSrc.id, score: bestScore, passIdx: bestIdx } : null;
}

export function evidenceProof(answerText, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const compiled = [];
  const byId = new Map();
  const usedById = new Map();

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s) continue;
    const id = Number(s.n) || (i + 1);
    const rawPassages = Array.isArray(s.passages) ? s.passages : [];
    const passages = [];
    for (let p = 0; p < rawPassages.length; p++) {
      const t = typeof rawPassages[p] === "string" ? rawPassages[p] : (rawPassages[p] && rawPassages[p].text);
      const clean = String(t || "").trim();
      if (clean) passages.push({ text: clean, entry: compileFactEntry(clean) });
    }
    const rec = {
      id,
      title: String(s.title || ""),
      url: s.url ? String(s.url) : "",
      pmid: s.pmid ? String(s.pmid) : "",
      site: s.site ? String(s.site) : "",
      year: s.year ? String(s.year) : "",
      passages
    };
    compiled.push(rec);
    byId.set(id, rec);
    usedById.set(id, new Set());
  }

  const rawSentences = splitAnswerSentencesWithCites(answerText);
  const sentences = [];
  for (let i = 0; i < rawSentences.length; i++) {
    const rs = rawSentences[i];
    if (rs.text === CLOSING_LINE) continue;
    const sentEntry = compileFactEntry(rs.text);

    // Check the model's own [n] markers first; keep only those backed by that paper's abstract.
    const survivingOwn = [];
    for (let ci = 0; ci < rs.cites.length; ci++) {
      const src = byId.get(rs.cites[ci]);
      if (!src) continue;
      const m = bestMatchForSource(sentEntry, src);
      if (m) survivingOwn.push(m);
    }

    let chosen = survivingOwn;
    if (!chosen.length) {
      chosen = [];
      for (let si = 0; si < compiled.length; si++) {
        const m = bestMatchForSource(sentEntry, compiled[si]);
        if (m) chosen.push(m);
      }
    }

    chosen.sort((a, b) => (b.score - a.score) || (a.id - b.id));
    chosen = chosen.slice(0, MAX_SOURCES_PER_SENTENCE);

    const ids = [];
    for (let k = 0; k < chosen.length; k++) {
      ids.push(chosen[k].id);
      usedById.get(chosen[k].id).add(chosen[k].passIdx);
    }
    sentences.push({ text: rs.text, sources: ids, supported: ids.length > 0 });
  }

  const proofSources = compiled.map((s) => {
    const used = usedById.get(s.id);
    const kept = [];
    for (let pi = 0; pi < s.passages.length && kept.length < MAX_PASSAGES_PER_SOURCE; pi++) {
      if (used.has(pi)) kept.push({ text: s.passages[pi].text });
    }
    return {
      id: s.id,
      title: s.title,
      url: s.url,
      pmid: s.pmid,
      site: s.site,
      year: s.year,
      passages: kept
    };
  });

  return { sentences, proofSources };
}
