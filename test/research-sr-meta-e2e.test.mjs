/* Phase 10 Systematic Review + Meta-Analysis (PRISMA) regression suite.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-sr-meta-e2e.test.mjs
 */
import "./helpers/json-import-attr.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const CHECK = require("../research-checklist.js");
const GATES = require("../research-po-gates.js");
const SMD = require("../research.js");
const PLOTS = await import("../research-plots.js").then((m) => m.default || m);
const ENGINE = await import("../research-engine.js").then((m) => m.default || m);
const GRADE = await import("../research-grade.js").then((m) => m.default || m);
const { buildFormatChecks } = await import("../functions/api/research/_format_check.js");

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

function bootEnv(extraScripts = []) {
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
      getActiveProject: () => ({
        id: "prj_sr_meta",
        serverId: "prj_sr_meta",
        title: "Adjunctive Corticosteroids for Mortality in Severe Community-Acquired Pneumonia: A Systematic Review and Meta-Analysis",
        studyType: "systematic_review",
        specialty: ""
      }),
      getProject: () => ({ id: "prj_sr_meta", serverId: "prj_sr_meta", studyType: "systematic_review" }),
      getStudies: () => [],
      updateProject: () => Promise.resolve()
    },
    api: { request: () => Promise.resolve({ ok: true }) },
    p2: {
      reasonLabel: (code) => String(code || "Excluded"),
      fileSlug: (s, fb) => String(s || fb || "file").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      loadingHtml: (s) => "<div>" + s + "</div>",
      errHtml: (e) => "<div>" + String(e && e.message || e) + "</div>"
    },
    ai: { state: () => ({}) },
    navigate() {}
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
  for (const rel of extraScripts) {
    runInContext(readFileSync(repo + rel, "utf8"), ctx);
  }
  return { ctx, storage, idb };
}

test("PRISMA 2020 checklist aggregates nested H2 subsections under empty H1 parent headings", () => {
  const prismaJson = JSON.parse(readFileSync(repo + "data/research-checklists/prisma2020.json", "utf8"));
  const filled = CHECK.fill(prismaJson, {
    title: "Adjunctive Corticosteroids in Severe CAP: Systematic Review and Meta-Analysis",
    protocol: {
      design: "systematic_review",
      pico: { population: "Adults with severe CAP", intervention: "Corticosteroids", comparator: "Placebo", outcome: "Mortality" },
      outcomes: ["Mortality"]
    },
    manuscript: {
      title: "Adjunctive Corticosteroids in Severe CAP: Systematic Review and Meta-Analysis",
      sections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "Background: CAP. Methods: RCTs. Results: OR 0.68. Conclusion: Beneficial." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Background and objectives." },
        { id: "methods", heading: "Methods", level: 1, text: "" },
        { id: "eligibility-criteria", heading: "Eligibility Criteria", level: 2, text: "Randomised controlled trials in adults." },
        { id: "results", heading: "Results", level: 1, text: "" },
        { id: "study-selection", heading: "Study Selection", level: 2, text: "Eight trials met criteria." },
        { id: "discussion", heading: "Discussion", level: 1, text: "" },
        { id: "principal-findings", heading: "Principal Findings", level: 2, text: "In the light of prior meta-analyses and published literature, our general interpretation shows reduced mortality." },
        { id: "limitations-and-implications", heading: "Limitations and Implications", level: 2, text: "Limitations of the evidence include heterogeneity and risk of bias. Limitations of the review methods include fewer than 10 trials. Implications for clinical practice and future research are discussed." }
      ]
    }
  });
  const byNum = Object.fromEntries(filled.items.map((it) => [it.num, it]));
  assert.equal(byNum["23a"].status, "auto");
  assert.equal(byNum["23b"].status, "auto");
  assert.equal(byNum["23c"].status, "auto");
  assert.equal(byNum["23d"].status, "auto");
  assert.equal(byNum["23a"].pointer && byNum["23a"].pointer.section, "Discussion");
});

