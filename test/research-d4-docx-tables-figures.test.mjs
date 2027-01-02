import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

import PLOTS from "../research-plots.js";
import ENGINE from "../research-engine.js";
import GRADE from "../research-grade.js";

const repo = fileURLToPath(new URL("../", import.meta.url));

function parseZipEntries(bytes) {
  const buf = Buffer.from(bytes);
  const entries = {};
  let off = 0;
  while (off + 30 <= buf.length) {
    if (buf.readUInt32LE(off) !== 0x04034b50) break;
    const comp = buf.readUInt16LE(off + 8);
    const csize = buf.readUInt32LE(off + 18);
    const nlen = buf.readUInt16LE(off + 26);
    const elen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nlen).toString("utf8");
    const dataStart = off + 30 + nlen + elen;
    const raw = buf.subarray(dataStart, dataStart + csize);
    entries[name] = comp === 8 ? inflateRawSync(raw) : raw;
    off = dataStart + csize;
  }
  return entries;
}

function bootManuscriptEnv() {
  const storage = new Map();
  const idb = new Map();
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, Uint8Array, Array, Object, Math, Date, Number, String, Boolean, RegExp, JSON, Promise, Error,
    encodeURIComponent, decodeURIComponent, escape, unescape, parseInt, parseFloat, isFinite, isNaN
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); }
  };
  ctx.RMDStore = {
    get: async (pid, kind, id) => idb.get(`${pid}|${kind}|${id}`) || null,
    put: async (pid, kind, id, val) => { idb.set(`${pid}|${kind}|${id}`, val); }
  };
  ctx.document = {
    head: { appendChild() {} },
    body: { contains: () => false },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {} }),
    addEventListener() {},
    removeEventListener() {}
  };
  ctx.SMD = {
    screens: {},
    store: {
      getState: () => ({ runs: {} }),
      getActiveProject: () => ({ id: "p1", serverId: "p1", title: "Test Review", studyType: "systematic_review" }),
      getProject: () => ({ id: "p1", serverId: "p1", title: "Test Review", studyType: "systematic_review" }),
      getStudies: () => []
    },
    api: { request: () => Promise.resolve(null) },
    p2: {
      reasonLabel: (code) => String(code || "Excluded"),
      fileSlug: (s, fb) => String(s || fb || "file").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    },
    ai: { state: () => ({}) }
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.SMD_RESEARCH_PLOTS = PLOTS;
  ctx.SMD_RESEARCH_ENGINE = ENGINE;
  ctx.SMD_RESEARCH_GRADE = GRADE;

  createContext(ctx);
  runInContext(readFileSync(repo + "research-explain.js", "utf8"), ctx);
  runInContext(readFileSync(repo + "research-stats.js", "utf8"), ctx);
  runInContext(readFileSync(repo + "research-screen-prisma.js", "utf8"), ctx);
  runInContext(readFileSync(repo + "research-screen-masterchart.js", "utf8"), ctx);
  runInContext(readFileSync(repo + "research-screen-manuscript.js", "utf8"), ctx);
  return { ctx, storage, idb };
}

test("PLOTS.kmSvg renders well-formed SVG with survival paths, censoring ticks, log-rank subtitle, and aligned numbers at risk", () => {
  const km = {
    groups: [
      {
        name: "1",
        n: 194,
        nEvents: 62,
        steps: [
          { t: 10, survival: 0.95, events: 10, censored: 2 },
          { t: 100, survival: 0.78, events: 30, censored: 10 },
          { t: 200, survival: 0.65, events: 22, censored: 20 }
        ]
      },
      {
        name: "0",
        n: 105,
        nEvents: 34,
        steps: [
          { t: 20, survival: 0.94, events: 6, censored: 1 },
          { t: 150, survival: 0.72, events: 28, censored: 15 }
        ]
      }
    ]
  };
  const svg = PLOTS.kmSvg(km, {
    theme: "light",
    title: "Kaplan-Meier Survival Curve by Sex",
    timeLabel: "Follow-up time (days)",
    groupLabels: { "1": "men", "0": "women" },
    logRank: { ok: true, chi2: 0.004, df: 1, p: 0.95 }
  });
  assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
  assert.match(svg, /Kaplan-Meier Survival Curve by Sex/);
  assert.match(svg, /Log-rank chi-square = 0\.00, df = 1, p = 0\.95/);
  assert.match(svg, /Number at risk/);
  assert.match(svg, /men \(n=194, 62 ev\)/);
  assert.match(svg, /women \(n=105, 34 ev\)/);
  assert.match(svg, /<path d="M /);
  assert.doesNotMatch(svg, /var\(--/);
});

test("buildDocxBytes embeds real Word tables (<w:tbl>) and Uint8Array PNG figures (<w:drawing>) cleanly", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  // Minimal valid 1x1 PNG bytes
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82
  ]);
  const man = {
    title: "TXA Meta-Analysis",
    authors: ["Dr. A"],
    sections: [
      { id: "abstract", heading: "Abstract", text: "Summary." },
      { id: "results", heading: "Results", text: "Four trials pooled." },
      { id: "appendix", heading: "Appendix", text: "Search strategy." }
    ],
    references: [{ key: "r1", citation: "Gungorduk K et al. 2013." }]
  };
  const bytes = m._buildDocxBytes(man, {
    tables: [{
      caption: "Characteristics of included studies.",
      headers: ["Study", "RR (95% CI)"],
      rows: [["Gungorduk 2013", "0.27 (0.09 to 0.79)"]],
      footnotes: ["Footnote 1."]
    }],
    figures: [{
      bytes: pngBytes,
      width: 640,
      height: 480,
      caption: "Forest plot of pooled RR."
    }]
  });
  const entries = parseZipEntries(bytes);
  assert.ok(entries["word/document.xml"], "word/document.xml exists");
  assert.ok(entries["word/_rels/document.xml.rels"], "document.xml.rels exists");
  assert.ok(entries["word/media/figure1.png"], "figure1.png exists in ZIP");
  assert.equal(Buffer.compare(entries["word/media/figure1.png"], Buffer.from(pngBytes)), 0, "PNG bytes preserved byte-for-byte in ZIP");

  const docXml = entries["word/document.xml"].toString("utf8");
  const ctXml = entries["[Content_Types].xml"].toString("utf8");
  const relsXml = entries["word/_rels/document.xml.rels"].toString("utf8");

  assert.match(ctXml, /Extension="png" ContentType="image\/png"/);
  assert.match(relsXml, /Id="rId1"[^>]*Target="media\/figure1\.png"/);
  assert.match(docXml, /<w:tbl>[\s\S]*<w:tblGrid>[\s\S]*<w:tr>[\s\S]*Gungorduk 2013[\s\S]*<\/w:tbl>/);
  assert.match(docXml, /Table 1\. /);
  assert.match(docXml, /<w:drawing>[\s\S]*<a:blip r:embed="rId1"\/>[\s\S]*<\/w:drawing>/);
  assert.match(docXml, /Figure 1\. /);
  assert.match(docXml, /The results are illustrated in Figure 1 \(Forest plot of pooled RR\)\./, "body text cites Figure 1 when the manuscript does not");
  assert.ok(docXml.indexOf("The results are illustrated in Figure 1") < docXml.indexOf("Tables"), "figure reference sits in the body before the tables");
  assert.ok(docXml.indexOf("Tables") < docXml.indexOf("Appendix"), "Tables placed before Appendix");
  assert.ok(docXml.indexOf("Figures") < docXml.indexOf("Appendix"), "Figures placed before Appendix");
});

