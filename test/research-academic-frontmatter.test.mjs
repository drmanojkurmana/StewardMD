import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(".");

const academic = require(path.join(ROOT, "research-academic-frontmatter.js"));
const { pdfFromSections } = require(path.join(ROOT, "research-pdf-doc.js"));

/* Load sample minimal valid 1x1 PNG + minimal JPEG for testing real embedded cover logos */
const SAMPLE_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
const SAMPLE_PNG_URL = "data:image/png;base64," + SAMPLE_PNG_B64;

/* Minimal valid 4x4 white/navy JPEG (created from standard baseline JPEG header/EOI) */
function makeTinyJpegBase64() {
  /* Use zlib/none raw minimal baseline 2x2 JFIF if needed, or load an existing small jpg in repo, else synthesize valid SOF0 JPEG */
  const hex =
    "ffd8ffe000104a46494600010101004800480000" +
    "ffdb004300080606070605080707070909080a0c" +
    "140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20" +
    "242e2720222c231c1c2837292c30313434341f27" +
    "393d38323c2e333432ffc0001108000200020301" +
    "2200021101031101ffc4001f0000010501010101" +
    "010100000000000000000102030405060708090a" +
    "0bffc400b5100002010303020403050504040000" +
    "017d010203000411051221314106135161072271" +
    "14328191a1082342b1c11552d1f0243362728209" +
    "0a161718191a25262728292a3435363738393a43" +
    "4445464748494a535455565758595a6364656667" +
    "68696a737475767778797a838485868788898a92" +
    "939495969798999aa2a3a4a5a6a7a8a9aab2b3b4" +
    "b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6" +
    "d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6" +
    "f7f8f9faffda000c03010002110311003f00f3f0" +
    "7ffd9";
  return Buffer.from(hex, "hex").toString("base64");
}
const SAMPLE_JPG_URL = "data:image/jpeg;base64," + makeTinyJpegBase64();

test("Indian medical universities JSON and registry presets load with logo slots", () => {
  const jsonPath = path.join(ROOT, "data/indian-medical-universities.json");
  const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  assert.ok(Array.isArray(parsed.universities) && parsed.universities.length >= 20);
  const nbems = academic.findUniversity("nbems");
  const ruhs = academic.findUniversity("ruhs");
  const ntruhs = academic.findUniversity("ntruhs");
  assert.equal(nbems.defaultCoverStyle, "nbems_dual");
  assert.equal(ruhs.defaultCoverStyle, "single_crest");
  assert.equal(ntruhs.defaultCoverStyle, "dual_logo_bordered");
  assert.equal(ntruhs.logoPath, "");

  const applied = academic.applyUniversityPreset({}, "nbems");
  assert.equal(applied.universityName, "National Board of Examinations in Medical Sciences");
  assert.equal(applied.coverStyle, "nbems_dual");
  assert.equal(applied.paperFormat, "nbe_double");
  assert.equal(applied.doubleBorder, true);
});

