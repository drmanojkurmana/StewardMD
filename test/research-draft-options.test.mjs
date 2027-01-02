import "./helpers/json-import-attr.mjs";
/* ResearchMD drafting options, real-paper calibration, journal-specific rules,
 * per-option quotes, Ask MaiK + PaperOrchestra prompt wiring, and per-section drafting.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-draft-options.test.mjs
 */
import { test, mock, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const DRAFT_OPTIONS = require("../research-draft-options.js");
const PROMPTS = require("../research-po-prompts.js");
const ONDEVICE_DRAFT = require("../research-ondevice-draft.js");

let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP = DatabaseSync ? false : "node:sqlite unavailable";

const CLAIMS = {
  "tok-alice": { sub: "u-alice", email: "alice@example.com", email_verified: true },
};
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: {
    ...realAuth,
    verifyFirebaseClaims: async (token) => CLAIMS[token] || null,
    verifiedClaimsFor: async (request) => CLAIMS[((request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""))] || null,
  },
});
const llm = { calls: [], impl: async () => "{}" };
mock.module("../functions/api/ai/[[path]].js", {
  namedExports: {
    callGemini: async (env, parts, maxTokens, opts) => {
      llm.calls.push({ parts, maxTokens, opts });
      if (opts && opts.meta) {
        opts.meta.usage = { promptTokenCount: 120, candidatesTokenCount: 60, thoughtsTokenCount: 0 };
        opts.meta.model = opts.model;
      }
      return llm.impl(env, parts, maxTokens, opts);
    },
  },
});

const { onRequest } = await import("../functions/api/research/[[path]].js");
const { quoteTaskPricing, researchPricingView } = await import("../functions/api/research/_credits.js");
const { ingestManuscriptJob } = await import("../functions/api/research/_manuscript.js");
const SCHEMA = readFileSync(new URL("../functions/db/research_schema.sql", import.meta.url), "utf8");

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args),
  });
  return {
    _db: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec("BEGIN");
      try { list.forEach((s) => s._exec()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
      return [];
    },
  };
}
function r2Shim() {
  const objects = new Map();
  return {
    _objects: objects,
    async put(key, value) { objects.set(key, typeof value === "string" ? value : new TextDecoder().decode(value)); },
    async get(key) {
      if (!objects.has(key)) return null;
      const text = objects.get(key);
      return { text: async () => text, json: async () => JSON.parse(text), body: text };
    },
    async delete(key) { objects.delete(key); },
    async head(key) { return objects.has(key) ? { key } : null; },
  };
}
function queueShim() {
  return { _messages: [], async send(m) { this._messages.push(m); } };
}
function kvShim() {
  const m = new Map();
  return {
    _m: m,
    async get(key, type) { const v = m.get(key); if (v == null) return null; return type === "json" ? JSON.parse(v) : v; },
    async put(key, value) { m.set(key, String(value)); },
    async delete(key) { m.delete(key); },
  };
}
function freshEnv() {
  const D = d1();
  D._db.exec(SCHEMA);
  return {
    RESEARCH_MODE: "pilot",
    RESEARCH_PO_ENABLED: "1",
    RESEARCH_DB: D,
    RESEARCH_R2: r2Shim(),
    RESEARCH_QUEUE: queueShim(),
    RESEARCH_CONTACT_EMAIL: "support@example.com",
    RESEARCH_CALLBACK_SECRET: "test-secret",
    MAIK_KV: kvShim(),
  };
}
function fundWallet(env, email, inr) {
  env.MAIK_KV._m.set("maik:credit:em:" + email, JSON.stringify({ balance: inr, day: "", chargedToday: 0 }));
}
function resetLlm(impl) {
  llm.calls.length = 0;
  llm.impl = impl || (async () => "{}");
}
async function call(env, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const req = new Request("https://stewardmd.in/api/research/" + path,
    { method, headers, ...(payload !== undefined ? { body: payload } : {}) });
  const res = await onRequest({ request: req, env, params: { path: path.split("?")[0].split("/").filter(Boolean) } });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { http: res.status, ...(data || {}) };
}