test("buildDocxBytes keeps an existing in-text figure reference and does not add a duplicate", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82
  ]);
  const bytes = m._buildDocxBytes({
    title: "Cited Figures",
    sections: [
      { id: "results", heading: "Results", text: "The pooled effect is shown in Figure 1." }
    ]
  }, {
    figures: [{ bytes: pngBytes, width: 640, height: 480, caption: "Forest plot of pooled RR." }]
  });
  const docXml = parseZipEntries(bytes)["word/document.xml"].toString("utf8");
  assert.match(docXml, /shown in Figure 1\./);
  assert.doesNotMatch(docXml, /The results are illustrated in/, "no duplicate reference is added");
});

test("buildSrDocxSpec generates all 6 Paper A artifacts (PRISMA, Characteristics, RoB 2, Forest, Funnel with k<10 note, GRADE SoF)", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  const studies = [
    { id: "s1", label: "PMID 23023559", measure: "RR", verified: true, inputs: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }, locator: { citation: "PMID 23023559. DOI 10.1055/s-0032-1326986", section: "abstract" } },
    { id: "s2", label: "PMID 35241023", measure: "RR", verified: true, inputs: { effect: 0.71, ciLower: 0.38, ciUpper: 1.79 }, locator: { citation: "PMID 35241023. DOI 10.1186/s12884-022-04462-z", section: "full text" } },
    { id: "s3", label: "PMID 39129492", measure: "RR", verified: true, inputs: { effect: 0.86, ciLower: 0.72, ciUpper: 1.02 }, locator: { citation: "PMID 39129492. DOI 10.1080/07853890.2024.2389302", section: "Results" } },
    { id: "s4", label: "PMID 30134136", measure: "RR", verified: true, inputs: { effect: 0.83, ciLower: 0.68, ciUpper: 1.01 }, locator: { citation: "PMID 30134136. DOI 10.1056/nejmoa1800942", section: "abstract" } }
  ];
  const includedRecords = [
    { id: "rec1", source: "pubmed", externalId: "23023559", authors: ["Gungorduk K", "Asicioglu O"], year: 2013, doi: "10.1055/s-0032-1326986", journal: "Am J Perinatol" },
    { id: "rec2", source: "pubmed", externalId: "35241023", authors: ["Igboke FN"], year: 2022, doi: "10.1186/s12884-022-04462-z", journal: "BMC Pregnancy Childbirth" },
    { id: "rec3", source: "pubmed", externalId: "39129492", authors: ["Zhang P"], year: 2024, doi: "10.1080/07853890.2024.2389302", journal: "Ann Med" },
    { id: "rec4", source: "pubmed", externalId: "30134136", authors: ["Sentilhes L"], year: 2018, doi: "10.1056/NEJMoa1800942", journal: "N Engl J Med" },
    { id: "rec5", source: "pubmed", externalId: "34024233", authors: ["Kashanian M"], year: 2022, doi: "10.1080/14767058.2021.1888911", journal: "J Matern Fetal Neonatal Med" }
  ];
  const engInputs = studies.map((s) => ({ id: s.id, ...s.inputs, verified: true }));
  const engRes = ENGINE.run({ measure: "RR", model: "random_reml", test: "knha", level: 0.95, studies: engInputs });
  const run = {
    id: "run_txa",
    measure: "RR",
    model: "random_reml",
    manifest: { measure: "RR", model: "random_reml", test: "knha", level: 0.95, inputs: studies.map((s) => ({ id: s.id, values: s.inputs })) },
    result: { ...engRes, model: "random_reml", test: "knha" }
  };
  const robAssessments = studies.map((s, idx) => ({
    studyId: s.id,
    studyLabel: ["Gungorduk et al. 2013", "Igboke 2022", "Zhang 2024", "Sentilhes 2018"][idx],
    self: { submitted: true, overall: "low", domains: [{ key: "d1", judgment: "low" }, { key: "d2", judgment: "low" }, { key: "d3", judgment: "low" }, { key: "d4", judgment: "low" }, { key: "d5", judgment: "low" }] }
  }));

  const spec = m._buildSrDocxSpec({
    prisma: {
      recordsIdentified: 189, recordsFromDatabases: 189, recordsFromOtherSources: 0,
      recordsDuplicatesRemoved: 87, recordsScreened: 102, recordsExcluded: 89,
      reportsSought: 13, reportsNotRetrieved: 0, reportsAssessed: 13, reportsExcluded: 0,
      studiesIncluded: 13, conflictsOpen: 0, excludedByReason: []
    },
    reasons: [],
    studies,
    includedRecords,
    robAssessments,
    robTool: "rob2",
    runs: [run],
    gradeServerRows: [{
      runId: "run_txa",
      outcome: "Postpartum haemorrhage (>= 500 mL)",
      design: "rct",
      input: {
        imprecision: { level: "serious", reason: "CI crosses 1.0", by: "clinician" }
      }
    }],
    localGradeOutcomes: {}
  });

  assert.equal(spec.tables.length, 2, "Characteristics + GRADE SoF tables");
  assert.equal(spec.tables[0].id, "characteristics");
  assert.equal(spec.tables[0].rows.length, 5, "Merges 4 extracted studies + 1 qualitative included record without duplicates");
  assert.match(spec.tables[0].rows[0][0], /Gungorduk/);
  assert.equal(spec.tables[1].id, "grade");
  assert.match(spec.tables[1].rows[0][5], /Moderate/);

  assert.equal(spec.figureSvgs.length, 5, "PRISMA + RoB traffic light + RoB summary + Forest + Funnel SVGs");
  assert.deepEqual(Array.from(spec.figureSvgs.map((f) => f.id)), ["prisma", "rob", "rob_summary", "forest", "funnel"]);
  assert.match(spec.figureSvgs[1].svg, /smd-rob-traffic-svg/);
  assert.match(spec.figureSvgs[2].svg, /smd-rob-summary-svg/);
  assert.match(spec.figureSvgs[2].caption, /Risk of bias summary/);
  assert.match(spec.figureSvgs[4].svg, /k = 4 (&lt;|<) 10/, "Funnel SVG warns about k < 10");
  assert.match(spec.figureSvgs[4].caption, /k < 10|fewer than 10 studies/i, "Funnel caption states k < 10 limitations");
});