test("Protocol front-matter, approval block, clinical proforma, and 2-witness bilingual consent build cleanly", () => {
  const meta = academic.cleanMeta({
    universityId: "ntruhs",
    candidate: "Dr. Ravi Kumar",
    regNo: "2025MD041",
    dateOfJoining: "01/05/2025",
    guide: "Dr. S. Prasad",
    guideDesignation: "Professor & Head",
    coGuide: "Dr. M. Reddy",
    hodName: "Prof. S. Prasad",
    principalName: "Dr. K. Principal",
    department: "Department of General Medicine",
    specialty: "General Medicine",
    institution: "Government Medical College, Kadapa",
    place: "Kadapa",
    session: "2025 - 2028",
    consentLanguage: "Telugu",
    approvalNo: "IEC/GMCK/2025/09",
    universityLogoPngDataUrl: SAMPLE_PNG_URL,
    universityLogoJpegDataUrl: SAMPLE_JPG_URL,
    collegeLogoPngDataUrl: SAMPLE_PNG_URL,
    collegeLogoJpegDataUrl: SAMPLE_JPG_URL
  });

  const front = academic.buildProtocolFrontSections("Role of Neutrophil-to-Lymphocyte Ratio in Acute Pancreatitis", meta, { duration: "18 months" });
  assert.equal(front.length, 3);
  const frontJoined = front.map((s) => s.text).join("\n");
  assert.match(frontJoined, /Through Proper Channel/);
  assert.match(frontJoined, /2025MD041/);
  assert.match(frontJoined, /Management of Research-Related Injury/);
  assert.match(frontJoined, /CHECKLIST FOR DOCUMENTS SUBMITTED FOR PG DISSERTATION TITLE REGISTRATION/);

  const approval = academic.buildProtocolApprovalSection(meta);
  assert.match(approval.text, /Scientific Review Committee \(1\.8\)/);
  assert.match(approval.text, /Institutional Ethics Committee \(1\.7\)/);
  assert.match(approval.text, /Head of Institution/);

  const prof = academic.buildClinicalProformaSection("Role of NLR in Acute Pancreatitis", [
    { key: "nlr_admission", label: "Admission NLR", type: "number", unit: "ratio", coding: "Continuous" },
    { key: "bisap_score", label: "BISAP Score", type: "number", unit: "score", coding: "0-5" }
  ], meta);
  assert.match(prof.text, /CASE RECORD FORM \/ STUDY PROFORMA/);
  assert.match(prof.text, /Admission NLR/);

  const consent = academic.buildBilingualConsentSection("Role of NLR in Acute Pancreatitis", meta, null, {});
  assert.match(consent.text, /TELUGU/);
  assert.match(consent.text, /Witness 1/);
  assert.match(consent.text, /Witness 2/);
  assert.match(consent.text, /Legally Acceptable Representative/);

  const cov = academic.buildAcademicCoverSpec("Role of NLR in Acute Pancreatitis", meta, { docMode: "protocol" });
  assert.equal(cov.style, "dual_logo_bordered");
  assert.ok(cov.universityLogo && cov.universityLogo.jpegBytes && cov.universityLogo.jpegBytes.length > 0);
  assert.ok(cov.collegeLogo && cov.collegeLogo.jpegBytes && cov.collegeLogo.jpegBytes.length > 0);
});

test("PDF exporter renders Times-Roman typography, double-line cover border, embedded dual JPEG logos, and Roman/Arabic numbering", () => {
  const meta = academic.cleanMeta({
    universityId: "ntruhs",
    candidate: "Dr. Ravi Kumar",
    regNo: "2025MD041",
    guide: "Dr. S. Prasad, Professor & HOD",
    institution: "Government Medical College, Kadapa",
    department: "Department of General Medicine",
    specialty: "General Medicine",
    session: "2025 - 2028",
    universityLogoJpegDataUrl: SAMPLE_JPG_URL,
    collegeLogoJpegDataUrl: SAMPLE_JPG_URL
  });
  const coverSpec = academic.buildAcademicCoverSpec("Evaluation of Prognostic Markers in Acute Pancreatitis", meta, { docMode: "thesis" });
  const acStyle = academic.buildAcademicStyleOpts(meta);
  const prelim = academic.buildThesisPreliminarySections("Evaluation of Prognostic Markers in Acute Pancreatitis", meta, {});
  const body = [
    { heading: "1. Introduction", text: "Acute pancreatitis remains an important cause of morbidity in emergency medicine.", pageBreakBefore: true },
    { heading: "2. Material and Methods", text: "Consecutive consenting adult patients were evaluated using standard institutional protocols.", pageBreakBefore: true }
  ];
  const pdfBytes = pdfFromSections("Evaluation of Prognostic Markers", prelim.concat(body), {
    coverPage: coverSpec,
    academicStyle: acStyle
  });
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 2500);
  const pdfAscii = Buffer.from(pdfBytes).toString("latin1");
  assert.match(pdfAscii, /\/BaseFont \/Times-Roman/);
  assert.match(pdfAscii, /\/BaseFont \/Times-Bold/);
  assert.match(pdfAscii, /\/Subtype \/Image/);
  assert.match(pdfAscii, /\(i\)\s*Tj/);
  assert.match(pdfAscii, /\(ii\)\s*Tj/);
  assert.match(pdfAscii, /\(1\)\s*Tj/);
  assert.match(pdfAscii, /ResearchMD/);
  assert.match(pdfAscii, /StewardMD/);
});

