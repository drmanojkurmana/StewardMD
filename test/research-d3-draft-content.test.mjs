import "./helpers/json-import-attr.mjs";
/* Phase D3 unit tests: design-aware manuscript_draft content (PRISMA 2020 & STROBE),
 * Pass 2 length expansion, Declarations + Appendix, gate compatibility, and Master Chart
 * unadjusted estimates + EPV + aggregate variable metadata.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-d3-draft-content.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP = DatabaseSync ? false : "node:sqlite unavailable";

const repo = new URL("../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, repo), "utf8");

const CLAIMS = {
  "tok-alice": { sub: "u-alice", email: "alice@example.com", email_verified: true },
};
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: { ...realAuth, verifyFirebaseClaims: async (t) => CLAIMS[t] || null },
});

const llmCalls = [];
let llmResponder = async () => JSON.stringify({ title: "Test", sections: [] });
mock.module("../functions/api/ai/[[path]].js", {
  namedExports: {
    callGemini: async (env, parts, maxTokens, opts) => {
      llmCalls.push({ parts, maxTokens, opts });
      if (opts && opts.meta) {
        opts.meta.usage = { promptTokenCount: 200, candidatesTokenCount: 150, thoughtsTokenCount: 0 };
        opts.meta.model = opts.model;
      }
      return llmResponder(env, parts, maxTokens, opts);
    },
  },
});

const { onRequest } = await import("../functions/api/research/[[path]].js");
const { gateManuscript, verifiedEvidenceNumbers, tokenTable, sortSectionsInTemplateOrder } = await import("../functions/api/research/_manuscript.js");
const SCHEMA = read("functions/db/research_schema.sql");

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args),
  });
  const kv = new Map();
  kv.set("maik:credit:em:alice@example.com", JSON.stringify({ balance: 500, day: "", chargedToday: 0 }));
  return {
    RESEARCH_MODE: "pilot",
    RESEARCH_CONTACT_EMAIL: "support@example.com",
    RESEARCH_DB: {
      _db: db,
      prepare: (s) => stmt(s),
      batch: async (list) => {
        db.exec("BEGIN");
        try { list.forEach((s) => s._exec()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
        return [];
      },
    },
    MAIK_KV: {
      async get(k, type) { const v = kv.get(k); return v == null ? null : (type === "json" ? JSON.parse(v) : v); },
      async put(k, v) { kv.set(k, String(v)); },
    },
  };
}

async function api(env, method, path, body) {
  const req = new Request("https://stewardmd.in/api/research/" + path, {
    method,
    headers: { Authorization: "Bearer tok-alice", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const res = await onRequest({ request: req, env, params: { path: path.split("?")[0].split("/").filter(Boolean) } });
  let data = null;
  try { data = await res.json(); } catch {}
  return { http: res.status, ...(data || {}) };
}

function words(n, seed) {
  return Array.from({ length: n }, (_, i) => seed + "_" + i).join(" ");
}

test("D3 PRISMA 2020: manuscript_draft sends protocol/search dates/PRISMA/RoB domains/GRADE reasons/sensitivity, runs Pass 2 expansion, strips boilerplate, and attaches Declarations + Appendix", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "Tranexamic acid for postpartum haemorrhage",
    studyType: "systematic_review",
    researchQuestion: "Does prophylactic intravenous TXA reduce PPH after vaginal delivery?",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();

  db.prepare("INSERT INTO research_protocols (id,project_id,version,status,content_json,lock_hash,locked_at,created_by,created_ts) VALUES (?,?,1,'locked',?,?,?,?,?)")
    .run("prot_1", pid, JSON.stringify({
      pico: { population: "Women undergoing vaginal birth", intervention: "Prophylactic IV TXA", comparison: "Placebo", outcome: "PPH >= 500 mL" },
      eligibility: ["Randomised controlled trials"],
      prospero: { registrationNumber: "CRD42026000123" },
    }), "hash1", now, "u-alice", now);

  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,date_to,result_count,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?)")
    .run("sr_pm", pid, "pubmed", "(tranexamic acid[tiab]) AND (postpartum hemorrhage[mh])", "2026-11-15", 97, "u-alice", now);
  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,date_to,result_count,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?)")
    .run("sr_ep", pid, "europe_pmc", "tranexamic acid AND postpartum haemorrhage", "2026-11-15", 92, "u-alice", now);

  const trials = [
    { id: "st_1", pmid: "23023559", label: "Gungorduk 2013", e1: 4, n1: 222, e2: 15, n2: 220, overall: "some_concerns" },
    { id: "st_2", pmid: "30134136", label: "Sentilhes 2018", e1: 156, n1: 1921, e2: 188, n2: 1918, overall: "low" },
    { id: "st_3", pmid: "39129492", label: "Zhang 2024", e1: 186, n1: 1128, e2: 215, n2: 1117, overall: "low" },
    { id: "st_4", pmid: "35241023", label: "Igboke 2022", e1: 10, n1: 195, e2: 14, n2: 196, overall: "low" },
  ];
  for (const t of trials) {
    db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
      .run(t.id, pid, t.label, "RR",
        JSON.stringify({ events1: t.e1, n1: t.n1, events2: t.e2, n2: t.n2 }),
        JSON.stringify({ citation: t.label + " Trial. PMID " + t.pmid + "." }),
        "Events were " + t.e1 + "/" + t.n1 + " vs " + t.e2 + "/" + t.n2 + ".", now, now, now);
    db.prepare("INSERT INTO research_rob_assessments (id,project_id,study_id,tool,assessor_uid,domains_json,overall,created_ts) VALUES (?,?,?,'rob2','u-alice',?,?,?)")
      .run("rb_" + t.id, pid, t.id, JSON.stringify([{ key: "d1", judgement: "low" }, { key: "d2", judgement: t.overall }]), t.overall, now);
  }

  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("run_1", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({
        model: "random_reml",
        test: "knha",
        pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 },
        heterogeneity: { q: 4.54, df: 3, i2: 0, tau2: 0, tau2Estimator: "REML" },
        weights: [10, 40, 35, 15],
      }),
      JSON.stringify({
        inputs: trials.map((t) => ({ id: t.id, values: { events1: t.e1, n1: t.n1, events2: t.e2, n2: t.n2 } })),
      }),
      "u-alice", now);

  db.prepare("INSERT INTO research_grade_assessments (id,project_id,run_id,outcome,design,input_json,result_json,baseline_risk,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("gr_1", pid, "run_1", "PPH >= 500 mL", "rct",
      JSON.stringify({ domains: { imprecision: { rating: "serious", reason: "95% CI crosses line of no effect" } } }),
      JSON.stringify({ certainty: "moderate" }), 0.12, now, now);

  let callIdx = 0;
  llmResponder = async () => {
    callIdx++;
    if (callIdx === 1) {
      return JSON.stringify({
        title: "Prophylactic tranexamic acid for postpartum haemorrhage",
        sections: [
          { id: "abstract", heading: "Abstract", text: "Across {{run:run_1.k}} trials ({{run:run_1.n}} participants), {{run:run_1.test}} adjusted RR {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}); moderate certainty." },
          { id: "introduction", heading: "Introduction", text: "Short intro needing expansion." },
          { id: "methods", heading: "Methods", text: "No additional protocol, sample-size, randomisation or blinding, study-flow, ethics, or trial-registration details are asserted here. " + words(60, "method") },
          { id: "results", heading: "Results", text: "Fixed-effect RR 0.829 (95% CI 0.730 to 0.942, I^2 = 34.0%). Leave-one-out refits crossed no effect in 3 of 4 iterations. RoB 2 assessed 4 trials: 3 low risk, 1 some concerns. Pooled {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}). Funnel plot and Egger test were omitted with fewer than 10 studies. " + words(40, "result") },
          { id: "discussion", heading: "Discussion", text: "Short discussion needing expansion [@st_2]." },
        ],
      });
    }
    return JSON.stringify({
      sections: [
        { id: "introduction", heading: "Introduction", text: words(340, "intro") + " [@st_1]." },
        { id: "discussion", heading: "Discussion", text: "TXA may reduce blood loss [@st_2] " + words(850, "disc") + " {{run:run_1.estimate}}." },
      ],
    });
  };

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "TXA for PPH", studyType: "systematic_review" },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(llmCalls.length, 2, "Pass 2 expanded short Introduction and Discussion");
  assert.equal(llmCalls[0].maxTokens, 4000, "T2 ceiling used for manuscript_draft");

  const sent1 = llmCalls[0].parts[0].text;
  const sys1 = llmCalls[0].opts.system;
  assert.ok(sys1.includes("300 to 500 words") && sys1.includes("800 to 1,200 words"), "Word count targets in system prompt");
  assert.ok(sent1.includes("CRD42026000123"), "PROSPERO registration passed");
  assert.ok(sent1.includes("pubmed (97 records) [searched November 2026]"), "Search date formatted as Month YYYY (PHI-safe)");
  assert.ok(sent1.includes("D1 randomisation: low"), "RoB 2 domains passed");
  assert.ok(sent1.includes("Overall RoB counts across 4 assessed studies: 3 low risk, 1 some concerns"), "RoB overall counts passed");
  assert.ok(sent1.includes("downgraded for imprecision"), "GRADE downgrade reason passed");
  assert.ok(sent1.includes("Fixed-effect sensitivity analysis:"), "Fixed-effect sensitivity passed");
  assert.ok(sent1.includes("Leave-one-out sensitivity (4 refits"), "Leave-one-out sensitivity passed");
  assert.ok(sent1.includes("fewer than 10 studies (k = 4)"), "k<10 reporting bias note passed");

  const byId = new Map(res.draft.sections.map((s) => [s.id, s]));
  assert.ok(byId.get("introduction").text.split(/\s+/).length >= 300, "Expanded introduction meets 300+ words");
  assert.ok(byId.get("discussion").text.split(/\s+/).length >= 800, "Expanded discussion meets 800+ words");
  assert.equal(byId.get("methods").text.includes("No additional protocol"), false, "Boilerplate stripped");
  assert.ok(byId.has("declarations"), "Declarations section present");
  assert.ok(byId.has("references"), "References section present");
  assert.ok(byId.has("appendix"), "Appendix section present");
  assert.ok(byId.get("appendix").text.includes("(tranexamic acid[tiab]) AND (postpartum hemorrhage[mh])"), "Verbatim PubMed query in Appendix");
  assert.ok(byId.get("appendix").text.includes("[@st_1]"), "Study characteristics in Appendix");

  // Verify export gate accepts the drafted Results (sensitivity + RoB 2 + k<10 + PRISMA) and canonical order
  const table = await tokenTable(env.RESEARCH_DB, pid, {});
  const evidence = await verifiedEvidenceNumbers(env.RESEARCH_DB, pid);
  const gate = gateManuscript(res.draft.sections, res.draft.references, table, { requireRunTokens: true, traceableNumbers: evidence });
  assert.deepEqual(gate.gateFailures, [], "Drafted sections pass gateManuscript: " + JSON.stringify(gate.gateFailures));

  const sortedIds = sortSectionsInTemplateOrder(res.draft.sections.map((s) => ({ section_id: s.id, heading: s.heading, level: 1 }))).map((s) => s.section_id);
  assert.deepEqual(sortedIds, ["abstract", "introduction", "methods", "results", "discussion", "declarations", "references", "appendix"]);
});

test("D3 STROBE: manuscript_draft sends Master Chart metadata, covariate rationale & public-dataset Declarations", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "Heart failure mortality risk factors",
    studyType: "cohort",
    researchQuestion: "Which clinical factors predict mortality in chronic heart failure?",
  });
  const pid = created.project.id;
  llmResponder = async () => JSON.stringify({
    title: "Heart failure mortality risk factors",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Retrospective cohort of 299 patients with 96 deaths." },
      { id: "introduction", heading: "Introduction", text: "Heart failure carries high mortality." },
      { id: "methods", heading: "Methods", text: "Variables included ejection fraction (%) and serum creatinine (mg/dL). Same adjustment covariates were selected." },
      { id: "results", heading: "Results", text: "Unadjusted and adjusted estimates matched." },
      { id: "discussion", heading: "Discussion", text: "Findings highlight renal and systolic risk [@dataset_source]." },
    ],
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "Heart failure mortality risk factors",
      studyType: "cohort",
      datasetSource: {
        mode: "published",
        doi: "10.1186/s12911-020-1023-5",
        title: "Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone",
        authors: ["Chicco D", "Jurman G"],
        journal: "BMC Med Inform Decis Mak",
        year: 2020,
        volume: "20",
        pages: "16",
      },
      masterchart: {
        rowCount: 299,
        columnCount: 13,
        followUpRange: { label: "follow-up time", unit: "days", min: 4, max: 285, median: 115 },
        variables: [
          { name: "ejection_fraction", label: "ejection fraction", unit: "%", type: "numeric", missing: 0 },
          { name: "serum_creatinine", label: "serum creatinine", unit: "mg/dL", type: "numeric", missing: 0 },
          { name: "sex", label: "sex", unit: "", type: "binary", missing: 0, valueLabels: { "0": "women", "1": "men" } },
        ],
        software: "StewardMD ResearchMD statistical engine (rod2)",
      },
      resultsText: "n = 299, events = 96. Ejection fraction (%): OR 0.93, unadjusted OR 0.94.",
    },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const sys = llmCalls[0].opts.system;
  const sent = llmCalls[0].parts[0].text;
  assert.ok(sys.includes("unadjusted") && sys.includes("adjusted"), "STROBE prompt requests unadjusted and adjusted estimates");
  assert.ok(sys.includes("same adjustment set") && sys.includes("Schoenfeld"), "STROBE prompt requests covariate rationale and PH check");
  assert.ok(sys.includes("events per variable (EPV)"), "STROBE prompt requests EPV");
  assert.ok(sent.includes("Cohort sample size: n = 299 participants across 13 recorded variables"), "Master Chart sample size passed");
  assert.ok(sent.includes("Follow-up duration (follow-up time): range 4 to 285 days, median 115 days"), "Follow-up range passed");
  assert.ok(sent.includes("ejection fraction (%) [numeric, 0 missing]"), "Variable definition, unit, and missingness passed");
  assert.ok(sent.includes("StewardMD ResearchMD statistical engine (rod2)"), "Software version passed");
  const decl = res.draft.sections.find((s) => s.id === "declarations");
  assert.ok(decl && decl.text.includes("public de-identified clinical dataset"), "Fallback Declarations includes public de-identified data statement");
  assert.ok(decl && decl.text.includes("10.1186/s12911-020-1023-5"), "Declarations includes dataset citation");
});

test("D3 Master Chart: computes unadjusted OR/HR, EPV, and follow-up range alongside adjusted models, and Manuscript forwards aggregate metadata", () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  const rows = [];
  for (let i = 0; i < 60; i++) {
    const dead = i < 20 ? "1" : "0";
    const age = String(i < 20 ? 68 + (i % 10) : 45 + (i % 12));
    const ef = String(i < 20 ? 25 + (i % 10) : 45 + (i % 15));
    const t = String(10 + i * 3);
    rows.push([age, ef, t, dead]);
  }
  const lsMap = {
    smd_rmd_masterchart_v1: JSON.stringify({
      p1: {
        fileName: "hf.csv",
        columns: ["age", "ejection_fraction", "time", "DEATH_EVENT"],
        rows,
        types: { age: "numeric", ejection_fraction: "numeric", time: "numeric", DEATH_EVENT: "binary" },
        varLabels: { age: "age", ejection_fraction: "ejection fraction", time: "follow-up time", DEATH_EVENT: "death event" },
        varUnits: { age: "years", ejection_fraction: "%", time: "days" },
        valueLabels: {},
      },
    }),
  };
  ctx.localStorage = { getItem: (k) => lsMap[k] || null, setItem: () => {} };
  let postedBody = null;
  ctx.SMD = {
    store: { getState: () => ({ runs: {} }), getActiveProject: () => ({ id: "p1", serverId: "p1", studyType: "cohort" }) },
    api: { request: (_m, _u, b) => { postedBody = b; return Promise.resolve({ draft: {} }); } },
    p2: {}, ai: { state: () => ({}) },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(read("research-stats.js"), ctx);
  runInContext(read("research-explain.js"), ctx);
  runInContext(read("research-roc-view.js"), ctx);
  runInContext(read("research-screen-masterchart.js"), ctx);
  runInContext(read("research-screen-manuscript.js"), ctx);

  const mc = ctx.SMD_RESEARCH.screens.masterchart;
  const logTxt = mc._manuscriptTextFor({
    kind: "logistic",
    outcome: "DEATH_EVENT",
    totalRows: 60,
    unadjusted: {
      age: { or: 1.25, ciLower: 1.12, ciUpper: 1.40, p: 0.0001 },
      ejection_fraction: { or: 0.85, ciLower: 0.78, ciUpper: 0.93, p: 0.0004 },
    },
    log: {
      n: 60, events: 20,
      coefficients: [
        { name: "Intercept", or: 1 },
        { name: "age", predictor: "age", or: 1.20, ciLower: 1.05, ciUpper: 1.38, p: 0.008 },
        { name: "ejection_fraction", predictor: "ejection_fraction", or: 0.88, ciLower: 0.79, ciUpper: 0.98, p: 0.02 },
      ],
    },
  });
  assert.ok(logTxt.includes("Events per variable (EPV): 10.0 (20 events / 2 parameters)"), logTxt);
  assert.ok(logTxt.includes("age (years): OR 1.20"), logTxt);
  assert.ok(logTxt.includes("unadjusted OR 1.25 (95% CI 1.12 to 1.40)"), logTxt);

  const survTxt = mc._manuscriptTextFor({
    kind: "survival",
    ok: true,
    event: "DEATH_EVENT",
    followUp: { label: "follow-up time (days)", min: 10, max: 187, median: 98.5 },
    km: { groups: [{ name: "All", n: 60, nEvents: 20, median: { value: null } }] },
    unadjusted: {
      age: { hr: 1.10, ciLower: 1.02, ciUpper: 1.19, p: 0.01 },
      ejection_fraction: { hr: 0.90, ciLower: 0.84, ciUpper: 0.96, p: 0.002 },
    },
    cox: {
      ok: true,
      coefficients: [
        { term: "age", predictor: "age", hr: 1.08, ciLower: 1.00, ciUpper: 1.17, p: 0.04, estimable: true },
        { term: "ejection_fraction", predictor: "ejection_fraction", hr: 0.91, ciLower: 0.85, ciUpper: 0.98, p: 0.01, estimable: true },
      ],
    },
  });
  assert.ok(survTxt.includes("follow-up time (days): range 10.0 to 187.0, median 98.5"), survTxt);
  assert.ok(survTxt.includes("Cox model events per variable (EPV): 10.0 (20 events / 2 parameters)"), survTxt);
  assert.ok(survTxt.includes("unadjusted HR 1.10 (95% CI 1.02 to 1.19)"), survTxt);

  return ctx.SMD_RESEARCH.screens.manuscript._startManuscriptDraft().then(() => {
    assert.ok(postedBody && postedBody.input && postedBody.input.masterchart, "startManuscriptDraft forwards masterchart summary");
    assert.equal(postedBody.input.masterchart.rowCount, 60);
    assert.equal(postedBody.input.masterchart.followUpRange.min, 10);
    assert.equal(postedBody.input.masterchart.followUpRange.max, 187);
    assert.equal(JSON.stringify(postedBody.input.masterchart).includes("68"), false, "no raw patient values leaked in masterchart metadata");
  });
});

test("D3 audit fixes: fetchBackgroundRefs uses ctx.env, stripBareNumbers keeps structural notation/labels/units, Pass 2 sees tokens, and gate allows k < 10", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA meta-analysis",
    studyType: "systematic_review",
    researchQuestion: "Does TXA reduce PPH?",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,quote,measure,inputs_json,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES ('st_1',?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run(pid, "Trial A", "Blood loss >= 500 mL within 24 hours.", "RR", JSON.stringify({ events1: 4, n1: 100, events2: 8, n2: 100 }), now, now, now);
  db.prepare("INSERT INTO research_rob_assessments (id,project_id,study_id,tool,assessor_uid,domains_json,overall,created_ts) VALUES ('rob_1',?,?,'rob2','u-alice','[]','low',?)")
    .run(pid, "st_1", now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES ('run_1',?,'RR','random_reml','knha',0.95,?,?,'u-alice',?)")
    .run(
      pid,
      JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: -0.6931, ciLower: -1.386, ciUpper: 0, p: 0.05 }, heterogeneity: { i2: 0, tau2: 0, q: 0.5, df: 1 }, weights: [1] }),
      JSON.stringify({ inputs: [{ id: "st_1", values: { events1: 4, n1: 100, events2: 8, n2: 100 } }] }),
      now
    );

  let callIdx = 0;
  llmResponder = async () => {
    callIdx++;
    if (callIdx === 1) {
      return JSON.stringify({
        title: "TXA meta-analysis",
        sections: [
          { id: "abstract", heading: "Abstract", text: "Background and objective: evaluate TXA. Results showed RR 0.49 {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}), I^2 {{run:run_1.i2}}, k < 10. " + words(30, "abs") },
          { id: "introduction", heading: "Introduction", text: "Short intro. " + words(30, "intro0") },
          { id: "methods", heading: "Methods", text: "PRISMA 2020 methods. " + words(40, "meth") },
          { id: "results", heading: "Results", text: "Table 1 summarises 0 high risk studies on RoB 2; PPH (> 500 mL within 24 hours) was {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}), I^2 {{run:run_1.i2}}. Bare 42 removed. Egger omitted for k < 10 and at least 10 studies required. " + words(30, "res") },
          { id: "discussion", heading: "Discussion", text: "Short discussion. " + words(20, "disc0") },
        ],
      });
    }
    return JSON.stringify({
      sections: [
        { id: "introduction", heading: "Introduction", text: words(340, "intro") },
        { id: "discussion", heading: "Discussion", text: words(830, "disc") + " {{run:run_1.estimate}}" },
      ],
    });
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ esearchresult: { idlist: [] } }), { status: 200, headers: { "content-type": "application/json" } });
  let res;
  try {
    res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
      task: "manuscript_draft",
      input: { title: "TXA review", studyType: "systematic_review", fetchBackgroundRefs: true },
    });
  } finally {
    globalThis.fetch = origFetch;
  }
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(llmCalls.length, 2, "Pass 2 expansion ran");
  const pass2Prompt = llmCalls[1].parts[0].text;
  assert.ok(pass2Prompt.includes("{{run:run_1.estimate}}"), "Pass 2 receives allowed run tokens");
  assert.ok(pass2Prompt.includes("Initial Introduction:"), "Pass 2 receives initial intro");
  assert.ok(pass2Prompt.includes("Higgins-Thompson I^2"), "Pass 2 receives heterogeneity note");

  const abs = res.draft.sections.find((s) => s.id === "abstract").text;
  const rsl = res.draft.sections.find((s) => s.id === "results").text;
  assert.equal(abs.includes("0.49"), false, "bare unverified 0.49 stripped from Abstract");
  assert.ok(abs.includes("95% CI") && abs.includes("I^2") && abs.includes("k < 10"), abs);
  assert.equal(rsl.includes("42"), false, "bare unverified 42 stripped from Results");
  assert.ok(rsl.includes("Table 1") && rsl.includes("0 high risk") && rsl.includes("RoB 2") && rsl.includes("500 mL") && rsl.includes("24 hours") && rsl.includes("I^2") && rsl.includes("k < 10"), rsl);

  const gateRes = gateManuscript(
    [{ id: "results", heading: "Results", text: "In PRISMA 2020 with RoB 2, Egger was omitted because k < 10 (at least 10 studies required)." }],
    [],
    {}
  );
  assert.equal(gateRes.gatesPassed, true, JSON.stringify(gateRes.gateFailures));
});

test("D3/D6 audit fixes: cited background PubMed refs enter References and pass gateManuscript, and GRADE level='no' is not logged as a downgrade", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA meta-analysis",
    studyType: "systematic_review",
    researchQuestion: "Does TXA reduce PPH after vaginal birth?",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,quote,measure,inputs_json,locator_json,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES ('st_1',?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run(pid, "Sentilhes 2018", "PPH 156/1921 vs 188/1918.", "RR", JSON.stringify({ events1: 156, n1: 1921, events2: 188, n2: 1918 }), JSON.stringify({ citation: "Sentilhes L, et al. N Engl J Med 2018. PMID 30134136." }), now, now, now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES ('run_1',?,'RR','random_reml','knha',0.95,?,?,'u-alice',?)")
    .run(
      pid,
      JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 }, heterogeneity: { i2: 0, tau2: 0, q: 0.5, df: 1 }, weights: [1] }),
      JSON.stringify({ inputs: [{ id: "st_1", values: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }] }),
      now
    );
  db.prepare("INSERT INTO research_grade_assessments (id,project_id,run_id,outcome,design,input_json,result_json,baseline_risk,created_ts,updated_ts) VALUES ('gr_1',?,'run_1','Postpartum haemorrhage','rct',?,?,0.1,?,?)")
    .run(
      pid,
      JSON.stringify({
        domains: {
          riskOfBias: { level: "no", reason: "" },
          inconsistency: { level: "no", reason: "" },
          indirectness: { level: "no", reason: "" },
          imprecision: { level: "serious", reason: "95% CI crosses 1.0" },
          publicationBias: { level: "no", reason: "" },
        },
      }),
      JSON.stringify({ certainty: "moderate" }),
      now,
      now
    );

  llmResponder = async () => JSON.stringify({
    title: "TXA meta-analysis",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background: whether TXA reduces bleeding after vaginal birth [@bg_pmid998877]. Results: {{run:run_1.test}} adjusted RR {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}})." },
      { id: "introduction", heading: "Introduction", text: "Postpartum haemorrhage remains a major cause of maternal death [@bg_pmid998877]. " + words(320, "intro") },
      { id: "methods", heading: "Methods", text: "Methods following PRISMA 2020." },
      { id: "results", heading: "Results", text: "Trial [@st_1] contributed {{run:run_1.n}} participants with RR {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}})." },
      { id: "discussion", heading: "Discussion", text: "Our findings align with prior reports [@bg_pmid998877] and trial [@st_1]. " + words(820, "disc") },
    ],
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "TXA meta-analysis",
      studyType: "systematic_review",
      backgroundRefs: [
        {
          key: "bg_pmid998877",
          pmid: "998877",
          doi: "10.1000/bg.998877",
          citation: "Say L, et al. Global causes of maternal death. Lancet Glob Health. 2014;2(6):e323-333. doi:10.1000/bg.998877. PMID 998877.",
        },
        {
          key: "bg_unused",
          pmid: "112233",
          doi: "10.1000/bg.112233",
          citation: "Unused ref. 2020. doi:10.1000/bg.112233. PMID 112233.",
        },
      ],
    },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const sysPrompt = String((llmCalls[0].opts && llmCalls[0].opts.system) || "");
  const userPrompt = String(llmCalls[0].parts[0].text || "");
  assert.ok(sysPrompt.includes("Results and Discussion"), "system prompt instructs claim linking in Results and Discussion without Abstract citations");
  assert.ok(userPrompt.includes("imprecision (serious: 95% CI crosses 1.0)"), "serious GRADE domain included");
  assert.equal(userPrompt.includes("risk of bias (no)"), false, "GRADE level='no' must not appear as a downgrade");
  assert.equal(userPrompt.includes("inconsistency (no)"), false, "GRADE level='no' must not appear as a downgrade");

  const refKeys = (res.draft.references || []).map((r) => r.key);
  assert.ok(refKeys.includes("st_1"), "study ref included");
  assert.ok(refKeys.includes("bg_pmid998877"), "cited background PubMed ref included in draft.references");
  assert.equal(refKeys.includes("bg_unused"), false, "uncited background ref omitted");
  const refsSec = res.draft.sections.find((s) => s.id === "references");
  assert.ok(refsSec && refsSec.text.includes("PMID 998877"), "References section includes cited background ref");

  const gateRes = gateManuscript(res.draft.sections, res.draft.references, {
    "run_1.test": { value: "knha", runId: "run_1", measure: "RR", null: 1 },
    "run_1.estimate": { value: 0.83, runId: "run_1", measure: "RR", null: 1 },
    "run_1.ciLower": { value: 0.64, runId: "run_1", measure: "RR", null: 1 },
    "run_1.ciUpper": { value: 1.07, runId: "run_1", measure: "RR", null: 1 },
    "run_1.n": { value: 3839, runId: "run_1", measure: "RR", null: 1 },
  });
  assert.equal(gateRes.gatesPassed, true, JSON.stringify(gateRes.gateFailures));
});

test("D6 reliability: oneCall passes json:true through runUserAi, manuscriptDraft unwraps nested objects, and manuscript_expand expands intro/discussion independently", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "Heart failure cohort",
    studyType: "Cohort study",
    researchQuestion: "Baseline predictors of mortality",
  });
  const pid = created.project.id;

  llmResponder = async () => JSON.stringify({
    manuscript: {
      title: "Heart failure cohort",
      sections: [
        { id: "abstract", heading: "Abstract", text: "**Background:** Heart failure cohort. **Methods:** Retrospective cohort. **Results:** 299 patients. **Conclusion:** Associations noted." },
        { id: "introduction", heading: "Introduction", text: words(320, "intro") },
        { id: "methods", heading: "Methods", text: words(350, "meth") },
        { id: "results", heading: "Results", text: words(300, "res") },
        { id: "discussion", heading: "Discussion", text: words(820, "disc") },
      ],
    },
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "Heart failure cohort", studyType: "Cohort study" },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(llmCalls[0].opts.json, true, "oneCall forwards json:true through runUserAi to callGemini");
  assert.ok(res.draft.sections.some((s) => s.id === "introduction"), "unwrapped nested manuscript object");

  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    sections: [
      { id: "introduction", heading: "Introduction", text: "Expanded background [@bg_pmid998877]. " + words(330, "expintro") },
      { id: "discussion", heading: "Discussion", text: "Expanded clinical discussion [@bg_pmid998877]. " + words(820, "expdisc") },
    ],
  });
  const expRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: {
      title: "Heart failure cohort",
      studyType: "Cohort study",
      introduction: "Short intro.",
      discussion: "Short discussion.",
      backgroundRefs: [
        {
          key: "bg_pmid998877",
          pmid: "998877",
          doi: "10.1000/bg.998877",
          citation: "Chicco D, Jurman G. Heart failure survival. BMC Med Inform Decis Mak. 2020;20:16. doi:10.1000/bg.998877. PMID 998877.",
        },
      ],
    },
  });
  assert.equal(expRes.http, 200, JSON.stringify(expRes));
  assert.equal(llmCalls[0].opts.json, true, "manuscript_expand forwards json:true");
  assert.equal(expRes.draft.sections.length, 2, "returns introduction and discussion");
  assert.ok((expRes.draft.references || []).some((r) => r.key === "bg_pmid998877"), "includes newly cited background ref");

  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    draft: {
      sections: {
        introduction: "Wrapped object intro. " + words(310, "wintro"),
        discussion: "Wrapped object disc. " + words(810, "wdisc"),
      },
    },
  });
  const wrapExp = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: { title: "Heart failure cohort", studyType: "Cohort study", introduction: "Short.", discussion: "Short." },
  });
  assert.equal(wrapExp.http, 200, JSON.stringify(wrapExp));
  assert.equal(wrapExp.draft.sections.length, 2, "unwraps nested draft.sections object in manuscript_expand");
});

test("meta-analysis manuscript_draft does not feed stale v1 resultsText into prompt when bits.run exists", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA meta-analysis",
    studyType: "Systematic Review & Meta-Analysis",
    researchQuestion: "TXA vs placebo for PPH",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,quote,measure,inputs_json,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES ('st_g',?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run(pid, "PMID 23023559", "PPH > 500 mL occurred in 4/222 vs 15/220 (RR 0.266).", "RR", JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }), now, now, now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES ('run_new',?,'RR','random_reml','knha',0.95,?,?,'u-alice',?)")
    .run(
      pid,
      JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: -0.186, ciLower: -0.446, ciUpper: 0.068, p: 0.14 }, heterogeneity: { i2: 0, tau2: 0, q: 4.54, df: 3 }, weights: [100] }),
      JSON.stringify({ inputs: [{ id: "st_g", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }] }),
      now
    );

  llmResponder = async () => JSON.stringify({
    title: "TXA meta-analysis",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background objective evaluate TXA. Results {{run:run_new.estimate}} (95% CI {{run:run_new.ciLower}} to {{run:run_new.ciUpper}}). " + words(30, "a") },
      { id: "introduction", heading: "Introduction", text: words(320, "i") },
      { id: "methods", heading: "Methods", text: words(350, "m") },
      { id: "results", heading: "Results", text: "Pooled {{run:run_new.estimate}} (95% CI {{run:run_new.ciLower}} to {{run:run_new.ciUpper}}); [@st_g] RR 0.266. " + words(30, "r") },
      { id: "discussion", heading: "Discussion", text: words(820, "d") + " {{run:run_new.estimate}}" },
    ],
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "TXA meta-analysis",
      studyType: "Systematic Review & Meta-Analysis",
      resultsText: "Old v1 {{run:run_old.estimate}} but its accompanying text is truncated.",
    },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const promptText = String((llmCalls[0].parts && llmCalls[0].parts[0] && llmCalls[0].parts[0].text) || "");
  assert.equal(promptText.includes("its accompanying text is truncated"), false, "stale v1 resultsText excluded from meta-analysis prompt");
});

test("wrapped manuscript_draft triggers needsExpansion when inline Pass 2 fails and preserves 1,000 mL / 24 h", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA for postpartum haemorrhage",
    studyType: "Systematic Review & Meta-Analysis",
    researchQuestion: "TXA vs placebo for PPH",
  });
  const pid = created.project.id;
  let callNum = 0;
  llmResponder = async () => {
    callNum++;
    if (callNum === 1) {
      return JSON.stringify({
        manuscript: {
          title: "TXA for PPH",
          sections: [
            { id: "abstract", heading: "Abstract", text: "Severe PPH (1,000 mL within 24 h) was evaluated." },
            { id: "introduction", heading: "Introduction", text: "Short intro." },
            { id: "methods", heading: "Methods", text: words(320, "meth") },
            { id: "results", heading: "Results", text: "Severe PPH was 1,000 mL within 24 h." },
            { id: "discussion", heading: "Discussion", text: "Short discussion." },
          ],
        },
      });
    }
    throw new Error("simulated inline timeout");
  };
  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "TXA for postpartum haemorrhage", studyType: "Systematic Review & Meta-Analysis" },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(res.draft.needsExpansion, true, "falls back to client manuscript_expand when inline Pass 2 errors");
  const abs = res.draft.sections.find((s) => s.id === "abstract").text;
  assert.ok(abs.includes("1,000 mL") && abs.includes("24 h"), "preserves 1,000 mL and 24 h in Abstract");
  assert.ok(Number.isFinite(llmCalls[0].opts.deadlineMs) && llmCalls[0].opts.deadlineMs <= 24000, "passes bounded deadlineMs to Call 1");
});

test("manuscript_draft instructs brief first-pass Intro/Discussion and skips inline Pass 2 when Call 1 exceeds 2s", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA for postpartum haemorrhage",
    studyType: "Systematic Review & Meta-Analysis",
    researchQuestion: "TXA vs placebo for PPH",
  });
  const pid = created.project.id;
  let clock = 1000;
  const realNow = Date.now;
  Date.now = () => clock;
  try {
    llmResponder = async () => {
      clock += 3500;
      return JSON.stringify({
        title: "TXA for PPH",
        sections: [
          { id: "abstract", heading: "Abstract", text: "TXA was evaluated." },
          { id: "introduction", heading: "Introduction", text: "Brief outline introduction." },
          { id: "methods", heading: "Methods", text: words(200, "meth") },
          { id: "results", heading: "Results", text: words(200, "res") },
          { id: "discussion", heading: "Discussion", text: "Brief outline discussion." },
        ],
      });
    };
    const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
      task: "manuscript_draft",
      input: { title: "TXA for PPH", studyType: "Systematic Review & Meta-Analysis" },
    });
    assert.equal(res.http, 200, JSON.stringify(res));
    assert.equal(llmCalls.length, 1, "does not fire inline Pass 2 when Call 1 took >= 2s");
    assert.equal(res.draft.needsExpansion, true, "hands off expansion to client manuscript_expand window");
    assert.ok(llmCalls[0].opts.system.includes("60-100 words outline") && llmCalls[0].opts.system.includes("80-120 words outline"), "prompts compact Call 1");
  } finally {
    Date.now = realNow;
  }
});

test("buildGradeDetailedSummary reads top-level GRADE domain ratings from research_grade_assessments", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA for postpartum haemorrhage",
    studyType: "Systematic Review & Meta-Analysis",
    researchQuestion: "TXA vs placebo for PPH",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("run_top_1", pid, "RR", "random_reml", "knha", 0.95, JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) }, heterogeneity: { q: 4.54, df: 3, p: 0.209, i2: 0, tau2: 0 }, weights: [50, 50] }), JSON.stringify({ inputs: [] }), "u-alice", 1);
  db.prepare(
    "INSERT INTO research_grade_assessments (id,project_id,run_id,outcome,design,input_json,result_json,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,?,?)"
  ).run(
    "grd_top_1",
    pid,
    "run_top_1",
    "Postpartum haemorrhage (blood loss 500 mL or more)",
    "rct",
    JSON.stringify({
      outcome: "Postpartum haemorrhage (blood loss 500 mL or more)",
      design: "rct",
      riskOfBias: { level: "no", reason: "Low risk." },
      imprecision: { level: "serious", reason: "Only four trials contributed and the 95% confidence interval includes no effect." },
    }),
    JSON.stringify({ certainty: "Moderate", downgrades: [{ domain: "imprecision", label: "Imprecision", levels: 1, reason: "Only four trials contributed and the 95% confidence interval includes no effect." }] }),
    1,
    1
  );

  llmResponder = async () => JSON.stringify({
    title: "TXA for PPH",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Moderate certainty evidence." },
      { id: "introduction", heading: "Introduction", text: words(320, "intro") },
      { id: "methods", heading: "Methods", text: words(250, "meth") },
      { id: "results", heading: "Results", text: words(250, "res") },
      { id: "discussion", heading: "Discussion", text: words(820, "disc") },
    ],
  });
  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "TXA for PPH", studyType: "Systematic Review & Meta-Analysis" },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const sent = llmCalls[0].parts[0].text;
  assert.ok(sent.includes("Moderate certainty (downgraded for imprecision (serious: Only four trials contributed"), "includes top-level GRADE downgrade reason in prompt: " + sent);
  assert.ok(sent.includes("Saved primary meta-analysis run IS PRESENT"), "includes explicit run summary with {{run:...}} tokens: " + sent);
  assert.ok(sent.includes("{{run:run_top_1.estimate}}"), "includes pooled estimate token in run summary: " + sent);
});

test("D6 fixes: preserves Appendix newline separation and strips PROSPERO registration from observational Declarations", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "Heart failure cohort mortality",
    studyType: "cohort",
    researchQuestion: "What factors predict mortality?",
  });
  const pid = created.project.id;
  llmResponder = async () => JSON.stringify({
    title: "Heart failure cohort mortality",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Cohort of 299 adults." },
      { id: "introduction", heading: "Introduction", text: words(320, "intro") },
      { id: "methods", heading: "Methods", text: words(250, "meth") },
      { id: "results", heading: "Results", text: words(250, "res") },
      { id: "discussion", heading: "Discussion", text: words(820, "disc") },
      { id: "declarations", heading: "Declarations", text: "Ethics: Public de-identified dataset. Funding: [Author: insert funding]. PROSPERO registration: [Author: insert PROSPERO registration number, if applicable]." },
    ],
  });
  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "Heart failure cohort mortality", studyType: "cohort" },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const decl = res.draft.sections.find((s) => s.id === "declarations");
  assert.ok(decl && !/PROSPERO/i.test(decl.text), "strips spurious PROSPERO registration from observational Declarations: " + (decl && decl.text));

  // Also verify Appendix A / B keeps paragraph separation on meta-analysis draft
  const metaCreated = await api(env, "POST", "v1/projects", {
    title: "TXA meta-analysis",
    studyType: "Systematic Review & Meta-Analysis",
  });
  const mpid = metaCreated.project.id;
  const db = env.RESEARCH_DB._db;
  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,result_count,created_by,created_ts) VALUES (?,?,?,?,?,?,?)")
    .run("sr_1", mpid, "pubmed", "tranexamic acid[ti]", 97, "u-alice", 1);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,quote,verified,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("st_app_1", mpid, "Gungorduk 2013", "RR", JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }), "RR 0.266", 1, "u-alice", 1, 1);
  const resMeta = await api(env, "POST", "v1/projects/" + mpid + "/ai-draft", {
    task: "manuscript_draft",
    input: { title: "TXA meta-analysis", studyType: "Systematic Review & Meta-Analysis" },
  });
  assert.equal(resMeta.http, 200, JSON.stringify(resMeta));
  const app = resMeta.draft.sections.find((s) => s.id === "appendix");
  assert.ok(app && app.text.includes("Appendix A. Full Database Search Strategies\n") && app.text.includes("\n\nAppendix B. Characteristics of Included Studies\n"), "Appendix keeps newline separation: " + JSON.stringify(app && app.text));

  // Observational manuscript_expand instructs model NOT to repeat [@dataset_...] after internal findings
  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    sections: [
      { id: "introduction", heading: "Introduction", text: words(320, "intro") },
      { id: "discussion", heading: "Discussion", text: words(820, "disc") },
    ],
  });
  const expRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: {
      title: "Heart failure cohort mortality",
      studyType: "cohort",
      datasetSource: { citation: "Chicco D, Jurman G. 2020.", doi: "10.1186/s12911-020-1023-5", pmid: "32013925" },
      introduction: "Short intro",
      discussion: "Short disc",
    },
  });
  assert.equal(expRes.http, 200, JSON.stringify(expRes));
  assert.ok(llmCalls[0].opts.system.includes("NEVER append the dataset source [@dataset_...]"), llmCalls[0].opts.system);
  assert.ok(!llmCalls[0].parts[0].text.includes("PRISMA 2020 selection flow"), llmCalls[0].parts[0].text);
});

test("Cross-Sectional Survey: protocol uses participant criteria; manuscript_draft omits Cox/Schoenfeld, preserves derived % and own-data IEC Declarations, and emits Keywords", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "Poor sleep quality and bedtime screen time among medical students",
    studyType: "Cross-Sectional Survey",
    researchQuestion: "What is the prevalence of poor sleep quality and is bedtime screen time associated with it?",
  });
  const pid = created.project.id;

  // 1) Primary study protocol must frame participant-level eligibility, not literature-review studies
  llmResponder = async () => JSON.stringify({
    title: "Poor sleep quality and bedtime screen time among medical students",
    pico: {
      population: "Undergraduate medical students aged 18 to 25 years",
      intervention: "Bedtime smartphone and screen exposure (>= 2 hours before sleep)",
      comparison: "Bedtime screen exposure < 2 hours before sleep",
      outcome: "Poor sleep quality (PSQI > 5)",
    },
    peco: {
      population: "Undergraduate medical students aged 18 to 25 years",
      exposure: "Bedtime smartphone and screen exposure (>= 2 hours before sleep)",
      comparison: "Bedtime screen exposure < 2 hours before sleep",
      outcome: "Poor sleep quality (PSQI > 5)",
    },
    eligibility: [
      "Include: Undergraduate MBBS students aged 18-25 years who give informed consent",
      "Exclude: Incomplete PSQI responses or diagnosed sleep disorder on sedatives",
    ],
    outcomes: { primary: "Poor sleep quality (PSQI > 5)", secondary: ["Global PSQI score"] },
    analysis: { measure: "OR", model: "multivariable logistic regression" },
  });
  const protoRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "protocol",
    input: {
      title: "Poor sleep quality and bedtime screen time among medical students",
      studyType: "Cross-Sectional Survey",
      question: "What is the prevalence of poor sleep quality and is bedtime screen time associated with it?",
    },
  });
  assert.equal(protoRes.http, 200, JSON.stringify(protoRes));
  assert.ok(llmCalls[0].opts.system.includes("primary clinical study protocol"), "Protocol system prompt switches to primary study framing");
  assert.ok(llmCalls[0].opts.system.includes("participant-level eligibility criteria"), "Protocol prompt requires participant-level criteria");

  // 2) Cross-sectional manuscript_draft omits Cox/Schoenfeld, keeps (53.0%) derived from 212/400, includes Keywords & own-data IEC Declarations
  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    title: "Poor sleep quality and bedtime screen time among medical students: a cross-sectional study",
    keywords: ["Sleep Quality", "Medical Students", "Screen Time", "Cross-Sectional Studies", "PSQI"],
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background: Medical students often report poor sleep. Methods: Cross-sectional survey of 400 students. Results: Poor sleep was present in 212/400 (53.0%) students. Conclusion: Bedtime screen time is associated with poor sleep." },
      { id: "introduction", heading: "Introduction", text: "Poor sleep impairs academic performance among undergraduate medical students." },
      { id: "methods", heading: "Methods", text: "Students completed PSQI and bedtime screen questionnaires." },
      { id: "results", heading: "Results", text: "Poor sleep quality was found in 212/400 participants (53.0%)." },
      { id: "discussion", heading: "Discussion", text: "Over half of surveyed students had poor sleep quality." },
    ],
  });
  const manRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "Poor sleep quality and bedtime screen time among medical students",
      studyType: "Cross-Sectional Survey",
      iec: { committee: "Institutional Ethics Committee, GMC", approvalNumber: "IEC-2026-CM-042", approvalDate: "2026-03-10" },
      savedResults: [
        { type: "logistic", title: "Adjusted odds ratios", text: "n = 400, events = 212 (53.0%), model p < 0.001." },
      ],
      resultsText: "n = 400, events = 212 (53.0%).",
    },
  });
  assert.equal(manRes.http, 200, JSON.stringify(manRes));
  const sys = llmCalls[0].opts.system;
  assert.ok(sys.includes("do NOT mention or apologise for missing Cox regression") && !/Efron/i.test(sys), "Non-survival cross-sectional prompt must forbid Cox/Schoenfeld apologies and omit Efron: " + sys);
  const resSec = manRes.draft.sections.find((s) => s.id === "results");
  assert.ok(resSec && resSec.text.includes("(53.0%)"), "Derived Master Chart percentage 53.0% preserved without empty (): " + (resSec && resSec.text));
  assert.ok(!resSec.text.includes("()"), "No empty parentheses left by stripBareNumbers: " + resSec.text);
  const kwSec = manRes.draft.sections.find((s) => s.id === "keywords");
  assert.ok(kwSec && kwSec.text.includes("Sleep Quality"), "Keywords array promoted to keywords section: " + (kwSec && kwSec.text));
  const declSec = manRes.draft.sections.find((s) => s.id === "declarations");
  assert.ok(declSec && !declSec.text.includes("public de-identified clinical dataset"), "Own-data survey must not claim public dataset: " + (declSec && declSec.text));
  assert.ok(declSec && declSec.text.includes("IEC-2026-CM-042"), "Declarations cites IEC approval number: " + (declSec && declSec.text));
});

test("Case-Control Study: manuscript_draft omits Cox/Schoenfeld, references Figure 1/2 when strobe & logistic present, and stripBareNumbers leaves no dangling p <", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const cr = await api(env, "POST", "v1/projects", {
    title: "Risk factors for premature acute myocardial infarction",
    studyType: "Case-Control study",
    researchQuestion: "Smoking and AMI in young adults"
  });
  assert.equal(cr.http, 201);
  const pid = cr.project.id;

  llmResponder = async () => JSON.stringify({
    title: "Risk factors for premature acute myocardial infarction",
    keywords: ["Myocardial Infarction", "Case-Control Studies", "Smoking"],
    sections: [
      { id: "abstract", heading: "Abstract", text: "**Background:** Premature AMI. **Methods:** Matched case-control of 240 adults. **Results:** Groups differed (all p < 0.005); smoking OR 4.00 (95% CI 2.08 to 7.69; p < 0.001). **Conclusions:** Associations observed." },
      { id: "introduction", heading: "Introduction", text: "Premature AMI poses substantial burden." },
      { id: "methods", heading: "Methods", text: "Hospital-based matched case-control study of 120 cases and 120 controls." },
      { id: "results", heading: "Results", text: "Figure 1 shows STROBE flow and Figure 2 shows adjusted odds ratios from logistic regression (n = 240, EPV = 24.0, p < 0.001)." },
      { id: "discussion", heading: "Discussion", text: "Smoking showed strong adjusted association in young adults." },
      { id: "declarations", heading: "Declarations", text: "IEC approved (IEC-2026-CARD-118, October 2026)." },
    ],
  });
  const manRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "Risk factors for premature acute myocardial infarction",
      studyType: "Case-Control study",
      iec: { status: "approved", reference: "IEC-2026-CARD-118", approvalDate: "October 2026" },
      strobe: { potentiallyEligible: "280", examinedForEligibility: "280", excludedTotal: "40", confirmedEligible: "240", includedInStudy: "240", analysed: "240" },
      savedResults: [
        { type: "logistic", title: "Risk factors for Study group", text: "Logistic regression n = 240, events = 120, EPV = 24.0. Current tobacco smoking: OR 4.00 (95% CI 2.08 to 7.69), p < 0.001." },
      ],
      resultsText: "Logistic regression for Study group (n = 240, events = 120, EPV = 24.0). OR 4.00 (95% CI 2.08 to 7.69), p < 0.001.",
    },
  });
  assert.equal(manRes.http, 200, JSON.stringify(manRes));
  const sys = llmCalls[0].opts.system;
  assert.ok(sys.includes("do NOT mention or apologise for missing Cox regression"), "Case-control prompt must forbid Cox/Schoenfeld apologies");
  assert.ok(!/Schoenfeld PH checks/i.test(sys), "Non-survival case-control directives must not request Schoenfeld PH checks");
  assert.ok(sys.includes("Figure 1 (STROBE participant flow diagram)") && sys.includes("Figure 2 (Forest plot"), "Observational prompt instructs Figure 1 and Figure 2 callouts");
  const absSec = manRes.draft.sections.find((s) => s.id === "abstract");
  assert.ok(absSec && !/p\s*<\s*\)/.test(absSec.text) && !/p\s*<\s*[.,;]/.test(absSec.text), "stripBareNumbers must not leave dangling 'p < )': " + (absSec && absSec.text));
  assert.ok(absSec && absSec.text.includes("p < 0.001"), "Grounded p < 0.001 preserved: " + absSec.text);
  const declSec = manRes.draft.sections.find((s) => s.id === "declarations");
  assert.ok(declSec && declSec.text.includes("October 2026"), "Declarations preserves October 2026: " + (declSec && declSec.text));
});

test("Prospective Cohort: manuscript_draft serializes STROBE flow, omits spurious logistic demand when only Cox ran, and instructs Figure 3 KM callout", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const cr = await api(env, "POST", "v1/projects", {
    title: "Six-hour serum lactate clearance and 28-day mortality in sepsis",
    studyType: "Cohort study",
    researchQuestion: "Does low 6-hour lactate clearance predict 28-day mortality?"
  });
  assert.equal(cr.http, 201);
  const pid = cr.project.id;

  llmResponder = async () => JSON.stringify({
    title: "Six-hour serum lactate clearance and 28-day mortality in sepsis",
    keywords: ["Sepsis", "Lactate", "Cohort Studies", "Mortality"],
    sections: [
      { id: "abstract", heading: "Abstract", text: "**Background:** Sepsis. **Methods:** Prospective cohort (n = 240). **Results:** 67 deaths; low clearance aHR 3.79 (95% CI 1.99 to 7.21, p < 0.001). **Conclusions:** Associated with mortality." },
      { id: "introduction", heading: "Introduction", text: "Sepsis carries high early mortality." },
      { id: "methods", heading: "Methods", text: "Prospective cohort using multivariable Cox proportional-hazards regression." },
      { id: "results", heading: "Results", text: "Figure 1 shows STROBE flow (284 eligible, 44 excluded, 240 analysed). Figure 2 shows adjusted HRs. Figure 3 shows Kaplan-Meier curves (log-rank p < 0.001)." },
      { id: "discussion", heading: "Discussion", text: "Low clearance associated with mortality." },
      { id: "declarations", heading: "Declarations", text: "IEC approved (IEC-2026-MED-219)." }
    ]
  });
  const manRes = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "Six-hour serum lactate clearance and 28-day mortality in sepsis",
      studyType: "Cohort study",
      iec: { status: "approved", reference: "IEC-2026-MED-219", approvalDate: "August 2026" },
      strobe: { potentiallyEligible: "284", examinedForEligibility: "284", excludedTotal: "44", confirmedEligible: "240", includedInStudy: "240", completedFollowUp: "240", lostToFollowUp: "0", analysed: "240" },
      masterchart: { rowCount: 240, columnCount: 16, excludedIdColumns: 1, followUpRange: { label: "Follow-up (days)", min: 1, max: 28, median: 28 }, variables: [{ name: "age", label: "Age", unit: "years", type: "numeric", missing: 0 }] },
      resultsText: "Time to event (survival analysis) grouped by Lactate clearance group: Kaplan-Meier log-rank p < 0.001. Cox model EPV 11.2. Lactate clearance group: Low (<20%) adjusted HR 3.79 (95% CI 1.99 to 7.21), p < 0.001."
    }
  });
  assert.equal(manRes.http, 200, JSON.stringify(manRes));
  const sys = llmCalls[0].opts.system;
  const userText = llmCalls[0].parts.map((p) => p.text || "").join("\n");
  assert.ok(userText.includes("STROBE participant flow:") && userText.includes('"potentiallyEligible":"284"'), "Prompt includes STROBE participant flow JSON");
  assert.ok(userText.includes("16 recorded variables (1 identifier column(s) excluded from analysis)"), "Masterchart summary explains excluded ID columns without 17 vs 16 discrepancy");
  assert.ok(!sys.includes("why logistic and Cox share the same adjustment set"), "Cox-only survival prompt does not demand missing logistic regression");
  assert.ok(sys.includes("Figure 3 (Kaplan-Meier survival curve"), "Cohort survival prompt instructs Figure 3 KM callout");
});

test("Observational manuscript_draft without datasetSource omits [@dataset_source] prompt and strips hallucinated [@dataset_source] tokens", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const cr = await api(env, "POST", "v1/projects", {
    title: "Congestion signs and mortality in heart failure",
    studyType: "Cohort Study",
    researchQuestion: "Are bedside signs of congestion associated with mortality?"
  });
  assert.equal(cr.http, 201);
  const pid = cr.project.id;

  llmResponder = async () => JSON.stringify({
    title: "Congestion signs and mortality in heart failure",
    sections: [
      { id: "methods", heading: "Methods", text: "Cohort data were extracted from 200 records. [@dataset_source] Missingness was 0%." }
    ]
  });
  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "Congestion signs and mortality in heart failure",
      studyType: "Cohort Study",
      sectionIds: ["methods"],
      fetchBackgroundRefs: false,
      backgroundRefs: [],
      masterchart: { rowCount: 200, columnCount: 8, variables: [{ name: "age", label: "Age", unit: "years", type: "numeric", missing: 0 }] },
      resultsText: "Cohort n = 200, 53 events."
    }
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  const sys = llmCalls[0].opts.system;
  assert.ok(!sys.includes("[@dataset_source]"), "Prompt does not ask for [@dataset_source] when no datasetSource ref exists");
  const meth = (res.draft.sections || []).find((s) => s.id === "methods");
  assert.ok(meth && !meth.text.includes("[@dataset_source]"), "Sanitizer strips ungrounded [@dataset_source] token even when pass has 0 refs");
});
