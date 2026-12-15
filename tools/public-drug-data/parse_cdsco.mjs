/**
 * Pure parsers for CDSCO Approved New Drugs, SND, and FDC lists (cdsco.gov.in).
 */

import { buildNormParts, normalizeDosageForm } from "../../worker/src/public-drug-match.js";

const MONTHS = {
  jan: "01", january: "01",
  feb: "02", february: "02",
  mar: "03", march: "03",
  apr: "04", april: "04",
  may: "05",
  jun: "06", june: "06",
  jul: "07", july: "07",
  aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", december: "12",
};

const APPROVAL_DOC_RE = /(?:list of (?:new )?drugs|approved for marketing|fixed dose combinations approved|new drugs approval list|subsequent new drug approval|manufacturing and marketing permission|additional approval status|details of 294 fdcs|list of fdcs)/i;
const SKIP_DOC_RE = /(?:procedure to be followed|draft|guidance|checklist|faq|notice|meeting of dtab|preliminary list of products permitted.*reference product)/i;

export function decodeHtml(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseCdscoListHtml(html, baseUrl = "https://cdsco.gov.in") {
  const out = [];
  const seen = new Set();
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = trRe.exec(String(html || "")))) {
    const rowHtml = m[1];
    const linkM = rowHtml.match(/href=["']([^"']*download_file_division\.jsp\?num_id=[^"']+)["']/i);
    if (!linkM) continue;
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) =>
      decodeHtml(x[1].replace(/<[^>]+>/g, " "))
    );
    const title = tds[1] || tds.find((t) => t.length > 10) || "";
    const releaseDate = tds[2] || "";
    if (!title || !APPROVAL_DOC_RE.test(title) || SKIP_DOC_RE.test(title)) continue;
    const href = linkM[1];
    const downloadUrl = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
    if (seen.has(downloadUrl)) continue;
    seen.add(downloadUrl);

    let approval_type = "new_drug";
    if (/fdc|fixed dose/i.test(title)) approval_type = "fdc";
    else if (/snd|subsequent/i.test(title)) approval_type = "snd";

    const yearMatch = title.match(/\b(19\d{2}|20\d{2})\b/g);
    const fallbackYear = yearMatch && yearMatch.length === 1 ? parseInt(yearMatch[0], 10) : null;
    out.push({ title, releaseDate, href, downloadUrl, approval_type, fallbackYear });
  }
  return out;
}

function decodeURIComponentIfValid(seg) {
  try { return decodeURIComponent(seg); } catch { return seg; }
}

export function extractIframePdfUrl(html, baseUrl = "https://cdsco.gov.in") {
  const m = String(html || "").match(/<iframe[^>]+src=['"]([^'"]+)['"]/i);
  if (!m) return null;
  const rawSrc = m[1].trim();
  const encodedPath = rawSrc
    .split("/")
    .map((seg) => encodeURIComponent(decodeURIComponentIfValid(seg)))
    .join("/");
  return rawSrc.startsWith("http") ? rawSrc : new URL(encodedPath, baseUrl).toString();
}