test("_format_check recognizes required sections whose body sits in level-2 subsections", () => {
  const doc = {
    title: "Corticosteroids in Severe Pneumonia",
    sections: [
      { id: "abstract", heading: "Abstract", level: 1, text: "Background: CAP.\nMethods: Meta-analysis.\nResults: OR 0.68.\nConclusion: Lower mortality." },
      { id: "keywords", heading: "Keywords", level: 1, text: "corticosteroids; pneumonia; mortality" },
      { id: "introduction", heading: "Introduction", level: 1, text: "Severe pneumonia carries high mortality." },
      { id: "methods", heading: "Methods", level: 1, text: "" },
      { id: "search-strategy", heading: "Search Strategy", level: 2, text: "PubMed was searched through 2025." },
      { id: "results", heading: "Results", level: 1, text: "" },
      { id: "pooled-results", heading: "Pooled Results", level: 2, text: "Across 8 RCTs, mortality decreased [1]." },
      { id: "discussion", heading: "Discussion", level: 1, text: "" },
      { id: "interpretation", heading: "Interpretation", level: 2, text: "These findings align with recent trials." },
      { id: "ethics", heading: "Ethics", level: 1, text: "Exempt systematic review of published RCTs." },
      { id: "funding", heading: "Funding", level: 1, text: "No external funding." },
      { id: "conflicts", heading: "Conflicts of interest", level: 1, text: "None declared." },
      { id: "data_availability", heading: "Data availability", level: 1, text: "All data extracted from published trials." }
    ],
    references: [{ key: "dequin2023", authors: ["Dequin PF"], year: 2023 }],
    journal: {
      id: "bmj",
      name: "The BMJ",
      wordLimits: { abstract: 250, main: 3500 },
      referenceStyle: "vancouver",
      limits: { titleWords: 20, tables: 5, figures: 5, references: 30 },
      requiredSections: ["abstract", "keywords", "introduction", "methods", "results", "discussion"]
    }
  };
  const res = buildFormatChecks(doc, { status: "passed" });
  const reqCheck = res.find((c) => c.check === "required_sections");
  assert.ok(reqCheck && reqCheck.status === "pass", "expected required_sections pass, got: " + JSON.stringify(reqCheck));
});

test("research-po-gates extracts citation-embedded PMID/DOI and avoids double reference numbering", () => {
  const inputs = GATES.buildInputs({
    v: 1,
    projectId: "p1",
    jobId: "j1",
    protocol: {
      title: "Adjunctive Corticosteroids for Severe CAP",
      question: "Do corticosteroids reduce mortality?",
      pico: { population: "Adults with CAP", intervention: "Corticosteroids", comparator: "Placebo", outcome: "Mortality" },
      design: "systematic_review",
      eligibility: "RCTs",
      outcomes: ["Mortality"],
      lockHash: "a".repeat(64),
      lockedAt: "2026-11-01T00:00:00Z"
    },
    evidence: [{
      studyId: "s1",
      label: "Dequin 2023",
      source: {
        citation: "Dequin PF et al. N Engl J Med. 2023. doi:10.1056/NEJMoa2215145. PMID: 36942789."
      },
      values: [{ field: "events_intervention", value: 25, verified: true, locator: { page: 1 }, quote: "25 events in the hydrocortisone group" }]
    }],
    runs: [{
      runId: "r1",
      measure: "OR",
      method: "DL",
      result: { estimate: 0.68, ciLower: 0.50, ciUpper: 0.92, p: 0.01, k: 8, i2: 0 }
    }]
  });
  const src0 = inputs.references && inputs.references[0];
  assert.equal(src0.doi, "10.1056/NEJMoa2215145");
  assert.equal(src0.pmid, "36942789");
  assert.ok(inputs.ideaMd.indexOf(src0.key) >= 0);

  const van = GATES.vancouver({
    citation: "1. Dequin PF et al. Hydrocortisone in Severe CAP. N Engl J Med 2023."
  }, 1);
  assert.ok(!van.startsWith("1. 1."), "unexpected double numbering: " + van);
  assert.ok(van.startsWith("1. Dequin PF"));
});