test("Master Chart persists sequential analyses by kind and builds Table 1, Logistic, Cox, and KM with numbers at risk", async () => {
  const { ctx } = bootManuscriptEnv();
  const mc = ctx.SMD.screens.masterchart;
  const cols = ["time", "DEATH_EVENT", "sex", "age", "ejection_fraction", "serum_creatinine"];
  const rows = [];
  for (let i = 0; i < 40; i++) {
    const dead = i % 3 === 0 ? "1" : "0";
    const sex = i % 2 === 0 ? "1" : "0";
    const time = String(20 + i * 6);
    const age = String(45 + (i % 30) + (dead === "1" ? 10 : 0));
    const ef = String(dead === "1" ? 25 + (i % 10) : 42 + (i % 15));
    const cr = String(dead === "1" ? (1.4 + (i % 5) * 0.2).toFixed(1) : (0.9 + (i % 4) * 0.1).toFixed(1));
    rows.push([time, dead, sex, age, ef, cr]);
  }
  const S = ctx.SMD_RESEARCH_STATS;
  const types = { time: "numeric", DEATH_EVENT: "binary", sex: "binary", age: "numeric", ejection_fraction: "numeric", serum_creatinine: "numeric" };
  const t1 = S.table1(rows, cols, "DEATH_EVENT", ["age", "ejection_fraction", "serum_creatinine", "sex"], types);
  const log = S.logistic(rows, cols, "DEATH_EVENT", ["age", "ejection_fraction", "serum_creatinine"], types);
  const km = S.kaplanMeier(rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2]), {});
  const lr = S.logRank(rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2]));
  const coxRows = rows.map((r) => ({ time: r[0], event: r[1], ejection_fraction: r[4], serum_creatinine: r[5] }));
  const cox = S.cox(coxRows, { time: "time", event: "event", predictors: [{ name: "ejection_fraction", type: "numeric" }, { name: "serum_creatinine", type: "numeric" }] });

  mc._saveAggregateAnalysis({ kind: "table1", group: "DEATH_EVENT", table: t1 }, "p_mc");
  mc._saveAggregateAnalysis({ kind: "logistic", outcome: "DEATH_EVENT", log, totalRows: 40, unadjusted: {} }, "p_mc");
  mc._saveAggregateAnalysis({ kind: "survival", ok: true, km, lr, cox, event: "DEATH_EVENT", sgroup: "sex", unadjusted: {}, followUp: { label: "Follow-up time (days)", min: 20, max: 254, median: 137 }, totalRows: 40 }, "p_mc");

  const saved = await mc._readSavedAnalyses("p_mc", "p_mc");
  assert.ok(saved.table1 && saved.logistic && saved.survival, "All three analyses preserved independently by kind");

  const built = mc._buildDocxTablesAndFigures(saved);
  assert.equal(built.tables.length, 3, "Table 1 + Logistic + Cox Word tables");
  assert.deepEqual(Array.from(built.tables.map((t) => t.id)), ["table1", "logistic", "cox"]);
  assert.match(built.tables[1].footnotes.join(" "), /EPV/);
  assert.equal(built.figureSvgs.length, 2, "Cox HR forest and Kaplan-Meier SVG");
  assert.deepEqual(Array.from(built.figureSvgs.map((f) => f.id)), ["cox_forest", "km"]);
  assert.match(built.figureSvgs[0].svg, /class="cf-null"/);
  assert.match(built.figureSvgs[0].caption, /Adjusted hazard ratios/);
  assert.match(built.figureSvgs[1].svg, /Number at risk/);
  assert.match(built.figureSvgs[1].caption, /Kaplan-Meier survival curve with numbers at risk/);
});

test("Master Chart DOCX adds an adjusted odds-ratio forest for logistic regression", () => {
  const { ctx } = bootManuscriptEnv();
  const mc = ctx.SMD.screens.masterchart;
  const built = mc._buildDocxTablesAndFigures({
    logistic: {
      kind: "logistic", outcome: "DEATH_EVENT", unadjusted: {},
      log: {
        n: 40, events: 12,
        coefficients: [
          { name: "Intercept", or: null },
          { name: "age", term: "age", predictor: "age", or: 1.25, ciLower: 1.04, ciUpper: 1.5, p: 0.016 },
          { name: "sex", term: "sex", predictor: "sex", or: 0.7, ciLower: 0.3, ciUpper: 1.6, p: 0.4 }
        ]
      }
    }
  });
  assert.equal(built.tables.length, 1);
  assert.equal(built.figureSvgs.length, 1);
  assert.equal(built.figureSvgs[0].id, "logistic_forest");
  assert.equal((built.figureSvgs[0].svg.match(/class="cf-point"/g) || []).length, 2);
  assert.match(built.figureSvgs[0].caption, /Adjusted odds ratios/);
});

