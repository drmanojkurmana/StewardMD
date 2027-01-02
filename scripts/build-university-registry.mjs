#!/usr/bin/env node
/**
 * Builds data/indian-medical-universities.json deterministically from:
 *   1. Existing registry defaults (including universities not in the PDF zip)
 *   2. Extracted structured guidelines in data/guidelines-extract/all-universities.json
 *
 * Strips raw evidence[] arrays (keeping evidenceCount) so the client runtime JSON stays lean,
 * separates regulatoryBaselines (nmc, icmr) from medical degree-awarding universities, and
 * enforces strict PhD-only vs MD/MS/DNB isolation so PhD rules never contaminate PG medical theses.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const EXTRACT_PATH = path.join(ROOT, "data/guidelines-extract/all-universities.json");
const OUT_PATH = path.join(ROOT, "data/indian-medical-universities.json");

/* Baseline defaults from existing registry (preserved verbatim for backward compatibility) */
const BASELINE_UNIVERSITIES = [
  { id: "nbems", shortName: "NBEMS New Delhi", name: "National Board of Examinations in Medical Sciences", cityState: "New Delhi", registrarAddress: "The Executive Director, National Board of Examinations in Medical Sciences (NBEMS), Medical Enclave, Ansari Nagar, New Delhi - 110029", defaultDegree: "Diplomate of National Board (DNB)", defaultCoverStyle: "nbems_dual", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 2.0, logoPath: "" },
  { id: "ruhs", shortName: "RUHS Jaipur", name: "Rajasthan University of Health Sciences", cityState: "Jaipur, Rajasthan", registrarAddress: "The Registrar, Rajasthan University of Health Sciences (RUHS), Kumbha Marg, Sector-18, Pratap Nagar, Jaipur - 302033", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "ntruhs", shortName: "Dr. NTRUHS Vijayawada", name: "Dr. N.T.R. University of Health Sciences", cityState: "Vijayawada, Andhra Pradesh", registrarAddress: "The Registrar, Dr. N.T.R. University of Health Sciences, Vijayawada - 520008, Andhra Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "knruhs", shortName: "KNRUHS Warangal", name: "Kaloji Narayana Rao University of Health Sciences", cityState: "Warangal, Telangana", registrarAddress: "The Registrar, Kaloji Narayana Rao University of Health Sciences, Nizampura, Warangal - 506007, Telangana", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "rguhs", shortName: "RGUHS Bengaluru", name: "Rajiv Gandhi University of Health Sciences", cityState: "Bengaluru, Karnataka", registrarAddress: "The Registrar, Rajiv Gandhi University of Health Sciences, 4th 'T' Block, Jayanagar, Bengaluru - 560041, Karnataka", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "muhs", shortName: "MUHS Nashik", name: "Maharashtra University of Health Sciences", cityState: "Nashik, Maharashtra", registrarAddress: "The Registrar, Maharashtra University of Health Sciences, Dindori Road, Mhasrul, Nashik - 422004, Maharashtra", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "tnmgrmu", shortName: "TNMGRMU Chennai", name: "The Tamil Nadu Dr. M.G.R. Medical University", cityState: "Chennai, Tamil Nadu", registrarAddress: "The Registrar, The Tamil Nadu Dr. M.G.R. Medical University, No. 69, Anna Salai, Guindy, Chennai - 600032", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "kuhs", shortName: "KUHS Thrissur", name: "Kerala University of Health Sciences", cityState: "Thrissur, Kerala", registrarAddress: "The Registrar, Kerala University of Health Sciences, Medical College P.O., Thrissur - 680596, Kerala", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "bfuhs", shortName: "BFUHS Faridkot", name: "Baba Farid University of Health Sciences", cityState: "Faridkot, Punjab", registrarAddress: "The Registrar, Baba Farid University of Health Sciences, Sadiq Road, Faridkot - 151203, Punjab", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "wbuhs", shortName: "WBUHS Kolkata", name: "The West Bengal University of Health Sciences", cityState: "Kolkata, West Bengal", registrarAddress: "The Registrar, The West Bengal University of Health Sciences, DD-36, Sector-I, Salt Lake, Kolkata - 700064", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "abvmu", shortName: "ABVMU Lucknow", name: "Atal Bihari Vajpayee Medical University", cityState: "Lucknow, Uttar Pradesh", registrarAddress: "The Registrar, Atal Bihari Vajpayee Medical University, C.G. City, Sultanpur Road, Lucknow - 226002, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "kgmu", shortName: "KGMU Lucknow", name: "King George's Medical University", cityState: "Lucknow, Uttar Pradesh", registrarAddress: "The Registrar, King George's Medical University, Shah Mina Road, Chowk, Lucknow - 226003, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "mpmsu", shortName: "MPMSU Jabalpur", name: "Madhya Pradesh Medical Science University", cityState: "Jabalpur, Madhya Pradesh", registrarAddress: "The Registrar, Madhya Pradesh Medical Science University, Medical College Campus, Jabalpur - 482003, Madhya Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "uhsr", shortName: "UHSR Rohtak", name: "Pandit Bhagwat Dayal Sharma University of Health Sciences", cityState: "Rohtak, Haryana", registrarAddress: "The Registrar, Pt. B.D. Sharma University of Health Sciences, Rohtak - 124001, Haryana", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "pu_gmch", shortName: "Panjab University / GMCH", name: "Panjab University (GMCH Chandigarh)", cityState: "Chandigarh", registrarAddress: "The Registrar, Panjab University, Sector-14, Chandigarh - 160014", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "du_fms", shortName: "Univ. of Delhi (FMS)", name: "Faculty of Medical Sciences, University of Delhi", cityState: "New Delhi", registrarAddress: "The Deputy Registrar, Faculty of Medical Sciences, 6th Floor, V.P. Chest Institute Building, University of Delhi, Delhi - 110007", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "aiims", shortName: "AIIMS", name: "All India Institute of Medical Sciences", cityState: "New Delhi", registrarAddress: "The Registrar (Academic), All India Institute of Medical Sciences, Ansari Nagar, New Delhi - 110029", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "pgimer", shortName: "PGIMER Chandigarh", name: "Postgraduate Institute of Medical Education and Research", cityState: "Chandigarh", registrarAddress: "The Registrar, Postgraduate Institute of Medical Education and Research, Sector-12, Chandigarh - 160012", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "jipmer", shortName: "JIPMER Puducherry", name: "Jawaharlal Institute of Postgraduate Medical Education and Research", cityState: "Puducherry", registrarAddress: "The Dean (Academic), JIPMER, Dhanvantri Nagar, Puducherry - 605006", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "bhu_ims", shortName: "IMS-BHU Varanasi", name: "Institute of Medical Sciences, Banaras Hindu University", cityState: "Varanasi, Uttar Pradesh", registrarAddress: "The Controller of Examinations, Banaras Hindu University, Varanasi - 221005, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "guj_univ", shortName: "Gujarat University", name: "Gujarat University", cityState: "Ahmedabad, Gujarat", registrarAddress: "The Registrar, Gujarat University, Navrangpura, Ahmedabad - 380009, Gujarat", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "ouhs", shortName: "OUHS Odisha", name: "Odisha University of Health Sciences", cityState: "Bhubaneswar, Odisha", registrarAddress: "The Registrar, Odisha University of Health Sciences, Sishu Bhawan Square, Bhubaneswar - 751001, Odisha", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "buhs_bihar", shortName: "BUHS Patna", name: "Bihar University of Health Sciences", cityState: "Patna, Bihar", registrarAddress: "The Registrar, Bihar University of Health Sciences, Mithapur, Patna - 800001, Bihar", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "ssuhs", shortName: "SSUHS Guwahati", name: "Srimanta Sankardeva University of Health Sciences", cityState: "Guwahati, Assam", registrarAddress: "The Registrar, Srimanta Sankardeva University of Health Sciences, Narkashur Hilltop, Bhangagarh, Guwahati - 781032", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "hnbumu", shortName: "HNBUMU Dehradun", name: "Hemwati Nandan Bahuguna Uttarakhand Medical Education University", cityState: "Dehradun, Uttarakhand", registrarAddress: "The Registrar, HNB Uttarakhand Medical Education University, Administrative Building, Dehradun - 248001", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "amru", shortName: "AMRU Himachal Pradesh", name: "Atal Medical and Research University", cityState: "Mandi, Himachal Pradesh", registrarAddress: "The Registrar, Atal Medical and Research University, SLBS Government Medical College Campus, Nerchowk, Mandi - 175008", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
  { id: "custom", shortName: "Other / Custom University", name: "", cityState: "", registrarAddress: "", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" }
];

const NATIONAL_IDS = new Set(["nbems", "aiims", "pgimer", "jipmer", "nimhans", "sctimst", "sgpgi", "neigrihms", "bhu_ims", "cmc_vellore"]);
const STATE_IDS = new Set([
  "ruhs", "ntruhs", "knruhs", "rguhs", "muhs", "tnmgrmu", "kuhs", "bfuhs", "wbuhs",
  "abvmu", "kgmu", "mpmsu", "uhsr", "pu_gmch", "du_fms", "guj_univ", "ouhs",
  "buhs_bihar", "ssuhs", "hnbumu", "amru", "aku_patna", "ggsipu", "igmc_shimla",
  "msu_baroda", "rims_imphal", "rims_ranchi", "sambalpur_univ", "tripura_univ",
  "univ_kashmir", "vnsgu"
]);
const REGULATORY_IDS = new Set(["nmc", "icmr"]);

function pruneEmpty(node) {
  if (Array.isArray(node)) {
    return node.map(pruneEmpty).filter((x) => x !== null && x !== undefined && x !== "");
  }
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const p = pruneEmpty(v);
      if (p === null || p === undefined || p === "") continue;
      if (Array.isArray(p) && p.length === 0) continue;
      if (typeof p === "object" && !Array.isArray(p) && Object.keys(p).length === 0) continue;
      out[k] = p;
    }
    return out;
  }
  return node;
}