test("manuscript normalizes p .449 / I^2, converts unbounded pipe tables to <w:tbl>, avoids double refs and paren truncation", () => {
  const { ctx } = bootEnv();
  const man = ctx.SMD.screens.manuscript;
  const cleaned = man._plainText("Pooled OR 0.68, p .449; I^2=0.0%");
  assert.equal(cleaned, "Pooled OR 0.68, p = .449; I2 = 0.0%");

  const doc = {
    title: "Adjunctive Corticosteroids for Mortality in Severe CAP",
    sections: [
      { id: "introduction", heading: "Introduction", text: "Severe pneumonia causes mortality [1]." },
      {
        id: "results",
        heading: "Results",
        text: [
          "Characteristics of the included studies are summarized below.",
          "Study | Agent | Regimen | Timing",
          "Marik 1993 | Hydrocortisone | 240 mg IV | Within 24h",
          "Dequin 2023 | Hydrocortisone | 200 mg/day | Within 24h",
          "See pooled figure below."
        ].join("\n")
      }
    ],
    references: [
      { key: "dequin2023", citation: "1. Dequin PF et al. Hydrocortisone in Severe CAP. N Engl J Med. 2023. PMID: 36942789" }
    ]
  };
  const png1x1 = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1,
    8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255,
    255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130
  ]);
  const bytes = man._buildDocxBytes(doc, {
    figures: [
      {
        caption: "Figure 1. Forest plot of adjunctive corticosteroids on short-term mortality (OR = 0.68, 95% CI 0.50 to 0.92; I2 = 0.0%, p = .449): random-effects model across 8 RCTs.",
        png: png1x1,
        widthPx: 600,
        heightPx: 400
      }
    ]
  });
  const entries = parseZipEntries(bytes);
  const xml = entries["word/document.xml"].toString("utf8");
  assert.ok(xml.includes("<w:tbl>"), "unbounded markdown pipe table should become native Word <w:tbl>");
  assert.ok(xml.includes("Marik 1993") && xml.includes("Hydrocortisone"));
  assert.ok(!xml.includes("1. 1."), "reference list must not double-number");
  assert.ok(!/Figure \d+ \([^)]*\.\.\.\)/.test(xml), "figure callout inside parens must not truncate with ...");
});

test("research-plots preserves long author labels on wide forest plots and separates RoB Domains label", () => {
  const forest = PLOTS.forestSvg({
    width: 1040,
    studies: [
      { label: "Fernandez-Serrano et al. 2011", effect: 0.95, lower: 0.05, upper: 16.5, weight: 2.1, eventsA: 1, totalA: 23, eventsB: 1, totalB: 22 }
    ],
    summary: { estimate: 0.68, lower: 0.5, upper: 0.92, i2: 0, qP: 0.449 }
  });
  assert.ok(forest.includes("Fernandez-Serrano et al. 2011"), "expected unclipped author label in 1040px forest plot");

  const rob = PLOTS.robTrafficLightSvg([
    { label: "Marik 1993", domains: { d1: "Low", d2: "Some", d3: "Low", d4: "Low", d5: "Low" }, overall: "Some" }
  ]);
  const lineMatch = rob.match(/<line x1="15" y1="(\d+)"[^>]*stroke-width="1\.2" \/>/);
  const domMatch = rob.match(/<text x="25" y="(\d+)"[^>]*>Domains:/);
  assert.ok(lineMatch && domMatch, "expected horizontal legend rule and Domains label");
  assert.ok(Number(domMatch[1]) - Number(lineMatch[1]) >= 12, "Domains label should clear the divider line");
});

test("friendlyError preserves validation message for invalid_protocol and journals derives domain keywords from project title", () => {
  const err = SMD.p2.friendlyError({ code: "invalid_protocol", message: "Outcomes list cannot be empty." });
  assert.equal(err.message, "Outcomes list cannot be empty.");
  assert.equal(err.action, "retry");

  const { ctx } = bootEnv(["research-screen-journals.js"]);
  const container = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => []
  };
  ctx.SMD.screens.journals.render(container);
  // First render starts async load; trigger loaded state check by inspecting rendered output or loading completion
  return new Promise((resolve) => setImmediate(() => {
    ctx.SMD.screens.journals.render(container);
    const valMatch = container.innerHTML.match(/id="rmdJournalKeywords"\s+value="([^"]*)"/);
    assert.ok(valMatch, "expected rendered #rmdJournalKeywords input");
    assert.ok(/corticosteroids/i.test(valMatch[1]) && /pneumonia/i.test(valMatch[1]), "expected title-derived keywords, got: " + valMatch[1]);
    resolve();
  }));
});
