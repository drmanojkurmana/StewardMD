/**
 * Pure parsers for NPPA DPCO 2013 Schedule I ceiling price sources:
 *   1. NPPA IPDMS Compendium of Prices HTML / DataTables rows (nppaipdms.gov.in)
 *   2. NPPA Compendium / Ceiling Price List PDF text extracts (nppa.gov.in)
 */

import { buildNormParts } from "../../worker/src/public-drug-match.js";

const KNOWN_FORMS = [
  "effervescent/ dispersible/ enteric coated tablet",
  "effervescent/dispersible/enteric coated tablet",
  "crystal for topical solution",
  "solution (concentrate for dilution)",
  "powder for oral liquid",
  "powder for injection",
  "modified release capsule",
  "modified release tablet",
  "extended release tablet",
  "sustained release tablet",
  "controlled release tablet",
  "dispersible tablet",
  "chewable tablet",
  "sublingual tablet",
  "liquid medical oxygen",
  "prefilled syringe",
  "disposable pen",
  "oral suspension",
  "oral solution",
  "oral liquid",
  "topical forms",
  "nasal spray",
  "nasal drops",
  "eye drops",
  "ear drops",
  "dry syrup",
  "in cylinder",
  "tablet dt",
  "tablet er",
  "sr tablet",
  "er capsule",
  "suppository",
  "inhalation",
  "suspension",
  "injection",
  "infusion",
  "pastilles",
  "lozenges",
  "granules",
  "ointment",
  "solution",
  "capsule",
  "inhaler",
  "pessary",
  "tablet",
  "lotion",
  "powder",
  "sachet",
  "liquid",
  "device",
  "vaccine",
  "condom",
  "cream",
  "drops",
  "syrup",
  "paint",
  "scrub",
  "foam",
  "gel",
  "gum",
  "kit",
];

const MONTHS = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

export function decodeHtmlEntities(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}