function asciiDashes(val) {
  if (typeof val !== "string") return val;
  return val.replace(/[\u2014\u2013]/g, "-");
}

function cleanStringsDeep(node) {
  if (typeof node === "string") return asciiDashes(node);
  if (Array.isArray(node)) return node.map(cleanStringsDeep);
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = cleanStringsDeep(v);
    }
    return out;
  }
  return node;
}

function parseFirstNumber(val) {
  if (val == null) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (!s) return null;
  const rangeMatch = s.match(/(\d+(?:\.\d+)?)\s*[-to]+\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const lo = parseFloat(rangeMatch[1]);
    const hi = parseFloat(rangeMatch[2]);
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      if (lo >= 1.35 && hi <= 2.0) return 1.5;
      if (hi <= 1.0 && lo >= 0.75) return hi;
      if (lo >= 0.9 && hi <= 1.2) return 1.0;
      return Math.round(((lo + hi) / 2) * 100) / 100;
    }
  }
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

function parseSpacing(val) {
  if (val == null) return null;
  if (typeof val === "number") return (Number.isFinite(val) && val >= 0.9 && val <= 2.5) ? val : null;
  const s = String(val).trim();
  if (!s) return null;
  if (/md\/ms:\s*double/i.test(s)) return 2.0;
  if (/single\s*\/\s*1\.5/i.test(s)) return 1.5;
  if (/double/i.test(s)) return 2.0;
  if (/^single/i.test(s)) return 1.0;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  if (m) {
    const n = parseFloat(m[1]);
    if (n >= 0.9 && n <= 2.5) return n;
  }
  return null;
}

