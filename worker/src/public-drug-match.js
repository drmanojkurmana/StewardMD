/**
 * StewardMD Public Drug Data — deterministic composition normalization & exact matcher.
 * Shared across tools/public-drug-data/ (parsers & loaders), worker/src/index.js, and tests.
 * Zero external or Cloudflare-specific dependencies.
 *
 * Matching policy:
 *   Exact on normalised (generic + strength + dosage_form). Never guesses a match.
 */

const SPELLING_SYNONYMS = {
  "amoxicillin": "amoxycillin",
  "acyclovir": "aciclovir",
  "acetaminophen": "paracetamol",
  "acetylsalicylic acid": "aspirin",
  "adrenaline": "epinephrine",
  "all-trans retinoic acid": "tretinoin",
  "aluminium hydroxide": "aluminum hydroxide",
  "beclometasone": "beclomethasone",
  "cefalexin": "cephalexin",
  "cefazolin": "cephazolin",
  "chlorphenamine": "chlorpheniramine",
  "cholecalciferol": "colecalciferol",
  "ciclosporin": "cyclosporine",
  "clavulanate": "clavulanic acid",
  "clavulanate potassium": "clavulanic acid",
  "potassium clavulanate": "clavulanic acid",
  "furosemide": "frusemide",
  "formoteral": "formoterol",
  "glyceryl trinitrate": "nitroglycerin",
  "guaiphenesin": "guaifenesin",
  "levalbuterol": "levosalbutamol",
  "lignocaine": "lidocaine",
  "magnesium sulphate": "magnesium sulfate",
  "medroxyprogesteroneacetate": "medroxyprogesterone acetate",
  "metformin hydrochloride": "metformin",
  "noradrenaline": "norepinephrine",
  "oestradiol": "estradiol",
  "rifampin": "rifampicin",
  "salbutamol": "albuterol",
  "tazobactum": "tazobactam",
  "sulphamethoxazole": "sulfamethoxazole",
  "sulphasalazine": "sulfasalazine",
  "sulphadoxine": "sulfadoxine",
  "5-fluorouracil": "fluorouracil",
  "6-mercaptopurine": "mercaptopurine",
};

const UNIT_FACTORS = {
  mcg: { base: "mg", mul: 0.001 },
  ug: { base: "mg", mul: 0.001 },
  "\u00b5g": { base: "mg", mul: 0.001 },
  mg: { base: "mg", mul: 1 },
  gm: { base: "mg", mul: 1000 },
  g: { base: "mg", mul: 1000 },
  ml: { base: "ml", mul: 1 },
  l: { base: "ml", mul: 1000 },
  iu: { base: "iu", mul: 1 },
  unit: { base: "iu", mul: 1 },
  units: { base: "iu", mul: 1 },
  lf: { base: "lf", mul: 1 },
  meq: { base: "meq", mul: 1 },
  mmol: { base: "mmol", mul: 1 },
  "%": { base: "%", mul: 1 },
};

function fmtNum(n) {
  const rounded = Math.round(n * 1e6) / 1e6;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Normalize a single generic ingredient name (spelling canonicalized, markers stripped).
 */
export function normalizeIngredientName(raw) {
  let s = String(raw == null ? "" : raw).toLowerCase();
  // Remove NPPA component markers like (A), (B), (C), (D)
  s = s.replace(/\(\s*[a-d]\s*\)/gi, " ");
  // Remove pharmacopoeial suffixes IP / BP / USP
  s = s.replace(/\b(?:i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?)\b/gi, " ");
  // Normalize separators and whitespace
  s = s.replace(/[\u2013\u2014]/g, "-").replace(/[^a-z0-9.+%/-]+/g, " ");
  s = s.replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return SPELLING_SYNONYMS[s] || s;
}

/**
 * Split a composition / formulation string into normalized ingredient names, sorted.
 */
export function splitGenericParts(raw) {
  const s = String(raw == null ? "" : raw)
    .replace(/\(\s*[a-d]\s*\)/gi, " ")
    .replace(/\([^)]*\d+[^)]*\)/g, " "); // strip parenthetical strengths if present
  const parts = s.split(/\s*\+\s*/).map(normalizeIngredientName).filter(Boolean);
  return parts;
}