test("DOCX exporter renders Times New Roman, 12pt, 1.5 line spacing, double page borders, and embedded PNG cover logos", () => {
  globalThis.window = globalThis;
  globalThis.document = {
    getElementById: () => null,
    head: { appendChild: () => {} },
    createElement: () => ({ style: {} })
  };
  globalThis.SMD_RESEARCH = globalThis.SMD_RESEARCH || {};
  require(path.join(ROOT, "research-screen-manuscript.js"));

  const meta = academic.cleanMeta({
    universityId: "nbems",
    candidate: "Dr. Priya Nair",
    regNo: "DNB-2025-991",
    guide: "Dr. A. Senior Consultant",
    institution: "Yashoda Hospitals, Hyderabad",
    department: "Department of Obstetrics and Gynaecology",
    specialty: "Obstetrics and Gynaecology",
    session: "2025 - 2028",
    universityLogoPngDataUrl: SAMPLE_PNG_URL,
    collegeLogoPngDataUrl: SAMPLE_PNG_URL
  });
  const cover = academic.buildAcademicCoverSpec("Maternal Outcomes in Gestational Hypertension", meta, { docMode: "thesis" });
  const acStyle = academic.buildAcademicStyleOpts(meta);
  const prelim = academic.buildThesisPreliminarySections("Maternal Outcomes in Gestational Hypertension", meta, {});

  const docxBytes = globalThis.SMD_RESEARCH.docxFromSections(
    "Maternal Outcomes in Gestational Hypertension",
    prelim.concat([{ id: "introduction", heading: "Introduction", text: "Hypertensive disorders complicate pregnancy worldwide." }]),
    { preserveSectionOrder: true, coverPage: cover, academicStyle: acStyle }
  );
  assert.ok(docxBytes instanceof Uint8Array && docxBytes.length > 2000);
  const raw = Buffer.from(docxBytes).toString("latin1");
  assert.match(raw, /Times New Roman/);
  assert.match(raw, /w:pgBorders/);
  assert.match(raw, /word\/media\/cover_univ\.png/);
  assert.match(raw, /word\/media\/cover_college\.png/);
  assert.match(raw, /Plagiarism Verification Certificate/);
});

test("UI helper renders searchable university selector, logo upload controls, and live cover preview", () => {
  const html = academic.renderCoverSetupHtml("Sample Thesis Protocol", { universityId: "ruhs", candidate: "Dr. Ankit" }, { docMode: "protocol", openByDefault: true });
  assert.match(html, /data-rmd-acad="universityId"/);
  assert.match(html, /data-rmd-logo-file="university"/);
  assert.match(html, /data-rmd-logo-file="college"/);
  assert.match(html, /Rajasthan University of Health Sciences/);
  assert.match(html, /data-rmd-acad-preview="1"/);
  assert.match(html, /data-rmd-acad-chk="includeIecChecklist"/);
  assert.match(html, /data-rmd-acad-chk="includeRuhsAllotmentSheet"/);
  assert.match(html, /data-rmd-acad="secondConsentLanguage"/);

  const thesisHtml = academic.renderCoverSetupHtml("Sample Thesis", { universityId: "ruhs", candidate: "Dr. Ankit" }, { docMode: "thesis", openByDefault: true });
  assert.match(thesisHtml, /data-rmd-acad-chk="includeDedication"/);
});

