/* Phase D5: Checklists 100% (PRISMA 42/42 + STROBE 34/34, verified
 * research_studies fallback, RoB per-study dedup, CSV run/citation tokens,
 * server GRADE SoF sync & read, section/paragraph pointers).
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-d5-checklists-100.test.mjs
 */
import "./helpers/json-import-attr.mjs";
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP = DatabaseSync ? false : "node:sqlite unavailable";

const CLAIMS = {
  "tok-alice": { sub: "u-alice", email: "alice@example.com", email_verified: true },
  "tok-bob": { sub: "u-bob", email: "bob@example.com", email_verified: true },
};
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: { ...realAuth, verifyFirebaseClaims: async (token) => CLAIMS[token] || null },
});

const { onRequest } = await import("../functions/api/research/[[path]].js");
const ENGINE = require("../research-engine.js");
const GRADE = require("../research-grade.js");
const CHECK = require("../research-checklist.js");
const PRISMA = JSON.parse(readFileSync(new URL("../data/research-checklists/prisma2020.json", import.meta.url), "utf8"));
const STROBE = JSON.parse(readFileSync(new URL("../data/research-checklists/strobe.json", import.meta.url), "utf8"));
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

function kvShim() {
  const m = new Map();
  return {
    async get(key, type) { const v = m.get(key); if (v == null) return null; return type === "json" ? JSON.parse(v) : v; },
    async put(key, value) { m.set(key, String(value)); },
    async delete(key) { m.delete(key); },
  };
}