test("Master Chart DOCX adds residual and normal Q-Q figures for linear regression", () => {
  const { ctx } = bootManuscriptEnv();
  const mc = ctx.SMD.screens.masterchart;
  const S = ctx.SMD_RESEARCH_STATS;
  const cols = ["age", "sbp"];
  const rows = [];
  for (let i = 0; i < 36; i++) rows.push([String(40 + i), String(110 + (i % 7) * 6 + i * 0.4)]);
  const lin = S.linear(rows, cols, "sbp", ["age"], { age: "numeric" }, {});

  const built = mc._buildDocxTablesAndFigures({
    linear: { kind: "linear", outcome: "sbp", robust: null, lin }
  });
  assert.equal(built.tables.length, 1);
  assert.equal(built.tables[0].id, "linear");
  assert.deepEqual(Array.from(built.figureSvgs.map((f) => f.id)), ["linear_residuals", "linear_qq", "linear_scatter"]);
  assert.match(built.figureSvgs[0].svg, /class="rs-point"/);
  assert.match(built.figureSvgs[1].svg, /class="qq-ref"/);
  assert.match(built.figureSvgs[2].svg, /class="sc-fit"/);
  assert.match(built.figureSvgs[0].caption, /Residuals versus fitted values/);
  assert.match(built.figureSvgs[1].caption, /Normal Q-Q plot/);
  assert.match(built.figureSvgs[2].caption, /with the regression line \(r = /);
});

test("Master Chart DOCX adds descriptive box, histogram and bar figures with 95% intervals", () => {
  const { ctx } = bootManuscriptEnv();
  const mc = ctx.SMD.screens.masterchart;
  const vals = [];
  for (let i = 0; i < 24; i++) vals.push(20 + i);
  const built = mc._buildDocxTablesAndFigures({
    describe: {
      kind: "describe",
      data: {
        n: 24,
        rule: "median-mean",
        items: [],
        common: [],
        plots: {
          numeric: [{ name: "Age", values: vals }],
          categorical: [{ name: "Sex", total: 24, counts: [{ level: "Male", n: 14, pct: 58.3 }, { level: "Female", n: 10, pct: 41.7 }] }]
        }
      }
    }
  });
  assert.equal(built.figureSvgs.length, 3);
  assert.deepEqual(Array.from(built.figureSvgs.map((f) => f.id)), ["describe_box_0", "describe_hist_0", "describe_bar_0"]);
  assert.match(built.figureSvgs[0].svg, /class="bx-violin"/);
  assert.match(built.figureSvgs[1].svg, /class="hs-bar"/);
  assert.match(built.figureSvgs[2].svg, /class="br-err"/);
  assert.match(built.figureSvgs[2].caption, /95% confidence intervals/);
});

test("buildSrDocxSpec omits unedited RR outcome placeholders when named GRADE outcomes exist and labels partial participants", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  const runNew = {
    id: "run_new",
    measure: "RR",
    model: "random_reml",
    createdTs: 2000,
    manifest: {
      measure: "RR",
      model: "random_reml",
      test: "knha",
      level: 0.95,
      inputs: [
        { id: "s1", values: { events1: 10, n1: 100, events2: 20, n2: 100 } },
        { id: "s2", values: { effect: 0.5, ciLower: 0.2, ciUpper: 1.2 } }
      ]
    },
    result: {
      model: "random_reml",
      test: "knha",
      weights: [50, 50],
      pooled: { effect: Math.log(0.5), ciLower: Math.log(0.3), ciUpper: Math.log(0.83) },
      heterogeneity: { i2: 0, tau2: 0, q: 0.5, df: 1 }
    }
  };
  const runOld = {
    id: "run_old",
    measure: "RR",
    model: "random_dl",
    createdTs: 1000,
    manifest: { measure: "RR", model: "random_dl", test: "wald", level: 0.95, inputs: [] },
    result: {
      model: "random_dl",
      test: "wald",
      weights: [50, 50],
      pooled: { effect: Math.log(0.81), ciLower: Math.log(0.67), ciUpper: Math.log(0.98) },
      heterogeneity: { i2: 0, tau2: 0, q: 0.5, df: 1 }
    }
  };
  const spec = m._buildSrDocxSpec({
    studies: [
      { id: "s1", label: "Trial 1", inputs: { events1: 10, n1: 100, events2: 20, n2: 100 }, verified: true },
      { id: "s2", label: "Trial 2", inputs: { effect: 0.5, ciLower: 0.2, ciUpper: 1.2 }, verified: true }
    ],
    includedRecords: [],
    runs: [runNew, runOld],
    gradeServerRows: [{
      runId: "run_new",
      outcome: "Postpartum haemorrhage (>= 500 mL)",
      design: "rct",
      input: { imprecision: { level: "serious", reason: "Small sample", by: "clinician" } }
    }],
    localGradeOutcomes: {
      run_old: {
        outcome: "RR outcome",
        design: "rct",
        domains: { riskOfBias: { level: "no", reason: "" }, inconsistency: { level: "no", reason: "" }, indirectness: { level: "no", reason: "" }, imprecision: { level: "no", reason: "" }, publicationBias: { level: "no", reason: "" } }
      }
    }
  });
  const gradeTbl = spec.tables.find((t) => t.id === "grade");
  assert.ok(gradeTbl, "GRADE table built");
  assert.equal(gradeTbl.rows.length, 1, "Unedited RR outcome placeholder omitted");
  assert.equal(gradeTbl.rows[0][0], "Postpartum haemorrhage (>= 500 mL)");
  assert.equal(gradeTbl.rows[0][1], "200 (1 of 2 trials)");
});