export function stripHtml(s) {
  return decodeHtmlEntities(String(s || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function splitDosageAndStrength(raw) {
  const clean = String(raw || "").replace(/\s+/g, " ").trim();
  if (!clean) return { dosage_form: "", strength: "" };
  if (/^as\s+licensed\b/i.test(clean)) return { dosage_form: "", strength: "" };
  if (/^each\s+dose\s+of\b/i.test(clean)) return { dosage_form: "Vaccine", strength: clean };
  if (/^device\s+contains\b/i.test(clean)) {
    return { dosage_form: "Device", strength: clean.replace(/^device\s+contains\s*/i, "").trim() };
  }

  const noDash = clean.replace(/\s*--\s*$/, "").trim();
  const lc = noDash.toLowerCase();
  for (const form of KNOWN_FORMS) {
    if (lc === form) return { dosage_form: noDash, strength: "" };
    if (lc.startsWith(form + " ")) {
      const dosage_form = noDash.slice(0, form.length).trim();
      const strength = noDash.slice(form.length).trim();
      return { dosage_form, strength };
    }
  }
  return { dosage_form: noDash, strength: "" };
}

export function parsePriceAndUnit(raw) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return { ceiling_price: null, unit: "" };
  // e.g. "₹ 0.28(1 Tablet)" or "₹ 23.89(Each Pack (0.5ml))" or "₹ 2.48(10 ml Pack)( Pack)"
  const m = s.match(/(?:₹|rs\.?|inr)?\s*([0-9]+(?:\.[0-9]+)?)\s*\((.+)\)\s*$/i);
  if (m) {
    const price = parseFloat(m[1]);
    let unit = m[2].replace(/\)\(\s*pack\s*$/i, ")").trim();
    // Clean trailing "( Pack" artifact from IPDMS
    unit = unit.replace(/\(\s*pack$/i, "").trim();
    // Clean unmatched trailing ")" artifacts from IPDMS double-closing parens (e.g. "1 Capsule)")
    const opens = (unit.match(/\(/g) || []).length;
    let closes = (unit.match(/\)/g) || []).length;
    while (closes > opens && unit.endsWith(")")) {
      unit = unit.slice(0, -1).trim();
      closes--;
    }
    return { ceiling_price: Number.isFinite(price) ? price : null, unit };
  }
  const numOnly = s.match(/([0-9]+(?:\.[0-9]+)?)/);
  return { ceiling_price: numOnly ? parseFloat(numOnly[1]) : null, unit: "" };
}

export function parseNppaDate(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/.]([A-Za-z]{3})[-/.](\d{2,4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) {
      const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${yr}-${mon}-${m[1].padStart(2, "0")}`;
    }
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s;
}

function buildNppaRecord({
  generic_name,
  dosage_and_strength,
  dosage_form,
  strength,
  unit,
  ceiling_price,
  so_number,
  notification_date,
  nlem_version,
  source_url,
  fetched_at,
}) {
  if (!generic_name || ceiling_price == null || !Number.isFinite(ceiling_price)) return null;
  const split = (dosage_form !== undefined || strength !== undefined)
    ? { dosage_form: dosage_form || "", strength: strength || "" }
    : splitDosageAndStrength(dosage_and_strength);
  const norm = buildNormParts({
    generic: generic_name,
    strength: split.strength,
    form: split.dosage_form,
  });
  return {
    generic_name: generic_name.trim(),
    strength: split.strength,
    dosage_form: split.dosage_form,
    unit: (unit || "").trim(),
    ceiling_price,
    notification_date: parseNppaDate(notification_date),
    so_number: (so_number || "").trim(),
    nlem_version: (nlem_version || "").trim(),
    norm_generic: norm.normGeneric,
    norm_strength: norm.normStrength,
    norm_form: norm.normForm,
    norm_key: norm.normKey,
    source_url: source_url || "",
    fetched_at: fetched_at || "",
  };
}

/**
 * Parse DataTables row arrays from IPDMS 2026 Compendium of Prices:
 *   7 cols (allDrugs): [slNo, nlemVersion, formulation, dosageAndStrength, soNo, soDate, priceUnit]
 *   6 cols (special):  [slNo, formulation, dosageAndStrength, soNo, soDate, priceUnit]
 */
export function parseNppaIpdmsRows(rows, meta = {}) {
  const out = [];
  for (const row of rows || []) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const isSeven = row.length >= 7;
    const nlem_version = isSeven ? stripHtml(row[1]) : (meta.nlem_version || "special");
    const generic_name = stripHtml(isSeven ? row[2] : row[1]);
    const dosage_and_strength = stripHtml(isSeven ? row[3] : row[2]);
    const so_number = stripHtml(isSeven ? row[4] : row[3]);
    const notification_date = stripHtml(isSeven ? row[5] : row[4]);
    const priceRaw = stripHtml(isSeven ? row[6] : row[5]);
    if (!generic_name || /^formulation$/i.test(generic_name)) continue;
    const { ceiling_price, unit } = parsePriceAndUnit(priceRaw);
    const rec = buildNppaRecord({
      generic_name,
      dosage_and_strength,
      unit,
      ceiling_price,
      so_number,
      notification_date,
      nlem_version,
      source_url: meta.source_url || "",
      fetched_at: meta.fetched_at || "",
    });
    if (rec) out.push(rec);
  }
  return out;
}

/**
 * Parse an HTML snippet containing IPDMS ceiling price <table> rows.
 */
export function parseNppaIpdmsHtml(html, meta = {}) {
  const rows = [];
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trRe.exec(String(html || "")))) {
    const tdMatches = [...trMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
    if (tdMatches.length >= 6) {
      rows.push(tdMatches.map((m) => stripHtml(m[1])));
    }
  }
  return parseNppaIpdmsRows(rows, meta);
}

/**
 * Parse NPPA Compendium PDF extracted text (e.g., Compendium-Prices-2022pdf-...pdf).
 * Expected trailing pattern per priced line/block:
 *   <unit> <ceiling_price> <so_number> <DD.MM.YYYY>
 */
export function parseNppaCompendiumText(text, meta = {}) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [];
  let currentGeneric = "";
  let buffer = [];

  const ROW_END_RE = /^(.*?)\s+(\d+(?:\.\d+)?)\s+(\d+\([A-Z]\))\s+(\d{2}\.\d{2}\.\d{4})$/;
  const SEC_RE = /^(\d{1,2}\.\d{1,2}(?:\.\d{1,2}){0,2})\s+(.*)$/;

  function isHeaderLine(line) {
    return /^(?:Section of|NLEM|Medicines|Dosage form|\(Rs\.\)|S\.O\. No\.|\(1\)\s*\(2\)|DISCLAIMER|National Pharmaceuticals|Department of|Ministry of|Government of|91333\/2022)/i.test(line);
  }

  function flushBuffer(endMatch) {
    const joined = buffer.join(" ").replace(/\s+/g, " ").trim();
    buffer = [];

    // Extract unit from endMatch[1] (which may include single-line section/generic/dosage/unit)
    const full = (joined ? joined + " " + endMatch[1] : endMatch[1]).replace(/\s+/g, " ").trim();
    if (!full) return;
    const ceiling_price = parseFloat(endMatch[2]);
    const so_number = endMatch[3];
    const notification_date = endMatch[4];

    // Check if full starts with a section number (new generic)
    let work = full;
    const secM = work.match(SEC_RE);
    if (secM) {
      work = secM[2].trim();
      // Find first dosage form token to split medicine name from dosage form & strength
      const splitIdx = findFirstFormIndex(work);
      if (splitIdx > 0) {
        currentGeneric = work.slice(0, splitIdx).trim();
        work = work.slice(splitIdx).trim();
      }
    }

    if (!currentGeneric) return;
    // Split unit off the end of `work`
    const unitMatch = work.match(/^(.*?)\s+(1\s+(?:Tablet|Capsule|ml|gm(?:\s+or\s+1\s+ml)?|soft\s+gelatin\s+capsule|Suppository)|Each\s+(?:Pack(?:\s*\([^)]*\))?|Vial)|Cubic\s+Meter)$/i);
    const dosageAndStrength = unitMatch ? unitMatch[1].trim() : work;
    const unit = unitMatch ? unitMatch[2].trim() : "";

    const rec = buildNppaRecord({
      generic_name: currentGeneric,
      dosage_and_strength: dosageAndStrength,
      unit,
      ceiling_price,
      so_number,
      notification_date,
      nlem_version: meta.nlem_version || "2015",
      source_url: meta.source_url || "",
      fetched_at: meta.fetched_at || "",
    });
    if (rec) out.push(rec);
  }

  for (const line of lines) {
    if (isHeaderLine(line)) continue;
    const endM = line.match(ROW_END_RE);
    if (endM) {
      // If this line itself starts a new section (e.g. "1.1.6 Propofol ..."), discard any unpriced
      // buffer from a prior unpriced row (e.g. "1.1.5 Oxygen Inhalation (Medicinal gas)").
      if (SEC_RE.test(endM[1].trim())) buffer = [];
      flushBuffer(endM);
      continue;
    }
    const secM = line.match(SEC_RE);
    if (secM) {
      const rest = secM[2].trim();
      const idx = findFirstFormIndex(rest);
      if (idx > 0) {
        currentGeneric = rest.slice(0, idx).trim();
        buffer = [rest.slice(idx).trim()];
      } else {
        // Multi-line generic before form starts
        currentGeneric = rest;
        buffer = [];
      }
      continue;
    }
    // If a new unpriced dosage-form line arrives (e.g. "Tablet 15 mg" / "Oral liquid 2 mg/ml"),
    // replace any prior unpriced variant in buffer so it doesn't concatenate into the next priced line.
    if (findFirstFormIndex(line) === 0 && !/^(?:each\s+pack|1\s+)/i.test(line)) {
      buffer = [line];
      continue;
    }
    // Continuation of generic if buffer empty and no form yet
    if (!buffer.length && currentGeneric && findFirstFormIndex(line) !== 0 && !/^\d/.test(line)) {
      currentGeneric = (currentGeneric + " " + line).replace(/\s+/g, " ").trim();
    } else {
      buffer.push(line);
    }
  }
  return out;
}

function findFirstFormIndex(text) {
  const lc = String(text || "").toLowerCase();
  let best = -1;
  for (const form of KNOWN_FORMS) {
    const idx = lc.search(new RegExp(`(?:^|\\s)${form.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?:\\s|$)`, "i"));
    if (idx !== -1) {
      const actual = lc[idx] === " " ? idx + 1 : idx;
      if (best === -1 || actual < best) best = actual;
    }
  }
  return best;
}