function freshEnv() {
  const D = d1();
  D._db.exec(SCHEMA);
  return {
    RESEARCH_MODE: "pilot", RESEARCH_DB: D, RESEARCH_CONTACT_EMAIL: "support@example.com",
    RESEARCH_CALLBACK_SECRET: "test-secret", MAIK_KV: kvShim(),
  };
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

test("PRISMA 2020 reaches 42/42 from real server snapshot with studies fallback, RoB dedup, and GRADE SoF", { skip: SKIP }, async () => {
  const env = freshEnv();
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  const p = (await call(env, "POST", "v1/projects", "tok-alice", {
    title: "Tranexamic acid for preventing postpartum haemorrhage: a systematic review and meta-analysis",
    studyType: "systematic_review",
    researchQuestion: "Does prophylactic tranexamic acid reduce postpartum haemorrhage after vaginal birth?",
  })).project;
  const pid = p.id;

  const protoContent = {
    pico: {
      population: "Women giving birth vaginally without active PPH",
      intervention: "Prophylactic tranexamic acid",
      comparison: "Placebo or usual care",
      outcome: "Postpartum haemorrhage >= 500 mL",
    },
    eligibility: [
      "Randomised controlled trials of prophylactic TXA in vaginal delivery.",
      "Exclude trials without measured blood loss or PPH incidence.",
    ],
    outcomes: {
      primary: "Postpartum haemorrhage (blood loss >= 500 mL)",
      secondary: ["Mean blood loss (mL)", "Blood transfusion"],
      timePoints: ["At birth up to 24 hours"],
    },
    subgroups: ["Intravenous vs oral route", "High-risk vs unselected"],
    prospero: { framework: "PICO", reviewTitle: p.title },
  };
  db.prepare("INSERT INTO research_protocols (id,project_id,version,status,content_json,lock_hash,locked_at,created_by,created_ts) VALUES ('pr1',?,1,'locked',?,'abc123def456',?,'u-alice',?)")
    .run(pid, JSON.stringify(protoContent), now, now);

  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,filters_json,date_to,result_count,created_by,created_ts) VALUES ('sr1',?,'pubmed','tranexamic acid[ti] AND postpartum[ti]','{\"rct\":true}','2026-11-28',97,'u-alice',?)").run(pid, now);
  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,filters_json,date_to,result_count,created_by,created_ts) VALUES ('sr2',?,'europe_pmc','TITLE:\"tranexamic acid\" AND postpartum','{}',NULL,92,'u-alice',?)").run(pid, now);

  const studies = [
    { id: "st_1", label: "PMID 23023559", pmid: "23023559", author: "Gungorduk K", year: 2013, journal: "Am J Perinatol", doi: "10.1055/s-0032-1326986", inputs: { events1: 4, n1: 222, events2: 15, n2: 220 }, quote: "PPH 4/222 vs 15/220 (RR 0.266)." },
    { id: "st_2", label: "PMID 35241023", pmid: "35241023", author: "Igboke FN", year: 2022, journal: "BMC Pregnancy Childbirth", doi: "10.1186/s12884-022-04462-z", inputs: { events1: 9, n1: 175, events2: 12, n2: 168 }, quote: "PPH 5.13% vs 7.14%." },
    { id: "st_3", label: "PMID 39129492", pmid: "39129492", author: "Zhang P", year: 2024, journal: "Ann Med", doi: "10.1080/07853890.2024.2389302", inputs: { events1: 186, n1: 1128, events2: 215, n2: 1117 }, quote: "PPH 186/1128 vs 215/1117." },
    { id: "st_4", label: "PMID 30134136", pmid: "30134136", author: "Sentilhes L", year: 2018, journal: "N Engl J Med", doi: "10.1056/NEJMoa1800942", inputs: { events1: 156, n1: 1921, events2: 188, n2: 1918 }, quote: "PPH 156/1921 vs 188/1918." },
  ];
  for (const s of studies) {
    db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,created_by,created_ts,updated_ts) VALUES (?,?,?,'RR',?,?,?,1,'u-alice',?,'u-alice',?,?)")
      .run(s.id, pid, s.label, JSON.stringify(s.inputs), JSON.stringify({ kind: "manual", citation: s.label + " DOI " + s.doi }), s.quote, now, now, now);
    db.prepare("INSERT INTO research_records (id,project_id,search_run_id,source,external_id,title,authors_json,year,doi,metadata_json,created_ts) VALUES (?,?,'sr1','pubmed',?,?,?, ?, ?,?,?)")
      .run("rec_" + s.id, pid, s.pmid, "TXA trial " + s.year, JSON.stringify([s.author]), s.year, s.doi, JSON.stringify({ journal: s.journal }), now);
    db.prepare("INSERT INTO research_reports (id,project_id,record_id,status,study_id,created_ts,updated_ts) VALUES (?,?,?,'included',?,?,?)")
      .run("rep_" + s.id, pid, "rec_" + s.id, s.id, now, now);
    db.prepare("INSERT INTO research_screening_decisions (id,project_id,record_id,stage,reviewer_uid,decision,created_ts) VALUES (?,?,?,'title_abstract','u-alice','include',?)")
      .run("dec_" + s.id, pid, "rec_" + s.id, now);
    db.prepare("INSERT INTO research_screening_decisions (id,project_id,report_id,stage,reviewer_uid,decision,created_ts) VALUES (?,?,?,'full_text','u-alice','include',?)")
      .run("dec_ft_" + s.id, pid, "rep_" + s.id, now);
    /* Two RoB rows per study (two assessors + differing judgment resolved by consensus) */
    db.prepare("INSERT INTO research_rob_assessments (id,project_id,study_id,tool,assessor_uid,domains_json,overall,created_ts) VALUES (?,?,?,'rob2','u-alice',?,'low',?)")
      .run("rob_a_" + s.id, pid, s.id, JSON.stringify([{ key: "d1", judgment: "low" }]), now);
    db.prepare("INSERT INTO research_rob_assessments (id,project_id,study_id,tool,assessor_uid,domains_json,overall,created_ts) VALUES (?,?,?,'rob2','u-bob',?,'some_concerns',?)")
      .run("rob_b_" + s.id, pid, s.id, JSON.stringify([{ key: "d1", judgment: "some_concerns" }]), now + 1);
  }
  db.prepare("INSERT INTO research_rob_conflicts (id,project_id,study_id,tool,status,consensus_json,resolved_by,resolved_ts,created_ts) VALUES ('rc1',?,'st_1','rob2','resolved',?,'u-alice',?,?)")
    .run(pid, JSON.stringify([{ key: "d1", judgment: "low" }]), now, now);

  const engineOut = ENGINE.run({
    measure: "RR",
    model: "random_reml",
    test: "knha",
    level: 0.95,
    studies: studies.map((s) => ({ id: s.id, verified: true, ...s.inputs })),
  });
  const manifest = engineOut.manifest;
  const resultOnly = Object.assign({}, engineOut);
  delete resultOnly.manifest;
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,manifest_json,result_json,engine,created_by,created_ts) VALUES ('run_txa',?,'RR','random_reml','knha',0.95,?,?,'research-engine','u-alice',?)")
    .run(pid, JSON.stringify(manifest), JSON.stringify(resultOnly), now);

  const assessed = GRADE.assessOutcome({
    outcome: "Postpartum haemorrhage",
    design: "rct",
    run: engineOut,
    riskOfBias: { level: "no", reason: "", by: "u-alice" },
    inconsistency: { level: "no", reason: "", by: "u-alice" },
    indirectness: { level: "no", reason: "", by: "u-alice" },
    imprecision: { level: "serious", reason: "95% CI crosses 1.0", by: "u-alice" },
    publicationBias: { level: "no", reason: "", by: "u-alice" },
  });
  db.prepare("INSERT INTO research_grade_assessments (id,project_id,run_id,outcome,design,input_json,result_json,baseline_risk,created_ts,updated_ts) VALUES ('g1',?,'run_txa','Postpartum haemorrhage','rct','{}',?,100,?,?)")
    .run(pid, JSON.stringify(assessed), now, now);

  const manVer = "manv_1";
  const refs = studies.map((s) => ({ key: s.id, citation: `${s.author}. ${s.journal}. ${s.year}. doi:${s.doi}. PMID ${s.pmid}.` }));
  db.prepare("INSERT INTO research_manuscript_versions (id,project_id,version,title,status,references_json,created_by,created_ts) VALUES (?,?,1,?,'draft',?,'u-alice',?)")
    .run(manVer, pid, p.title, JSON.stringify(refs), now);
  const secs = [
    ["abstract", "Abstract", "**Background:** Postpartum haemorrhage causes maternal morbidity. **Methods:** We searched PubMed and Europe PMC. **Results:** Pooled {{run:run_txa.k}} trials ({{run:run_txa.n}} women) showed RR {{run:run_txa.effect}} ({{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}}; {{run:run_txa.test}}={{run:run_txa.estimate}})."],
    ["introduction", "Introduction", "Postpartum haemorrhage remains a leading cause of maternal death [@st_4]."],
    ["methods", "Methods", "PubMed and Europe PMC were searched up to 2026-11-28. Data were pooled using random-effects REML with Knapp-Hartung adjustment."],
    ["results", "Results", "Four trials [@st_1,@st_2,@st_3,@st_4] involving {{run:run_txa.n}} participants yielded pooled RR {{run:run_txa.effect}}."],
    ["discussion", "Discussion", "Consistent with prior reviews, the pooled interval crosses unity.\n\nLimitations of the included evidence include clinical heterogeneity.\n\nLimitations of the review methods include searching two databases and k < 10 trials for Egger testing.\n\nImplications for practice and future research include larger adequately powered RCTs."],
    ["declarations", "Declarations", "**Funding:** No external funding.\n\n**Competing interests:** None declared.\n\n**Data availability:** All extracted data are stored in ResearchMD."],
  ];
  secs.forEach((row, idx) => {
    db.prepare("INSERT INTO research_manuscript_sections (version_id,section_id,heading,level,sort_order,text,updated_by,updated_ts) VALUES (?,?,?,1,?,?,'u-alice',?)")
      .run(manVer, row[0], row[1], idx, row[2], now);
  });

  const snapRes = await call(env, "GET", "v1/projects/" + pid + "/checklist-snapshot", "tok-alice");
  assert.equal(snapRes.http, 200);
  const s = snapRes.snapshot;
  assert.equal(s.extractions.length, 4, "falls back to all 4 verified research_studies");
  assert.ok(s.extractions.every((e) => e.effect && Number.isFinite(e.effect.estimate)), "computes 2x2 study effects for fallback studies");
  assert.equal(s.rob.length, 4, "deduplicates RoB strictly to 1 row per study+tool");
  assert.equal(s.rob[0].overall, "low", "uses resolved RoB consensus judgment");
  assert.ok(s.grade[0].sofText && s.grade[0].sofText.includes("Postpartum haemorrhage"), "reads GRADE SoF from server");

  const filled = CHECK.fill(PRISMA, s);
  const bad = filled.items.filter((it) => it.status !== "auto").map((it) => it.num + ":" + it.status + ":" + it.evidence.join(";"));
  assert.deepEqual(bad, [], "expected 42/42 PRISMA items auto: " + bad.join(" | "));
  assert.equal(filled.counts.auto, 42);
  assert.equal(filled.counts.partial, 0);
  assert.equal(filled.counts.missing, 0);
  const it16b = filled.items.find((it) => it.num === "16b");
  const it21 = filled.items.find((it) => it.num === "21");
  assert.match(it16b.filled, /^Not applicable:/);
  assert.match(it21.filled, /^Not applicable:/);
  const unpointed = filled.items.filter((it) => !it.pointer || !it.pointer.section).map((it) => it.num);
  assert.deepEqual(unpointed, [], "every PRISMA item has a section pointer: " + unpointed.join(","));
});