test("collectDocxExtras filters included records strictly by /reports status instead of all search records", async () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  ctx.SMD.api.request = (method, url) => {
    if (url.indexOf("/reports") >= 0) {
      return Promise.resolve({
        reports: [{ id: "rep1", recordId: "rec_inc", status: "included", studyId: null }],
        nextCursor: null
      });
    }
    if (url.indexOf("/records") >= 0) {
      return Promise.resolve({
        records: [
          { id: "rec_inc", source: "pubmed", externalId: "111", authors: ["Alpha A"], year: 2022, title: "Included Study" },
          { id: "rec_exc", source: "pubmed", externalId: "222", authors: ["Beta B"], year: 2021, title: "Excluded Search Hit" }
        ],
        nextCursor: null
      });
    }
    if (url.indexOf("/studies") >= 0) return Promise.resolve({ studies: [] });
    if (url.indexOf("/runs") >= 0) return Promise.resolve({ runs: [] });
    if (url.indexOf("/grade-assessments") >= 0) return Promise.resolve({ assessments: [] });
    if (url.indexOf("/exclusion-reasons") >= 0) return Promise.resolve({ reasons: [] });
    if (url.indexOf("/prisma") >= 0) return Promise.resolve({ prisma: null });
    return Promise.resolve({});
  };
  const extras = await m._collectDocxExtras({ id: "man1", sections: [] }, { id: "p1", serverId: "p1", studyType: "systematic_review" });
  const charTbl = (extras.tables || []).find((t) => t.id === "characteristics");
  assert.ok(charTbl, "Characteristics table present");
  assert.equal(charTbl.rows.length, 1, "Excludes search hits not in /reports included");
  assert.match(charTbl.rows[0][0], /Alpha/);
});