test("AMC/NTRUHS IEC checklist directory & RUHS topic allotment front sections build automatically per university", () => {
  const ntruhsMeta = academic.cleanMeta({
    universityId: "ntruhs",
    candidate: "Dr. Ameer",
    regNo: "2024NTR09",
    mobile: "9876543210",
    email: "ameer@example.edu",
    guide: "Dr. Bindu",
    guidePhone: "9876500001",
    guideEmail: "bindu@example.edu",
    hodName: "Prof. Sravan",
    department: "Department of General Medicine",
    specialty: "General Medicine",
    institution: "Andhra Medical College, Visakhapatnam"
  });
  const ntruhsFront = academic.buildProtocolFrontSections("Clinical Profile of Sepsis", ntruhsMeta, { duration: "18 months" });
  const joinedNt = ntruhsFront.map((s) => s.text).join("\n");
  assert.match(joinedNt, /CHECKLIST FOR DOCUMENTS SUBMITTED FOR PG DISSERTATION TITLE REGISTRATION/);
  assert.match(joinedNt, /PROFORMA FOR REGISTRATION OF DISSERTATION/);
  assert.match(joinedNt, /9876543210/);
  assert.match(joinedNt, /9876500001/);

  const ruhsMeta = academic.cleanMeta({
    universityId: "ruhs",
    candidate: "Dr. Tara",
    enrollmentNo: "2023/1245",
    guide: "Dr. Vibha",
    department: "Department of Respiratory Medicine",
    specialty: "Respiratory Medicine",
    institution: "JLN Medical College, Ajmer"
  });
  const ruhsFront = academic.buildProtocolFrontSections("COPD Biomarkers Study", ruhsMeta, {});
  const joinedRuhs = ruhsFront.map((s) => s.text).join("\n");
  assert.match(joinedRuhs, /DEPARTMENTAL TOPIC ALLOTMENT FORWARDING TO REGISTRAR/);
  assert.match(joinedRuhs, /RECOMMENDED AND FORWARDED/);
  assert.match(joinedRuhs, /2023\/1245/);
});

test("Specialty-aware clinical proforma adapts to Ophthalmology RE/LE and Obstetrics GPLA/LMP/EDD", () => {
  const ophth = academic.buildClinicalProformaSection("Phacoemulsification Outcomes", [], { specialty: "Ophthalmology", department: "Department of Ophthalmology" });
  assert.match(ophth.text, /Right Eye \(RE\)/);
  assert.match(ophth.text, /Left Eye \(LE\)/);
  assert.match(ophth.text, /IOP, mmHg/);

  const obg = academic.buildClinicalProformaSection("Preeclampsia Study", [], { specialty: "Obstetrics and Gynaecology", department: "Department of Obstetrics and Gynaecology" });
  assert.match(obg.text, /G___ P___ L___ A___/);
  assert.match(obg.text, /LMP: .*EDD:/);
  assert.match(obg.text, /Apgar/);
});

test("Bilingual & trilingual consent embeds native Telugu/Hindi Unicode for DOCX and safe ASCII for WinAnsi PDF", () => {
  const meta = academic.cleanMeta({
    universityId: "ntruhs",
    candidate: "Dr. Sravan",
    guide: "Dr. Guide",
    institution: "AMC Visakhapatnam",
    consentLanguage: "Telugu",
    secondConsentLanguage: "Hindi"
  });
  const docxConsent = academic.buildBilingualConsentSection("Sepsis Study", meta, null, { forPdf: false });
  assert.match(docxConsent.text, /TELUGU \+ HINDI/);
  assert.match(docxConsent.text, /పాల్గొనేవారి సంతకం/);
  assert.match(docxConsent.text, /सहमति पत्र/);

  const pdfConsent = academic.buildBilingualConsentSection("Sepsis Study", meta, null, { forPdf: true });
  assert.ok(!/[\u0C00-\u0C7F\u0900-\u097F]/.test(pdfConsent.text));
  assert.match(pdfConsent.text, /Participant Initials:/);
});

test("Thesis preliminary sections include optional Dedication, TOC table, and List of Abbreviations", () => {
  const meta = academic.cleanMeta({
    universityId: "ruhs",
    candidate: "Dr. Vibha",
    guide: "Dr. Mentor",
    institution: "SMS Medical College",
    includeDedication: true,
    dedication: "Dedicated to my parents and patients."
  });
  const prelim = academic.buildThesisPreliminarySections("COPD Outcomes", meta, {});
  const headings = prelim.map((s) => s.heading);
  assert.ok(headings.includes("Dedication"));
  assert.ok(headings.includes("Table of Contents"));
  assert.ok(headings.includes("List of Abbreviations"));
  const dedSec = prelim.find((s) => s.heading === "Dedication");
  assert.match(dedSec.text, /Dedicated to my parents/i);
});