test("STROBE reaches 34/34 for Master Chart cohort manuscript with Not applicable reasons and pointers", () => {
  const snapshot = {
    project: {
      title: "Clinical and laboratory risk factors for mortality in chronic heart failure: a retrospective cohort study",
      studyType: "Cohort study",
      researchQuestion: "Which clinical and laboratory variables predict all-cause mortality in chronic heart failure?",
    },
    masterchart: {
      rowCount: 299,
      variables: [
        { name: "age", label: "Age", unit: "years", type: "numeric", missing: 0 },
        { name: "ejection_fraction", label: "Ejection fraction", unit: "%", type: "numeric", missing: 0 },
        { name: "serum_creatinine", label: "Serum creatinine", unit: "mg/dL", type: "numeric", missing: 0 },
      ],
      followUpRange: { label: "Follow-up", unit: "days", min: 4, max: 285, median: 115 },
      dataSource: { citation: "Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20:16. doi:10.1186/s12911-020-1023-5", doi: "10.1186/s12911-020-1023-5" },
      analyses: { table1: true, logistic: true, survival: true },
    },
    manuscript: {
      title: "Clinical and laboratory risk factors for mortality in chronic heart failure: a retrospective cohort study",
      sections: [
        { heading: "Abstract", paragraphs: ["**Background:** Mortality in chronic heart failure. **Methods:** Retrospective cohort of 299 adults. **Results:** 96 deaths occurred. **Conclusion:** Age and creatinine predicted mortality."] },
        { heading: "Introduction", paragraphs: ["Chronic heart failure carries substantial mortality burden. We aimed to assess baseline predictors of all-cause mortality."] },
        { heading: "Methods", paragraphs: ["This retrospective cohort study used public clinical records (DOI 10.1186/s12911-020-1023-5) with 4 to 285 days follow-up. All 299 records were analysed in a complete-case analysis. Continuous variables were modelled without categorisation. Multivariable logistic regression and Cox proportional hazards models adjusted for confounding with Schoenfeld residual checks."] },
        { heading: "Results", paragraphs: ["Among 299 participants (96 death events), median age was 60.0 years (IQR 51.0 to 70.0) with 0 missing values. Unadjusted and adjusted odds ratios and hazard ratios are reported, alongside log-rank p = 0.95 and Schoenfeld global p = 0.11."] },
        { heading: "Discussion", paragraphs: ["In this retrospective cohort, key results link higher creatinine and lower ejection fraction with mortality. Limitations include residual confounding in observational data. Interpretation remains cautious without causal claims. Generalisability to external populations requires validation."] },
        { heading: "Declarations", paragraphs: ["**Ethics:** Public de-identified dataset.\n\n**Funding:** No external funding was received for this secondary analysis.\n\n**Competing interests:** None."] },
      ],
    },
  };
  const filled = CHECK.fill(STROBE, snapshot);
  const bad = filled.items.filter((it) => it.status !== "auto").map((it) => it.num + ":" + it.status + ":" + it.evidence.join(";"));
  assert.deepEqual(bad, [], "expected 34/34 STROBE items auto: " + bad.join(" | "));
  assert.equal(filled.counts.auto, 34);
  assert.equal(filled.counts.partial, 0);
  assert.equal(filled.counts.missing, 0);
  assert.equal(filled.counts.manual, 0);
  for (const naNum of ["6b", "12b", "13b*", "13c*", "16b"]) {
    const row = filled.items.find((it) => it.num === naNum);
    assert.match(row.filled, /^Not applicable:/, naNum + " states Not applicable with reason");
  }
  const unpointed = filled.items.filter((it) => !it.pointer || !it.pointer.section).map((it) => it.num);
  assert.deepEqual(unpointed, [], "every STROBE item has a section pointer: " + unpointed.join(","));
});