export function normalizeGeneric(raw) {
  const parts = splitGenericParts(raw);
  if (!parts.length) return "";
  return parts.slice().sort().join(" + ");
}

/**
 * Normalize a single strength token or ratio (e.g. "0.5 g" -> "500mg", "250 mg / 5 ml" -> "250mg/5ml").
 */
export function normalizeSingleStrength(raw) {
  let s = String(raw == null ? "" : raw).toLowerCase();
  s = s.replace(/\(\s*[a-d]\s*\)/gi, " ");
  s = s.replace(/\b(?:w\/v|w\/w|v\/v|elemental\s+iron|eq\.?\s+to[^+]*)\b/gi, " ");
  // Strip numeric thousands-grouping commas (e.g. "1,000mg", "15,000 IU")
  s = s.replace(/(\d),(?=\d{3}\b)/g, "$1");
  s = s.replace(/\s+/g, " ").trim();
  if (!s || s === "--") return "";

  // Canonicalize numeric+unit tokens anywhere in the strength string
  s = s.replace(/(\d+(?:\.\d+)?)\s*(mcg|ug|\u00b5g|mg|gm|g|ml|l|iu|units?|lf|meq|mmol|%)\b/gi, (_, num, unit) => {
    const val = parseFloat(num);
    const spec = UNIT_FACTORS[unit.toLowerCase()];
    if (!Number.isFinite(val) || !spec) return `${num}${unit.toLowerCase()}`;
    return `${fmtNum(val * spec.mul)}${spec.base}`;
  });
  // Handle % symbol where \b after % doesn't match
  s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, num) => `${fmtNum(parseFloat(num))}%`);

  // Normalize slash spacing ("250mg / 5ml" -> "250mg/5ml") and canonicalize "/1ml" -> "/ml"
  s = s.replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
  s = s.replace(/\/1(ml|mg|iu|meq|mmol)\b/g, "/$1");
  // Strip trailing/leading punctuation
  s = s.replace(/^[.,;:]+|[.,;:]+$/g, "").trim();
  return s;
}

/**
 * Normalize a strength string (handles single or "+" separated multi-ingredient strengths).
 */
export function normalizeStrength(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || s === "--") return "";
  const parts = s.split(/\s*\+\s*/).map(normalizeSingleStrength).filter(Boolean);
  if (!parts.length) return "";
  return parts.join(" + ");
}