test("Publication readiness fixes: raw count forest plot, unclipped RoB2 legend, searched DBs, journal resolution, GRADE baseline, figure callouts, bold labels, Schoenfeld term departure", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  const mc = ctx.SMD.screens.masterchart;
  const PLOTS = ctx.SMD_RESEARCH_PLOTS;
  const PRISMA_SCR = ctx.SMD.screens.prisma;

  const mixedStudies = [
    { id: "s1", label: "Sentilhes 2018", measure: "RR", verified: true, inputs: { events1: 156, n1: 1921, events2: 188, n2: 1918 }, locator: { citation: "PMID 30134136. DOI 10.1056/NEJMoa1800942", section: "abstract, Results" } },
    { id: "s2", label: "Zhang 2024", measure: "RR", verified: true, inputs: { events1: 186, n1: 1128, events2: 215, n2: 1117 }, locator: { citation: "PMID 39129492. DOI 10.1080/07853890.2024.2389302", section: "Results" } },
    { id: "s3", label: "Igboke 2022", measure: "RR", verified: true, inputs: { events1: 4, n1: 78, events2: 6, n2: 84 }, locator: { citation: "PMID 35241023. DOI 10.1186/s12884-022-04462-z", section: "full text" } },
    { id: "s4", label: "Gungorduk 2013", measure: "RR", verified: true, inputs: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }, locator: { citation: "PMID 23023559. DOI 10.1055/s-0032-1326986", section: "abstract" } }
  ];
  const engInputs = mixedStudies.map((s) => ({ id: s.id, ...s.inputs, verified: true }));
  const engRes = ENGINE.run({ measure: "RR", model: "random_reml", test: "knha", level: 0.95, studies: engInputs });
  const run = {
    id: "run_txa_mixed",
    measure: "RR",
    model: "random_reml",
    manifest: { measure: "RR", model: "random_reml", test: "knha", level: 0.95, inputs: mixedStudies.map((s) => ({ id: s.id, values: s.inputs })) },
    result: { ...engRes, model: "random_reml", test: "knha" }
  };
  const robAssessments = mixedStudies.map((s) => ({
    studyId: s.id,
    studyLabel: s.label,
    self: { submitted: true, overall: "low", domains: [{ key: "d1", judgment: "low" }, { key: "d2", judgment: "low" }, { key: "d3", judgment: "low" }, { key: "d4", judgment: "low" }, { key: "d5", judgment: "low" }] }
  }));

  const spec = m._buildSrDocxSpec({
    prisma: {
      recordsIdentified: 189, recordsFromDatabases: 189, recordsFromOtherSources: 0,
      recordsDuplicatesRemoved: 87, recordsScreened: 102, recordsExcluded: 89,
      reportsSought: 13, reportsNotRetrieved: 0, reportsAssessed: 13, reportsExcluded: 0,
      studiesIncluded: 13, conflictsOpen: 0, excludedByReason: []
    },
    reasons: [],
    searches: [{ database: "pubmed" }, { database: "europe_pmc" }, { database: "pubmed" }],
    studies: mixedStudies,
    includedRecords: [],
    references: [
      { citation: "Sentilhes L, Winer N, et al. Tranexamic Acid for the Prevention of Blood Loss after Vaginal Delivery. N Engl J Med. 2018;379(8):731-742. PMID 30134136." },
      { citation: "Zhang P, et al. Ann Med. 2024;56(1):2389302. PMID 39129492." },
      { citation: "Igboke FN, et al. BMC Pregnancy Childbirth. 2022;22(1):178. PMID 35241023." },
      { citation: "Gungorduk K, et al. Am J Perinatol. 2013;30(5):407-13. PMID 23023559." }
    ],
    robAssessments,
    robTool: "rob2",
    runs: [run],
    gradeServerRows: [{
      runId: "run_txa_mixed",
      outcome: "Postpartum haemorrhage",
      design: "rct",
      input: { imprecision: { level: "serious", reason: "CI crosses 1.0", by: "clinician" } }
    }],
    localGradeOutcomes: {}
  });

  // 1. Forest plot must NOT mark count studies Excluded
  const forest = spec.figureSvgs.find((f) => f.id === "forest");
  assert.ok(forest, "forest SVG present");
  assert.doesNotMatch(forest.svg, />Excluded</, "no arm-count study is marked Excluded in forest SVG");
  assert.doesNotMatch(forest.svg, />0\.0%</, "no pooled arm-count study has 0.0% weight");
  assert.match(forest.svg, /0\.83 \[0\.64, 1\.07\]|0\.83 \[0\.64, 1\.08\]/, "individual and pooled CIs plot cleanly");

  // 2. Direct forestSvg fallback test when called without precomputed calc
  const directForest = PLOTS.forestSvg({ pooled: engRes.pooled, weights: engRes.weights, manifest: { measure: "RR", model: "random_reml", engine: "research-engine" } }, { studies: mixedStudies.map((s) => ({ id: s.id, label: s.label, inputs: s.inputs })) });
  assert.doesNotMatch(directForest, />Excluded</, "forestSvg fallback computes arm-count study estimates directly");

  // 3. RoB 2 traffic light min width >= 590 to prevent clipping 'No information'
  const robFig = spec.figureSvgs.find((f) => f.id === "rob");
  assert.ok(robFig);
  const wMatch = robFig.svg.match(/viewBox="0 0 (\d+) /);
  assert.ok(wMatch && Number(wMatch[1]) >= 590, "RoB traffic light width >= 590");

  // 4. PRISMA Figure 1 shows actual searched databases
  const prismaFig = spec.figureSvgs.find((f) => f.id === "prisma");
  assert.match(prismaFig.svg, /\(PubMed, Europe PMC\)/);
  assert.doesNotMatch(prismaFig.svg, /Crossref, S2/);
  if (PRISMA_SCR && typeof PRISMA_SCR.buildDiagramSvg === "function") {
    assert.match(PRISMA_SCR.buildDiagramSvg({ recordsIdentified: 10 }, []), /\(Database searches\)/);
  }

  // 5. Table 1 resolves real journal names instead of extraction location
  const charTbl = spec.tables.find((t) => t.id === "characteristics");
  const jCol = charTbl.headers.indexOf("Journal / Reference");
  assert.ok(jCol >= 0, "Table 1 has a Journal / Source column");
  assert.equal(charTbl.rows[0][jCol], "N Engl J Med");
  assert.equal(charTbl.rows[3][jCol], "Am J Perinatol");
  assert.doesNotMatch(charTbl.rows.map((r) => r[jCol]).join(" "), /abstract|full text/i);

  // 6. Table 2 GRADE derives baseline risk from pooled control arms and uses Unicode symbols
  const gradeTbl = spec.tables.find((t) => t.id === "grade");
  assert.doesNotMatch(gradeTbl.rows[0][4], /Baseline risk not set/i);
  assert.match(gradeTbl.footnotes.join(" "), /409\/3119 = 131 per 1000/);

  // 7. DOCX inline labels & balanced shortFigureLabel callout (no truncated 'after allowing for the other' or broken parens)
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82
  ]);
  const docxBytes = m._buildDocxBytes({
    title: "Test Callout and Bold Labels",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background: Heart failure is common. Methods: Cohort study. Results: Mortality differed. Conclusions: Caution warranted." },
      { id: "results", heading: "Results", text: "Summary results." }
    ]
  }, {
    figures: [
      { bytes: pngBytes, width: 640, height: 480, caption: "Risk of bias traffic-light plot across domains (RoB 2; k = 4 assessed studies). Green (+): low risk." },
      { bytes: pngBytes, width: 640, height: 480, caption: "Adjusted odds ratios for death event after allowing for the other factors in the multivariable model (n = 299)." }
    ]
  });
  const docXml = parseZipEntries(docxBytes)["word/document.xml"].toString("utf8");
  assert.match(docXml, /\(RoB 2; k = 4 assessed studies\)\)/);
  assert.match(docXml, /after allowing for the other factors in the multivariable model \(n = 299\)\)/);
  assert.match(docXml, /<w:b\/>[\s\S]*?>Background:/);
  assert.match(docXml, /<w:b\/>[\s\S]*?>Methods:/);
  assert.match(docXml, /<w:b\/>[\s\S]*?>Results:/);
  assert.match(docXml, /<w:b\/>[\s\S]*?>Conclusions:/);

  // 8. Master Chart Table 1 capitalized group headers + Table 3 Cox binary label + Schoenfeld term-level departure
  const mcBuilt = mc._buildDocxTablesAndFigures({
    table1: {
      group: "DEATH_EVENT",
      valueLabels: { DEATH_EVENT: { "0": "survivors", "1": "deaths" } },
      table: {
        groups: [{ name: "0", n: 203 }, { name: "1", n: 96 }],
        rows: [{ type: "numeric", label: "Age, years", overall: "60.0 (51.0 to 70.0)", cells: ["60.0", "65.0"], p: 0.001 }]
      }
    },
    survival: {
      kind: "survival", event: "DEATH_EVENT", ok: true,
      km: { groups: [{ group: "0", nEvents: 34 }, { group: "1", nEvents: 62 }] },
      lr: { chiSq: 0.004, df: 1, p: 0.95 },
      cox: {
        ok: true,
        coefficients: [
          { term: "ejection_fraction", predictor: "ejection_fraction", hr: 0.96, ciLower: 0.94, ciUpper: 0.97, p: 0.0001 },
          { term: "anaemia", predictor: "anaemia", level: "1", hr: 1.55, ciLower: 1.02, ciUpper: 2.35, p: 0.04 }
        ],
        phTest: {
          global: { chisq: 8.53, df: 6, p: 0.20 },
          terms: [{ term: "ejection_fraction", chisq: 4.12, p: 0.042 }, { term: "age", chisq: 0.16, p: 0.69 }]
        }
      }
    }
  });
  const t1Tbl = mcBuilt.tables.find((t) => t.id === "table1");
  assert.ok(t1Tbl.headers.includes("Survivors (n=203)"));
  assert.ok(t1Tbl.headers.includes("Deaths (n=96)"));
  const coxTbl = mcBuilt.tables.find((t) => t.id === "cox");
  assert.equal(coxTbl.rows[1][0], "anaemia: 1 vs 0");
  assert.match(coxTbl.footnotes.join(" "), /term-level departure for ejection fraction \(%\) \(chi-square = 4\.12, p = 0\.042\)/);

  // 9. KM risk table keeps subjects censored at exact tick boundary at risk (t < T),
  //    forestSvg renders "NR" when counts unavailable, RoB2 caption includes blue (!), GRADE strips ".;",
  //    shortFigureLabel balances nested parens, and orderedReferences numbers Vancouver citations sequentially
  const kmRiskSvg = PLOTS.kmSvg({
    groups: [{
      label: "Group 0", n: 10, nEvents: 1,
      steps: [
        { t: 71, nAtRisk: 8, survival: 0.9, censored: 2 },
        { t: 284, nAtRisk: 3, survival: 0.7, censored: 1 }
      ]
    }]
  });
  assert.match(kmRiskSvg, />10<\/text>/, "tick at t=71 keeps censored-at-71 subjects at risk");
  assert.match(kmRiskSvg, />8<\/text>/, "later ticks step down after t=71");

  const missingDataForest = PLOTS.forestSvg(
    { pooled: { effect: Math.log(0.27), ciLower: Math.log(0.09), ciUpper: Math.log(0.79) }, heterogeneity: { i2: 0 }, weights: [100], manifest: { measure: "RR", model: "random_reml" } },
    { studies: [{ id: "g1", label: "Gungorduk 2013", inputs: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }] }
  );
  assert.match(missingDataForest, />NR<\/text>/);

  const specPpr = m._buildSrDocxSpec({
    studies: [
      { id: "s_first", label: "Zeta 2022", measure: "RR", verified: true, inputs: { events1: 2, n1: 50, events2: 4, n2: 50 }, locator: { citation: "DOI 10.1234/zeta" } },
      { id: "s_second", label: "Hasan 2021", measure: "RR", verified: true, inputs: { events1: 1, n1: 20, events2: 2, n2: 20 }, locator: { citation: "DOI 10.21203/hasan" } }
    ],
    includedRecords: [
      { id: "r_h", authors: ["Hasan M"], year: 2021, doi: "10.21203/hasan", journal: "PPR" },
      { id: "r_z", authors: ["Zeta A"], year: 2022, doi: "10.1234/zeta", journal: "BMJ" }
    ],
    references: [
      { key: "st_hasan", citation: "Hasan M. Preprint trial. Research Square (Preprint). 2021. doi:10.21203/hasan", doi: "10.21203/hasan" },
      { key: "st_zeta", citation: "Zeta A. Trial. BMJ. 2022. doi:10.1234/zeta", doi: "10.1234/zeta" }
    ],
    robAssessments,
    robTool: "rob2",
    runs: [run],
    gradeServerRows: [{
      runId: "run_txa_mixed",
      outcome: "PPH",
      design: "rct",
      input: { imprecision: { level: "serious", reason: "Wide CI.", by: "clinician" }, riskOfBias: { level: "serious", reason: "Open label.", by: "clinician" } }
    }],
    localGradeOutcomes: {}
  });
  const charPpr = specPpr.tables.find((t) => t.id === "characteristics");
  assert.equal(charPpr.rows[0][0], "Hasan 2021");
  const jColPpr = charPpr.headers.indexOf("Journal / Reference");
  assert.ok(jColPpr >= 0, "Table 1 has a Journal / Source column");
  assert.equal(charPpr.rows[0][jColPpr], "Research Square (Preprint)");
  assert.equal(charPpr.rows[1][jColPpr], "BMJ");
  const robPpr = specPpr.figureSvgs.find((f) => f.id === "rob");
  assert.match(robPpr.caption, /blue \(!\): no information/);
  const gradePpr = specPpr.tables.find((t) => t.id === "grade");
  assert.doesNotMatch(gradePpr.rows[0][6], /\.;/);

  const nestedMan = {
    title: "Citation Order & Callout Balance",
    sections: [
      { id: "introduction", heading: "Introduction", text: "Second array ref cited first [@r2]." },
      { id: "methods", heading: "Methods", text: "Statistical analysis: We tested regression. Next study [@r1]." },
      { id: "results", heading: "Results", text: "Regression results: Summary shown." },
      { id: "appendix", heading: "Appendix", text: "Appendix A. Full Database Search Strategies\nPubMed search line." }
    ],
    references: [
      { key: "r1", citation: "First Array Ref. BMJ. 2020." },
      { key: "r2", citation: "Second Array Ref. Lancet. 2021." }
    ]
  };
  const seqRefs = m._orderedReferences(nestedMan);
  assert.deepEqual(Array.from(seqRefs, (r) => r.key), ["r2", "r1"]);
  nestedMan.references = seqRefs;
  const nestedDocx = m._buildDocxBytes(nestedMan, {
    figures: [
      { bytes: pngBytes, width: 640, height: 480, caption: "Forest plot of post-partum haemorrhage across all included randomised trials using inverse-variance random-effects (REML (Hartung-Knapp)) weights, RR 0.83" }
    ]
  });
  const nestedXml = parseZipEntries(nestedDocx)["word/document.xml"].toString("utf8");
  assert.match(nestedXml, /Second array ref cited first \[1\]\./);
  assert.match(nestedXml, /Next study \[2\]\./);
  assert.match(nestedXml, />1\. Second Array Ref\. Lancet\. 2021\.</);
  assert.match(nestedXml, />2\. First Array Ref\. BMJ\. 2020\.</);
  assert.match(nestedXml, /<w:b\/>[\s\S]*?>Statistical analysis:/);
  assert.match(nestedXml, /<w:b\/>[\s\S]*?>Regression results:/);
  assert.match(nestedXml, /<w:b\/>[\s\S]*?>Appendix A\. Full Database Search Strategies</);
  const calloutMatch = nestedXml.match(/The results are illustrated in Figure 1 \(([^<]+)\)\./);
  assert.ok(calloutMatch, "Figure 1 callout present");
  const openParens = (calloutMatch[1].match(/\(/g) || []).length;
  const closeParens = (calloutMatch[1].match(/\)/g) || []).length;
  assert.equal(openParens, closeParens, "nested parens must stay balanced in shortFigureLabel");

  // 10. Sprint 3: KM integer tick alignment at maxT=285, Cox forest binary "1 vs 0" + p=0.020,
  //     duplicate {{run:r.effect}} {{run:r.estimate}} collapse, all 7 Paper A inline labels bolded,
  //     and PMID study label fallback from references
  const kmOddMax = PLOTS.kmSvg({
    groups: [{
      label: "Men", n: 10, nEvents: 0,
      steps: [
        { t: 71, nAtRisk: 1, survival: 1, censored: 9 },
        { t: 285, nAtRisk: 0, survival: 1, censored: 1 }
      ]
    }]
  });
  assert.match(kmOddMax, />10<\/text>/, "tick at round(0.25*285)=71 keeps censored-at-71 at risk");
  assert.match(kmOddMax, />1<\/text>/, "tick at 285 keeps final censored-at-285 subject at risk");

  const coxFig = mcBuilt.figureSvgs.find((f) => f.id === "cox_forest");
  assert.match(coxFig.svg, /anaemia: 1 vs 0/);
  const cfP20 = PLOTS.coefficientForestSvg([{ label: "HBP: 1 vs 0", estimate: 1.64, lower: 1.08, upper: 2.48, p: 0.02 }], { ratio: true, measure: "HR" });
  assert.match(cfP20, />0\.020<\/text>/);

  const dupResolved = m._plainText("Pooled estimate was {{run:r1.effect}} {{run:r1.estimate}} (95% CI).", {
    tokens: { "r1.effect": 0.83, "r1.estimate": 0.83 }
  });
  assert.equal(dupResolved, "Pooled estimate was 0.83 (95% CI).");

  const boldAllDocx = m._buildDocxBytes({
    title: "All Bold Labels",
    sections: [
      { id: "methods", heading: "Methods", text: "Data and appraisal: Collected data. Synthesis: Used REML." },
      { id: "results", heading: "Results", text: "Selection and study characteristics: Thirteen studies. Sensitivity and certainty: Moderate." }
    ]
  });
  const boldAllXml = parseZipEntries(boldAllDocx)["word/document.xml"].toString("utf8");
  assert.match(boldAllXml, /<w:b\/>[\s\S]*?>Data and appraisal:/);
  assert.match(boldAllXml, /<w:b\/>[\s\S]*?>Synthesis:/);
  assert.match(boldAllXml, /<w:b\/>[\s\S]*?>Selection and study characteristics:/);
  assert.match(boldAllXml, /<w:b\/>[\s\S]*?>Sensitivity and certainty:/);

  const fallbackRefSpec = m._buildSrDocxSpec({
    studies: [{ id: "s_p", label: "PMID 30134136", measure: "RR", verified: true, inputs: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }],
    includedRecords: [],
    references: [{ citation: "Sentilhes L, Winer N. TXA trial. N Engl J Med. 2018;379(8):731-742. PMID 30134136." }],
    runs: [run]
  });
  const fallbackTbl = fallbackRefSpec.tables.find((t) => t.id === "characteristics");
  assert.equal(fallbackTbl.rows[0][0], "Sentilhes et al. 2018");
  assert.equal(fallbackTbl.rows[0][1], "2018");

  const pprSpec = m._buildSrDocxSpec({
    studies: [],
    includedRecords: [{
      id: "rec_hasan", source: "pubmed", externalId: "", doi: "10.21203/rs.3.rs-216447/v1",
      authors: ["Hasan CS", "Alalaf SK"], year: 2021, journal: "PPR"
    }],
    references: [{
      doi: "10.21203/rs.3.rs-216447/v1", journal: "PPR",
      citation: "Hasan CS, Alalaf SK. TXA in high-risk vaginal delivery. Research Square (Preprint). 2021. doi:10.21203/rs.3.rs-216447/v1."
    }],
    runs: [run]
  });
  const pprTbl = pprSpec.tables.find((t) => t.id === "characteristics");
  const jColTbl = pprTbl.headers.indexOf("Journal / Reference");
  assert.ok(jColTbl >= 0, "Table 1 has a Journal / Source column");
  assert.equal(pprTbl.rows[0][jColTbl], "Research Square (Preprint)");
});