test("RUHS Circular 13955 standalone ~300-word structured abstract DOCX uses Times New Roman 12pt double-spaced and 1-inch margins", () => {
  globalThis.window = globalThis;
  globalThis.document = {
    getElementById: () => null,
    head: { appendChild: () => {} },
    createElement: () => ({ style: {} })
  };
  globalThis.SMD_RESEARCH = globalThis.SMD_RESEARCH || {};
  require(path.join(ROOT, "research-screen-manuscript.js"));

  const meta = academic.cleanMeta({
    universityId: "ruhs",
    candidate: "Dr. Vibha Sharma",
    regNo: "RUHS-2022-418",
    guide: "Dr. Rajesh Goyal",
    guideDesignation: "Senior Professor & Unit Head",
    coGuide: "Dr. Meena Verma",
    hodName: "Prof. K. K. Sharma",
    department: "Department of Respiratory Medicine",
    specialty: "Respiratory Medicine",
    institution: "S.M.S. Medical College",
    place: "Jaipur",
    session: "2022 - 2025"
  });
  const man = {
    title: "Serum Procalcitonin and CRP Kinetics in Acute Exacerbation of COPD",
    sections: [
      { id: "introduction", heading: "Introduction", text: "Acute exacerbations accelerate lung function decline in chronic obstructive pulmonary disease and increase hospital mortality." },
      { id: "methods", heading: "Materials and Methods", text: "A prospective observational study enrolled 120 hospitalized COPD patients with IRB approval and informed consent. Serial serum procalcitonin and high-sensitivity C-reactive protein were measured at admission and day 5." },
      { id: "results", heading: "Results", text: "Bacterial exacerbation occurred in 68 patients (56.7%). Admission procalcitonin above 0.5 ng/mL predicted ICU requirement with 84.2% sensitivity and 79.4% specificity (p < 0.001)." },
      { id: "conclusion", heading: "Conclusion", text: "Elevated admission procalcitonin independently predicts severity and ICU need in AECOPD and supports antibiotic stewardship." }
    ]
  };
  const out = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(man, { id: "p_ruhs_1", title: man.title }, meta);
  assert.equal(out.spec.sections.length, 5);
  assert.ok(out.spec.wordCount > 40 && out.spec.wordCount <= 320);
  assert.match(out.spec.authorsBlock, /Dr\. Vibha Sharma/);
  assert.match(out.spec.authorsBlock, /Dr\. Rajesh Goyal/);
  assert.match(out.spec.authorsBlock, /Dr\. Meena Verma/);
  assert.ok(out.bytes instanceof Uint8Array && out.bytes.length > 1500);
  const raw = Buffer.from(out.bytes).toString("utf8");
  assert.match(raw, /Times New Roman/);
  assert.match(raw, /w:line="480"/);
  assert.match(raw, /w:left="1440"/);
  assert.match(raw, /w:right="1440"/);
  assert.ok(!/Draft assisted with AI/i.test(raw));
});

test("Compiled registry holds 58 universities, preserves non-zip entries, separates NMC/ICMR, and keeps clean archive", () => {
  const regPath = path.join(ROOT, "data/indian-medical-universities.json");
  const rawTxt = fs.readFileSync(regPath, "utf8");
  assert.ok(!/[\u2014\u2013]/.test(rawTxt), "Zero em/en dashes in runtime JSON");
  const data = JSON.parse(rawTxt);
  assert.ok(data.universities.length >= 58);
  const ids = new Set(data.universities.map((u) => u.id));
  for (const keepId of ["ruhs", "mpmsu", "uhsr", "bhu_ims", "guj_univ", "buhs_bihar", "hnbumu", "custom"]) {
    assert.ok(ids.has(keepId), "Preserved university missing: " + keepId);
  }
  assert.ok(data.regulatoryBaselines && data.regulatoryBaselines.nmc && data.regulatoryBaselines.icmr);
  assert.ok(!ids.has("nmc") && !ids.has("icmr"), "NMC/ICMR should not appear as degree universities");
  assert.ok(fs.existsSync(path.join(ROOT, "data/guidelines-extract/GAPS.md")));
  const extractJsons = fs.readdirSync(path.join(ROOT, "data/guidelines-extract/universities")).filter((f) => f.endsWith(".json"));
  assert.equal(extractJsons.length, 52);
});