const FORM_CANON = {
  "tab": "tablet",
  "tablet": "tablet",
  "tablets": "tablet",
  "film coated tablet": "tablet",
  "film-coated tablet": "tablet",
  "film coated tablets": "tablet",
  "uncoated tablet": "tablet",
  "uncoated tablets": "tablet",
  "sugar coated tablet": "tablet",
  "tablet dt": "dispersible tablet",
  "dt tablet": "dispersible tablet",
  "dispersible tablet": "dispersible tablet",
  "dispersible tablets": "dispersible tablet",
  "tablet er": "extended release tablet",
  "er tablet": "extended release tablet",
  "xr tablet": "extended release tablet",
  "tablet xr": "extended release tablet",
  "extended release tablet": "extended release tablet",
  "extended release tablets": "extended release tablet",
  "xl tablet": "extended release tablet",
  "tablet xl": "extended release tablet",
  "sr tablet": "sustained release tablet",
  "tablet sr": "sustained release tablet",
  "sustained release tablet": "sustained release tablet",
  "sustained release tablets": "sustained release tablet",
  "prolonged release tablet": "sustained release tablet",
  "pr tablet": "sustained release tablet",
  "tablet pr": "sustained release tablet",
  "cr tablet": "controlled release tablet",
  "tablet cr": "controlled release tablet",
  "controlled release tablet": "controlled release tablet",
  "dr tablet": "delayed release tablet",
  "tablet dr": "delayed release tablet",
  "delayed release tablet": "delayed release tablet",
  "delayed release tablets": "delayed release tablet",
  "mr tablet": "modified release tablet",
  "tablet mr": "modified release tablet",
  "modified release tablet": "modified release tablet",
  "modified release tablets": "modified release tablet",
  "chewable tablet": "chewable tablet",
  "chewable tablets": "chewable tablet",
  "sublingual tablet": "sublingual tablet",
  "sublingual tablets": "sublingual tablet",
  "effervescent tablet": "effervescent tablet",
  "ec tablet": "enteric coated tablet",
  "tablet ec": "enteric coated tablet",
  "enteric coated tablet": "enteric coated tablet",
  "enteric coated tablets": "enteric coated tablet",
  "effervescent/ dispersible/ enteric coated tablet": "effervescent/dispersible/enteric coated tablet",
  "effervescent/dispersible/enteric coated tablet": "effervescent/dispersible/enteric coated tablet",
  "cap": "capsule",
  "capsule": "capsule",
  "capsules": "capsule",
  "hard gelatin capsule": "capsule",
  "soft gelatin capsule": "capsule",
  "er capsule": "extended release capsule",
  "capsule er": "extended release capsule",
  "extended release capsule": "extended release capsule",
  "sr capsule": "sustained release capsule",
  "capsule sr": "sustained release capsule",
  "sustained release capsule": "sustained release capsule",
  "pr capsule": "sustained release capsule",
  "capsule pr": "sustained release capsule",
  "dr capsule": "delayed release capsule",
  "capsule dr": "delayed release capsule",
  "delayed release capsule": "delayed release capsule",
  "delayed release capsules": "delayed release capsule",
  "modified release capsule": "modified release capsule",
  "inj": "injection",
  "injection": "injection",
  "injections": "injection",
  "solution for injection": "injection",
  "powder for injection": "powder for injection",
  "dry powder for injection": "powder for injection",
  "lyophilized powder for injection": "powder for injection",
  "infusion": "infusion",
  "iv infusion": "infusion",
  "oral liquid": "oral liquid",
  "oral solution": "oral solution",
  "oral suspension": "oral suspension",
  "dry syrup": "dry syrup",
  "syrup": "syrup",
  "suspension": "suspension",
  "solution": "solution",
  "liquid": "liquid",
  "eye drop": "eye drops",
  "eye drops": "eye drops",
  "ear drop": "ear drops",
  "ear drops": "ear drops",
  "nasal drop": "nasal drops",
  "nasal drops": "nasal drops",
  "nasal spray": "nasal spray",
  "drop": "drops",
  "drops": "drops",
  "cream": "cream",
  "ointment": "ointment",
  "gel": "gel",
  "lotion": "lotion",
  "inhaler": "inhaler",
  "inhalation": "inhalation",
  "powder": "powder",
  "powder for oral liquid": "powder for oral liquid",
  "granules": "granules",
  "sachet": "sachet",
  "suppository": "suppository",
  "suppositories": "suppository",
  "pessary": "pessary",
  "pastilles": "pastilles",
  "lozenges": "lozenges",
  "paint": "paint",
  "gum": "gum",
  "foam": "foam",
  "scrub": "scrub",
  "spray": "spray",
  "prefilled syringe": "prefilled syringe",
  "disposable pen": "disposable pen",
  "vaccine": "vaccine",
  "condom": "condom",
  "device": "device",
  "kit": "kit",
  "topical forms": "topical forms",
};

/**
 * Normalize a dosage form string without collapsing clinically distinct forms.
 */
export function normalizeDosageForm(raw) {
  let s = String(raw == null ? "" : raw).toLowerCase();
  s = s.replace(/\s*--\s*$/g, "").replace(/[-_]+/g, " ").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return FORM_CANON[s] || s;
}

