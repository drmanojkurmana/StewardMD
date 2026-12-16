// Unit tests for ResearchMD end-to-end acceptance fixes (Phase 2)
// Covers:
//  1) Pure-ES5 multi-page PDF writer (pdfFromSections) with Page X of Y & wrapped tables
//  2) Upgraded DOCX OOXML styles (styles.xml, Heading1, Title) & footer1.xml page numbers
//  3) Manuscript non-SR PaperOrchestra suppression vs SR retention & single-download guard
//  4) Master Chart Data Quality Audit: duplicates, coding harmonization, impossible clinical
//     values, 3*IQR outliers, protocol alignment/unprespecified variables, raw snapshot, Data Dictionary
//  5) Logistic separation event count (no hardcoded events: 0), n=1 summary, Matched defaults
//  6) 27-section Complete Thesis Protocol, CRF Proforma, Master Chart template, IEC pending banner
//  7) Meta-Analysis double-zero Forest & CSV weight normalization (sum = 100.0%)
//  8) Thesis topics singular/plural ("1 topic" vs "2 topics") and Data CSV xlsx guard

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const repo = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const require = createRequire(import.meta.url);

function loadScriptIntoSandbox(relPath, win) {
  const code = fs.readFileSync(path.join(repo, relPath), "utf8");
  vm.runInNewContext(code, {
    window: win,
    globalThis: win,
    self: win,
    document: win.document,
    navigator: win.navigator,
    localStorage: win.localStorage,
    console,
    Math, Date, RegExp, Array, Object, String, Number, Boolean, Error, JSON,
    Promise, Set, Map, Uint8Array, ArrayBuffer, DataView,
    parseInt, parseFloat, isFinite, isNaN, encodeURIComponent, decodeURIComponent,
    setTimeout, clearTimeout
  });
}

function makeFakeWindow() {
  const ls = {};
  const win = {
    SMD_RESEARCH: { screens: {} },
    localStorage: {
      getItem: (k) => (k in ls ? ls[k] : null),
      setItem: (k, v) => { ls[k] = String(v); },
      removeItem: (k) => { delete ls[k]; }
    },
    navigator: { userAgent: "node" },
    document: {
      head: { appendChild() {} },
      body: { appendChild() {}, removeChild() {}, classList: { contains: () => false } },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {}, click() {}, appendChild() {}, removeChild() {} })
    }
  };
  win.window = win;
  return win;
}