describe("ResearchMD drafting options & real-paper calibration", () => {
  test("client files stay ES5-safe and contain no em or en dashes", () => {
    const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const file of [
      "research-draft-options.js",
      "research-po-prompts.js",
      "research-ondevice-draft.js",
      "research-screen-journals.js",
      "research-screen-manuscript.js",
      "research-doc-editor.js",
      "research-screen-thesis.js",
      "research.js",
    ]) {
      const src = readFileSync(new URL("../" + file, import.meta.url), "utf8");
      const codeOnly = stripComments(src);
      assert.equal(src.includes("\u2014") || src.includes("\u2013"), false, file + " must not contain em/en dash");
      assert.doesNotMatch(codeOnly, /\b(const|let)\s+/, file + " must be ES5");
      assert.equal(/=>/.test(codeOnly), false, file + " must not use arrow functions");
    }
  });

  test("benchmark papers and length modes set expected Short/Balanced/Detailed/Journal targets", () => {
    assert.equal(DRAFT_OPTIONS.BENCHMARK_PAPERS.rct.pmid, "41436190");
    assert.equal(DRAFT_OPTIONS.BENCHMARK_PAPERS.cohort.pmid, "39762092");
    assert.equal(DRAFT_OPTIONS.BENCHMARK_PAPERS.srma.pmid, "41422039");

    const shortOpt = DRAFT_OPTIONS.normalizeDraftOption("short");
    assert.equal(shortOpt.lengthMode, "short");
    assert.equal(shortOpt.needsExpand, false);
    assert.equal(shortOpt.poCallBudget, 24);
    assert.ok(shortOpt.targets.totalMain.max <= 1500);

    const balOpt = DRAFT_OPTIONS.normalizeDraftOption(null);
    assert.equal(balOpt.lengthMode, "balanced");
    assert.equal(balOpt.needsExpand, true);
    assert.equal(balOpt.poCallBudget, 64);

    const detOpt = DRAFT_OPTIONS.normalizeDraftOption("detailed");
    assert.equal(detOpt.lengthMode, "detailed");
    assert.equal(detOpt.targets.introduction.min, 400);
    assert.equal(detOpt.targets.introduction.max, 600);
    assert.equal(detOpt.targets.discussion.min, 1000);
    assert.equal(detOpt.targets.discussion.max, 1500);

    const bmjOpen = DRAFT_OPTIONS.normalizeDraftOption({ lengthMode: "journal", journalId: "bmj_open" });
    assert.equal(bmjOpen.journalSpec.wordLimit, 4000);
    assert.equal(bmjOpen.journalSpec.abstractWordLimit, 300);
    assert.equal(bmjOpen.journalSpec.structuredAbstract, true);
    assert.deepEqual(bmjOpen.journalSpec.abstractHeadings, [
      "Objectives", "Design", "Setting", "Participants", "Interventions",
      "Primary outcome measures", "Results", "Conclusions",
    ]);

    const plos = DRAFT_OPTIONS.normalizeDraftOption({ lengthMode: "journal", journalId: "plos_one" });
    assert.equal(plos.journalSpec.structuredAbstract, false);
    assert.deepEqual(plos.journalSpec.abstractHeadings, []);
  });

  test("checkJournalLimits warns when word count, abstract, references, tables, or figures exceed limits", () => {
    const words = (n) => Array(n).fill("word").join(" ");
    const overPaper = {
      sections: [
        { id: "abstract", heading: "Abstract", text: words(400) },
        { id: "introduction", heading: "Introduction", text: words(1000) },
        { id: "methods", heading: "Methods", text: words(1200) },
        { id: "results", heading: "Results", text: words(1200) + " Table 1 Table 2 Table 3 Table 4 Table 5 Table 6 Table 7 Figure 1 Figure 2 Figure 3 Figure 4 Figure 5 Figure 6 Figure 7" },
      ],
      references: Array.from({ length: 35 }, (_, i) => ({ key: "r" + i, citation: "Ref " + i })),
    };
    const res = DRAFT_OPTIONS.checkJournalLimits(overPaper, { id: "ijccm" }, "Original Article");
    assert.equal(res.over, true);
    const checks = res.warnings.map((w) => w.check);
    assert.ok(checks.includes("word_count"));
    assert.ok(checks.includes("abstract"));
    assert.ok(checks.includes("reference_count"));
    assert.ok(checks.includes("tables"));
    assert.ok(checks.includes("figures"));

    const okPaper = {
      sections: [
        { id: "abstract", heading: "Abstract", text: words(220) },
        { id: "introduction", heading: "Introduction", text: words(400) },
        { id: "methods", heading: "Methods", text: words(600) },
        { id: "results", heading: "Results", text: words(500) + " Table 1 Figure 1" },
      ],
      references: [{ key: "r1", citation: "Ref 1" }],
    };
    const okRes = DRAFT_OPTIONS.checkJournalLimits(okPaper, { id: "ijccm" }, "Original Article");
    assert.equal(okRes.over, false);
    assert.equal(okRes.warnings.length, 0);
  });

  test("pricing quotes scale per option and per-section vs whole paper", () => {
    const qShort = quoteTaskPricing({}, "manuscript_draft", 6000, { lengthMode: "short" });
    const qBal = quoteTaskPricing({}, "manuscript_draft", 6000, { lengthMode: "balanced" });
    const qDet = quoteTaskPricing({}, "manuscript_draft", 6000, { lengthMode: "detailed" });
    const qSec = quoteTaskPricing({}, "manuscript_draft", 6000, { lengthMode: "balanced", sectionId: "discussion" });
    assert.ok(qShort.typicalMt < qBal.typicalMt, "short < balanced");
    assert.ok(qBal.typicalMt < qDet.typicalMt, "balanced < detailed");
    assert.ok(qSec.typicalMt < qBal.typicalMt, "section < whole paper");

    const view = researchPricingView({});
    assert.ok(view.tasks.manuscript_draft.modes.short.typicalMt < view.tasks.manuscript_draft.modes.balanced.typicalMt);
    assert.ok(view.tasks.manuscript_draft.modes.balanced.typicalMt < view.tasks.manuscript_draft.modes.detailed.typicalMt);
  });

  test("ai-draft passes Short/Detailed/Journal options, respects per-section mode, and flags journal over-limits", { skip: SKIP }, async () => {
    const env = freshEnv();
    fundWallet(env, "alice@example.com", 200);
    const pr = await call(env, "POST", "v1/projects", "tok-alice", {
      title: "Tranexamic acid for postpartum haemorrhage",
      studyType: "systematic_review",
      researchQuestion: "Does TXA reduce blood loss?",
    });
    assert.equal(pr.http, 201);
    const pid = pr.project.id;

    // 1. Short mode skips inline expansion even when Intro/Discussion are brief
    resetLlm(async () => JSON.stringify({
      title: "TXA short report",
      sections: [
        { id: "abstract", heading: "Abstract", text: "Background: PPH. Methods: Review. Results: Lower blood loss. Conclusion: Effective." },
        { id: "introduction", heading: "Introduction", text: "Postpartum haemorrhage causes maternal mortality." },
        { id: "methods", heading: "Methods", text: "We searched PubMed and pooled trials." },
        { id: "results", heading: "Results", text: "Pooled analysis showed reduced blood loss." },
        { id: "discussion", heading: "Discussion", text: "These concise findings align with clinical practice." },
      ],
    }));
    const shortRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: { lengthMode: "short" },
    });
    assert.equal(shortRes.http, 200, JSON.stringify(shortRes));
    assert.equal(llm.calls.length, 1, "Short mode must not invoke expand call");
    assert.ok(llm.calls[0].opts.system.includes("SHORT"), "Short prompt must pass SHORT option");
    assert.equal(shortRes.draft.draftOption.lengthMode, "short");

    // 2. Detailed mode targets Intro 400-600 and Discussion 1000-1500 and every guideline item
    let callIdx = 0;
    resetLlm(async () => {
      callIdx++;
      if (callIdx === 1) {
        return JSON.stringify({
          title: "TXA full original",
          sections: [
            { id: "abstract", heading: "Abstract", text: "Background: PPH. Methods: Review. Results: Lower blood loss. Conclusion: Effective." },
            { id: "introduction", heading: "Introduction", text: "Short outline for intro." },
            { id: "methods", heading: "Methods", text: Array(80).fill("methodword").join(" ") },
            { id: "results", heading: "Results", text: Array(70).fill("resultword").join(" ") },
            { id: "discussion", heading: "Discussion", text: "Short outline for discussion." },
          ],
        });
      }
      return JSON.stringify({
        sections: [
          { id: "introduction", heading: "Introduction", text: Array(450).fill("word").join(" ") },
          { id: "discussion", heading: "Discussion", text: Array(1100).fill("word").join(" ") },
        ],
      });
    });
    const detRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: { draftOption: { lengthMode: "detailed" } },
    });
    assert.equal(detRes.http, 200, JSON.stringify(detRes));
    assert.equal(llm.calls.length, 2, "Detailed mode runs expansion when brief");
    assert.ok(llm.calls[0].opts.system.includes("DETAILED"));
    assert.ok(llm.calls[0].opts.system.includes("400 to 600"));
    assert.ok(llm.calls[0].opts.system.includes("1000 to 1500"));
    assert.ok(llm.calls[1].opts.system.includes("400 to 600"));
    assert.ok(llm.calls[1].opts.system.includes("1000 to 1500"));
    assert.equal(detRes.draft.draftOption.lengthMode, "detailed");

    // 3. Journal-specific mode (bmj_open) + over-limit warning check (ijccm with >350 abs words)
    resetLlm(async () => JSON.stringify({
      title: "TXA for IJCCM",
      sections: [
        { id: "abstract", heading: "Abstract", text: Array(380).fill("abstractword").join(" ") },
        { id: "introduction", heading: "Introduction", text: Array(350).fill("introword").join(" ") },
        { id: "methods", heading: "Methods", text: Array(400).fill("methodword").join(" ") },
        { id: "results", heading: "Results", text: Array(400).fill("resultword").join(" ") },
        { id: "discussion", heading: "Discussion", text: Array(850).fill("discword").join(" ") },
      ],
    }));
    const jRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: {
        draftOption: { lengthMode: "journal", journalId: "ijccm", articleType: "Original Article" },
      },
    });
    assert.equal(jRes.http, 200, JSON.stringify(jRes));
    assert.ok(llm.calls[0].opts.system.includes("Indian Journal of Critical Care Medicine"));
    assert.ok(llm.calls[0].opts.system.includes("Background, Methods, Results, Conclusion"));
    assert.ok(Array.isArray(jRes.draft.warnings) && jRes.draft.warnings.some((w) => w.check === "abstract"));

    // 4. Per-section drafting returns only that section
    resetLlm(async () => JSON.stringify({
      title: "TXA",
      sections: [
        { id: "discussion", heading: "Discussion", text: Array(360).fill("discword").join(" ") },
      ],
    }));
    const secRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: { lengthMode: "short", sectionId: "discussion", existingSections: [{ id: "results", heading: "Results", text: "Summary result." }] },
    });
    assert.equal(secRes.http, 200, JSON.stringify(secRes));
    assert.equal(secRes.draft.sections.length, 1);
    assert.equal(secRes.draft.sections[0].id, "discussion");
    assert.equal(secRes.draft.draftOption.sectionId, "discussion");
    assert.ok(llm.calls[0].opts.system.includes("PER-SECTION DRAFT MODE"));

    // 5. Keywords-only single-section draft and structured-object abstract under journal mode
    resetLlm(async () => JSON.stringify({
      title: "Heart Failure Study",
      keywords: ["Heart failure", "Serum sodium", "Mortality"],
    }));
    const kwRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: { lengthMode: "journal", journalId: "bmj_open", sectionId: "keywords" },
    });
    assert.equal(kwRes.http, 200, JSON.stringify(kwRes));
    assert.ok(kwRes.draft.sections.some((s) => s.id === "keywords" && /Serum sodium/.test(s.text)));

    resetLlm(async () => JSON.stringify({
      title: "Heart Failure Study",
      sections: [
        { id: "abstract", text: { Objectives: "Assess predictors of mortality.", Results: "Lower sodium predicted risk." } },
      ],
    }));
    const absObjRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "manuscript_draft",
      input: { lengthMode: "journal", journalId: "bmj_open", sectionId: "abstract" },
    });
    assert.equal(absObjRes.http, 200, JSON.stringify(absObjRes));
    assert.match(absObjRes.draft.sections[0].text, /Objectives: Assess predictors/);
  });

  test("PO jobs quote & snapshot carry draftOption and pass targets to PO prompts", { skip: SKIP }, async () => {
    const env = freshEnv();
    fundWallet(env, "alice@example.com", 500);
    const pr = await call(env, "POST", "v1/projects", "tok-alice", {
      title: "BCG meta-analysis",
      studyType: "systematic_review",
      researchQuestion: "Does BCG prevent TB?",
    });
    assert.equal(pr.http, 201);
    const pid = pr.project.id;

    // Lock protocol + add verified study + run
    const now = Date.now();
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_protocols (id,project_id,version,status,content_json,lock_hash,locked_at,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?)"
    ).run(
      "prot_" + pid + "_1", pid, 1, "locked",
      JSON.stringify({
        pico: { population: "adults", intervention: "BCG", comparison: "placebo", outcome: "TB" },
        eligibility: ["RCTs"],
        outcomes: { primary: "TB incidence", secondary: [] },
      }),
      "a".repeat(64), now, "u-alice", now
    );
    const st = await call(env, "POST", "v1/projects/" + pid + "/studies", "tok-alice", {
      label: "Trial One",
      measure: "RR",
      inputs: { events1: 4, n1: 100, events2: 12, n2: 100 },
      locator: { kind: "manual", citation: "Trial One 2020", page: "2" },
      quote: "4/100 vs 12/100",
    });
    assert.equal(st.http, 201, JSON.stringify(st));
    env.RESEARCH_DB._db.prepare("UPDATE research_studies SET verified=1 WHERE id=?").run(st.study.id);
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_runs (id,project_id,measure,model,result_json,engine,engine_version,created_by,created_ts) VALUES (?,?,'RR','random_reml',?,'research-engine','rmd1','u-alice',?)"
    ).run("run_1", pid, JSON.stringify({ estimate: 0.49, ciLower: 0.31, ciUpper: 0.78, p: 0.002, k: 4, i2: 18.5 }), now);

    // Quote comparison for short vs balanced vs detailed
    const qShort = await call(env, "GET", "v1/projects/" + pid + "/jobs/quote?kind=manuscript_draft&lengthMode=short", "tok-alice");
    const qBal = await call(env, "GET", "v1/projects/" + pid + "/jobs/quote?kind=manuscript_draft&lengthMode=balanced", "tok-alice");
    const qDet = await call(env, "GET", "v1/projects/" + pid + "/jobs/quote?kind=manuscript_draft&lengthMode=detailed", "tok-alice");
    assert.equal(qShort.http, 200);
    assert.equal(qShort.calls, 24);
    assert.equal(qBal.calls, 64);
    assert.ok(qShort.quoteMt < qBal.quoteMt);
    assert.ok(qShort.expectedMaxMt < qBal.expectedMaxMt);
    assert.ok(qBal.expectedMaxMt <= qDet.expectedMaxMt);

    // Create device job with Journal-specific BMJ Open option
    const jobRes = await call(env, "POST", "v1/projects/" + pid + "/jobs", "tok-alice", {
      kind: "manuscript_draft",
      runner: "device",
      idempotencyKey: "q-bmj-open-1",
      draftOption: { lengthMode: "journal", journalId: "bmj_open", articleType: "Research" },
    });
    assert.equal(jobRes.http, 202, JSON.stringify(jobRes));
    assert.ok(jobRes.manifest && jobRes.manifest.draftOption);
    assert.equal(jobRes.manifest.draftOption.lengthMode, "journal");
    assert.equal(jobRes.manifest.draftOption.journalId, "bmj_open");
    assert.equal(jobRes.manifest.draftOption.journalSpec.wordLimit, 4000);

    // Verify PO prompts and on-device runner forward draftOption into prompts
    const outPrm = PROMPTS.buildOutlinePrompt({
      ideaMd: "Idea",
      experimentalLogMd: "Log",
      draftOption: jobRes.manifest.draftOption,
    });
    assert.ok(outPrm.prompt.includes("BMJ Open"));
    assert.ok(outPrm.prompt.includes("Objectives, Design, Setting, Participants"));

    const secPrm = PROMPTS.buildSectionPrompt({
      outlineJsonStr: "{}",
      citationMap: {},
      ideaMd: "Idea",
      experimentalLogMd: "Log",
      sectionTitle: "Abstract",
      draftOption: jobRes.manifest.draftOption,
    });
    assert.ok(secPrm.prompt.includes("Objectives, Design, Setting, Participants"));

    const seenGateway = [];
    const ms = await ONDEVICE_DRAFT.run({
      job: jobRes.job,
      manifest: jobRes.manifest,
      token: "tok",
    }, {
      maxRefinementRounds: 0,
      gatewayRequest: async (url, payload) => {
        seenGateway.push(payload);
        if (payload.stepId === "outline") {
          return {
            status: 200,
            data: {
              text: JSON.stringify({
                plotting_plan: [],
                intro_related_work_plan: {},
                section_plan: [
                  { section_title: "Abstract", subsections: [{ subsection_title: "Abstract Content", content_bullets: ["State aim"], citation_hints: [] }] },
                  { section_title: "Introduction", subsections: [{ subsection_title: "Background", content_bullets: ["Explain TB"], citation_hints: [] }] },
                ],
              }),
              usage: { inputTokens: 100, outputTokens: 50 },
            },
          };
        }
        if (payload.stepId === "section:abstract") {
          return {
            status: 200,
            data: {
              text: "```latex\n\\section*{Abstract}\nObjectives: Test BCG.\n```",
              usage: { inputTokens: 100, outputTokens: 30 },
            },
          };
        }
        return {
          status: 200,
          data: {
            text: "```latex\n\\section{Introduction}\nTuberculosis remains a global burden.\n```",
            usage: { inputTokens: 100, outputTokens: 30 },
          },
        };
      },
      apiRequest: async () => ({ ok: true }),
    });
    assert.ok(ms && ms.sections && ms.sections.length === 2);
    assert.ok(seenGateway.some((p) => p.prompt && p.prompt.includes("BMJ Open")), "on-device PO gateway prompt must include journal rules");
  });

  test("case_report_draft carries draftOption directives and flags journal over-limits", { skip: SKIP }, async () => {
    const env = freshEnv();
    fundWallet(env, "alice@example.com", 200);
    const pr = await call(env, "POST", "v1/projects", "tok-alice", {
      title: "Rare scrub typhus case",
      studyType: "case-report",
    });
    assert.equal(pr.http, 201);
    const pid = pr.project.id;

    resetLlm(async () => JSON.stringify({
      sections: {
        title: "Scrub typhus with ARDS",
        abstract: Array(380).fill("word").join(" "),
        introduction: "Scrub typhus is endemic.",
        casePresentation: "A 40-year-old presented with eschar.",
        timeline: "Day 1 admission.",
        discussion: "Early doxycycline helped.",
        conclusion: "Prompt recognition matters.",
        patientPerspective: "",
        learningPoints: ["Look for eschar"],
      },
    }));
    const res = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "case_report_draft",
      input: {
        caseText: "40yo male with fever and eschar improved with doxycycline.",
        draftOption: { lengthMode: "journal", journalId: "ijccm", articleType: "Original Article" },
      },
    });
    assert.equal(res.http, 200, JSON.stringify(res));
    assert.ok(llm.calls[0].opts.system.includes("Indian Journal of Critical Care Medicine"));
    assert.equal(res.draft.draftOption.journalId, "ijccm");
    assert.ok(Array.isArray(res.draft.warnings) && res.draft.warnings.some((w) => w.check === "abstract"));
  });

  test("single-section on-device PO drafts only target section and ingest preserves untouched sections", { skip: SKIP }, async () => {
    const env = freshEnv();
    fundWallet(env, "alice@example.com", 500);
    const pr = await call(env, "POST", "v1/projects", "tok-alice", {
      title: "BCG single section PO test",
      studyType: "systematic_review",
      researchQuestion: "Does BCG prevent TB?",
    });
    const pid = pr.project.id;
    const now = Date.now();
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_protocols (id,project_id,version,status,content_json,lock_hash,locked_at,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?)"
    ).run(
      "prot_" + pid + "_1", pid, 1, "locked",
      JSON.stringify({ pico: { population: "adults", intervention: "BCG", comparison: "placebo", outcome: "TB" }, eligibility: ["RCTs"], outcomes: { primary: "TB", secondary: [] } }),
      "a".repeat(64), now, "u-alice", now
    );
    const st = await call(env, "POST", "v1/projects/" + pid + "/studies", "tok-alice", {
      label: "Trial One",
      measure: "RR",
      inputs: { events1: 4, n1: 100, events2: 12, n2: 100 },
      locator: { kind: "manual", citation: "Trial One 2020", page: "2" },
      quote: "4/100 vs 12/100",
    });
    env.RESEARCH_DB._db.prepare("UPDATE research_studies SET verified=1 WHERE id=?").run(st.study.id);
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_runs (id,project_id,measure,model,result_json,engine,engine_version,created_by,created_ts) VALUES (?,?,'RR','random_reml',?,'research-engine','rmd1','u-alice',?)"
    ).run("run_1", pid, JSON.stringify({ estimate: 0.49, ciLower: 0.31, ciUpper: 0.78, p: 0.002, k: 4, i2: 18.5 }), now);

    // Seed existing v1 manuscript with Abstract + Methods + Discussion
    await env.RESEARCH_R2.put("r2/seed_full.json", JSON.stringify({
      draft: {
        title: "BCG Original Title",
        authors: ["Dr. A"],
        references: [{ key: "trial2020", citation: "Trial 2020" }],
        sections: [
          { id: "abstract", heading: "Abstract", level: 1, text: "Untouched abstract text." },
          { id: "methods", heading: "Methods", level: 1, text: "Untouched methods text." },
          { id: "discussion", heading: "Discussion", level: 1, text: "Old discussion text." },
        ],
      },
    }));
    const ctx = { db: env.RESEARCH_DB, env, api: { uuid: (p) => p + Math.random().toString(36).slice(2, 10), audit: async () => {} } };
    const v1Id = await ingestManuscriptJob(ctx, {
      id: "job_seed_1", project_id: pid, kind: "manuscript_draft", status: "succeeded", result_r2_key: "r2/seed_full.json", created_by: "u-alice",
    });
    assert.ok(v1Id);

    const jobRes = await call(env, "POST", "v1/projects/" + pid + "/jobs", "tok-alice", {
      kind: "manuscript_draft",
      runner: "device",
      idempotencyKey: "q-single-sec-1",
      draftOption: { lengthMode: "short", sectionId: "discussion" },
    });
    assert.equal(jobRes.http, 202, JSON.stringify(jobRes));

    const seenSteps = [];
    const ms = await ONDEVICE_DRAFT.run({
      job: jobRes.job,
      manifest: jobRes.manifest,
      token: "tok",
    }, {
      maxRefinementRounds: 0,
      gatewayRequest: async (url, payload) => {
        seenSteps.push(payload.stepId);
        if (payload.stepId === "outline") {
          return {
            status: 200,
            data: {
              text: JSON.stringify({
                plotting_plan: [],
                intro_related_work_plan: {},
                section_plan: [
                  { section_title: "Abstract", subsections: [{ subsection_title: "Abstract Content", content_bullets: ["Aim"], citation_hints: [] }] },
                  { section_title: "Methods", subsections: [{ subsection_title: "Methods", content_bullets: ["PRISMA"], citation_hints: [] }] },
                  { section_title: "Discussion", subsections: [{ subsection_title: "Discussion", content_bullets: ["Findings"], citation_hints: [] }] },
                ],
              }),
              usage: { inputTokens: 80, outputTokens: 40 },
            },
          };
        }
        return {
          status: 200,
          data: {
            text: "```latex\n\\section{Discussion}\nRewritten discussion from single-section PO.\n```",
            usage: { inputTokens: 90, outputTokens: 35 },
          },
        };
      },
      apiRequest: async () => ({ ok: true }),
    });
    assert.deepEqual(seenSteps, ["outline", "section:discussion"], "single-section PO must only draft outline + Discussion section");
    assert.equal(ms.sectionId, "discussion");
    assert.equal(ms.sections.length, 1);

    // Ingest single-section PO output onto existing v1 and confirm untouched sections stay intact
    await env.RESEARCH_R2.put("r2/single_sec.json", JSON.stringify({ draft: ms }));
    const v2Id = await ingestManuscriptJob(ctx, {
      id: "job_single_2", project_id: pid, kind: "manuscript_draft", status: "succeeded", result_r2_key: "r2/single_sec.json", created_by: "u-alice",
    });
    assert.ok(v2Id);
    const msGet = await call(env, "GET", "v1/projects/" + pid + "/manuscript", "tok-alice");
    assert.equal(msGet.http, 200);
    const byId = Object.fromEntries(msGet.manuscript.sections.map((s) => [s.id, s.text]));
    assert.equal(byId.abstract, "Untouched abstract text.");
    assert.equal(byId.methods, "Untouched methods text.");
    assert.match(byId.discussion, /Rewritten discussion from single-section PO/);
  });
});
