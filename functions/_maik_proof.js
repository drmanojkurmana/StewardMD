/* functions/_maik_proof.js — free lexical sentence-level source attribution for MaiK.
 *
 * Reuses kb/ai/maik-grounding.js (facts, normalization, drug+dose pairing) and
 * lexicalRank-style token overlap — zero paid model calls, zero network calls.
 * Produces:
 *   sentences: [{ text, sources: [id], supported: bool }]
 *   sources:   [{ id, title, passages: [{ text, section, ref, page }] }]
 */
import MaiKGround from "../kb/ai/maik-grounding.js";

const MAIK_NAMED_SRC = /\b(idsa|ats|kdigo|ada|aha|acc|esc|surviving sepsis|gold|gina|who|baveno|aasld|ncs|acr|eular|icmr|amrsn|sanford|aao|heds|nice|uspstf|kdoqi|pocket book|ppp|cdc|ecil|niv|nccn)\b/i;
const CITE_RE = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
const FOLLOWUP_LINE_RE = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi;
const DOSE_FAM = { mass: 1, "mg/kg": 1, "mcg/kg": 1, iu: 1, units: 1, unit: 1, u: 1 };
const EXTRA_DRUG_RE = /\b(?:[a-z]{4,}(?:quine|mab|nib|parin|statin)|artemether|lumefantrine|artesunate|mefloquine|aspirin|warfarin|heparin|insulin|digoxin|lithium|phenytoin|carbamazepine|valproate|metformin|furosemide|spironolactone|mannitol|paracetamol|acetaminophen|ibuprofen|morphine|fentanyl|propofol|ketamine|epinephrine|adrenaline|noradrenaline|norepinephrine|dopamine|dobutamine|atropine|amiodarone|adenosine|naloxone|flumazenil|magnesium|potassium)\b/gi;
const CLAUSE_SEP_RE = /[,;]|\b(?:and|or|vs|versus|while|whereas)\b/i;
const PAIR_WINDOW = 90;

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

  function addPassage(ref, section, text, page) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length < 10) return;
    const title = sourceTitle(ref, section);
    const src = ensureSource(title);
    const key = clean.slice(0, 120).toLowerCase();
    if (src._seen.has(key)) return;
    src._seen.add(key);
    const p = { text: clean.slice(0, 600) };
    if (section) p.section = String(section).slice(0, 60);
    if (ref && !isDispositionRef(ref)) p.ref = String(ref).slice(0, 140);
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
      addPassage(ref, k.section || "", k.text, page);
    });
  });

  (pkg.retrieved || []).forEach((c) => {
    if (!c || !c.text) return;
    const ref = (c.source && c.source.ref) || "";
    const page = c.source && c.source.page;
    addPassage(ref, c.section || "", c.text, page);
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
      if (chunks.length) addPassage(reg.source || "StewardMD management protocol", "management", chunks.join(". "), "");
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

  return list
    .sort((a, b) => a.id - b.id)
    .map((s) => ({ id: s.id, title: s.title, passages: s.passages }));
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

function enrichFacts(text) {
  const f = MaiKGround.facts(text);
  const existing = new Set(f.drugs.map((d) => d.pos));
  let m;
  EXTRA_DRUG_RE.lastIndex = 0;
  while ((m = EXTRA_DRUG_RE.exec(f.t)) !== null) {
    if (!existing.has(m.index)) {
      f.drugs.push({ name: m[0], pos: m.index, end: m.index + m[0].length });
      existing.add(m.index);
    }
  }
  return f;
}

function nearestDrug(F, n) {
  let best = null, bd = Infinity;
  const text = F.t || "";
  for (let i = 0; i < F.drugs.length; i++) {
    const d = F.drugs[i], dEnd = d.end != null ? d.end : d.pos + d.name.length;
    let gap = d.pos <= n.pos ? n.pos - dEnd : d.pos - (n.pos + n.raw.length);
    if (gap < 0) gap = 0;
    const lo = Math.min(dEnd, n.pos + n.raw.length);
    const hi = Math.max(d.pos, n.pos);
    if (hi > lo && CLAUSE_SEP_RE.test(text.slice(lo, hi))) gap += 100;
    if (gap < bd) { bd = gap; best = d; }
  }
  return best;
}

function owns(P, d, n) {
  if (Math.abs(n.pos - d.pos) > PAIR_WINDOW) return false;
  const near = nearestDrug(P, n);
  return !!near && near.name === d.name;
}

function drugDoseCheck(sf, pf) {
  const sDrugs = new Set(sf.drugs.map((d) => d.name));
  const pDrugs = new Set(pf.drugs.map((d) => d.name));
  const matchedDrugs = [];
  sDrugs.forEach((d) => { if (pDrugs.has(d)) matchedDrugs.push(d); });

  let conflict = false;
  let hasUnmatchedDrugDose = false;
  if (sDrugs.size > 0) {
    for (let j = 0; j < sf.nums.length; j++) {
      const n = sf.nums[j];
      if (!DOSE_FAM[n.fam]) continue;
      const owner = nearestDrug(sf, n);
      if (!owner || !pDrugs.has(owner.name)) continue;
      // Check if passage has same drug with matching or conflicting dose
      let matchedPair = false;
      let conflictPair = false;
      for (let i = 0; i < pf.drugs.length; i++) {
        if (pf.drugs[i].name !== owner.name) continue;
        for (let k = 0; k < pf.nums.length; k++) {
          const pn = pf.nums[k];
          if (!owns(pf, pf.drugs[i], pn)) continue;
          if (pn.key === n.key) matchedPair = true;
          else if (pn.fam === n.fam) conflictPair = true;
        }
      }
      if (conflictPair && !matchedPair) conflict = true;
      else if (!matchedPair) hasUnmatchedDrugDose = true;
    }
  }
  return { sDrugs, pDrugs, matchedDrugs, conflict, hasUnmatchedDrugDose };
}

export function passageSupportsSentence(sentEntry, passEntry) {
  const sf = sentEntry.f;
  const pf = passEntry.f;
  const dd = drugDoseCheck(sf, pf);
  if (dd.conflict) return false;

  // If sentence explicitly names drugs, require at least one named drug in the passage,
  // and do not claim support if the sentence attaches a dose for a matched drug that isn't in the passage.
  if (dd.sDrugs.size > 0 && (dd.matchedDrugs.length === 0 || dd.hasUnmatchedDrugDose)) {
    return false;
  }

  const sTerms = Object.keys(sf.terms);
  const pTermSet = pf.terms;
  const matchedTerms = new Set();
  for (let i = 0; i < sTerms.length; i++) {
    if (pTermSet[sTerms[i]]) matchedTerms.add(sTerms[i]);
  }
  // LexicalRank raw 4+ char overlap (catches proper nouns / non-stemmed clinical words)
  let rawHits = 0;
  sentEntry.lex.forEach((tok) => {
    if (passEntry.lex.has(tok) && !matchedTerms.has(tok)) rawHits++;
  });

  const sNums = new Set(sf.nums.map((n) => n.key));
  const pNums = new Set(pf.nums.map((n) => n.key));
  let matchedNums = 0;
  sNums.forEach((k) => { if (pNums.has(k)) matchedNums++; });

  const sFreqs = new Set(sf.freq);
  const pFreqs = new Set(pf.freq);
  let matchedFreqs = 0;
  sFreqs.forEach((k) => { if (pFreqs.has(k)) matchedFreqs++; });

  const totalConcepts = sTerms.length + dd.sDrugs.size + sNums.size + sFreqs.size;
  const hits = matchedTerms.size + rawHits + dd.matchedDrugs.length + matchedNums + matchedFreqs;

  if (dd.matchedDrugs.length >= 1 && (matchedNums >= 1 || matchedTerms.size >= 1 || rawHits >= 1)) {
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
    passages: s.passages.map((p) => ({
      f: enrichFacts(p.text),
      lex: rawLexTokens(p.text)
    }))
  }));

  const sentences = rawSentences.map((text) => {
    const sentEntry = {
      text,
      f: enrichFacts(text),
      lex: rawLexTokens(text)
    };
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