function expandSlashComboStrength(sRaw, expectedCount) {
  if (!sRaw || sRaw.includes("+") || expectedCount <= 1) return null;
  const segs = sRaw.split(/\s*\/\s*/).map((x) => x.trim()).filter(Boolean);
  if (segs.length !== expectedCount) return null;
  const tailM = segs[segs.length - 1].match(/^(\d+(?:\.\d+)?)\s*(mcg|ug|\u00b5g|mg|gm|g|iu|units?|meq|mmol|%)\s*$/i);
  if (!tailM) return null;
  const sharedUnit = tailM[2];
  const expanded = [];
  for (const seg of segs) {
    if (/^\d+(?:\.\d+)?$/.test(seg)) {
      expanded.push(`${seg} ${sharedUnit}`);
    } else if (/^\d+(?:\.\d+)?\s*(?:mcg|ug|\u00b5g|mg|gm|g|iu|units?|meq|mmol|%)\s*$/i.test(seg)) {
      expanded.push(seg);
    } else {
      return null;
    }
  }
  return expanded.map(normalizeSingleStrength).filter(Boolean);
}

/**
 * Build canonical matching key: `norm_generic|norm_strength|norm_form`.
 * When `genericParts` and `strengthParts` have matching counts in a multi-ingredient drug,
 * each ingredient is paired with its strength and sorted by ingredient name so
 * `A (500mg) + B (125mg)` and `B (125mg) + A (500mg)` produce the exact same key.
 */
export function buildNormParts({ generic, strength, form }) {
  const gParts = splitGenericParts(generic);
  const sRaw = String(strength == null ? "" : strength).trim();
  let sParts = (sRaw && sRaw !== "--")
    ? sRaw.split(/\s*\+\s*/).map(normalizeSingleStrength).filter(Boolean)
    : [];
  if (gParts.length > 1 && sParts.length === 1) {
    const expanded = expandSlashComboStrength(sRaw, gParts.length);
    if (expanded && expanded.length === gParts.length) sParts = expanded;
  }
  const normForm = normalizeDosageForm(form);

  let normGeneric = "";
  let normStrength = "";
  if (gParts.length > 0 && gParts.length === sParts.length) {
    const paired = gParts.map((g, idx) => ({ g, s: sParts[idx] }))
      .sort((a, b) => a.g.localeCompare(b.g) || a.s.localeCompare(b.s));
    normGeneric = paired.map((p) => p.g).join(" + ");
    normStrength = paired.map((p) => p.s).join(" + ");
  } else {
    normGeneric = gParts.slice().sort().join(" + ");
    normStrength = sParts.join(" + ");
  }

  const normKey = `${normGeneric}|${normStrength}|${normForm}`;
  return { normGeneric, normStrength, normForm, normKey };
}

/**
 * Parse a StewardMD `drugs.composition` string (plus optional `form`) into normalized parts.
 * Examples:
 *   "Amoxycillin (500mg) + Clavulanic Acid (125mg)", "tablet"
 *   "Ceftriaxone (1000mg)", "injection"
 *   "Amoxycillin + Clavulanic Acid", "tablet"  -> normStrength is "" (unmatched for ceiling price)
 */