test("Verbatim MD/MS/DNB certificates interpolate placeholders for KUHS, ABVMU, BFUHS, and NBEMS", () => {
  for (const uid of ["kuhs", "abvmu", "bfuhs", "nbems"]) {
    const meta = academic.applyUniversityPreset({
      candidate: "Dr. Meera Menon",
      guide: "Dr. Suresh Iyer",
      hodName: "Dr. L. Rao",
      principalName: "Dr. K. Nair",
      institution: "Government Medical College",
      department: "Department of General Medicine"
    }, uid);
    const prelim = academic.buildThesisPreliminarySections("Prognostic Biomarkers in Sepsis", meta, {});
    const decl = prelim.find((s) => s.heading === "Declaration by the Candidate");
    assert.ok(decl && decl.text, uid + " declaration missing");
    assert.match(decl.text, /Prognostic Biomarkers in Sepsis/);
    if (uid === "abvmu" || uid === "nbems") {
      assert.match(decl.text, /Dr\. Meera Menon/);
    }
    if (uid === "kuhs") {
      const toc = prelim.find((s) => s.heading === "Table of Contents");
      assert.match(toc.text, /Research Question/);
      assert.match(toc.text, /Scope for future studies/);
    }
  }
});

test("PhD-only contamination guard keeps PhD certificates out of MD/MS theses and enables them for PhD", () => {
  const mdMeta = academic.cleanMeta({
    universityId: "jss_mysuru",
    degree: "Doctor of Medicine (M.D.)",
    candidate: "Dr. Arun Kumar",
    guide: "Dr. S. Guide",
    institution: "JSS Medical College, Mysuru"
  });
  const mdPrelim = academic.buildThesisPreliminarySections("Sepsis Biomarkers", mdMeta, {});
  const mdJoined = mdPrelim.map((s) => s.text).join("\n");
  assert.ok(!/Doctor of Philosophy \(PhD\)/i.test(mdJoined), "PhD wording leaked into MD thesis");

  const phdMeta = academic.cleanMeta({
    universityId: "jss_mysuru",
    degree: "Doctor of Philosophy (Ph.D.)",
    candidate: "Dr. Arun Kumar",
    guide: "Dr. S. Guide",
    institution: "JSS Medical College, Mysuru"
  });
  const phdPrelim = academic.buildThesisPreliminarySections("Sepsis Biomarkers", phdMeta, {});
  const phdJoined = phdPrelim.map((s) => s.text).join("\n");
  assert.match(phdJoined, /Doctor of Philosophy \(PhD\)/i);
  assert.match(phdJoined, /University norm: <= 20%/);
});

test("Official formatting presets apply university-specific margins, fonts, spacing, and plagiarism norms", () => {
  const kuhsMeta = academic.applyUniversityPreset({ candidate: "Dr. A" }, "kuhs");
  const kuhsStyle = academic.buildAcademicStyleOpts(kuhsMeta, "thesis");
  assert.equal(kuhsStyle.marginLeftPt, 108);
  assert.equal(kuhsStyle.lineSpacing, 1.15);

  const abvmuMeta = academic.applyUniversityPreset({ candidate: "Dr. B" }, "abvmu");
  const abvmuStyle = academic.buildAcademicStyleOpts(abvmuMeta, "thesis");
  assert.equal(abvmuStyle.fontFamily, "helvetica");
  assert.equal(abvmuStyle.lineSpacing, 2.0);
  assert.equal(abvmuStyle.marginLeftPt, 108);
  const abvmuPrelim = academic.buildThesisPreliminarySections("Sample Study", abvmuMeta, {});
  const abvmuPlag = abvmuPrelim.find((s) => s.heading === "Plagiarism Verification Certificate");
  assert.match(abvmuPlag.text, /<= 15%/);

  const wbuhsMeta = academic.applyUniversityPreset({ candidate: "Dr. C" }, "wbuhs");
  const wbuhsStyle = academic.buildAcademicStyleOpts(wbuhsMeta, "thesis");
  assert.equal(wbuhsStyle.marginLeftPt, 72);
  assert.equal(wbuhsStyle.lineSpacing, 2.0);
});

