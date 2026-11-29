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