test("buildDocxBytes promotes title section without duplicate heading and renders Markdown pipe tables as Word tables", () => {
  const { ctx } = bootManuscriptEnv();
  const m = ctx.SMD.screens.manuscript;
  const csBytes = m._buildDocxBytes({
    title: "My case series",
    sections: [
      { id: "title", heading: "Title", text: "Scrub Typhus Acute Pancreatitis: Five-Patient Case Series" },
      {
        id: "timeline",
        heading: "Timeline",
        text: "| Patient | Admission | Outcome |\n|---|---|---|\n| 1 | Fever day 7, lipase 980 U/L | Discharged day 8 |\n| 2 | Fever day 6, lipase 740 U/L | Discharged day 7 |"
      }
    ]
  });
  const xml = parseZipEntries(csBytes)["word/document.xml"].toString("utf8");
  assert.match(xml, /Scrub Typhus Acute Pancreatitis: Five-Patient Case Series/);
  assert.doesNotMatch(xml, />My case series<\/w:t>/);
  assert.doesNotMatch(xml, />Title<\/w:t>/);
  assert.match(xml, /<w:tbl>/);
  assert.match(xml, /Table 1\.\s*<\/w:t>/);
  assert.match(xml, /Discharged day 8/);
});

test("journal package: Submit answers replace older declarations and the thesis cover never appears", () => {
  const { ctx } = bootManuscriptEnv();
  runInContext(readFileSync(repo + "research-academic-frontmatter.js", "utf8"), ctx);
  const scr = ctx.SMD.screens.manuscript;
  const secs = [
    { id: "results", heading: "Results", text: "R" },
    { id: "funding", heading: "Funding", text: "Old grant" },
    { id: "risks", heading: "Competing risks analysis", text: "CR" },
    { id: "declarations", heading: "Declarations", text: "Funding: Old grant\n\nThe grant number was 7.\n\nEthics approval: old\n\nApproval number IEC/1/2020.\n\nCompeting interests: [Author: declare any]\n\nAcknowledgements: We thank the ward staff." },
  ];
  const out = scr._reconcileDeclarations(secs, "Funding: New grant");
  assert.equal(out.map((s) => s.id).join(","), "results,risks,declarations");
  assert.equal(out[2].text, "Funding: New grant\nAcknowledgements: We thank the ward staff.");
  assert.equal(secs.length, 4, "the saved paper is not changed");

  const man = { title: "T", _fromThesis: true, sections: [] };
  assert.ok(scr._applyThesisInstitutionalExtras(man, null, {}).coverPage, "a thesis export keeps its cover");
  assert.equal(scr._applyThesisInstitutionalExtras(man, null, { journalPackage: true }).coverPage, undefined);
});