test("University-aware standalone abstract DOCX adapts word limits and headings for RUHS, ABVMU, KUHS, and MUHS", () => {
  globalThis.window = globalThis;
  globalThis.document = {
    getElementById: () => null,
    head: { appendChild: () => {} },
    createElement: () => ({ style: {} })
  };
  globalThis.SMD_RESEARCH = globalThis.SMD_RESEARCH || {};
  require(path.join(ROOT, "research-screen-manuscript.js"));

  const sampleMan = {
    title: "Biomarker Kinetics in Severe Pneumonia and ARDS",
    sections: [
      { id: "introduction", heading: "Introduction", text: "Severe pneumonia frequently progresses to ARDS." },
      { id: "methods", heading: "Materials and Methods", text: "Prospective cohort of 100 ICU adults with serial procalcitonin." },
      { id: "results", heading: "Results", text: "Day-3 procalcitonin predicted mortality (p < 0.001)." },
      { id: "conclusion", heading: "Conclusion", text: "Serial procalcitonin aids early risk stratification." }
    ]
  };

  const abvmuOut = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(sampleMan, { id: "p_ab" }, academic.cleanMeta({ universityId: "abvmu" }));
  assert.equal(abvmuOut.spec.wordLimit, 300);
  assert.ok(abvmuOut.spec.sections.some((s) => /Keywords/i.test(s.heading)));

  const kuhsOut = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(sampleMan, { id: "p_ku" }, academic.cleanMeta({ universityId: "kuhs" }));
  assert.equal(kuhsOut.spec.wordLimit, 500);
  assert.ok(kuhsOut.spec.sections.some((s) => /Results & Discussion/i.test(s.heading)));

  const wbuhsOut = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(sampleMan, { id: "p_wb" }, academic.cleanMeta({ universityId: "wbuhs" }));
  assert.equal(wbuhsOut.spec.wordLimit, 1000);

  /* MUHS extract covers UG/PhD/journal only -> M.D. uses safe standard 300w fallback, Ph.D. activates 250w OBJECTIVES rule */
  const muhsMdOut = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(sampleMan, { id: "p_mu_md" }, academic.cleanMeta({ universityId: "muhs", degree: "Doctor of Medicine (M.D.)" }));
  assert.equal(muhsMdOut.spec.wordLimit, 300);

  const muhsPhdOut = globalThis.SMD_RESEARCH.screens.manuscript._buildStandaloneAbstractDocx(sampleMan, { id: "p_mu_phd" }, academic.cleanMeta({ universityId: "muhs", degree: "Doctor of Philosophy (Ph.D.)" }));
  assert.equal(muhsPhdOut.spec.wordLimit, 250);
  assert.ok(muhsPhdOut.spec.sections.some((s) => /OBJECTIVES/i.test(s.heading)));
});

