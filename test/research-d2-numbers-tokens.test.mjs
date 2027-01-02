import "./helpers/json-import-attr.mjs";
/* Phase D2 unit tests: numbers, paired tokens, Abstract k/n/GRADE, Methods I^2,
 * Master Chart column labels/units/level labels, and untruncated Gungorduk extraction.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-d2-numbers-tokens.test.mjs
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
      return llmResponder(env, parts, maxTokens, opts);
    },
  },
});

const netStub = {
  byPmid: new Map(),
};
globalThis.fetch = async (url) => {
  const u = String(url);
  const parsed = new URL(u);
  if (u.includes("efetch.fcgi")) {
    const ids = (parsed.searchParams.get("id") || "").split(",").filter(Boolean);
    const xml = ids.map((pmid) => {
      const rec = netStub.byPmid.get(pmid) || {};
      return "<PubmedArticle><PMID>" + pmid + "</PMID><AbstractText>" + (rec.abstract || "") + "</AbstractText></PubmedArticle>";
    }).join("");
    return new Response(xml, { status: 200, headers: { "content-type": "application/xml" } });
  }
  if (u.includes("esummary.fcgi")) {
    const ids = (parsed.searchParams.get("id") || "").split(",").filter(Boolean);
    const result = { uids: ids };
    for (const pmid of ids) {
      const rec = netStub.byPmid.get(pmid) || {};
      result[pmid] = {
        uid: pmid,
        title: rec.title || "Study " + pmid,
        fulljournalname: rec.journal || "Am J Perinatol",
        pubdate: String(rec.year || 2013),
        authors: (rec.authors || ["Gungorduk K"]).map((name) => ({ name })),
        elocationid: "",
        articleids: rec.doi ? [{ idtype: "doi", value: rec.doi }] : [],
      };
    }
    return new Response(JSON.stringify({ result }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ resultList: { result: [] } }), { status: 200, headers: { "content-type": "application/json" } });
};

const { onRequest } = await import("../functions/api/research/[[path]].js");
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

test("D2.1/2/3/6: manuscript_draft normalizes paired .test/.model tokens, sends n/k/GRADE/I^2 context, and keeps full study quotes + verified inputs", { skip: SKIP }, async () => {
  llmCalls.length = 0;
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", {
    title: "TXA for postpartum haemorrhage",
    studyType: "systematic_review",
    researchQuestion: "Does prophylactic TXA reduce PPH after vaginal birth?",
  });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();

  const longQuote = "Results Mean estimated blood loss at the third and fourth stages of labor was significantly lower in the experimental group than that in the placebo group (261.5 +/- 146.8 mL versus 349.98 +/- 188.85 mL, respectively; p < 0.001). Estimated blood loss > 500 mL was also lower in the experimental group (4, 1.8%) compared with that in the placebo controls (15, [6.8%]; relative risk, 3.76; 95% confidence interval, 1.27 to 11.15; p = 0.01).";
  assert.ok(longQuote.length > 350, "Gungorduk quote exceeds old 250-char slice");

  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("st_gung", pid, "PMID 23023559", "RR",
      JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }),
      JSON.stringify({ citation: "Gungorduk K et al. Am J Perinatol. 2013. PMID 23023559. DOI 10.1055/s-0032-1326986" }),
      longQuote, now, now, now);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("st_sent", pid, "PMID 30134136", "RR",
      JSON.stringify({ events1: 156, n1: 1921, events2: 188, n2: 1918 }),
      JSON.stringify({ citation: "Sentilhes L et al. N Engl J Med. 2018. PMID 30134136. DOI 10.1056/NEJMoa1800942" }),
      "PPH occurred in 156 of 1921 vs 188 of 1918 (RR 0.83; 0.68 to 1.01).", now, now, now);

  db.prepare("INSERT INTO research_runs (id,project_id,measure,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?)")
    .run("run_1", pid, "RR",
      JSON.stringify({
        model: "random_reml",
        test: "knha",
        pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 },
        heterogeneity: { q: 4.54, df: 3, i2: 0, tau2: 0, tau2Estimator: "REML" },
        weights: [10, 20, 30, 40],
      }),
      JSON.stringify({
        inputs: [
          { id: "st_1", values: { n1: 222, n2: 220 } },
          { id: "st_2", values: { n1: 1921, n2: 1918 } },
          { id: "st_3", values: { n1: 1128, n2: 1117 } },
          { id: "st_4", values: { n1: 195, n2: 196 } },
        ],
      }),
      "u-alice", now);

  llmResponder = async () => JSON.stringify({
    title: "Prophylactic TXA for PPH",
    sections: [
      { id: "abstract", heading: "Abstract", text: "**Results:** Across {{run:run_1.k}} trials ({{run:run_1.n}} participants), {{run:run_1.test}}={{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}; {{run:run_1.model}}={{run:run_1.estimate}}), I2={{run:run_1.i2}}, GRADE certainty moderate." },
      { id: "introduction", heading: "Introduction", text: "PPH causes maternal morbidity." },
      { id: "methods", heading: "Methods", text: "We used Higgins-Thompson I^2 = tau^2/(tau^2+s^2), noting why REML I^2 (0.0%) differs from Q-based fixed-effect I^2 (33.9%)." },
      { id: "results", heading: "Results", text: "Gungorduk [@st_gung] showed RR 0.266 (95% CI 0.09 to 0.788). Pooled {{run:run_1.test}}={{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}})." },
      { id: "discussion", heading: "Discussion", text: "Interpret cautiously." },
    ],
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      title: "TXA for PPH",
      studyType: "systematic_review",
      grade: [{ outcome: "PPH >= 500 mL", certainty: "moderate" }],
    },
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(llmCalls.length, 1);

  const sysText = llmCalls[0].opts.system;
  const userText = llmCalls[0].parts[0].text;
  assert.ok(userText.includes("{{run:run_1.n}}"), "allowed tokens include total participants {{run:run_1.n}}");
  assert.ok(userText.includes("Total pooled participants across analysed trials: 6917"), "total n computed from manifest");
  assert.ok(userText.includes("PPH >= 500 mL: moderate certainty"), "GRADE certainty passed from input.grade fallback");
  assert.ok(userText.includes("Higgins-Thompson I^2 = tau^2 / (tau^2 + s^2)"), "I^2 definition passed");
  assert.ok(userText.includes("33.9%"), "Q-based fixed-effect I^2 computed and passed");
  assert.ok(sysText.includes("total pooled participants") && sysText.includes("GRADE certainty"), "Abstract instructions require n, k, GRADE");
  assert.ok(userText.includes("relative risk, 3.76; 95% confidence interval, 1.27 to 11.15; p = 0.01"), "full Gungorduk quote past 250 chars is preserved");
  assert.ok(userText.includes("Verified extraction: RR 0.266 (95% CI 0.09 to 0.788)"), "verified inputs passed into prompt");

  const abs = res.draft.sections.find((s) => s.id === "abstract").text;
  const rsl = res.draft.sections.find((s) => s.id === "results").text;
  assert.ok(!abs.includes("=") || !/\{\{run:[^}]+\.(?:test|model)\}\}\s*=/.test(abs), "paired = removed: " + abs);
  assert.ok(abs.includes("{{run:run_1.test}} adjusted RR {{run:run_1.estimate}}"), "test paired token renders as words with estimate: " + abs);
  assert.ok(abs.includes("{{run:run_1.model}} model"), "model paired token renders as words: " + abs);
  assert.ok(rsl.includes("0.266") && rsl.includes("0.09") && rsl.includes("0.788"), "verified Gungorduk RR preserved by stripBareNumbers: " + rsl);
});

test("D2.1: client manuscript & checklist render paired .test/.model tokens and literal Knapp-Hartung=0.83 cleanly", () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = {
    store: { getState: () => ({ runs: {} }), getActiveProject: () => ({ id: "p1" }) },
    api: { request: () => Promise.resolve(null) },
    p2: {}, ai: { state: () => ({}) },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(read("research-screen-manuscript.js"), ctx);
  runInContext(read("research-screen-checklist.js"), ctx);

  const m = ctx.SMD.screens.manuscript;
  m._getState().projectId = "p1";
  m._getState().serverRuns = {
    p1: [{ id: "r1", measure: "RR", result: { model: "random_reml", test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) } } }],
  };
  const s1 = m._plainText("{{run:r1.test}}={{run:r1.estimate}} (95% CI {{run:r1.ciLower}} to {{run:r1.ciUpper}})");
  assert.equal(s1, "Knapp-Hartung adjusted RR 0.83 (95% CI 0.64 to 1.07)");
  const s2 = m._plainText("Model {{run:r1.model}}={{run:r1.estimate}}; and literal Knapp-Hartung=0.83.");
  assert.equal(s2, "Model random-effects (REML) model RR 0.83; and literal Knapp-Hartung adjusted.");

  const ckOut = ctx.SMD.screens.checklist._resolveChecklistText(
    "{{run:r1.test}}={{run:r1.estimate}} ({{run:r1.ciLower}} to {{run:r1.ciUpper}})",
    {},
    [{ id: "r1", measure: "RR", result: { test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) } } }]
  );
  assert.equal(ckOut, "Knapp-Hartung adjusted RR 0.83 (0.64 to 1.07)");
});

test("D2.6: autoAddStudies extracts Gungorduk PPH RR 0.266 from full abstract without truncation", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA meta", studyType: "systematic_review" });
  const pid = created.project.id;
  netStub.byPmid.set("23023559", {
    pmid: "23023559",
    doi: "10.1055/s-0032-1326986",
    title: "Can intravenous injection of tranexamic acid be used in routine practice with active management of the third stage of labor in vaginal delivery?",
    year: 2013,
    authors: ["Gungorduk K"],
    abstract: "Objective To evaluate TXA. Results Mean estimated blood loss at the third and fourth stages of labor was significantly lower in the experimental group than that in the placebo group (261.5 +/- 146.8 mL versus 349.98 +/- 188.85 mL, respectively; p < 0.001). Estimated blood loss > 500 mL was also lower in the experimental group (4, 1.8%) compared with that in the placebo controls (15, [6.8%]; relative risk, 3.76; 95% confidence interval, 1.27 to 11.15; p = 0.01).",
  });

  const res = await api(env, "POST", "v1/projects/" + pid + "/studies/auto-add", {
    items: [{ pmid: "23023559" }],
    outcome: "blood loss > 500 mL",
    measure: "RR",
  });
  assert.equal(res.http, 200, JSON.stringify(res));
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0].status, "filled");
  assert.equal(res.results[0].fields.estimate, 0.266);
  assert.equal(res.results[0].fields.ciLower, 0.09);
  assert.equal(res.results[0].fields.ciUpper, 0.787);
  assert.ok(res.results[0].quote.includes("p < 0.001") || res.results[0].quote.includes("relative risk, 3.76"));
});

test("D2.4/D2.5: Master Chart prints dictionary labels with units, never snake_case, and survival group labels use variable + level labels", () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = { store: { getActiveProject: () => ({ id: "p1", studyType: "cohort" }) }, p2: {} };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(read("research-stats.js"), ctx);
  runInContext(read("research-explain.js"), ctx);
  runInContext(read("research-roc-view.js"), ctx);
  runInContext(read("research-screen-masterchart.js"), ctx);

  const mc = ctx.SMD_RESEARCH.screens.masterchart;
  assert.equal(mc._humanColumnLabel("ejection_fraction"), "ejection fraction (%)");
  assert.equal(mc._humanColumnLabel("serum_creatinine"), "serum creatinine (mg/dL)");
  assert.equal(mc._humanColumnLabel("serum_sodium"), "serum sodium (mEq/L)");

  const survTxt = mc._manuscriptTextFor({
    kind: "survival",
    ok: true,
    event: "DEATH_EVENT",
    sgroup: "sex",
    km: {
      groups: [
        { name: "1", n: 194, nEvents: 62, median: { value: null } },
        { name: "0", n: 105, nEvents: 34, median: { value: null } },
      ],
    },
    lr: { ok: true, chi2: 0.004, df: 1, p: 0.95 },
    cox: {
      ok: true,
      coefficients: [
        { term: "ejection_fraction", predictor: "ejection_fraction", hr: 0.95, ciLower: 0.94, ciUpper: 0.97, p: 0.0001, estimable: true },
        { term: "serum_creatinine", predictor: "serum_creatinine", hr: 1.47, ciLower: 1.29, ciUpper: 1.67, p: 0.0001, estimable: true },
      ],
      phTest: { global: { chisq: 4.49, df: 2, p: 0.11 } },
    },
  }, null, null, { sex: { "1": "men", "0": "women" } });

  assert.ok(survTxt.includes("men (n=194, 62 deaths) vs women (n=105, 34 deaths)"), "survival group labels use level labels: " + survTxt);
  assert.ok(survTxt.includes("ejection fraction (%): HR 0.95"), "Cox prints label + unit: " + survTxt);
  assert.ok(survTxt.includes("serum creatinine (mg/dL): HR 1.47"), "Cox prints serum creatinine with unit: " + survTxt);
  assert.doesNotMatch(survTxt, /ejection_fraction|serum_creatinine|DEATH_EVENT/, "no snake_case in survival text");

  const logTxt = mc._manuscriptTextFor({
    kind: "logistic",
    outcome: "DEATH_EVENT",
    log: {
      n: 299,
      events: 96,
      coefficients: [
        { name: "Intercept", or: 1 },
        { name: "ejection_fraction", predictor: "ejection_fraction", or: 0.93, ciLower: 0.91, ciUpper: 0.96, p: 0.0001 },
        { name: "high_blood_pressure", predictor: "high_blood_pressure", or: 1.54, ciLower: 0.86, ciUpper: 2.76, p: 0.14 },
      ],
    },
  });
  assert.ok(logTxt.includes("Logistic regression for death event"), "outcome printed as human label: " + logTxt);
  assert.ok(logTxt.includes("ejection fraction (%): OR 0.93"), "predictor printed with unit: " + logTxt);
  assert.ok(logTxt.includes("high blood pressure: OR 1.54"), "binary predictor printed without snake_case: " + logTxt);
  assert.doesNotMatch(logTxt, /ejection_fraction|high_blood_pressure|DEATH_EVENT/, "no snake_case in logistic text");
});