export function parseStewardComposition(composition, form = "") {
  const parts = String(composition == null ? "" : composition)
    .split(/\s*\+\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const gParts = [];
  const sParts = [];
  let allHaveStrength = parts.length > 0;

  for (const part of parts) {
    const m = part.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
    if (m) {
      const g = normalizeIngredientName(m[1]);
      const st = normalizeSingleStrength(m[2]);
      if (g) gParts.push(g);
      if (st && /\d/.test(st)) sParts.push(st);
      else allHaveStrength = false;
    } else {
      const g = normalizeIngredientName(part);
      if (g) gParts.push(g);
      allHaveStrength = false;
    }
  }

  const paired = (allHaveStrength && gParts.length === sParts.length)
    ? gParts.map((g, idx) => ({ g, s: sParts[idx] })).sort((a, b) => a.g.localeCompare(b.g) || a.s.localeCompare(b.s))
    : null;

  const normGeneric = paired ? paired.map((p) => p.g).join(" + ") : gParts.slice().sort().join(" + ");
  const normStrength = paired ? paired.map((p) => p.s).join(" + ") : "";
  const normForm = normalizeDosageForm(form);
  return {
    normGeneric,
    normStrength,
    normForm,
    normKey: `${normGeneric}|${normStrength}|${normForm}`,
  };
}

/**
 * Exact NPPA ceiling price match: requires exact match on non-empty generic, strength, AND form.
 * Never guesses on bare compositions or mismatched strengths/forms.
 */
export function matchNppaCeiling(query, candidates) {
  const q = query && query.normKey ? query : parseStewardComposition(query && query.composition, query && query.form);
  if (!q.normGeneric || !q.normStrength || !q.normForm) return null;
  for (const row of candidates || []) {
    if (!row || !row.norm_generic || !row.norm_strength || !row.norm_form) continue;
    if (row.norm_generic === q.normGeneric && row.norm_strength === q.normStrength && row.norm_form === q.normForm) {
      return row;
    }
  }
  return null;
}

/**
 * Exact NPPA ceiling match across several candidate forms (one query per form).
 * A composition request carries no form, so the worker derives every form the
 * composition's brands actually use and matches per form. Returns the first
 * matching candidate per form, in query order, with duplicate forms collapsed.
 * Strength and generic must still match exactly; forms are never guessed.
 */
export function matchNppaCeilings(queries, candidates) {
  const out = [];
  const seenForms = new Set();
  for (const query of queries || []) {
    const q = query && query.normKey ? query : parseStewardComposition(query && query.composition, query && query.form);
    if (!q.normGeneric || !q.normStrength || !q.normForm) continue;
    if (seenForms.has(q.normForm)) continue;
    seenForms.add(q.normForm);
    const matched = matchNppaCeiling(q, candidates);
    if (matched) out.push(matched);
  }
  return out;
}

/**
 * Distinct normalized dosage forms from a composition's brand rows.
 * Uses the `form` column; when a row has no form, falls back to the pack text
 * with its leading count stripped (e.g. pack "10 Tablets" -> "tablet"). The
 * result only narrows which exact NPPA rows may match; it never invents one.
 * First-seen order is preserved and duplicates collapse after normalization
 * (e.g. "Tablet" and "Film Coated Tablet" both become "tablet").
 */
export function candidateFormsFromBrandRows(rows) {
  const out = [];
  const seen = new Set();
  for (const row of rows || []) {
    if (!row) continue;
    // brand `form` often leads with a pack quantity ("10 tablets", "60 ml Oral Suspension"): drop it first
    let normForm = normalizeDosageForm(String(row.form || "").replace(/^\s*\d+(?:\.\d+)?\s*(?:ml|mg|mcg|gm?|iu|l)?\b\s*/i, ""));
    if (!normForm && row.pack) {
      const packPhrase = String(row.pack).replace(/^\s*\d+(?:\.\d+)?\s*/, "").trim();
      if (packPhrase) normForm = normalizeDosageForm(packPhrase);
    }
    if (!normForm || seen.has(normForm)) continue;
    seen.add(normForm);
    out.push(normForm);
  }
  return out;
}

/**
 * Exact CDSCO approval match: requires exact match on non-empty generic, strength, AND form.
 * Never guesses on missing strength/form or mismatched strengths/salts/forms.
 */
export function matchCdscoApproval(query, candidates) {
  const q = query && query.normKey ? query : parseStewardComposition(query && query.composition, query && query.form);
  if (!q.normGeneric || !q.normStrength || !q.normForm) return null;
  for (const row of candidates || []) {
    if (!row || !row.norm_generic || !row.norm_strength || !row.norm_form) continue;
    if (row.norm_generic === q.normGeneric && row.norm_strength === q.normStrength && row.norm_form === q.normForm) {
      return row;
    }
  }
  return null;
}
