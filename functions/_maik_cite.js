/* functions/_maik_cite.js — sentence splitting and evidence-type labelling for MaiK citations.
 *
 * Pure ES module, zero I/O. Veto and polarity rules were replaced by the second-pass judge
 * in functions/_maik_judge.js.
 */
const CITE_RE = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
const FOLLOWUP_LINE_RE = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi;
const CLOSING_LINE_NORM = "this is an evidence summary, not a substitute for clinical judgment.";
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i;

const GUIDELINE_ACRONYMS = /\b(?:WHO|NICE|IDSA|ATS|KDIGO|KDOQI|ADA|AHA|ACC|ESC|GOLD|GINA|AASLD|NCS|ACR|EULAR|ICMR|AMRSN|CDC|ECIL|NCCN|USPSTF|RCOG|ACOG|AAP|BTS|SIGN|ISCCM|API|FOGSI|IAP|NTEP|RNTCP|NACO|MOHFW|NVBDCP|ERC|ILCOR|SCCM|ESICM|ESH|ISH|EASD|AACE|CHEST|ASH|ISTH|ASCO|ESMO|EASL|AGA|ACG|BHS|BHIVA|EACS|DHHS|IAS)\b/;
const GUIDELINE_PHRASE_RE = /\b(?:surviving sepsis|world health organization|practice guideline|clinical practice guideline|consensus guideline|guidelines?\s+for|pocket book of hospital care|baveno\s+(?:vi|vii|viii|\d)|sanford guide)\b/i;

const CLAIM_VERB_RE = /\b(?:is|are|was|were|should|must|can|may|give|start|stop|avoid|use|consider|exclude|reduce|check|monitor|treat|offer|repeat|order|withhold|hold)\b/i;

const TYPE_RANK = {
  "Guideline": 1,
  "Meta-analysis": 2,
  "Systematic review": 3,
  "Randomised trial": 4,
  "Observational study": 5,
  "Review": 6,
  "Case report": 7,
  "StewardMD Knowledge Base": 99
};

function stripInlineMarkdown(s) {
  return String(s || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(^|\s)_([^_]+)_(\s|[.,;:!?]|$)/g, "$1$2$3")
    .trim();
}