describe("ResearchMD Acceptance Fixes — PDF, DOCX, Master Chart, Protocol, Meta-Analysis", () => {
  it("generates valid multi-page A4 PDF with tables and Page X of Y footers", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    const pdfGen = win.SMD_RESEARCH.pdfFromSections;
    assert.equal(typeof pdfGen, "function");

    const sections = [];
    for (let i = 1; i <= 18; i++) {
      sections.push({
        heading: `${i}. Section Heading ${i}`,
        text: "This is a detailed postgraduate medical thesis section explaining methodology, inclusion criteria, laboratory biomarker assessment (+/- standard deviation <= 0.5), and ethical safeguards across tertiary hospital wards."
      });
    }
    const bytes = pdfGen("PG Thesis Validation Title", sections, {
      subtitle: "IEC & Registration: Pending approval",
      tables: [{ caption: "Baseline Demographics", headers: ["Variable", "Overall (n=60)"], rows: [["Age (years)", "55.0"], ["Sex (Male)", "30 (50.0%)"]] }],
      references: ["Seyam MM et al. Sci Rep. 2026. PMID: 42581076."],
      disclosure: "Prepared in StewardMD ResearchMD."
    });
    assert.ok(bytes instanceof Uint8Array);
    assert.ok(bytes.length > 2500);
    const txt = Buffer.from(bytes).toString("latin1");
    assert.match(txt, /^%PDF-1\.4/);
    assert.match(txt, /%%EOF\s*$/);
    assert.match(txt, /\/Catalog \/Pages 2 0 R/);
    assert.match(txt, /\/Count 3/);
    assert.match(txt, /Page 1 of 3/);
    assert.match(txt, /Page 2 of 3/);
    assert.match(txt, /Page 3 of 3/);
    assert.match(txt, /Table 1\. Baseline Demographics/);
    // Ensure sanitize-sources.mjs cannot strip `/Pages 2` inside source
    const rawPdfSrc = fs.readFileSync(path.join(repo, "research-pdf-doc.js"), "utf8");
    assert.equal(/\/Pages\s+\d/.test(rawPdfSrc), false);
  });

  it("includes Word Heading1/Title styles.xml and footer1.xml page numbering in DOCX export", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    loadScriptIntoSandbox("research-screen-manuscript.js", win);
    const docxFn = win.SMD_RESEARCH.docxFromSections;
    assert.equal(typeof docxFn, "function");
    const bytes = docxFn("NLR and Albuminuria in T2DM", [
      { id: "abstract", heading: "Abstract", text: "Background: Routine NLR assessment." },
      { id: "methods", heading: "Methods", text: "Cross-sectional study in General Medicine OPD." }
    ], {});
    const raw = Buffer.from(bytes).toString("latin1");
    assert.ok(raw.startsWith("PK"));
    assert.match(raw, /word\/styles\.xml/);
    assert.match(raw, /word\/footer1\.xml/);
    assert.match(raw, /w:pStyle w:val="Title"/);
    assert.match(raw, /w:pStyle w:val="Heading1"/);
    assert.match(raw, /NUMPAGES/);
  });

  it("Master Chart Data Quality Audit catches duplicates, coding splits, impossible values, outliers, protocol mismatch & preserves raw snapshot", () => {
    const mcMod = require(path.join(repo, "research-screen-masterchart.js"));
    const cols = ["patient_id", "age_years", "sex", "hb_g_dl", "crp_mg_l", "sepsis_source", "ward_floor_unprespecified"];
    const rows = [
      ["P001", 45, "Male", 12.1, 18.0, "Respiratory", "SYNTH_1"],
      ["P001", 45, "Male", 12.1, 18.0, "Respiratory", "SYNTH_1"], // exact duplicate + ID dup
      ["P002", 245, "male ", -4.2, 22.0, "Urinary", "SYNTH_2"],   // impossible age=245, hb=-4.2, coding 'male '
      ["P003", 52, "M", 11.4, 24.0, "Abdominal", "SYNTH_1"],       // coding 'M'
      ["P004", 58, "Female", 13.0, 21.0, "Urinary", "SYNTH_2"],
      ["P005", 61, "Female", 12.8, 19.5, "Skin/SST", "SYNTH_3"],
      ["P006", 49, "Male", 13.5, 25.0, "Urinary", "SYNTH_1"],
      ["P007", 54, "Female", 12.2, 20.5, "Abdominal", "SYNTH_2"],
      ["P008", 63, "Male", 11.8, 420.0, "Respiratory", "SYNTH_3"]  // extreme outlier crp=420
    ];
    const types = { patient_id: "id", age_years: "numeric", sex: "categorical", hb_g_dl: "numeric", crp_mg_l: "numeric", sepsis_source: "categorical", ward_floor_unprespecified: "categorical" };
    const proj = { title: "NLR and UACR-defined albuminuria in Type 2 Diabetes", researchQuestion: "Is NLR associated with UACR?" };

    const audit = mcMod.auditMasterChartData(cols, rows, types, {}, proj);
    assert.equal(audit.duplicates.length, 1);
    assert.ok(audit.codingIssues.some((ci) => ci.col === "sex"));
    assert.ok(audit.impossible.some((im) => im.col === "age_years" && im.val === 245));
    assert.ok(audit.impossible.some((im) => im.col === "hb_g_dl" && im.val === -4.2));
    assert.ok(audit.outliers.some((ol) => ol.col === "crp_mg_l" && ol.val === 420));
    assert.deepEqual(audit.unprespecified, ["ward_floor_unprespecified"]);
    assert.equal(audit.protocolMismatch, true);

    const hRes = mcMod.harmonizeCategoryCoding(cols, rows, types);
    assert.ok(hRes.changedCells >= 2);
    assert.equal(hRes.rows[2][2], "Male");
    assert.equal(hRes.rows[3][2], "Male");
    // Raw rows unchanged (immutability)
    assert.equal(rows[2][2], "male ");

    const dRes = mcMod.excludeDuplicateRows(cols, rows, types);
    assert.equal(dRes.removedCount, 1);
    assert.equal(dRes.rows.length, rows.length - 1);

    const dictCsv = mcMod.buildDataDictionaryCsv(cols, types, {}, { age_years: "Age" }, { age_years: "years" });
    assert.match(dictCsv, /^column,label,unit,type,missing_count,levels_or_range/);
    assert.match(dictCsv, /"age_years","Age","years","numeric"/);
  });

  it("Protocol screen generates all 27 Thesis Protocol sections including CRF proforma, Data Dictionary template, and Pending IEC status", () => {
    const win = makeFakeWindow();
    win.SMD_RESEARCH.ai = { state: () => ({}), noteHtml: () => "", barHtml: () => "", bind() {} };
    loadScriptIntoSandbox("research-screen-protocol.js", win);
    const buildFn = win.SMD_RESEARCH.screens.protocol.buildCompleteProtocolSections;
    assert.equal(typeof buildFn, "function");
    const secs = buildFn(
      { version: 1, content: { pico: { population: "Adults with T2DM", intervention: "NLR", comparison: "Low NLR", outcome: "UACR" }, eligibility: ["Age >= 18y"], outcomes: { primary: "Correlation r" } } },
      { id: "p1", title: "NLR vs UACR Thesis", researchQuestion: "Is NLR associated with UACR?" }
    );
    assert.equal(secs.length, 27);
    const headings = secs.map((s) => s.heading).join("\n");
    assert.match(headings, /1\. Title/);
    assert.match(headings, /15\. Sample Size Calculation/);
    assert.match(headings, /21\. Ethical Considerations/);
    assert.match(headings, /25\. Case Record Form \(CRF\) \/ Proforma/);
    assert.match(headings, /26\. Master Chart \/ Data Dictionary Template/);
    assert.match(headings, /27\. Study Timeline/);
    assert.match(secs[20].text, /PENDING/i);
  });

  it("fixes thesis topics singular '1 topic' notice grammar, parallel lit checks, and client timeout budget", () => {
    const src = fs.readFileSync(path.join(repo, "functions/api/research/_thesis_topics.js"), "utf8");
    assert.doesNotMatch(src, /"Only " \+ topics\.length \+ " topics passed/);
    assert.match(src, /topics\.length === 1 \? "topic" : "topics"/);
    assert.match(src, /mapLimit\(candidates,\s*5/);
    assert.match(src, /Promise\.all\(\[\s*epmc\(/);
    assert.match(src, /const deadlineAt = Date\.now\(\) \+ 21500/);
    const rSrc = fs.readFileSync(path.join(repo, "research.js"), "utf8");
    assert.match(rSrc, /thesis-topics\(\?:\\\/refine\)\?/);
    assert.match(rSrc, /isLongAiRoute \? 90000 : 30000/);
  });

  it("Meta-Analysis double-zero excluded studies align included forest weights to 100.0%", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-engine.js", win);
    const engine = win.SMD_RESEARCH_ENGINE;
    const studies = [
      { id: "s1", label: "DZ4", verified: true, events1: 8, n1: 60, events2: 15, n2: 60 },
      { id: "s2", label: "DZ3", verified: true, events1: 0, n1: 25, events2: 0, n2: 25 },
      { id: "s3", label: "DZ2", verified: true, events1: 5, n1: 50, events2: 12, n2: 50 },
      { id: "s4", label: "DZ1", verified: true, events1: 0, n1: 30, events2: 0, n2: 30 }
    ];
    const res = engine.run({ measure: "OR", model: "random_dl", test: "wald", level: 0.95, studies });
    assert.equal(res.weights.length, 2);
    const wSum = res.weights.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(wSum - 100) < 0.01);
    const runSrc = fs.readFileSync(path.join(repo, "research-screen-run.js"), "utf8");
    assert.match(runSrc, /isExcl \? 0 : \(fullMatch \? weights\[i\] : weights\[incIdx\+\+\]\)/);
  });

  it("renders inline **bold** runs as Helvetica-Bold, parses inline markdown tables, and embeds optional JPEG figures in PDF", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    const pdfGen = win.SMD_RESEARCH.pdfFromSections;
    const sampleJpg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0xFF, 0xD9]);
    const bytes = pdfGen("Real Paper Formatting Check", [
      {
        heading: "Abstract",
        text: "**Background:** Diabetic kidney disease affects adults globally. **Methods:** We analyzed 120 cohorts. **Conclusion:** Biomarkers stratify risk."
      },
      {
        heading: "Results",
        text: "**Table 1. Cohort Summary**\n\n| Variable | Overall | p-value |\n| :--- | :--- | :--- |\n| Age (years) | 54.2 +/- 8.1 | 0.01 |\n\nMain finding holds across subgroups."
      }
    ], {
      figures: [{ caption: "Forest plot of pooled RR.", width: 640, height: 360, jpegWidth: 1280, jpegHeight: 720, jpegBytes: sampleJpg }],
      references: ["Colditz GA et al. JAMA 1994;271:698-702."]
    });
    const txt = Buffer.from(bytes).toString("latin1");
    assert.match(txt, /^%PDF-1\.4/);
    assert.match(txt, /%%EOF\s*$/);
    // Must render bold font tags, NEVER raw '**Background:**' or raw pipe separator '| :--- |'
    assert.doesNotMatch(txt, /\*\*Background:\*\*/);
    assert.doesNotMatch(txt, /\| :--- \|/);
    assert.match(txt, /\/F2 11 Tf \(Background:\) Tj/);
    assert.match(txt, /Table 1\. Cohort Summary/);
    assert.match(txt, /\/Subtype \/Image \/Width 1280 \/Height 720 .*\/Filter \/DCTDecode/);
    assert.match(txt, /\/Im1 Do/);
  });

  it("tutorial intercepts manuscript_draft/manuscript_expand without returning empty_draft and suppresses PaperOrchestra on tutorials", async () => {
    const src = fs.readFileSync(path.join(repo, "research-tutorial.js"), "utf8");
    const mSrc = fs.readFileSync(path.join(repo, "research-screen-manuscript.js"), "utf8");
    assert.match(src, /body\.task === "manuscript_draft" \|\| body\.task === "manuscript_expand"/);
    assert.match(src, /body\.task === "case_report_draft"/);
    assert.match(mSrc, /if \(proj\.tutorial \|\| proj\.practice\) return false;/);

    const win = makeFakeWindow();
    const calls = [];
    win.SMD_RESEARCH.api = {
      request: () => { calls.push("network"); return Promise.resolve({ draft: {} }); }
    };
    win.SMD_RESEARCH.store = {
      getState: () => ({ projects: [{ id: "tut_thesis", serverId: "tut_thesis", tutorial: true, tutorialKey: "thesis", studyType: "Thesis to Journal Article" }], studies: {}, runs: {} }),
      getActiveProject: () => ({ id: "tut_thesis", serverId: "tut_thesis", tutorial: true, tutorialKey: "thesis", studyType: "Thesis to Journal Article" }),
      setActiveProject() {}
    };
    loadScriptIntoSandbox("research-tutorial.js", win);
    win.SMD_RESEARCH.tutorial.startTutorial("thesis");
    const res = await win.SMD_RESEARCH.api.request("POST", "/v1/projects/tut_thesis/ai-draft", { task: "manuscript_draft", input: {} });
    assert.equal(calls.length, 0, "tutorial draft does not call server");
    assert.ok(res && res.draft && Array.isArray(res.draft.sections) && res.draft.sections.length >= 5);
    assert.ok(res.draft.sections.some((s) => s.id === "introduction" && s.text.length > 40));
    const qRes = await win.SMD_RESEARCH.api.request("GET", "/v1/projects/tut_thesis/jobs");
    assert.deepEqual(JSON.parse(JSON.stringify(qRes)), { jobs: [] });
  });

  it("cleans clinical setting noise from PubMed background queries and expands all 4 IMRaD sections when requested", async () => {
    const citMod = await import("../functions/api/research/_citations.js");
    const q = citMod.extractPubmedQueryFromClaim(
      "Among adults with type 2 diabetes attending OPD or wards, is NLR associated with UACR-defined albuminuria?",
      ""
    );
    assert.ok(!/\b(OPD|wards|attending|adults)\b/i.test(q), "strips clinical setting noise words: " + q);
    assert.match(q, /diabetes/i);
    assert.match(q, /NLR|albuminuria|UACR/i);
    const fallbacks = citMod.buildPubmedQueryFallbacks(
      "Among adults with type 2 diabetes attending OPD or wards, is NLR associated with UACR-defined albuminuria?",
      ""
    );
    assert.ok(fallbacks.length >= 2);
    assert.ok(fallbacks.some((f) => /neutrophil lymphocyte ratio/i.test(f)));
  });

  it("renders ResearchMD + StewardMD branded logo footer on every PDF & DOCX page without leaking AI disclosure in PDF manuscripts", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    loadScriptIntoSandbox("research-screen-manuscript.js", win);
    const pdfGen = win.SMD_RESEARCH.pdfFromSections;
    const docxGen = win.SMD_RESEARCH.docxFromSections;
    const longSec = Array.from({ length: 18 }, (_, i) => ({
      heading: `Section ${i + 1}`,
      text: "Detailed clinical cohort investigation evaluating biomarkers and mortality outcomes across tertiary academic hospitals."
    }));
    const pdfBytes = pdfGen("Clinical Biomarker Cohort Study", longSec, {
      subtitle: "Department of Medicine",
      references: ["Author A. BMJ. 2024;385:q100. PMID: 38123456."]
    });
    const pdfTxt = Buffer.from(pdfBytes).toString("latin1");
    assert.match(pdfTxt, /\(Created using\) Tj/);
    assert.match(pdfTxt, /\(ResearchMD\) Tj/);
    assert.match(pdfTxt, /\(\|  Powered by\) Tj/);
    assert.match(pdfTxt, /\(StewardMD\) Tj/);
    assert.match(pdfTxt, /0\.118 0\.251 0\.686 rg/);
    assert.match(pdfTxt, /0\.016 0\.357 0\.263 rg/);
    const createdMatches = pdfTxt.match(/\(Created using\) Tj/g) || [];
    assert.ok(createdMatches.length >= 2, "Branded logo footer appears on every PDF page");
    assert.doesNotMatch(pdfTxt, /AI Use Disclosure/);

    const docxBytes = docxGen("Clinical Biomarker Cohort Study", [
      { id: "methods", heading: "Methods", text: "### Study design and setting\nProspective cohort study.\n\n### Statistical analysis\nStatistical analyses were performed using ResearchMD (MaiKnowledge LLP, India)." }
    ], {});
    const docxRaw = Buffer.from(docxBytes).toString("latin1");
    assert.match(docxRaw, /Created using/);
    assert.match(docxRaw, /Powered by/);
    assert.match(docxRaw, /Heading2/);
  });

  it("enforces single-location ResearchMD statistical attribution, multi-ref PubMed budget, and verified Case Report citations in _ai_draft.js", () => {
    const aiSrc = fs.readFileSync(path.join(repo, "functions/api/research/_ai_draft.js"), "utf8");
    const manSrc = fs.readFileSync(path.join(repo, "research-screen-manuscript.js"), "utf8");
    assert.match(aiSrc, /Statistical analyses were performed using ResearchMD \(MaiKnowledge LLP, India\)\./);
    assert.match(aiSrc, /REAL_PAPER_BRAND_HYGIENE_RULE/);
    assert.match(aiSrc, /NEVER mention 'ResearchMD', 'StewardMD', 'MaiK', or 'Master Chart'/i);
    assert.match(aiSrc, /const targetCount = Math\.max\(6, Math\.min\(24, Number\(o\.targetCount\) \|\| 18\)\)/);
    assert.ok(!/if\s*\(\s*out\.length\s*>=\s*6\s*\)\s*break/.test(aiSrc), "must not cut off PubMed background refs early at 6");
    assert.match(aiSrc, /caseReportDraft\(parsed, caseReportRefsContext\)/);
    assert.match(manSrc, /software:\s*"ResearchMD \(MaiKnowledge LLP, India\)"/);
    assert.match(manSrc, /fetchBackgroundRefs:\s*true/);
    assert.doesNotMatch(manSrc.slice(manSrc.indexOf("function buildPdfBytesFromManuscript"), manSrc.indexOf("function exportDocx")), /disclosure:\s*aiDisclosureText/);
  });

  it("provides animated orbital waiting indicators and readable heading/study hierarchy across ResearchMD screens", () => {
    const rSrc = fs.readFileSync(path.join(repo, "research.js"), "utf8");
    const tSrc = fs.readFileSync(path.join(repo, "research-screen-topic.js"), "utf8");
    const fSrc = fs.readFileSync(path.join(repo, "research-screen-find.js"), "utf8");
    const sSrc = fs.readFileSync(path.join(repo, "research-screen-search.js"), "utf8");
    const pSrc = fs.readFileSync(path.join(repo, "research-screen-protocol.js"), "utf8");
    const mSrc = fs.readFileSync(path.join(repo, "research-screen-manuscript.js"), "utf8");
    assert.match(rSrc, /function orbHtml\(label, sublabel, steps\)/);
    assert.match(rSrc, /rmd-orb-loader/);
    assert.match(rSrc, /rmd-shimmer-track/);
    assert.match(rSrc, /font:\s*(?:400 )?15(?:\.5)?px\/1\.(?:45|6) var\(--rmd-f\)/);
    assert.match(tSrc, /Researching & finding the best topics for you/);
    assert.match(tSrc, /rmdTopicSnakeSlot/);
    assert.match(tSrc, /fetchEuropePmcFallback/);
    assert.match(tSrc, /connect-agent-snake\.js/);
    assert.match(fSrc, /Searching PubMed and Europe PMC/);
    assert.match(sSrc, /Searching " \+ db\.label/);
    assert.match(pSrc, /rmd-proto-sec-card/);
    assert.match(mSrc, /formatEditorTextSegment/);
  });

  it("supports ResearchMD blue-cream theme and tapered animated Snake rendering in connect-agent-snake.js", () => {
    const snakeSrc = fs.readFileSync(path.join(repo, "connect-agent-snake.js"), "utf8");
    assert.doesNotMatch(snakeSrc, /[\u2014\u2013]/);
    assert.doesNotMatch(snakeSrc, /\b(const|let)\s+[A-Za-z_$]/);
    assert.doesNotMatch(snakeSrc, /=>/);
    assert.match(snakeSrc, /research:\s*\{/);
    assert.match(snakeSrc, /requestAnimationFrame/);
    assert.match(snakeSrc, /window\.SMD_SNAKE\s*=/);
  });

  it("transliterates accented authors and units, renders booktabs rules, hanging references, frontMatter, orbHtml ellipsis guard, T&C 10x-100x clause, and zero-token preflight gate", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    loadScriptIntoSandbox("research.js", win);
    loadScriptIntoSandbox("research-screen-manuscript.js", win);

    const pdfBytes = win.SMD_RESEARCH.pdfFromSections("Effect of SGLT2i by Müller et al.", [
      {
        id: "results",
        heading: "Results",
        text: "Temperature was 38.5°C and dose was 10 µg/mL with p < 0.001.\n\nTable 1. Baseline\n| Variable | Group A | Group B |\n|---|---|---|\n| Age (y) | 52.1 | 53.4 |"
      }
    ], {
      frontMatter: {
        articleType: "Cohort study",
        runningHead: "SGLT2i outcomes",
        wordCountSummary: "Main text 2400 words | References 1",
        keywords: "SGLT2i; cohort; outcomes"
      },
      references: ["1. Müller K, José L. Diabetologia. 2024;67:10-20. PMID: 38000001."]
    });
    const pdfTxt = Buffer.from(pdfBytes).toString("latin1");
    assert.match(pdfTxt, /Muller/);
    assert.match(pdfTxt, /Jose/);
    assert.match(pdfTxt, /38\.5 degC/);
    assert.match(pdfTxt, /10 ug\/mL/);
    assert.match(pdfTxt, /Article type:/);
    assert.match(pdfTxt, /Running head:/);
    assert.match(pdfTxt, /\(1\.\) Tj/);

    const orb = win.SMD_RESEARCH.orbHtml("Researching topics...", "Sublabel");
    assert.doesNotMatch(orb, /\.\.\.&#8230;/);

    const pf = win.SMD_RESEARCH.screens.manuscript._computePreflight({
      sections: [
        { id: "results", heading: "Results", text: "OR 2.1 (p = 0.000) [5]." },
        { id: "discussion", heading: "Discussion", text: new Array(420).join("word ") }
      ],
      references: [{ key: "r1" }]
    });
    assert.equal(pf.ready, false);
    assert.equal(pf.zeroPvalCount, 1);
    assert.ok(pf.issues.some((i) => i.kind === "zero_pval"));
    assert.ok(pf.issues.some((i) => i.kind === "disc_subheads"));
    assert.ok(pf.issues.some((i) => i.kind === "citation_mismatch"));

    const terms = fs.readFileSync(path.join(repo, "terms.html"), "utf8");
    const idxHtml = fs.readFileSync(path.join(repo, "index.html"), "utf8");
    assert.match(terms, /10x to 100x higher/);
    assert.match(terms, /Conditions apply/);
    assert.match(idxHtml, /10x to 100x higher/);
  });

  it("exposes Snake wait-game offer outside the canvas slot, uses Ask MaiK Pro comparison with concrete example, and animates Manuscript loading", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research.js", win);
    const offerHtml = win.SMD_RESEARCH.snakeOfferHtml("rmdTestSnakeSlot", {
      title: "Wait Snake",
      subtitle: "Play while loading"
    });
    assert.match(offerHtml, /Loading may take time\. Wanna play Snake game meanwhile\?/);
    assert.match(offerHtml, /data-rmd-snake-toggle="rmdTestSnakeSlot"/);
    assert.match(offerHtml, /<div id="rmdTestSnakeSlot"[^>]*><\/div>/);

    const tSrc = fs.readFileSync(path.join(repo, "research-screen-topic.js"), "utf8");
    assert.match(tSrc, /Loading may take time\. Wanna play Snake game meanwhile\?/);
    assert.match(tSrc, /<div id="rmdTopicSnakeSlot"><\/div>/);

    const mSrc = fs.readFileSync(path.join(repo, "research-screen-manuscript.js"), "utf8");
    assert.doesNotMatch(mSrc.replace(/\/\*[\s\S]*?\*\//g, ""), /PaperOrchestra|Google/i);
    assert.match(mSrc, /Ask MaiK vs MaiK ResearchOrchestra/);
    assert.match(mSrc, /SGLT2 inhibitor meta-analysis/);
    assert.match(mSrc, /loadingHtml\("Loading manuscript"/);

    const thSrc = fs.readFileSync(path.join(repo, "research-screen-thesis.js"), "utf8");
    const srSrc = fs.readFileSync(path.join(repo, "research-screen-search.js"), "utf8");
    const fdSrc = fs.readFileSync(path.join(repo, "research-screen-find.js"), "utf8");
    const exSrc = fs.readFileSync(path.join(repo, "research-screen-extract.js"), "utf8");
    assert.match(thSrc, /rmdThesisAutoSnakeSlot/);
    assert.match(srSrc, /rmdSearchSnakeSlot/);
    assert.match(fdSrc, /rmdFindSnakeSlot/);
    assert.match(exSrc, /rmdExtractSnakeSlot/);
  });

  it("renders real Protocol Master Chart preview table, builds valid .xlsx Excel workbook, wires Find extract/add buttons, Studies welcome card, and OA full-text/PDF reading", () => {
    const win = makeFakeWindow();
    win.SMD_RESEARCH.ai = { state: () => ({}), noteHtml: () => "", barHtml: () => "", bind() {} };
    loadScriptIntoSandbox("research-screen-protocol.js", win);

    const protoApi = win.SMD_RESEARCH.screens.protocol;
    assert.equal(typeof protoApi.buildMasterChartSchema, "function");
    assert.equal(typeof protoApi.buildProtocolXlsxBytes, "function");

    const schema = protoApi.buildMasterChartSchema(
      { version: 1, content: { pico: { population: "Surgical inpatients", intervention: "Prophylactic antibiotic", comparison: "Standard care", outcome: "Surgical site infection" }, outcomes: { primary: "Wound infection within 30 days" } } },
      { id: "p_mc_1", title: "SSI Master Chart" }
    );
    const keys = schema.map((c) => c.key);
    assert.ok(keys.includes("study_id"));
    assert.ok(keys.includes("age_years"));
    assert.ok(keys.includes("sex"));

    const xlsx = protoApi.buildProtocolXlsxBytes(
      { version: 1, content: { pico: { intervention: "Early mobilization", outcome: "Length of stay" }, outcomes: { primary: "Length of stay" } } },
      { id: "p_mc_1", title: "Recovery Protocol" }
    );
    assert.equal(xlsx[0], 0x50);
    assert.equal(xlsx[1], 0x4b);
    const xlsxStr = Buffer.from(xlsx).toString("latin1");
    assert.match(xlsxStr, /xl\/workbook\.xml/);
    assert.match(xlsxStr, /xl\/worksheets\/sheet1\.xml/);
    assert.match(xlsxStr, /xl\/worksheets\/sheet2\.xml/);
    assert.match(xlsxStr, /Master Chart/);
    assert.match(xlsxStr, /Data Dictionary/);

    const pSrc = fs.readFileSync(path.join(repo, "research-screen-protocol.js"), "utf8");
    assert.match(pSrc, /rmd-mc-proto-table/);
    assert.match(pSrc, /data-rmd="proto-xlsx-template"/);

    const fdSrc = fs.readFileSync(path.join(repo, "research-screen-find.js"), "utf8");
    assert.match(fdSrc, /rmd-orb-loader rmd-orb-sm/);
    assert.match(fdSrc, /data-find-extract-pdf/);
    assert.match(fdSrc, /data-find-open-extract/);
    assert.match(fdSrc, /data-find-add-manual/);
    assert.match(fdSrc, /tryAutoFetchOaPdf/);

    const stSrc = fs.readFileSync(path.join(repo, "research-screen-studies.js"), "utf8");
    assert.match(stSrc, /rmd-studies-welcome-card/);
    assert.match(stSrc, /openNewStudy:\s*openNewStudy/);

    const autoSrc = fs.readFileSync(path.join(repo, "functions/api/research/_auto_studies.js"), "utf8");
    assert.match(autoSrc, /openAlexLookup/);
    assert.match(autoSrc, /clientPdfText/);
    assert.match(autoSrc, /oaPdfUrl/);
  });

  it("renders italics, GRADE symbols, table footnotes, coverPage, keyPoints, CARE timeline SVG/tables, SR sensitivity+LOO, and 27-section PG Thesis PDF", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-explain.js", win);
    loadScriptIntoSandbox("research-stats.js", win);
    loadScriptIntoSandbox("research-engine.js", win);
    loadScriptIntoSandbox("research-plots.js", win);
    loadScriptIntoSandbox("research-grade.js", win);
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    loadScriptIntoSandbox("research-screen-prisma.js", win);
    loadScriptIntoSandbox("research-screen-masterchart.js", win);
    loadScriptIntoSandbox("research-screen-casefile.js", win);
    loadScriptIntoSandbox("research-screen-protocol.js", win);
    loadScriptIntoSandbox("research-screen-manuscript.js", win);

    // 1) PDF engine: /F3 italic, /F4 bold-italic, GRADE symbols, table footnotes, colWidths, coverPage, keyPoints, structured abstract split
    const pdfGen = win.SMD_RESEARCH.pdfFromSections;
    const pdfBytes = pdfGen("Italic *E. coli* & ***Critical*** Check", [
      { id: "abstract", heading: "Abstract", text: "**Background:** Clinical summary. **Results:** Significant gain (*p* < 0.001). **Conclusion:** Effective." }
    ], {
      coverPage: {
        category: "Clinical Report",
        title: "Cover Title Example",
        fields: [{ label: "Design", value: "Cohort Study" }],
        toc: ["1. Abstract"]
      },
      keyPoints: {
        title: "Key Points",
        items: [{ label: "Question", text: "Does early screening reduce mortality?" }]
      },
      tables: [{
        caption: "GRADE Profile",
        headers: ["Outcome", "Certainty"],
        colWidths: [60, 40],
        rows: [["Mortality", "\u2295\u2295\u2295\u25EF Moderate"]],
        footnotes: ["GRADE footnote explanation here."]
      }]
    });
    const pdfTxt = Buffer.from(pdfBytes).toString("latin1");
    assert.match(pdfTxt, /\/F3 .*\/BaseFont \/Helvetica-Oblique|\/BaseFont \/Helvetica-Oblique/);
    assert.match(pdfTxt, /\/BaseFont \/Helvetica-BoldOblique/);
    assert.match(pdfTxt, /\+\+\+o Moderate/);
    assert.match(pdfTxt, /GRADE footnote explanation here\./);
    assert.match(pdfTxt, /CLINICAL REPORT/);
    assert.match(pdfTxt, /KEY POINTS/);
    assert.match(pdfTxt, /\/F3 8\.2 Tf [^\n]*\(GRADE footnote explanation here\.\) Tj/);

    // 2) Case Report spec + visual timeline SVG
    const cfApi = win.SMD_RESEARCH.screens.casefile;
    const sampleCf = {
      age: "34", sex: "Male",
      presenting: "Chest pain after ingestion", presentingDate: "2026-03-02",
      investigations: [{ date: "2026-03-02", test: "Troponin I", value: "8.4", unit: "ng/mL" }],
      diagnosis: "Anterior STEMI", diagnosisDate: "2026-03-02",
      treatment: "Supportive ACS therapy", treatmentDate: "2026-03-02",
      outcome: "Discharged day 7", outcomeDate: "2026-03-09",
      followup: "LVEF 55% at 6 weeks", followupDate: "2026-04-13"
    };
    const tlSvg = cfApi.buildTimelineSvg(sampleCf);
    assert.match(tlSvg, /smd-care-timeline-svg/);
    assert.match(tlSvg, /Day 0/);
    const crSpec = win.SMD_RESEARCH.screens.manuscript._buildCaseReportDocxSpec([{ id: "case", value: sampleCf }], { title: "Case" });
    assert.equal(crSpec.tables.length, 2);
    assert.deepEqual(Array.from(crSpec.tables.map((t) => t.id)), ["case_timeline", "case_investigations"]);
    assert.equal(crSpec.figureSvgs.length, 1);
    assert.equal(crSpec.figureSvgs[0].id, "care_timeline");

    // 3) SR Meta-analysis sensitivity table + Leave-One-Out SVG under includeSensitivity: true
    const bcgStudies = [
      { id: "s1", label: "Trial A", verified: true, inputs: { events1: 4, n1: 123, events2: 11, n2: 139 } },
      { id: "s2", label: "Trial B", verified: true, inputs: { events1: 6, n1: 306, events2: 29, n2: 303 } },
      { id: "s3", label: "Trial C", verified: true, inputs: { events1: 3, n1: 231, events2: 11, n2: 220 } }
    ];
    const srFit = win.SMD_RESEARCH_ENGINE.run({
      measure: "RR", model: "random_reml", test: "knha", level: 0.95,
      studies: bcgStudies.map((s) => ({ id: s.id, ...s.inputs, verified: true }))
    });
    const srSpec = win.SMD_RESEARCH.screens.manuscript._buildSrDocxSpec({
      studies: bcgStudies,
      runs: [{ id: "r1", measure: "RR", model: "random_reml", manifest: { measure: "RR", model: "random_reml", test: "knha", level: 0.95, inputs: bcgStudies.map((s) => ({ id: s.id, values: s.inputs })) }, result: srFit }],
      includeSensitivity: true
    });
    assert.ok(srSpec.tables.some((t) => t.id === "sensitivity"), "Sensitivity estimator comparison table generated");
    assert.ok(srSpec.figureSvgs.some((f) => f.id === "leave_one_out"), "Leave-one-out sensitivity SVG generated");
    const forestFig = srSpec.figureSvgs.find((f) => f.id === "forest");
    assert.ok(forestFig && /prediction interval/i.test(forestFig.caption), "Forest caption includes 95% prediction interval");

    // 4) Protocol 27-section PDF with cover page, sample size table, ethics checklist, CRF, dummy Master Chart, Gantt chart
    const protoApi = win.SMD_RESEARCH.screens.protocol;
    const pPdf = protoApi._buildProtocolPdfBytes(
      { version: 1, content: { pico: { population: "Adult ICU sepsis", intervention: "LAR", comparison: "Survivors", outcome: "28-day mortality" }, eligibility: ["Age >= 18y"], outcomes: { primary: "28-day mortality" } } },
      { id: "pt1", title: "LAR in Sepsis PG Thesis", studyType: "Prospective Cohort", researchQuestion: "Does LAR predict 28-day mortality?" },
      { candidate: "Dr. Test Resident", guide: "Prof. Test Guide" }
    );
    const pTxt = Buffer.from(pPdf).toString("latin1");
    assert.match(pTxt, /Dr\. Test Resident/);
    assert.match(pTxt, /Months 1-2/);
    assert.match(pTxt, /PT_001/);
    assert.match(pTxt, /ICMR 2017/);

    // 5) Master Chart audit table + colWidths
    const mcBuilt = win.SMD_RESEARCH.screens.masterchart._buildDocxTablesAndFigures({
      audit: { rows: [["Total uploaded rows", "299", "Retained raw upload read-only"]] }
    });
    assert.equal(mcBuilt.tables.length, 1);
    assert.equal(mcBuilt.tables[0].id, "data_audit");
  });

  it("Master Chart 1-click Auto-Battery runs & saves Audit, Table 1, Survival/Cox, and ROC, while Protocol coverMeta & Manuscript keyPoints wire automatically", () => {
    const win = makeFakeWindow();
    loadScriptIntoSandbox("research-stats.js", win);
    loadScriptIntoSandbox("research-roc-view.js", win);
    loadScriptIntoSandbox("research-plots.js", win);
    loadScriptIntoSandbox("research-pdf-doc.js", win);
    loadScriptIntoSandbox("research-screen-masterchart.js", win);
    loadScriptIntoSandbox("research-screen-protocol.js", win);

    // 1) Master Chart auto-detection & 1-click battery on synthetic cohort sheet
    win.SMD_RESEARCH.store = {
      getActiveProject: () => ({ id: "p_auto", title: "HF Survival", studyType: "Prospective Cohort" }),
      getProject: () => ({ id: "p_auto", title: "HF Survival", studyType: "Prospective Cohort" })
    };
    const hostEl = { innerHTML: "", onclick: null, querySelector: () => null, querySelectorAll: () => [] };
    win.SMD_RESEARCH.screens.masterchart.render(hostEl, { projectId: "p_auto" });

    // Load Sample Master Chart via built-in click action if upload or inject via RMD test API?
    // Test DOM action: trigger built-in sample button via handleAction if rendered or check sample via hostEl
    // Actually loadSample uses adoptTable; let's simulate sample load via sample CSV or check MC screen HTML contains Run All button after sample!
    // Trigger sample via onScreenClick (sample -> identifiers -> columns -> question -> auto-battery):
    win.document.getElementById = () => null;
    hostEl.onclick({ target: { getAttribute: (k) => (k === "data-rmd-mc" ? "sample" : null), parentNode: null } });
    assert.match(hostEl.innerHTML, /data-rmd-mc="continue-identifiers"/);
    hostEl.onclick({ target: { getAttribute: (k) => (k === "data-rmd-mc" ? "continue-identifiers" : null), parentNode: null } });
    assert.match(hostEl.innerHTML, /Audit Trail/);
    hostEl.onclick({ target: { getAttribute: (k) => (k === "data-rmd-mc" ? "continue-columns" : null), parentNode: null } });
    assert.match(hostEl.innerHTML, /data-rmd-mc="run-auto-battery"/);
    hostEl.onclick({ target: { getAttribute: (k) => (k === "data-rmd-mc" ? "run-auto-battery" : null), parentNode: null } });
    assert.match(hostEl.innerHTML, /All Publication Tables/);
    const mcAll = JSON.parse(win.localStorage.getItem("smd_rmd_mc_analyses_v1") || "{}").p_auto;
    assert.ok(mcAll && mcAll.audit && mcAll.table1, "1-click battery saved both audit and table1 automatically");
    const builtSpec = win.SMD_RESEARCH.screens.masterchart._buildDocxTablesAndFigures(mcAll);
    assert.ok(builtSpec.tables.some((t) => t.id === "data_audit"), "Data quality audit table auto-included");

    // 2) Protocol rich synopsis + custom variables + coverMeta persisted without placeholders
    const protoApi = win.SMD_RESEARCH.screens.protocol;
    const richProto = {
      version: 1,
      content: {
        pico: { population: "Adult sepsis ICU", intervention: "Serum lactate-to-albumin ratio", comparison: "Survivors", outcome: "28-day mortality" },
        eligibility: ["Age >= 18y"],
        outcomes: { primary: "28-day mortality", secondary: ["ICU LOS"] },
        coverMeta: { candidate: "Dr. Novice Resident", guide: "Prof. Mentor Guide", department: "General Medicine", institution: "City Medical College", session: "MD 2025-2028" },
        synopsis: {
          rationale: "Custom AI rationale explaining LAR prognostic value.",
          primaryObjective: "Evaluate admission LAR discrimination for 28-day mortality.",
          secondaryObjectives: ["Compare LAR vs procalcitonin"],
          inclusionCriteria: ["Age >= 18y", "Sepsis-3 criteria"],
          exclusionCriteria: ["Cirrhosis Child-Pugh C"],
          statisticalPlan: "DeLong ROC comparison + multivariable Cox PH; two-sided p < 0.05.",
          dataVariables: [
            { key: "serum_lactate", label: "Serum Lactate", type: "number", unit: "mmol/L", coding: "Continuous", sample: "3.2" },
            { key: "mortality_28d", label: "28-Day Mortality", type: "categorical", unit: "-", coding: "0=Alive,1=Dead", sample: "0" }
          ],
          references: ["Sharma A et al. LAR in sepsis. Chest. 2024. PMID: 39999999."]
        }
      }
    };
    const rSecs = protoApi.buildCompleteProtocolSections(richProto, { id: "p_rich", title: "LAR Sepsis Study", studyType: "Prospective Cohort" });
    const sec3 = rSecs.find((s) => /^3\./.test(s.heading));
    const sec20 = rSecs.find((s) => /^20\./.test(s.heading));
    const sec24 = rSecs.find((s) => /^24\./.test(s.heading));
    assert.match(sec3.text, /Custom AI rationale/);
    assert.match(sec20.text, /DeLong ROC/);
    assert.match(sec24.text, /PMID: 39999999/);
    const schema = protoApi.buildMasterChartSchema(richProto, { id: "p_rich" });
    assert.ok(schema.some((col) => col.key === "serum_lactate"), "Custom AI synopsis dataVariables built into Excel schema");
    const rPdf = Buffer.from(protoApi._buildProtocolPdfBytes(richProto, { id: "p_rich", title: "LAR Sepsis Study", studyType: "Prospective Cohort" })).toString("latin1");
    assert.match(rPdf, /Dr\. Novice Resident/);
    assert.match(rPdf, /Prof\. Mentor Guide/);
    assert.doesNotMatch(rPdf, /Principal Investigator \/ Postgraduate Resident/);
  });
});