test("research-screen-checklist resolves run n/k/test=estimate and [@cite] in CSV and syncs local-only GRADE", async () => {
  const gradePuts = [];
  globalThis.window = globalThis;
  globalThis.innerWidth = 1024;
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { contains: () => true },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {} }),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const localMap = {
    smd_research_grade_v1: JSON.stringify({
      pg_local: {
        outcomes: {
          r_local: {
            outcome: "PPH >= 500 mL",
            design: "rct",
            reviewer: "u-alice",
            domains: {
              riskOfBias: { level: "no", reason: "" },
              inconsistency: { level: "no", reason: "" },
              indirectness: { level: "no", reason: "" },
              imprecision: { level: "serious", reason: "CI crosses 1.0" },
              publicationBias: { level: "no", reason: "" },
            },
            upgrades: { largeEffect: { levels: 0, reason: "" }, doseResponse: { levels: 0, reason: "" }, plausibleConfounding: { levels: 0, reason: "" } },
            mid: "",
            baselineRisk: "100",
          },
        },
      },
    }),
  };
  globalThis.localStorage = {
    getItem: (k) => localMap[k] || null,
    setItem: (k, v) => { localMap[k] = String(v); },
    removeItem: (k) => { delete localMap[k]; },
  };
  globalThis.SMD_RESEARCH_GRADE = GRADE;
  globalThis.SMD_RESEARCH = {
    screens: {},
    store: {
      getActiveProject: () => ({ id: "pg_local", serverId: "pg_srv", title: "TXA", studyType: "Systematic Review" }),
      getState: () => ({
        runs: {
          pg_local: [{ id: "r_local", serverId: "r_srv", measure: "RR", result: { pooled: { effect: -0.18, ciLower: -0.44, ciUpper: 0.07 }, heterogeneity: { i2: 0 }, weights: [50, 50] } }],
        },
      }),
    },
    ai: { state: () => ({}), barHtml: () => "", noteHtml: () => "", bind: () => {}, clearNote: () => {} },
    api: {
      request: async (method, path, body) => {
        if (method === "GET" && /\/grade-assessments$/.test(path)) return { assessments: [] };
        if (method === "PUT" && /\/grade-assessments$/.test(path)) {
          gradePuts.push({ path, body });
          return { assessment: { id: "g_new", version: 1 } };
        }
        throw new Error("Unexpected " + method + " " + path);
      },
    },
  };
  new Function("window", "global", readFileSync(new URL("../research-screen-grade.js", import.meta.url), "utf8"))(globalThis, globalThis);
  const gCont = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  globalThis.SMD_RESEARCH.screens.grade.render(gCont);
  for (let i = 0; i < 30 && gradePuts.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(gradePuts.length, 1, "local-only GRADE assessment pushed to server");
  assert.equal(gradePuts[0].body.runId, "r_srv");

  /* Now verify checklist screen resolves run.n, run.k, test=estimate, and [@cite] in CSV */
  let exportedCsv = "";
  const exportBtn = { onclick: null };
  const csvPre = { textContent: "" };
  const container = {
    _html: "",
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    querySelector: (sel) => {
      if (sel === '[data-rmd-export]') return exportBtn;
      if (sel === '#rmdChecklistCsv') return csvPre;
      return null;
    },
    querySelectorAll: () => [],
  };
  globalThis.SMD_RESEARCH_DOC = null;
  globalThis.SMD_RESEARCH_CHECKLIST = CHECK;
  globalThis.SMD_RESEARCH = {
    screens: {},
    esc: (s) => String(s == null ? "" : s),
    store: { getActiveProject: () => ({ id: "p1", serverId: "p1", title: "TXA", studyType: "Systematic Review" }) },
    p2: {
      fileSlug: () => "txa",
      downloadText: (_name, txt) => { exportedCsv = txt; return Promise.resolve(); },
      flashNotice: () => {},
    },
    api: {
      request: async (method, path) => {
        if (path === "/v1/checklists") return { checklists: [{ id: "prisma2020", name: "PRISMA 2020" }] };
        if (path === "/v1/checklists/prisma2020") {
          return {
            id: "prisma2020",
            name: "PRISMA 2020",
            sections: [{
              title: "Abstract",
              items: [{ num: "2", topic: "Abstract", text: "Structured abstract.", projectField: "manuscript" }],
            }],
          };
        }
        if (path === "/v1/projects/p1/checklist-snapshot") {
          return {
            snapshot: {
              manuscript: {
                sections: [{ heading: "Abstract", text: "Methods and results: {{run:r1.k}} studies ({{run:r1.n}} women), RR {{run:r1.effect}}, {{run:r1.test}}={{run:r1.estimate}} [@st_1,@st_2]." }],
                references: [{ key: "st_1", citation: "Gungorduk K. 2013." }, { key: "st_2", citation: "Igboke FN. 2022." }],
              },
            },
          };
        }
        if (path === "/v1/projects/p1/checklist-manual/prisma2020") return { entries: {} };
        if (path === "/v1/projects/p1/manuscript") {
          return {
            manuscript: {
              tokens: { "r1.effect": { value: 0.83, formatted: "0.83" } },
              references: [{ key: "st_1", citation: "Gungorduk K. 2013." }, { key: "st_2", citation: "Igboke FN. 2022." }],
            },
          };
        }
        if (path === "/v1/projects/p1/runs?limit=50") {
          return {
            runs: [{
              id: "r1",
              measure: "RR",
              manifest: { inputs: [{ id: "s1", values: { n1: 222, n2: 220 } }, { id: "s2", values: { n1: 100, n2: 100 } }] },
              result: { test: "knha", weights: [50, 50], pooled: { effect: Math.log(0.83) } },
            }],
          };
        }
        throw new Error("Unexpected " + method + " " + path);
      },
    },
  };
  new Function("window", "global", readFileSync(new URL("../research-screen-checklist.js", import.meta.url), "utf8"))(globalThis, globalThis);
  globalThis.SMD_RESEARCH.screens.checklist.render(container);
  for (let i = 0; i < 40 && !/Knapp-Hartung adjusted/.test(container.innerHTML); i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(typeof exportBtn.onclick === "function", "export CSV button bound");
  exportBtn.onclick();
  await new Promise((r) => setTimeout(r, 10));
  const csv = exportedCsv || csvPre.textContent;
  assert.ok(csv.includes("2 studies (642 women)"), "CSV resolves k and n: " + csv);
  assert.ok(csv.includes("Knapp-Hartung adjusted"), "CSV resolves paired test=estimate: " + csv);
  assert.ok(csv.includes("[1,2]"), "CSV resolves [@st_1,@st_2] citation token: " + csv);
  assert.ok(!csv.includes("{{run:") && !csv.includes("[@st_"), "CSV has zero unresolved tokens: " + csv);
});