function parseFontFamily(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/times/i.test(s)) return "times";
  if (/arial|helvetica|verdana|tahoma|calibri/i.test(s)) return "helvetica";
  return "times";
}

function parsePageBorderBool(val) {
  if (val === true || val === false) return val;
  if (val == null) return null;
  const s = String(val).toLowerCase();
  if (/no\s*border|without\s*border|none|false/.test(s)) return false;
  if (/double|border|box|frame|true/.test(s)) return true;
  return null;
}

function isPhdOnlyText(text) {
  if (!text) return false;
  return /^\[?\s*ph\.?\s*d\.?\b|ph\.?\s*d\.?\s*(?:\/\s*m\.?\s*phil)?\s*only/i.test(String(text).trim());
}

function classifyRuleScope(extracted) {
  const degs = Array.isArray(extracted.degreesCovered) ? extracted.degreesCovered : [];
  const joined = degs.join(" ").toLowerCase();
  const hasPgMed = /\b(md|ms|dnb|drnb|dm|mch|m\.ch|mds|diploma|post\s*graduate|postgraduate)\b/i.test(joined);
  const hasPhd = /\b(phd|ph\.d|mphil|m\.phil)\b/i.test(joined);
  if (extracted.id === "muhs") {
    return { ruleScope: "phd_only", scopeNote: "Official PDFs in archive cover MUHS UG/PhD/journal notices only; standard Indian MD/MS formatting is used unless Ph.D. is selected." };
  }
  if (!hasPgMed && hasPhd) {
    return { ruleScope: "phd_only", scopeNote: "Official guideline PDF in archive covers PhD / M.Phil only; standard Indian MD/MS formatting is used for MD/MS/DNB." };
  }
  if (!degs.length && extracted.id === "neigrihms") {
    return { ruleScope: "md_ms_dnb", scopeNote: "Institutional PG/PhD thesis certificate & originality norms." };
  }
  if (extracted.id === "cmc_vellore") {
    return { ruleScope: "md_ms_dnb", scopeNote: "Institutional dissertation submission checklist and ethics/plagiarism guidance." };
  }
  return { ruleScope: "md_ms_dnb", scopeNote: "" };
}

function normalizeMargins(raw) {
  if (!raw || typeof raw !== "object") return null;
  const l = parseFirstNumber(raw.left);
  const r = parseFirstNumber(raw.right);
  const t = parseFirstNumber(raw.top);
  const b = parseFirstNumber(raw.bottom);
  if (l == null && r == null && t == null && b == null) return null;
  return { left: l, right: r, top: t, bottom: b };
}

function compactRulesFromExtract(extracted, ruleScope, scopeNote) {
  const f = extracted.formatting || {};
  const t = extracted.thesis || {};
  const p = extracted.protocol || {};
  const ab = extracted.abstract || {};
  const cp = extracted.coverPage || {};
  const ec = extracted.ethicsConsent || {};

  const rawCerts = t.certificateWordingVerbatim || {};
  const certNormal = {};
  const certPhd = {};
  for (const [k, v] of Object.entries(rawCerts)) {
    if (!v || !String(v).trim()) continue;
    const clean = asciiDashes(String(v).trim());
    if (isPhdOnlyText(clean) || ruleScope === "phd_only") {
      certPhd[k] = clean;
    } else {
      certNormal[k] = clean;
    }
  }

  const fFontFam = parseFontFamily(f.font);
  const fSpacing = parseSpacing(f.lineSpacing);
  const fBodyPt = parseFirstNumber(f.bodyFontSizePt);
  const fChapPt = parseFirstNumber(f.chapterHeadingSizePt);
  const fSubPt = parseFirstNumber(f.subHeadingSizePt);
  const fMargins = normalizeMargins(f.marginsInch);
  const fBorder = parsePageBorderBool(f.pageBorder);

  const abMargins = normalizeMargins(
    typeof ab.marginsInch === "object" ? ab.marginsInch : null
  );

  const hasAbsData = Boolean(
    ab.wordLimit != null || (ab.headingsInOrder && ab.headingsInOrder.length) ||
    ab.font || ab.fontSizePt != null || ab.lineSpacing != null || abMargins
  );

  const pl = t.pageLimit || {};

  return pruneEmpty(cleanStringsDeep({
    documentYearOrCircular: extracted.documentYearOrCircular || null,
    sourceFiles: Array.isArray(extracted.sourceFiles) ? extracted.sourceFiles : [],
    degreesCovered: Array.isArray(extracted.degreesCovered) ? extracted.degreesCovered : [],
    scopeNote: scopeNote || "",
    evidenceCount: Array.isArray(extracted.evidence) ? extracted.evidence.length : 0,
    formatting: {
      paperSize: f.paperSize || "A4",
      fontFamily: fFontFam,
      fontLabel: f.font || null,
      bodyFontSizePt: fBodyPt,
      chapterHeadingSizePt: fChapPt,
      subHeadingSizePt: fSubPt,
      lineSpacing: fSpacing,
      lineSpacingLabel: f.lineSpacing != null ? String(f.lineSpacing) : null,
      marginsInch: fMargins,
      pageNumbering: f.pageNumbering || null,
      pageBorder: fBorder,
      printSides: f.printSides || null,
      citationStyle: f.citationStyle || null,
      tableFigureNumberingRule: f.tableFigureNumberingRule || null
    },
    protocol: {
      submissionDeadline: p.submissionDeadline || null,
      wordOrPageLimit: p.wordOrPageLimit != null ? String(p.wordOrPageLimit) : null,
      requiredSectionsInOrder: Array.isArray(p.requiredSectionsInOrder) ? p.requiredSectionsInOrder : [],
      referenceCountLimit: p.referenceCountLimit != null ? String(p.referenceCountLimit) : null,
      requiredForms: Array.isArray(p.requiredForms) ? p.requiredForms : [],
      signatoriesRequired: Array.isArray(p.signatoriesRequired) ? p.signatoriesRequired : [],
      copiesRequired: p.copiesRequired != null ? String(p.copiesRequired) : null
    },
    thesis: {
      submissionDeadline: t.submissionDeadline || null,
      pageLimit: (pl.min != null || pl.max != null || pl.excludes) ? {
        min: parseFirstNumber(pl.min),
        max: parseFirstNumber(pl.max),
        excludes: pl.excludes || ""
      } : null,
      frontMatterInOrder: Array.isArray(t.frontMatterInOrder) ? t.frontMatterInOrder : [],
      bodyChaptersInOrder: Array.isArray(t.bodyChaptersInOrder) ? t.bodyChaptersInOrder : [],
      annexuresInOrder: Array.isArray(t.annexuresInOrder) ? t.annexuresInOrder : [],
      certificateWordingVerbatim: certNormal,
      phdCertificateWordingVerbatim: certPhd,
      plagiarism: (t.plagiarismLimitPercent != null || t.plagiarismToolNamed) ? {
        limitPercent: parseFirstNumber(t.plagiarismLimitPercent),
        toolNamed: t.plagiarismToolNamed || null
      } : null,
      copiesRequired: t.copiesRequired != null ? String(t.copiesRequired) : null,
      softCopyFormat: t.softCopyFormat || null,
      bindingType: t.bindingType || null,
      coverColour: t.coverColour || null,
      spineText: t.spineText || null
    },
    abstract: hasAbsData ? {
      required: ab.required !== false,
      wordLimit: parseFirstNumber(ab.wordLimit),
      fileFormat: ab.fileFormat || null,
      headingsInOrder: Array.isArray(ab.headingsInOrder) ? ab.headingsInOrder : [],
      fontFamily: parseFontFamily(ab.font),
      fontLabel: ab.font || null,
      fontSizePt: parseFirstNumber(ab.fontSizePt),
      headingSizePt: parseFirstNumber(ab.headingSizePt),
      lineSpacing: parseSpacing(ab.lineSpacing),
      marginsInch: abMargins,
      authorAffiliationRule: ab.authorAffiliationRule || null
    } : null,
    coverPage: (cp.linesInOrderVerbatim && cp.linesInOrderVerbatim.length) || cp.logoPlacement || cp.suggestedAppCoverStyle ? {
      linesInOrderVerbatim: Array.isArray(cp.linesInOrderVerbatim) ? cp.linesInOrderVerbatim : [],
      logoPlacement: cp.logoPlacement || null,
      suggestedAppCoverStyle: cp.suggestedAppCoverStyle || null
    } : null,
    ethicsConsent: {
      consentLanguagesRequired: Array.isArray(ec.consentLanguagesRequired) ? ec.consentLanguagesRequired : [],
      witnessCount: parseFirstNumber(ec.witnessCount),
      ctriRequiredWhen: ec.ctriRequiredWhen || null,
      iecFormsNamed: Array.isArray(ec.iecFormsNamed) ? ec.iecFormsNamed : []
    }
  }));
}

function inferGroup(id) {
  if (id === "custom") return "custom";
  if (NATIONAL_IDS.has(id)) return "national";
  if (STATE_IDS.has(id)) return "state";
  return "deemed";
}

function groupRank(g) {
  if (g === "national") return 0;
  if (g === "state") return 1;
  if (g === "deemed") return 2;
  return 3;
}

function build() {
  const allExtracted = JSON.parse(fs.readFileSync(EXTRACT_PATH, "utf8"));
  const baselineById = new Map(BASELINE_UNIVERSITIES.map((u) => [u.id, u]));
  const extractedById = new Map(allExtracted.map((u) => [u.id, u]));

  const regulatoryBaselines = {};
  for (const regId of REGULATORY_IDS) {
    const ext = extractedById.get(regId);
    if (ext) {
      const { ruleScope, scopeNote } = classifyRuleScope(ext);
      regulatoryBaselines[regId] = {
        id: ext.id,
        shortName: asciiDashes(ext.shortName || regId.toUpperCase()),
        name: asciiDashes(ext.name || ""),
        cityState: asciiDashes(ext.cityState || ""),
        rules: compactRulesFromExtract(ext, ruleScope, scopeNote)
      };
    }
  }

  const mergedMap = new Map();

  /* Start with baseline entries (preserves all 7 missing-from-zip universities + custom + all existing defaults) */
  for (const base of BASELINE_UNIVERSITIES) {
    const grp = inferGroup(base.id);
    const entry = {
      ...base,
      group: grp,
      ruleScope: base.id === "custom" ? "custom" : "preserved_default",
      rules: null
    };
    if (base.id === "ruhs") {
      entry.rules = {
        documentYearOrCircular: "RUHS Circular No. 13955 dated 30/09/2024 (Standalone Thesis Abstract); RUHS Plan of Dissertation Standard",
        sourceFiles: ["RUHS Circular No. 13955 (30/09/2024)", "RUHS Plan of Dissertation Sample"],
        degreesCovered: ["MD", "MS"],
        scopeNote: "Standalone abstract follows RUHS Circular No. 13955 dated 30/09/2024; cover/allotment proforma aligned to RUHS JLN Ajmer template.",
        evidenceCount: 1,
        formatting: {
          paperSize: "A4",
          fontFamily: "times",
          fontLabel: "Times New Roman",
          bodyFontSizePt: 12,
          chapterHeadingSizePt: 14,
          subHeadingSizePt: 12,
          lineSpacing: 1.5,
          lineSpacingLabel: "1.5",
          marginsInch: { left: 1.2, right: 1.0, top: 1.0, bottom: 1.0 },
          pageNumbering: "Roman numerals on front matter; Arabic numerals from Introduction",
          pageBorder: false,
          printSides: null,
          citationStyle: "Vancouver",
          tableFigureNumberingRule: null
        },
        protocol: null,
        thesis: null,
        abstract: {
          required: true,
          wordLimit: 300,
          fileFormat: ".docx",
          headingsInOrder: ["Introduction", "Methodology", "Results", "Conclusion"],
          fontFamily: "times",
          fontLabel: "Times New Roman",
          fontSizePt: 12,
          headingSizePt: 14,
          lineSpacing: 2.0,
          marginsInch: { left: 1.0, right: 1.0, top: 1.0, bottom: 1.0 },
          authorAffiliationRule: "Include complete Candidate, Guide, Co-Guide, Department, and Institution affiliation details"
        },
        coverPage: null,
        ethicsConsent: null
      };
      entry.rules = pruneEmpty(entry.rules);
    }
    mergedMap.set(base.id, entry);
  }

  /* Merge every extracted university (excluding regulatory bodies nmc, icmr) */
  for (const ext of allExtracted) {
    if (REGULATORY_IDS.has(ext.id)) continue;
    const base = mergedMap.get(ext.id);
    const { ruleScope, scopeNote } = classifyRuleScope(ext);
    const rules = compactRulesFromExtract(ext, ruleScope, scopeNote);
    const f = rules.formatting || {};

    if (base) {
      /* Preserve existing UI preset defaults unless absent, and attach full extracted rules */
      base.ruleScope = ruleScope;
      base.rules = rules;
      if (!base.registrarAddress && ext.registrarAddress) {
        base.registrarAddress = asciiDashes(ext.registrarAddress);
      }
    } else {
      const grp = inferGroup(ext.id);
      const cpStyle = (rules.coverPage && rules.coverPage.suggestedAppCoverStyle) ||
        (grp === "national" ? "single_crest" : "dual_logo_bordered");
      mergedMap.set(ext.id, cleanStringsDeep({
        id: ext.id,
        shortName: ext.shortName || ext.name || ext.id,
        name: ext.name || ext.shortName || ext.id,
        cityState: ext.cityState || "",
        registrarAddress: ext.registrarAddress || ("The Registrar, " + (ext.name || ext.shortName) + (ext.cityState ? (", " + ext.cityState) : "")),
        defaultDegree: (ext.degreesCovered && ext.degreesCovered.includes("PhD") && !ext.degreesCovered.some((d) => /^(MD|MS|DNB|DM|MCh|Post\s?Graduate)/i.test(d)))
          ? "Doctor of Philosophy (Ph.D.)"
          : (ext.degreesCovered && ext.degreesCovered.includes("DM Nephrology") ? "Doctorate of Medicine (D.M.)" : "Doctor of Medicine (M.D.)"),
        defaultCoverStyle: cpStyle === "nbems_dual" || cpStyle === "single_crest" || cpStyle === "dual_logo_bordered" ? cpStyle : "single_crest",
        defaultDoubleBorder: f.pageBorder === true,
        defaultFont: f.fontFamily || "times",
        defaultSpacing: f.lineSpacing || 1.5,
        logoPath: "",
        group: grp,
        ruleScope,
        rules
      }));
    }
  }

  const baseOrderIndex = new Map(BASELINE_UNIVERSITIES.map((u, idx) => [u.id, idx]));
  const universities = Array.from(mergedMap.values()).sort((a, b) => {
    const ga = groupRank(a.group);
    const gb = groupRank(b.group);
    if (ga !== gb) return ga - gb;
    const ba = baseOrderIndex.has(a.id) ? baseOrderIndex.get(a.id) : 999;
    const bb = baseOrderIndex.has(b.id) ? baseOrderIndex.get(b.id) : 999;
    if (ba !== bb) return ba - bb;
    return String(a.shortName || a.name).localeCompare(String(b.shortName || b.name));
  });

  const payload = cleanStringsDeep({
    _meta: {
      description: "Indian Medical Universities, National Institutes & NBEMS registry for ResearchMD protocol/thesis/abstract auto-formatting and institutional front matter.",
      logoDropDir: "assets/university-logos/",
      logoConvention: "Place PNG or JPEG emblems at assets/university-logos/<id>.png and set logoPath accordingly, or upload custom emblems directly in the app.",
      extractedSourceCount: 102,
      evidenceEntriesCount: 1268,
      auditArchivePath: "data/guidelines-extract/",
      totalUniversities: universities.length
    },
    regulatoryBaselines,
    universities
  });

  const outJson = JSON.stringify(payload) + "\n";
  if (/[\u2014\u2013]/.test(outJson)) {
    throw new Error("Generated JSON contains em-dash or en-dash characters!");
  }
  fs.writeFileSync(OUT_PATH, outJson, "utf8");
  console.log(
    "Wrote", OUT_PATH,
    "| universities:", universities.length,
    "| regulatoryBaselines:", Object.keys(regulatoryBaselines).join(","),
    "| sizeKB:", Math.round(Buffer.byteLength(outJson, "utf8") / 1024)
  );

  buildInstitutionRegistry(universities);
}

const PRESET_UNI_NAME_PATTERNS = [
  { id: "ruhs", re: /rajasthan university of health sciences|\bruhs\b/i },
  { id: "mpmsu", re: /madhya pradesh medical science university|\bmpmsu\b/i },
  { id: "uhsr", re: /bhagwat dayal sharma|uhsr/i },
  { id: "bhu_ims", re: /banaras hindu university|\bbhu\b/i },
  { id: "guj_univ", re: /^gujarat university$/i },
  { id: "buhs_bihar", re: /bihar university of health sciences/i },
  { id: "hnbumu", re: /hemwati nandan bahuguna/i }
];

const EXTRA_ALIASES = {
  "aiims_new_delhi.png": "AIIMS Delhi AIIMS New Delhi",
  "pgimer_chandigarh.png": "PGI Chandigarh PGIMER",
  "rajasthan_university_of_health_sciences_jaipur.png": "RUHS RUHS Jaipur",
  "maulana_azad_medical_college_new_delhi.png": "MAMC Maulana Azad Delhi",
  "andhra_medical_college_visakhapatnam.png": "AMC Visakhapatnam AMC Vizag",
  "king_georges_medical_university_lucknow.png": "KGMU Lucknow",
  "armed_forces_medical_college_pune.png": "AFMC Pune",
  "christian_medical_college_vellore.png": "CMC Vellore",
  "lady_hardinge_medical_college_new_delhi.png": "LHMC Delhi",
  "university_college_of_medical_sciences_new_delhi.png": "UCMS Delhi",
  "seth_gs_medical_college_and_kem_hospital_mumbai.png": "KEM Mumbai Seth GS",
  "grant_government_medical_college_mumbai.png": "JJ Hospital Grant Medical College Mumbai",
  "madras_medical_college_chennai.png": "MMC Chennai",
  "bangalore_medical_college_and_research_institute_bengaluru.png": "BMCRI BMC Bangalore",
  "sms_medical_college_jaipur.png": "SMS Jaipur Sawai Man Singh",
  "bj_medical_college_ahmedabad.png": "BJMC Ahmedabad",
  "kasturba_medical_college_manipal.png": "KMC Manipal",
  "osmania_medical_college_hyderabad.png": "OMC Osmania Hyderabad",
  "gandhi_medical_college_secunderabad.png": "GMC Secunderabad Gandhi Hyderabad",
  "institute_of_postgraduate_medical_education_and_research_kolkata.png": "IPGMER SSKM Kolkata"
};

function buildInstitutionRegistry(universities) {
  const cwPath = path.join(ROOT, "data/thesis-engine-crosswalk/institution-registry.json");
  const instOutPath = path.join(ROOT, "data/institution-registry.json");
  if (!fs.existsSync(cwPath)) return;
  const raw = JSON.parse(fs.readFileSync(cwPath, "utf8"));
  const uniLogoByName = new Map();
  const uniLogoByGuideline = new Map();
  for (const r of raw) {
    if (r.category === "medical_university" || r.category === "national_institute" || r.filename === "aiims_new_delhi.png") {
      if (r.university_full_name) uniLogoByName.set(r.university_full_name.toLowerCase(), r.filepath);
      if (r.name) uniLogoByName.set(r.name.toLowerCase(), r.filepath);
      if (r.guidelineId && !uniLogoByGuideline.has(r.guidelineId)) {
        uniLogoByGuideline.set(r.guidelineId, r.filepath);
      }
    }
  }
  const uniMap = new Map(universities.map((u) => [u.id, u]));

  const institutions = raw.map((r) => {
    const fn = String(r.filename || "");
    const id = fn.replace(/\.png$/i, "");
    let presetId = r.guidelineId || null;
    if (!presetId && r.university_full_name) {
      for (const p of PRESET_UNI_NAME_PATTERNS) {
        if (p.re.test(r.university_full_name)) { presetId = p.id; break; }
      }
    }
    const uFull = String(r.university_full_name || "");
    const uLogo = (r.guidelineId && uniLogoByGuideline.get(r.guidelineId)) ||
      (uFull && uniLogoByName.get(uFull.toLowerCase())) || "";
    const aliases = EXTRA_ALIASES[fn] || "";
    const terms = [r.search_terms || "", r.full_name || "", uFull, aliases]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const uObj = presetId ? uniMap.get(presetId) : null;
    return cleanStringsDeep({
      id,
      name: r.name,
      full_name: r.full_name || r.name,
      category: r.category,
      city: r.city || "",
      state: r.state || "",
      university_full_name: uFull,
      university_city: r.university_city || "",
      university_state: r.university_state || "",
      filepath: r.filepath || "",
      universityLogoFilepath: (uLogo && uLogo !== r.filepath) ? uLogo : "",
      guidelineId: r.guidelineId || null,
      presetUniversityId: presetId,
      ruleScope: uObj ? uObj.ruleScope : null,
      guidelineNote: r.guidelineNote || "",
      search_terms: terms
    });
  });

  const out = {
    _meta: {
      description: "208 Indian medical institutions crosswalk (logo pack paths + affiliating university + guidelineId).",
      logoBaseDir: "assets/india_medical_institution_logos/",
      totalInstitutions: institutions.length
    },
    institutions
  };
  const jsonStr = JSON.stringify(out) + "\n";
  if (/[\u2014\u2013]/.test(jsonStr)) {
    throw new Error("Institution registry JSON contains em/en dashes!");
  }
  fs.writeFileSync(instOutPath, jsonStr, "utf8");
  console.log("Wrote", instOutPath, "| institutions:", institutions.length, "| sizeKB:", Math.round(Buffer.byteLength(jsonStr, "utf8") / 1024));
}

build();