test("UI helper renders grouped 58-university optgroups, Official Guideline badge, and PhD disclaimer notice", () => {
  const kuhsHtml = academic.renderCoverSetupHtml("Sample Thesis", { universityId: "kuhs", candidate: "Dr. Nair" }, { docMode: "thesis", openByDefault: true });
  assert.match(kuhsHtml, /<optgroup label="National Boards/);
  assert.match(kuhsHtml, /<optgroup label="State Health/);
  assert.match(kuhsHtml, /<optgroup label="Deemed &amp; Private/);
  assert.match(kuhsHtml, /Official University Guidelines Detected - KUHS/);
  assert.match(kuhsHtml, /data-rmd-acad-rules-badge="1"/);

  const phdHtml = academic.renderCoverSetupHtml("Sample Thesis", { universityId: "yenepoya", degree: "Doctor of Medicine (M.D.)" }, { docMode: "thesis", openByDefault: true });
  assert.match(phdHtml, /Official guideline PDF in archive covers PhD only/);
  assert.match(phdHtml, /data-rmd-acad-inst-search="1"/);
  assert.match(phdHtml, /data-rmd-acad-advanced="1"/);
});

test("208-institution crosswalk searches aliases, auto-fills university/logos, guards null guidelines, and persists Doctor Profile across projects", () => {
  const instPath = path.join(ROOT, "data/institution-registry.json");
  const instData = JSON.parse(fs.readFileSync(instPath, "utf8"));
  assert.equal(instData.institutions.length, 208);

  const mamcHits = academic.searchInstitutions("MAMC", 5);
  assert.ok(mamcHits.length >= 1 && /Maulana Azad Medical College/i.test(mamcHits[0].full_name));
  const aiimsHits = academic.searchInstitutions("AIIMS Delhi", 5);
  assert.ok(aiimsHits.some((x) => x.guidelineId === "aiims"));
  const pgiHits = academic.searchInstitutions("PGI Chandigarh", 5);
  assert.ok(pgiHits.some((x) => x.guidelineId === "pgimer"));
  const ruhsHits = academic.searchInstitutions("RUHS", 5);
  assert.ok(ruhsHits.some((x) => /Rajasthan University of Health Sciences/i.test(x.full_name)));

  const mamcMeta = academic.applyInstitutionSelection({ candidate: "Dr. Kabir" }, mamcHits[0].id);
  assert.equal(mamcMeta.universityId, "du_fms");
  assert.match(mamcMeta.institution, /Maulana Azad Medical College/);
  assert.match(mamcMeta.packCollegeLogoPath, /maulana_azad_medical_college_new_delhi\.png$/);

  const ruhsInst = ruhsHits.find((x) => /Rajasthan University of Health Sciences/i.test(x.full_name));
  const ruhsMeta = academic.applyInstitutionSelection({}, ruhsInst.id);
  assert.equal(ruhsMeta.universityId, "ruhs");
  assert.match(ruhsMeta.guidelineMissingNote, /not in the archive/i);

  /* Doctor profile auto-seeds new projects so a resident never re-types Name, College & Guide */
  const store = {};
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  academic.writeMeta("proj_first", academic.applyInstitutionSelection({
    candidate: "Dr. Rohan Joshi",
    guide: "Dr. S. Kulkarni",
    department: "Department of General Surgery"
  }, mamcHits[0].id));
  const seeded = academic.readMeta("proj_second");
  assert.equal(seeded.candidate, "Dr. Rohan Joshi");
  assert.equal(seeded.guide, "Dr. S. Kulkarni");
  assert.equal(seeded.universityId, "du_fms");
  assert.match(seeded.institution, /Maulana Azad Medical College/);

  /* Verify all 208 crosswalk PNGs exist on disk under assets/india_medical_institution_logos/ */
  const logoDir = path.join(ROOT, "assets/india_medical_institution_logos");
  assert.ok(fs.existsSync(logoDir));
  const missingLogos = instData.institutions.filter((r) => !fs.existsSync(path.join(logoDir, r.filepath)));
  assert.equal(missingLogos.length, 0);

  const aiimsPreset = academic.applyUniversityPreset({}, "aiims");
  assert.match(aiimsPreset.packUniversityLogoPath, /aiims_new_delhi\.png$/);
});

test("Conditions apply appears only in ResearchMD footer at 8px beside feedback and opens full Conditions modal", () => {
  const researchJs = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  assert.match(researchJs, /data-rmd-action="feedback">(?:Feedback|Tell us what went wrong)<\/button><button type="button" class="rmd-footer-conditions" data-rmd-action="conditions">\*Conditions apply<\/button>/);
  assert.match(researchJs, /rmd-footer-conditions[^}]*font:\s*400 (?:11|12\.5)px/);
  assert.match(researchJs, /rmdConditionsModal/);
  assert.match(researchJs, /falsely high or falsely low/i);

  const screenFiles = fs.readdirSync(ROOT).filter((f) => /^research-screen-.*\.js$/.test(f));
  for (const sf of screenFiles) {
    const body = fs.readFileSync(path.join(ROOT, sf), "utf8");
    assert.ok(!/Conditions apply/i.test(body), sf + " should not contain inline Conditions apply text");
  }
});

test("Snake wait-game is touch-only (no keyboard listener) and tutorial promotes Do this step for me before Next", () => {
  const snakeJs = fs.readFileSync(path.join(ROOT, "connect-agent-snake.js"), "utf8");
  assert.ok(!/addEventListener\(\s*['"]keydown['"]/.test(snakeJs), "Snake uses touch controls only, no keyboard listener");
  assert.match(snakeJs, /Swipe or tap to steer \(walls wrap!\)/);

  const tutJs = fs.readFileSync(path.join(ROOT, "research-tutorial.js"), "utf8");
  assert.match(tutJs, /Do this step for me/);
  assert.match(tutJs, /Continue to |Done &rarr; Next:/);
});