export function parseCdscoDate(raw, fallbackYear = null) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return { approval_date: "", approval_year: fallbackYear || null };

  // DD.MM.YYYY or DD-MM-YYYY or DD/MM/YYYY or "19-01 2024"
  let m = s.match(/(\d{1,2})[-./\s](\d{1,2})[-./\s](\d{4})/);
  if (m) {
    const d = m[1].padStart(2, "0"), mo = m[2].padStart(2, "0"), y = m[3];
    return { approval_date: `${y}-${mo}-${d}`, approval_year: parseInt(y, 10) };
  }
  // DD-MM-YY (e.g., "25-11-24")
  m = s.match(/(\d{1,2})[-./](\d{1,2})[-./](\d{2})\b/);
  if (m) {
    const yy = parseInt(m[3], 10);
    const y = yy >= 50 ? 1900 + yy : 2000 + yy;
    return { approval_date: `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, approval_year: y };
  }
  // Mon-YY or Month-YYYY (e.g., "Jan-61", "February-1991", "March-1991")
  m = s.match(/([A-Za-z]+)[-\s]+(\d{2,4})\b/);
  if (m && MONTHS[m[1].toLowerCase()]) {
    const mo = MONTHS[m[1].toLowerCase()];
    let y = parseInt(m[2], 10);
    if (m[2].length === 2) y = y >= 50 ? 1900 + y : 2000 + y;
    return { approval_date: `${y}-${mo}`, approval_year: y };
  }
  const yM = s.match(/\b(19\d{2}|20\d{2})\b/);
  if (yM) return { approval_date: yM[1], approval_year: parseInt(yM[1], 10) };
  return { approval_date: s, approval_year: fallbackYear || null };
}

const FORM_PHRASES = [
  "solution for injection in a prefilled pen",
  "solution for injection",
  "film coated bilayered tablets?",
  "film coated tablets?",
  "film-coated tablets?",
  "uncoated tablets?",
  "sustained release tablets?",
  "extended release tablets?",
  "modified release tablets?",
  "controlled release tablets?",
  "dispersible tablets?",
  "chewable tablets?",
  "sublingual spray",
  "sublingual tablets?",
  "tablets? for oral suspension",
  "injectable suspension",
  "powder for injection",
  "dry syrup",
  "oral solution",
  "oral suspension",
  "eye drops",
  "ear drops",
  "nasal spray",
  "nasal drops",
  "topical gel",
  "prefilled syringe",
  "bulk drug",
  "tablets?",
  "capsules?",
  "injections?",
  "infusions?",
  "creams?",
  "ointments?",
  "gels?",
  "lotions?",
  "syrups?",
  "suspensions?",
  "solutions?",
  "drops",
  "inhalers?",
  "powders?",
  "sprays?",
  "suppository",
  "sachets?",
];

const FORM_PHRASE_RE = new RegExp(`\\b(${FORM_PHRASES.join("|")})\\b`, "i");

function cleanFormLabel(rawForm) {
  let f = String(rawForm || "").toLowerCase().trim();
  if (!f) return "";
  if (f.includes("prefilled pen")) return "prefilled pen";
  if (f.includes("solution for injection")) return "injection";
  if (f.includes("injectable suspension")) return "suspension";
  if (f.includes("bilayered")) f = f.replace(/\bbilayered\s*/g, "").trim();
  if (f.includes("topical gel")) return "gel";
  return normalizeDosageForm(f);
}

/**
 * Extract [{ generic_name, strength, dosage_form }] from a CDSCO Drug/FDC description string.
 */
export function parseCdscoDrugText(rawText, explicitStrength = "") {
  let text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (explicitStrength && !/\d/.test(text)) {
    text = `${text} ${String(explicitStrength).replace(/\s+/g, " ").trim()}`.trim();
  }
  if (!text) return [];

  text = text.replace(/\((?:Additional\s+(?:Dosage\s+Form|Strength|Indication|Pack\s+Size)[^)]*)\)/gi, " ").replace(/\s+/g, " ").trim();
  text = text.replace(/[.,;]+$/, "").trim();

  if (/\bbulk(?:\s+drug)?\b/i.test(text) && /\s*(?:&|\band\b)\s*/i.test(text)) {
    const segs = text.split(/\s*(?:&|\band\b)\s*(?=[A-Z])/);
    const nonBulk = segs.filter((s) => !/\bbulk(?:\s+drug)?\s*$/i.test(s.trim()));
    if (nonBulk.length) text = nonBulk.join(" & ").trim();
  }

  let dosage_form = "";
  const fm = text.match(FORM_PHRASE_RE);
  if (fm) {
    dosage_form = cleanFormLabel(fm[1]);
  }

  const multiParenM = text.match(/\(([^)]*\d[^)]*&[^)]*\d[^)]*)\)/);
  if (multiParenM && text.includes("+")) {
    const baseGeneric = text
      .replace(multiParenM[0], " ")
      .replace(FORM_PHRASE_RE, " ")
      .replace(/\s+/g, " ")
      .trim();
    const sets = multiParenM[1].split(/\s*&\s*/).map((s) => s.trim()).filter(Boolean);
    return sets.map((st) => ({ generic_name: baseGeneric, strength: st, dosage_form }));
  }

  const unitPat = "(?:mg|mcg|\\u00b5g|ug|gm|g|ml|l|iu|units?|%)";
  const slashStrengthRe = new RegExp(`(\\d+(?:\\.\\d+)?(?:\\s*/\\s*\\d+(?:\\.\\d+)?)+)\\s*(${unitPat})\\b`, "i");
  const singleStrengthRe = new RegExp(`\\d+(?:\\.\\d+)?\\s*${unitPat}(?:\\s*/\\s*\\d*(?:\\.\\d+)?\\s*${unitPat})?(?:\\s*w\\/[wv])?`, "gi");

  const slashM = !text.includes("+") && text.match(slashStrengthRe);
  if (slashM && !/\d+\s*(?:mg|mcg|g|ml|iu|%)\s*\//i.test(slashM[0])) {
    const nums = slashM[1].split("/").map((n) => n.trim()).filter(Boolean);
    const unit = slashM[2];
    const generic = text
      .replace(slashM[0], " ")
      .replace(FORM_PHRASE_RE, " ")
      .replace(/\b(?:bulk\s+drug|and)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return nums.map((n) => ({ generic_name: generic, strength: `${n}${unit}`, dosage_form }));
  }

  if (!text.includes("+")) {
    const allStrengths = [...text.matchAll(singleStrengthRe)].map((m) => m[0].replace(/\s+/g, " ").trim());
    let generic = text;
    for (const st of allStrengths) generic = generic.replace(st, " ");
    generic = generic
      .replace(FORM_PHRASE_RE, " ")
      .replace(/^(?:tablets?|capsules?)\s+of\s+/i, " ")
      .replace(/\s*\(\s*\)\s*/g, " ")
      .replace(/[,&]+/g, " ")
      .replace(/\b(?:and|bulk\s+drug)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (allStrengths.length > 1 && generic) {
      return allStrengths.map((st) => ({ generic_name: generic, strength: st, dosage_form }));
    }
    return [{ generic_name: generic || text, strength: allStrengths[0] || "", dosage_form }];
  }

  const parts = text.split(/\s*\+\s*/);
  const gParts = [];
  const sParts = [];
  for (let i = 0; i < parts.length; i++) {
    let p = parts[i].replace(FORM_PHRASE_RE, " ").trim();
    const eqM = p.match(/\beq\.?\s+to\s+([a-z0-9\s-]+?)(?=\s+\d|$)/i);
    if (eqM) {
      const restAfter = p.slice(p.indexOf(eqM[0]) + eqM[0].length);
      p = (eqM[1] + " " + restAfter).trim();
    }
    const stM = p.match(singleStrengthRe);
    if (stM) {
      sParts.push(stM[0].trim());
      gParts.push(p.replace(stM[0], " ").replace(/\s+/g, " ").trim());
    } else {
      gParts.push(p.replace(/^(?:tablets?|capsules?)\s+of\s+/i, "").replace(/\s+/g, " ").trim());
    }
  }
  const generic_name = gParts.filter(Boolean).join(" + ");
  const strength = sParts.length === gParts.length ? sParts.join(" + ") : "";
  return [{ generic_name: generic_name || text, strength, dosage_form }];
}

function findLowestOccupancySplit(lines, lo, hi, fallback) {
  const a = Math.max(0, Math.floor(lo));
  const b = Math.max(a + 1, Math.floor(hi));
  const counts = new Array(b - a + 1).fill(0);
  for (const line of lines) {
    for (let x = a; x <= b; x++) {
      if (x < line.length && line[x] !== " ") counts[x - a]++;
    }
  }
  let minVal = Infinity;
  const mins = [];
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] < minVal) { minVal = counts[i]; mins.length = 0; mins.push(a + i); }
    else if (counts[i] === minVal) mins.push(a + i);
  }
  if (!mins.length) return fallback;
  return mins[Math.floor(mins.length / 2)];
}

/**
 * Parse CDSCO PDF pages extracted in layout mode (`pypdf` `extraction_mode="layout"`).
 */
export function parseCdscoLayoutPages(pages, meta = {}) {
  const records = [];
  let cols = null;
  let current = null;
  let pending = { drug: [], strength: [], ind: [], date: [] };
  let rowClosed = false;
  let blankSinceClose = 0;
  let drugGapSinceClose = false;

  const DATE_HINT_RE = /\d{1,2}[-./\s]\d{1,2}[-./\s]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-\s]+\d{2,4}/i;

  function detectHeader(line) {
    if (!/(?:name\s+of|drug\s+name|\bfdc\b|product\s+name)/i.test(line)) return null;
    if (!/(?:indication|pharmacological|composition|strength|issue|approval|date)/i.test(line)) return null;
    const serialM = line.match(/\b(?:s\.?\s*no\.?|sr\.?\s*no\.?|sl\.?\s*no\.?)/i);
    const drugM = line.match(/(?:name\s+of\s+(?:new\s+drug|drug|fdc)|drug\s+name|\bfdc\b|product\s+name)/i);
    const strM = line.match(/\bstrength\b/i);
    const indM = line.match(/(?:indication|pharmacological\s+action)/i);
    const dateM = line.match(/(?:date\s+of|approval\s+date|issue)/i);
    if (!drugM) return null;
    return {
      serialIdx: serialM ? serialM.index : 0,
      drugIdx: drugM.index,
      strIdx: strM ? strM.index : null,
      indIdx: indM ? indM.index : (dateM ? Math.max(drugM.index + 20, dateM.index - 25) : drugM.index + 35),
      dateIdx: dateM ? dateM.index : line.length + 10,
    };
  }

  function calibrateColumns(hdr, dataLines) {
    const serialEnd = Math.max(2, hdr.serialIdx + 4);
    const drugStart = findLowestOccupancySplit(dataLines, serialEnd, Math.max(serialEnd + 2, hdr.drugIdx - 1), Math.max(4, serialEnd + 3));
    let strengthStart = null;
    if (hdr.strIdx != null) {
      strengthStart = findLowestOccupancySplit(dataLines, Math.max(drugStart + 8, hdr.drugIdx + 4), hdr.strIdx + 2, hdr.strIdx - 3);
    }
    const leftOfInd = hdr.strIdx != null ? hdr.strIdx + 6 : Math.max(drugStart + 12, hdr.drugIdx);
    const indStart = findLowestOccupancySplit(dataLines, leftOfInd, Math.max(leftOfInd + 4, hdr.indIdx + 4), Math.max(drugStart + 15, hdr.indIdx - 12));
    const dateStart = findLowestOccupancySplit(dataLines, Math.max(indStart + 10, hdr.indIdx + 8), Math.max(indStart + 15, hdr.dateIdx + 4), Math.max(indStart + 20, hdr.dateIdx - 6));
    return { drugStart, strengthStart, indStart, dateStart };
  }

  function emitRow(row) {
    if (!row) return;
    const compRaw = row.drug.join(" ").replace(/\s+/g, " ").trim();
    const strengthRaw = row.strength.join(" ").replace(/\s+/g, " ").trim();
    const indication = row.ind.join(" ").replace(/\s+/g, " ").trim();
    const dateRaw = row.date.join(" ").replace(/\s+/g, " ").trim();
    if (!compRaw) return;

    const { approval_date, approval_year } = parseCdscoDate(dateRaw, meta.fallbackYear || null);
    const parsedVariants = parseCdscoDrugText(compRaw, strengthRaw);
    for (const v of parsedVariants) {
      if (!v.generic_name) continue;
      const norm = buildNormParts({
        generic: v.generic_name,
        strength: v.strength,
        form: v.dosage_form,
      });
      records.push({
        composition: strengthRaw ? `${compRaw} (${strengthRaw})` : compRaw,
        generic_name: v.generic_name,
        strength: v.strength,
        dosage_form: v.dosage_form,
        approval_type: meta.approval_type || "new_drug",
        approved: 1,
        approval_date,
        approval_year,
        indication,
        norm_generic: norm.normGeneric,
        norm_strength: norm.normStrength,
        norm_form: norm.normForm,
        norm_key: norm.normKey,
        source_url: meta.source_url || "",
        source_title: meta.source_title || "",
        fetched_at: meta.fetched_at || "",
      });
    }
  }

  for (const pageText of pages || []) {
    const lines = String(pageText || "").split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!line.trim()) {
        if (current && rowClosed) blankSinceClose++;
        continue;
      }

      const hdr = detectHeader(line);
      if (hdr) {
        if (current) { emitRow(current); current = null; }
        rowClosed = false;
        blankSinceClose = 0;
        drugGapSinceClose = false;
        const sampleLines = lines.slice(li + 1, li + 60).filter((l) => l.trim() && !/^\s*(?:issue|approval|date\s+of|no\.?)\s*$/i.test(l));
        cols = calibrateColumns(hdr, sampleLines);
        continue;
      }
      if (!cols) continue;
      if (/^\s*(?:issue|approval|date\s+of|no\.?|sl\.?\s*no\.?)\s*$/i.test(line)) continue;
      if (/^\s*(?:date\s+of)\s*$/i.test(line.trim())) continue;

      const c0 = line.slice(0, cols.drugStart).trim();
      const cDrug = (cols.strengthStart != null
        ? line.slice(cols.drugStart, cols.strengthStart)
        : line.slice(cols.drugStart, cols.indStart)).trim();
      const cStrength = cols.strengthStart != null ? line.slice(cols.strengthStart, cols.indStart).trim() : "";
      const cInd = line.slice(cols.indStart, cols.dateStart).trim();
      const cDate = line.slice(cols.dateStart).trim();

      if (/^\d+\.?$/.test(c0)) {
        if (current) emitRow(current);
        current = {
          serial: parseInt(c0, 10),
          drug: [...pending.drug],
          strength: [...pending.strength],
          ind: [...pending.ind],
          date: [...pending.date],
        };
        pending = { drug: [], strength: [], ind: [], date: [] };
        rowClosed = current.date.some((d) => DATE_HINT_RE.test(d));
        blankSinceClose = 0;
        drugGapSinceClose = false;
      } else if (current && rowClosed) {
        const startsNextRow = cols.strengthStart != null
          ? (blankSinceClose >= 1 && Boolean(cDrug))
          : Boolean((blankSinceClose >= 1 || drugGapSinceClose) && (cDrug || (cInd && blankSinceClose >= 2)));
        if (startsNextRow) {
          emitRow(current);
          current = null;
          rowClosed = false;
          blankSinceClose = 0;
          drugGapSinceClose = false;
        }
      }

      const target = current || pending;
      if (cDrug) target.drug.push(cDrug);
      else if (current && rowClosed) drugGapSinceClose = true;
      if (cStrength) target.strength.push(cStrength);
      if (cInd) target.ind.push(cInd);
      if (cDate) {
        target.date.push(cDate);
        if (current && DATE_HINT_RE.test(cDate)) {
          rowClosed = true;
          blankSinceClose = 0;
          drugGapSinceClose = false;
        }
      }
    }
  }

  if (current) emitRow(current);
  return records;
}