test("PRISMA item 27 matches 'Availability of data and materials' inside Declarations", () => {
  const prisma = {
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [{
      title: "Other information",
      items: [
        { num: "25", topic: "Support", text: "Funding/support.", projectField: "manuscript" },
        { num: "26", topic: "Competing interests", text: "Conflicts.", projectField: "manuscript" },
        { num: "27", topic: "Availability of data, code and other materials", text: "Data availability.", projectField: "manuscript" },
      ],
    }],
  };
  const snap = {
    manuscript: {
      sections: [{
        heading: "Declarations",
        text: "Funding: [Author: state funding sources].\nCompeting interests: The authors declare no competing interests.\nAvailability of data and materials: All extracted study data, search strategies, and analytic code inputs are included in the manuscript and appendix.",
      }],
    },
  };
  const filled = CHECK.fill(prisma, snap);
  assert.equal(filled.items[0].status, "auto");
  assert.equal(filled.items[1].status, "auto");
  assert.equal(filled.items[2].status, "auto");
  assert.ok(filled.items[2].filled.includes("Availability of data and materials"));
});

test("D6 checklist fixes: latestRunsByMeasure avoids 5x run duplication and doc-editor skips References/Appendix", () => {
  const prisma = {
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [{
      title: "Results",
      items: [
        { num: "20b", topic: "Results of syntheses", text: "Pooled.", projectField: "analysis" },
        { num: "21", topic: "Reporting biases", text: "Bias.", projectField: "analysis" },
      ],
    }],
  };
  const snap = {
    runs: [
      { measure: "RR", model: "random_dl", software: "rod2", effect: 0.808, ciLower: 0.666, ciUpper: 0.98, i2: 33.95, tau2: 0.012, q: 4.542, reportingBias: { method: "Funnel + Egger k>=10", result: "Not applicable: k < 10." } },
      { measure: "RR", model: "random_reml", software: "rod2", effect: 0.829, ciLower: 0.642, ciUpper: 1.071, i2: 0, tau2: 0, q: 4.542, reportingBias: { method: "Funnel + Egger k>=10", result: "Not applicable: k < 10." } },
    ],
  };
  const filled = CHECK.fill(prisma, snap);
  assert.ok(filled.items[0].filled.includes("0.829") && !filled.items[0].filled.includes("0.808"), "uses latest run per measure: " + filled.items[0].filled);
  assert.equal((filled.items[1].filled.match(/Not applicable:/g) || []).length, 1, "no duplicate reporting bias lines: " + filled.items[1].filled);

  const docWin = { console };
  new Function("window", "global", readFileSync(new URL("../research-doc-editor.js", import.meta.url), "utf8"))(docWin, docWin);
  const outline = docWin.SMD_RESEARCH_DOC.outlineFor({
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [{ title: "Title", items: [{ num: "1", topic: "Title", text: "Title." }] }],
  });
  const doc = docWin.SMD_RESEARCH_DOC.emptyDoc(outline);
  docWin.SMD_RESEARCH_DOC.applySources(doc, outline, {
    sections: [
      { heading: "Title", text: "TXA systematic review" },
      { heading: "References", text: "1. Sentilhes L. Tranexamic acid title." },
      { heading: "Appendix: Search Strategies and Study Characteristics", text: "europe_pmc (TITLE:\"tranexamic acid\")" },
    ],
  });
  const titleHtml = doc.sections[0].subheadings.map((s) => s.html).join(" ");
  assert.ok(!titleHtml.includes("europe_pmc") && !titleHtml.includes("Sentilhes"), "References and Appendix are not scattered into Title subheading: " + titleHtml);
});