function extractCiteIds(raw) {
  const seen = new Set();
  const out = [];
  CITE_RE.lastIndex = 0;
  let m;
  while ((m = CITE_RE.exec(String(raw || ""))) !== null) {
    const nums = m[0].match(/\d+/g) || [];
    for (let i = 0; i < nums.length; i++) {
      const n = parseInt(nums[i], 10);
      if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out;
}

function isClosingLine(plain) {
  const norm = String(plain || "").toLowerCase().replace(/\s+/g, " ").trim();
  return norm === CLOSING_LINE_NORM || norm + "." === CLOSING_LINE_NORM;
}

function isHeadingOrLabelOnly(rawBody, plain) {
  if (!plain || !/:$/.test(plain)) return false;
  if (/\d/.test(plain)) return false;
  const trimmed = String(rawBody || "").trim();
  const isAllBold = /^(?:\*\*|__)[^*_]+(?:\*\*|__)$/.test(trimmed);
  if (isAllBold) return true;
  const words = plain.replace(/:$/, "").trim().split(/\s+/).filter(Boolean).length;
  if (words <= 6 && !CLAIM_VERB_RE.test(plain)) return true;
  if (!CLAIM_VERB_RE.test(plain)) return true;
  return false;
}

function splitTableCells(line) {
  return String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function isTableSeparator(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function formatTableRow(headers, cells) {
  const cites = [];
  const seen = new Set();
  const parts = [];
  for (let i = 0; i < cells.length; i++) {
    const ids = extractCiteIds(cells[i]);
    for (let j = 0; j < ids.length; j++) {
      if (!seen.has(ids[j])) { seen.add(ids[j]); cites.push(ids[j]); }
    }
    const cleanVal = stripInlineMarkdown(cells[i].replace(CITE_RE, " ").replace(/\s+/g, " ").trim());
    if (!cleanVal) continue;
    const h = headers && headers[i] ? stripInlineMarkdown(headers[i].replace(CITE_RE, " ").trim()) : "";
    parts.push(h ? (h + ": " + cleanVal) : cleanVal);
  }
  return { text: parts.join("; "), cites };
}

// A short list item with a figure but no verb ("Age >=80 years") is a fragment of the
// lead-in line above it, not a claim of its own: it is checked joined to that lead-in
// (checkText/checkCites) while `text` stays the fragment itself for on-page matching.
function isFragmentUnit(plain) {
  const words = String(plain || "").split(/\s+/).filter(Boolean);
  return words.length <= 6 && words.length >= 2 && /\d/.test(plain) && !CLAIM_VERB_RE.test(plain);
}

export function splitCited(md) {
  const cleaned = String(md == null ? "" : md)
    .replace(/\r/g, "")
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/@@REFINE:[\s\S]*$/i, "")
    .replace(/@@\s*MORE\s*@@/gi, "\n");
  const lines = cleaned.split("\n");
  const out = [];
  let inFence = false;
  let tableHeaders = null;
  let pendingLead = null; // dropped lead-in line ("... criteria:") awaiting its fragments

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) { inFence = !inFence; tableHeaders = null; continue; }
    if (inFence) continue;
    if (!trimmed) { tableHeaders = null; pendingLead = null; continue; }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = splitTableCells(line);
      if (isTableSeparator(cells)) continue;
      if (!tableHeaders) {
        const nextLine = (li + 1 < lines.length) ? lines[li + 1] : "";
        if (/^\s*\|.*\|\s*$/.test(nextLine) && isTableSeparator(splitTableCells(nextLine))) {
          tableHeaders = cells;
          continue;
        }
      }
      const row = formatTableRow(tableHeaders, cells);
      if (row.text && /[a-z0-9]{2,}/i.test(row.text) && !isClosingLine(row.text)) {
        out.push({ text: row.text, cites: row.cites, kind: "row" });
      }
      continue;
    }
    tableHeaders = null;
    if (/^#{1,6}\s+/.test(trimmed) || /^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) continue;

    const mBullet = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line);
    const body = (mBullet ? line.slice(mBullet[1].length) : line).replace(/^#+\s*/, "").trim();
    if (!body) continue;

    const fullPlain = stripInlineMarkdown(body.replace(CITE_RE, " ").replace(/\s+/g, " ").trim());
    if (isHeadingOrLabelOnly(body, fullPlain)) {
      // A dropped lead-in that carries a figure heads the short list under it: remember it
      // so the fragments below are checked joined to it instead of alone.
      if (/:$/.test(fullPlain) && /\d/.test(fullPlain)) {
        pendingLead = { text: fullPlain.replace(/:$/, "").trim(), cites: extractCiteIds(body) };
      }
      continue;
    }

    const parts = [];
    let start = 0;
    for (let i = 1; i < body.length - 1; i++) {
      const decimalGap = body[i] === "." && /\d/.test(body[i - 1]) && body[i + 1] === " " && /\d/.test(body[i + 2] || "");
      if (!/[.!?]/.test(body[i]) || decimalGap) continue;
      if (ABBR_END_RE.test(body.slice(Math.max(0, i - 8), i))) continue;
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
      const plain = stripInlineMarkdown(noCites);
      if (!plain || !/[a-z0-9]{2,}/i.test(plain) || isClosingLine(plain) || isHeadingOrLabelOnly(s, plain)) continue;
      const unit = { text: plain, cites, kind: "sentence" };
      if (isFragmentUnit(plain)) {
        const rawPrev = out.length && out[out.length - 1].kind === "sentence" ? out[out.length - 1] : null;
        // Join only to a lead-in unit (ends ":") or to a fragment already joined to one;
        // a fragment after an ordinary sentence stays its own unit.
        const prev = rawPrev && (rawPrev.checkText || /:$/.test(rawPrev.text)) ? rawPrev : null;
        const leadText = prev ? (prev.checkText || prev.text) : (pendingLead && pendingLead.text);
        if (leadText) {
          unit.checkText = leadText + " " + plain;
          const leadCites = prev ? (prev.checkCites || prev.cites) : pendingLead.cites;
          unit.checkCites = [...new Set([].concat(leadCites || [], cites))];
        }
      } else {
        pendingLead = null;
      }
      out.push(unit);
    }
  }
  return out;
}

export function evidenceStrength(source) {
  if (!source || typeof source !== "object") return null;
  const title = String(source.title || "");
  if (/\bstewardmd\b/i.test(title)) return { level: null, label: "StewardMD Knowledge Base" };
  const ptList = []
    .concat(Array.isArray(source.pubTypes) ? source.pubTypes : (source.pubTypes ? [source.pubTypes] : []))
    .concat(Array.isArray(source.pubtype) ? source.pubtype : (source.pubtype ? [source.pubtype] : []));
  const ptJoined = ptList.map((x) => String(x || "").trim()).filter(Boolean).join(" | ");
  if (ptJoined) {
    if (/\b(?:practice guideline|guideline)\b/i.test(ptJoined)) return { level: 1, label: "Guideline" };
    if (/\bmeta-analysis\b/i.test(ptJoined)) return { level: 1, label: "Meta-analysis" };
    if (/\bsystematic review\b/i.test(ptJoined)) return { level: 1, label: "Systematic review" };
    if (/\b(?:randomi[sz]ed controlled trial|controlled clinical trial|pragmatic clinical trial|equivalence trial|clinical trial)\b/i.test(ptJoined)) return { level: 2, label: "Randomised trial" };
    if (/\b(?:observational study|cohort stud(?:y|ies)|case-control stud(?:y|ies)|cross-sectional stud(?:y|ies)|multicenter study|comparative study)\b/i.test(ptJoined)) return { level: 3, label: "Observational study" };
    if (/\bcase reports?\b/i.test(ptJoined)) return { level: 5, label: "Case report" };
  }
  if (GUIDELINE_ACRONYMS.test(title) || GUIDELINE_PHRASE_RE.test(title)) return { level: 1, label: "Guideline" };
  if (/\breview\b/i.test(ptJoined)) return { level: 4, label: "Review" };
  return null;
}

export function answerStrength(result) {
  if (!result || !Array.isArray(result.sentences) || !Array.isArray(result.sources)) return null;
  const byId = new Map();
  for (let i = 0; i < result.sources.length; i++) {
    const s = result.sources[i];
    if (s) byId.set(s.id != null ? s.id : (s.n != null ? s.n : (i + 1)), s);
  }
  const supportingIds = new Set();
  for (let i = 0; i < result.sentences.length; i++) {
    const sent = result.sentences[i];
    if (sent && sent.supported && Array.isArray(sent.sources)) sent.sources.forEach((id) => supportingIds.add(id));
  }
  if (!supportingIds.size) return null;
  const counts = {};
  let bestLabel = null;
  let bestRank = Infinity;
  supportingIds.forEach((id) => {
    const st = evidenceStrength(byId.get(id));
    if (!st) return;
    counts[st.label] = (counts[st.label] || 0) + 1;
    const rank = TYPE_RANK[st.label] != null ? TYPE_RANK[st.label] : 50;
    if (rank < bestRank) { bestRank = rank; bestLabel = st.label; }
  });
  return bestLabel ? { label: bestLabel, counts } : null;
}