test("D6 checklist precision: PRISMA 24a aligns with Methods placeholder, PRISMA 17 prints real values + qualitative studies, and STROBE 16b/16c resist false matches", () => {
  const prismaMini = {
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [
      { title: "Results", items: [{ num: "17", topic: "Study characteristics", text: "Characteristics.", projectField: "extraction" }] },
      { title: "Other information", items: [{ num: "24a", topic: "Registration and protocol", text: "Registration.", projectField: "protocol" }] },
    ],
  };
  const pendingSnap = {
    protocol: { protocolStatus: "locked", prospero: { framework: "PICO" } },
    extractions: [{
      citation: "Gungorduk K et al., 2013, Am J Perinatol, PMID 23023559",
      verified: true,
      characteristics: { measure: "RR", year: 2013, locator: "PMID 23023559", quote: "PPH 4/222 vs 15/220." },
    }],
    includedStudies: [{ citation: "Mirghafourvand M et al., 2015, PMID 25688820" }],
  };
  const f1 = CHECK.fill(prismaMini, pendingSnap);
  assert.equal(f1.items[0].status, "auto");
  assert.ok(f1.items[0].filled.includes("measure: RR"), f1.items[0].filled);
  assert.ok(f1.items[0].filled.includes("Mirghafourvand"), f1.items[0].filled);
  assert.ok(!f1.items[0].filled.includes("measure, locator, quote"), f1.items[0].filled);
  assert.equal(f1.items[1].status, "auto");
  assert.ok(f1.items[1].filled.includes("[Author: insert PROSPERO registration number]"), f1.items[1].filled);

  const notRegSnap = { protocol: { protocolStatus: "locked", prospero: { notRegistered: true } } };
  const f2 = CHECK.fill(prismaMini, notRegSnap);
  assert.equal(f2.items[1].filled, "The review was not registered.");

  const strobeMini = {
    id: "strobe",
    name: "STROBE (Combined Checklist)",
    sections: [{
      title: "Results",
      items: [
        { num: "16b", topic: "Main results", text: "Category boundaries.", projectField: "manuscript" },
        { num: "16c", topic: "Main results", text: "Absolute risk.", projectField: "manuscript" },
      ],
    }],
  };
  const strobeSnap = {
    manuscript: {
      sections: [
        { heading: "Methods", text: "Continuous baseline variables are summarized as median (interquartile range [IQR]) and categorical variables as count (percentage)." },
        { heading: "Results", text: "Among 299 participants, 96 deaths (32.1%) occurred; mortality events are shown in Table 1." },
      ],
    },
  };
  const fs1 = CHECK.fill(strobeMini, strobeSnap);
  assert.match(fs1.items[0].filled, /^Not applicable:/);
  assert.match(fs1.items[1].filled, /^Not applicable:/);
});
