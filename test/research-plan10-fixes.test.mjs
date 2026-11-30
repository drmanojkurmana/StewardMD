import "./helpers/json-import-attr.mjs";
/* Plan10 unit tests: A2 (arm count extraction & partial N), A3 (final render unresolved-token check),
 * A4 (balanced brackets gate lint), A5 (cautionary distinction vs real claim),
 * A8 (IMRaD vs References/Appendix word counter), and B3 (repeated citation post-check).
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-plan10-fixes.test.mjs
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
        opts.meta.usage = { promptTokenCount: 120, candidatesTokenCount: 90, thoughtsTokenCount: 0 };
        opts.meta.model = opts.model;
      }
      return llmResponder(env, parts, maxTokens, opts);
    },
  },
});

const netStub = {
  byPmid: new Map(),
  epmcByPmid: new Map(),
  xmlByPmcid: new Map(),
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
        fulljournalname: rec.journal || "BMC Pregnancy Childbirth",
        pubdate: String(rec.year || 2022),
        authors: (rec.authors || ["Igboke FN"]).map((name) => ({ name })),
        elocationid: "",
        articleids: rec.doi ? [{ idtype: "doi", value: rec.doi }] : [],
      };
    }
    return new Response(JSON.stringify({ result }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("/fullTextXML")) {
    const pmcid = (u.match(/PMC\d+/) || [""])[0];
    return new Response(netStub.xmlByPmcid.get(pmcid) || "<article/>", { status: 200, headers: { "content-type": "application/xml" } });
  }
  if (u.includes("ebi.ac.uk/europepmc/webservices/rest/search")) {
    const q = parsed.searchParams.get("query") || "";
    const m = q.match(/EXT_ID:(\d+)/);
    const epmc = m ? netStub.epmcByPmid.get(m[1]) : null;
    return new Response(JSON.stringify({ resultList: { result: epmc ? [epmc] : [] } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ resultList: { result: [] } }), { status: 200, headers: { "content-type": "application/json" } });
};

const { onRequest } = await import("../functions/api/research/[[path]].js");
const { parseText } = await import("../functions/api/research/_auto_studies.js");
const { gateManuscript, verifiedEvidenceNumbers, tokenTable } = await import("../functions/api/research/_manuscript.js");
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

test("A2: parseText extracts arm counts from Sentilhes 2018 & Zhang 2024 'and in' phrasing, and OA XML tables preserve headers", { skip: SKIP }, async () => {
  const sentilhes = parseText(
    "The primary outcome occurred in 156 of 1921 women (8.1%) in the tranexamic acid group and in 188 of 1918 (9.8%) in the placebo group (relative risk, 0.83; 95% confidence interval [CI], 0.68 to 1.01; P=0.07).",
    "RR", ["pph", "outcome", "tranexamic"], "abstract"
  );
  assert.equal(sentilhes.format, "counts");
  assert.deepEqual([sentilhes.events1, sentilhes.total1, sentilhes.events2, sentilhes.total2], [156, 1921, 188, 1918]);

  const zhang = parseText(
    "PPH occurred in 186 of 1128 women in the TXA group and in 215 of 1117 women in the placebo group (16.5% vs. 19.2%; RR, 0.86; 95% CI, 0.72 to 1.02; p = 0.088).",
    "RR", ["pph"], "abstract"
  );
  assert.equal(zhang.format, "counts");
  assert.deepEqual([zhang.events1, zhang.total1, zhang.events2, zhang.total2], [186, 1128, 215, 1117]);

  // OA fullTextXML table header preservation (Igboke PMC8896099)
  netStub.byPmid.set("35241023", {
    title: "Tranexamic acid for reducing blood loss following vaginal delivery",
    doi: "10.1186/s12884-022-04462-z",
    abstract: "Postpartum haemorrhage > 500 ml was evaluated.",
  });
  netStub.epmcByPmid.set("35241023", {
    pmid: "35241023",
    pmcid: "PMC8896099",
    isOpenAccess: "Y",
    license: "cc by",
    doi: "10.1186/s12884-022-04462-z",
    title: "Tranexamic acid for reducing blood loss following vaginal delivery",
  });
  netStub.xmlByPmcid.set("PMC8896099", [
    "<article><body>",
    "<table-wrap><caption><title>Table 4 Pre-delivery and post-delivery variables</title></caption>",
    "<table><thead><tr><th>Variable</th><th>Study group N = 78, n (%)</th><th>Placebo group N = 84, n (%)</th><th>RR (95%CI)</th></tr></thead>",
    "<tbody><tr><td>Blood loss &gt; 500 (ml)</td><td>4(5.13%)</td><td>6(7.14%)</td><td>0.71(0.38-1.79)</td></tr></tbody></table></table-wrap>",
    "</body></article>",
  ].join(""));

  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA meta", studyType: "systematic_review" });
  const pid = created.project.id;
  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    measure: "RR",
    format: "counts",
    events1: 4,
    total1: 78,
    events2: 6,
    total2: 84,
    quote: "Header: Variable Study group N = 78, n (%) Placebo group N = 84, n (%) RR (95%CI) | Blood loss > 500 (ml) 4(5.13%) 6(7.14%) 0.71(0.38-1.79)",
    location: "Table 4",
    confidence: 0.96,
  });
  const autoRes = await api(env, "POST", "v1/projects/" + pid + "/studies/auto-add", {
    items: [{ pmid: "35241023" }],
    outcome: "blood loss > 500 ml",
    measure: "RR",
  });
  assert.equal(autoRes.http, 200);
  assert.equal(autoRes.results[0].status, "filled");
  assert.equal(autoRes.results[0].method, "parser");
  assert.deepEqual(autoRes.results[0].fields, { events1: 4, total1: 78, events2: 6, total2: 84 });
  assert.match(autoRes.results[0].quote, /Study group N = 78, n \(%\) Placebo group N = 84/);
  assert.equal(llmCalls.length, 0);

  // When deterministic parser cannot match a non-standard table row, OA table headers reach the AI prompt with counts preference
  netStub.byPmid.set("35241024", {
    title: "Other TXA table study",
    doi: "10.1186/other-2022",
    abstract: "Postpartum haemorrhage > 500 ml was evaluated.",
  });
  netStub.epmcByPmid.set("35241024", {
    pmid: "35241024",
    pmcid: "PMC8896100",
    isOpenAccess: "Y",
    license: "cc by",
    doi: "10.1186/other-2022",
    title: "Other TXA table study",
  });
  netStub.xmlByPmcid.set("PMC8896100", [
    "<article><body>",
    "<table-wrap><caption><title>Table 2 Outcomes</title></caption>",
    "<table><thead><tr><th>Outcome</th><th>TXA N = 50</th><th>Control N = 52</th></tr></thead>",
    "<tbody><tr><td>Blood loss &gt; 500 ml</td><td>10.0% (5)</td><td>17.3% (9)</td></tr></tbody></table></table-wrap>",
    "</body></article>",
  ].join(""));
  llmResponder = async () => JSON.stringify({
    measure: "RR",
    format: "counts",
    events1: 5,
    total1: 50,
    events2: 9,
    total2: 52,
    quote: "Header: Outcome TXA N = 50 Control N = 52 | Blood loss > 500 ml 10.0% (5) 17.3% (9)",
    location: "Table 2",
    confidence: 0.95,
  });
  const aiRes = await api(env, "POST", "v1/projects/" + pid + "/studies/auto-add", {
    items: [{ pmid: "35241024" }],
    outcome: "blood loss > 500 ml",
    measure: "RR",
  });
  assert.equal(aiRes.http, 200);
  assert.equal(aiRes.results[0].status, "filled");
  assert.deepEqual(aiRes.results[0].fields, { events1: 5, total1: 50, events2: 9, total2: 52 });
  assert.match(llmCalls[0].parts[0].text, /TXA N = 50 Control N = 52/);
  assert.match(llmCalls[0].opts.system, /ALWAYS prefer format="counts"/);
});

test("A2: partial participant totals prompt + gate verification, and full arm-count fallback in tokenTable", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA partial N", studyType: "systematic_review" });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();

  const trials = [
    { id: "st_1", label: "Gungorduk 2013", vals: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } },
    { id: "st_2", label: "Sentilhes 2018", vals: { events1: 156, n1: 1921, events2: 188, n2: 1918 } },
    { id: "st_3", label: "Zhang 2024", vals: { events1: 186, n1: 1128, events2: 215, n2: 1117 } },
    { id: "st_4", label: "Igboke 2022", vals: { events1: 4, n1: 78, events2: 6, n2: 84 } },
  ];
  for (const t of trials) {
    db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
      .run(t.id, pid, t.label, "RR", JSON.stringify(t.vals), JSON.stringify({ citation: t.label + ". PMID 12345." }), "Quote", now, now, now);
  }
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("run_p1", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({
        model: "random_reml",
        test: "knha",
        pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 },
        heterogeneity: { q: 4.54, df: 3, i2: 0, tau2: 0 },
        weights: [10, 40, 35, 15],
      }),
      JSON.stringify({
        inputs: trials.map((t) => ({ id: t.id, values: { effect: 0.83, ciLower: 0.64, ciUpper: 1.07 } })),
      }),
      "u-alice", now);

  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    title: "TXA meta",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Across {{run:run_p1.k}} trials, participant totals were not reported for all trials (known total 6246 across 3 of 4 trials); pooled RR {{run:run_p1.estimate}} (95% CI {{run:run_p1.ciLower}} to {{run:run_p1.ciUpper}})." },
      { id: "introduction", heading: "Introduction", text: "Intro " + Array(310).fill("word").join(" ") + " [@st_1]." },
      { id: "methods", heading: "Methods", text: "Methods text." },
      { id: "results", heading: "Results", text: "Participant totals were not reported for all trials (known total 6246 across 3 of 4 trials); pooled RR {{run:run_p1.estimate}} (95% CI {{run:run_p1.ciLower}} to {{run:run_p1.ciUpper}})." },
      { id: "discussion", heading: "Discussion", text: "Discussion " + Array(810).fill("word").join(" ") + " [@st_2]." },
    ],
  });
  const dr = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", { task: "manuscript_draft", input: { studyType: "systematic_review" } });
  assert.equal(dr.http, 200);
  const promptTxt = llmCalls[0].parts[0].text;
  assert.match(promptTxt, /participant totals were not reported for all trials \(known total across 3 of 4 trials with reported arm counts: 6246/);
  const resText = dr.draft.sections.find((s) => s.id === "results").text;
  assert.match(resText, /6246/);

  const table = await tokenTable(env.RESEARCH_DB, pid, {});
  assert.equal(table["run_p1.n"], undefined, "Partial arm counts do not publish run_p1.n");
  const nums = await verifiedEvidenceNumbers(env.RESEARCH_DB, pid);
  assert.ok(nums.has("6246"), "Known partial participant total 6246 is allowed in gate");
  const gateRes = gateManuscript(dr.draft.sections, dr.draft.references, table, { traceableNumbers: nums });
  assert.equal(gateRes.gatesPassed, true, JSON.stringify(gateRes.gateFailures));

  // When the 4th trial also gets arm counts, tokenTable resolves run_p1.n automatically
  db.prepare("UPDATE research_studies SET inputs_json=? WHERE id=?").run(JSON.stringify({ events1: 4, n1: 222, events2: 15, n2: 220 }), "st_1");
  const fullTable = await tokenTable(env.RESEARCH_DB, pid, {});
  assert.equal(fullTable["run_p1.n"].value, 6688);
});

test("A4 & A5: gateManuscript blocks unbalanced brackets in number statements and distinguishes caution vs unlinked claims", () => {
  const badBracket = gateManuscript([
    { id: "results", heading: "Results", text: "Omitting Sentilhes 2018 yielded RR 0.659 (0.175 to 2.482; I^2 56.5%." },
  ], [], {}, { requireRunTokens: false });
  assert.equal(badBracket.gatesPassed, false);
  assert.ok(badBracket.gateFailures.some((f) => f.type === "unbalanced_brackets"));

  const goodBracket = gateManuscript([
    { id: "results", heading: "Results", text: "1) First step. Omitting Sentilhes 2018 yielded RR 0.659 (0.175 to 2.482; I^2 56.5%)." },
  ], [], {}, { requireRunTokens: false });
  assert.equal(goodBracket.gatesPassed, true, JSON.stringify(goodBracket.gateFailures));

  const cautionOk = gateManuscript([
    { id: "discussion", heading: "Discussion", text: "Readers should distinguish a possible reduction from evidence of durable clinical benefit." },
  ], [], {});
  assert.equal(cautionOk.gatesPassed, true, JSON.stringify(cautionOk.gateFailures));

  const unlinkedBad = gateManuscript([
    { id: "discussion", heading: "Discussion", text: "Prophylactic TXA significantly reduced postpartum blood loss." },
  ], [], {});
  assert.equal(unlinkedBad.gatesPassed, false);
  assert.ok(unlinkedBad.gateFailures.some((f) => f.type === "unlinked_claim"));
});

test("B3: observational manuscript_draft and manuscript_expand remove dataset citation from stat sentences and cap repeated citations", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "Heart failure cohort", studyType: "cohort" });
  const pid = created.project.id;

  llmCalls.length = 0;
  llmResponder = async (_env, parts) => {
    const isExpand = /expand the Introduction and Discussion/i.test(parts[0].text);
    if (isExpand) {
      return JSON.stringify({
        sections: [
          { id: "introduction", heading: "Introduction", text: Array(320).fill("heart").join(" ") + " [@dataset_pmid32013925] [@dataset_pmid32013925]." },
          { id: "discussion", heading: "Discussion", text: "This cohort used Chicco and Jurman [@dataset_pmid32013925]. Age predicted mortality [@dataset_pmid32013925]. Creatinine predicted mortality [@dataset_pmid32013925]. " + Array(820).fill("clinical").join(" ") },
        ],
      });
    }
    return JSON.stringify({
      title: "Heart failure cohort",
      sections: [
        { id: "abstract", heading: "Abstract", text: "Methods: Using the dataset reported by Chicco and Jurman [@dataset_pmid32013925], 299 adults were studied. Results: Age OR 1.05 (p<0.001) [@dataset_pmid32013925]. Conclusions: Interpret cautiously [@dataset_pmid32013925]." },
        { id: "introduction", heading: "Introduction", text: "Short intro [@dataset_pmid32013925]." },
        { id: "methods", heading: "Methods", text: "We used Chicco and Jurman [@dataset_pmid32013925]. Variables are defined [@dataset_pmid32013925]." },
        { id: "results", heading: "Results", text: "Age (years): OR 1.05, p < 0.001 [@dataset_pmid32013925]. Ejection fraction: HR 0.96 [@dataset_pmid32013925]." },
        { id: "discussion", heading: "Discussion", text: "Short disc [@dataset_pmid32013925] [@dataset_pmid32013925] [@dataset_pmid32013925]." },
      ],
    });
  };
  const ds = { key: "dataset_pmid32013925", pmid: "32013925", doi: "10.1186/s12911-020-1023-5", citation: "Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20(1):16." };
  const dr = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { studyType: "cohort", datasetSource: ds },
  });
  assert.equal(dr.http, 200);
  const byId = new Map(dr.draft.sections.map((s) => [s.id, s.text]));
  assert.equal((byId.get("abstract").match(/\[@dataset_pmid32013925\]/g) || []).length, 0);
  assert.equal((byId.get("results").match(/\[@dataset_pmid32013925\]/g) || []).length, 0);
  assert.equal((byId.get("methods").match(/\[@dataset_pmid32013925\]/g) || []).length, 1);
  assert.equal((byId.get("discussion").match(/\[@dataset_pmid32013925\]/g) || []).length, 1);

  const exp = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: { studyType: "cohort", datasetSource: ds, introduction: "x", discussion: "y" },
  });
  assert.equal(exp.http, 200);
  const expDisc = exp.draft.sections.find((s) => s.id === "discussion").text;
  assert.equal((expDisc.match(/\[@dataset_pmid32013925\]/g) || []).length, 1);
});

test("A3 & A8: manuscript unresolved-token export block + IMRaD word counts + doc-editor extras + checklist CSV guard", async () => {
  const manSrc = read("research-screen-manuscript.js");
  const noop = () => {};
  const downloads = [];
  const ctxMan = {
    window: null,
    document: { getElementById: () => null, createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), head: { appendChild: noop }, addEventListener: noop, removeEventListener: noop },
    navigator: {},
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    TextDecoder,
    SMD: {
      screens: {},
      store: {
        getActiveProject: () => ({ id: "p1", serverId: "p1", studyType: "systematic_review" }),
        getProject: () => ({ id: "p1", serverId: "p1", studyType: "systematic_review" }),
        getState: () => ({ runs: { p1: [] } }),
      },
      p2: {
        fileSlug: (s) => String(s || "manuscript").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        downloadBytes: async (name, bytes) => { downloads.push({ name, bytes }); },
        friendlyError: (e) => ({ message: String((e && e.message) || e || "err") }),
      },
      api: {
        request: async (_m, path) => {
          if (path.includes("/manuscript/export")) return { gatesPassed: true };
          return {};
        },
      },
    },
  };
  ctxMan.window = ctxMan;
  ctxMan.globalThis = ctxMan;
  ctxMan.SMD_RESEARCH = ctxMan.SMD;
  runInContext(manSrc, createContext(ctxMan));

  const man = {
    version: 2,
    title: "TXA Review",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Ten words in abstract right here for testing count." },
      { id: "results", heading: "Results", text: "Pooled {{run:run_missing.estimate}} failed to resolve." },
      { id: "declarations", heading: "Declarations", text: "Funding statement here." },
      { id: "references", heading: "References", text: "1. Ref one.\n2. Ref two." },
      { id: "appendix", heading: "Appendix", text: "Appendix A search string." },
    ],
    tokens: {},
    references: [],
  };
  const counts = ctxMan.SMD.screens.manuscript._manuscriptWordCounts(man);
  assert.equal(counts.body, 15, "IMRaD body excludes declarations, references, and appendix");
  assert.equal(counts.references, 6);
  assert.equal(counts.appendix, 4);

  const unresolved = ctxMan.SMD.screens.manuscript._findUnresolvedTokens(man);
  assert.equal(unresolved.length, 1);
  assert.equal(unresolved[0].token, "{{run:run_missing.estimate}}");

  // exportDocx refuses download when unresolved token survives
  const stMan = ctxMan.SMD.screens.manuscript._getState();
  stMan.projectId = "p1";
  stMan.manuscript = man;
  const fakeContainer = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  ctxMan.SMD.screens.manuscript._exportDocx(fakeContainer);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(downloads.length, 0, "DOCX download must be blocked when unresolved token survives");
  assert.ok(stMan.gateFailures.length > 0 && stMan.gateFailures[0].type === "unresolved_token");

  // doc-editor word counter splits IMRaD vs References/Appendix
  const docSrc = read("research-doc-editor.js");
  const els = new Map();
  const makeEl = (attrVal) => ({
    textContent: "",
    className: "",
    innerHTML: "",
    value: "",
    hidden: false,
    _attrs: { "data-doc-words": attrVal || "" },
    getAttribute: function (k) { return this._attrs[k] || ""; },
    setAttribute: function (k, v) { this._attrs[k] = String(v); },
    addEventListener: noop,
    querySelectorAll: () => [],
    querySelector: () => null,
  });
  const docHost = {
    innerHTML: "",
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: (sel) => {
      if (!els.has(sel)) els.set(sel, makeEl());
      return els.get(sel);
    },
    querySelectorAll: () => [],
  };
  const ctxDoc = {
    window: null,
    document: { getElementById: () => null, createElement: () => makeEl(), head: { appendChild: noop } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    SMD_RESEARCH_DOC: null,
  };
  ctxDoc.window = ctxDoc;
  ctxDoc.globalThis = ctxDoc;
  runInContext(docSrc, createContext(ctxDoc));
  ctxDoc.SMD_RESEARCH_DOC.render(docHost, {
    pid: "p1",
    outline: {
      name: "PRISMA 2020",
      sections: [
        { id: "abstract", title: "Abstract", subheadings: [{ id: "s_abs", title: "Abstract" }] },
        { id: "references", title: "References", subheadings: [{ id: "s_ref", title: "References" }] },
        { id: "appendix", title: "Appendix", subheadings: [{ id: "s_app", title: "Appendix" }] },
      ],
    },
    sources: {
      sections: [
        { id: "abstract", heading: "Abstract", text: "One two three four five." },
        { id: "references", heading: "References", text: "1. First ref\n2. Second ref" },
        { id: "appendix", heading: "Appendix", text: "Search strategy words here" },
      ],
    },
  });
  assert.equal(els.get("[data-doc-total]").textContent, "5 of 3000 words");
  assert.equal(els.get("[data-doc-extras]").textContent, "References: 4 words · Appendix: 4 words");

  // checklist CSV blocks export if unresolved {{run:...}} survives
  const chkSrc = read("research-screen-checklist.js");
  const flashes = [];
  const csvDownloads = [];
  const ctxChk = {
    window: null,
    document: { getElementById: () => null, createElement: () => makeEl(), head: { appendChild: noop } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    SMD_RESEARCH_CHECKLIST: {
      toCsv: () => 'Item,Filled\n20b,"Pooled {{run:run_bad.estimate}}"\n',
    },
    SMD: {
      screens: {},
      store: { getActiveProject: () => ({ id: "p1", title: "TXA" }) },
      p2: {
        fileSlug: () => "txa",
        downloadText: async (n, c) => { csvDownloads.push({ n, c }); },
        flashNotice: (_el, msg, kind) => { flashes.push({ msg, kind }); },
      },
    },
  };
  ctxChk.window = ctxChk;
  ctxChk.globalThis = ctxChk;
  ctxChk.SMD_RESEARCH = ctxChk.SMD;
  runInContext(chkSrc, createContext(ctxChk));
  const chkSt = ctxChk.SMD.screens.checklist._getState();
  chkSt.filled = { items: [{ num: "20b", filled: "Pooled {{run:run_bad.estimate}}" }] };
  ctxChk.SMD.screens.checklist._exportCsv();
  assert.equal(csvDownloads.length, 0, "CSV download must be blocked when unresolved token survives");
  assert.equal(flashes.length, 1);
  assert.equal(flashes[0].kind, "error");
  assert.match(flashes[0].msg, /Export blocked: checklist CSV contains unresolved analysis tokens\./);

  // resolveChecklistText handles measure and model fallback on run object
  const resolvedChk = ctxChk.SMD.screens.checklist._resolveChecklistText(
    "Measure {{run:rchk.measure}} using {{run:rchk.model}} and {{run:rchk.test}}",
    {},
    [{ id: "rchk", measure: "RR", model: "random_reml", test: "knha", result: { pooled: { effect: -0.18 } } }]
  );
  assert.equal(resolvedChk, "Measure RR using random-effects (REML) and Knapp-Hartung");
});

test("Plan 10 extras: table-row count parsing (Igboke), stale estimate cache upgrade, comma-formatted totals, and Discussion dataset citation stripping", { skip: SKIP }, async () => {
  // 1. Igboke 2022 XML table row with Header N = 78 / N = 84 and n (%) cells parses deterministically to counts
  const igRow = "Header: Variable Study group N = 78, n (%) Placebo group N = 84, n (%) RR (95%CI) P -value | Blood loss > 500 (ml) 4(5.13%) 6(7.14%) 0.71(0.38-1.79) 0.5956";
  const parsedIg = parseText(igRow, "RR", ["blood", "loss", "500"], "Table 4");
  assert.ok(parsedIg);
  assert.equal(parsedIg.format, "counts");
  assert.equal(parsedIg.events1, 4);
  assert.equal(parsedIg.total1, 78);
  assert.equal(parsedIg.events2, 6);
  assert.equal(parsedIg.total2, 84);

  // 2. Stale cached estimate row with arm counts in quote upgrades to format=counts without external network calls
  const env = makeEnv();
  const db = env.RESEARCH_DB._db;
  const created = await api(env, "POST", "v1/projects", { title: "TXA Review", studyType: "meta-analysis" });
  const pid = created.project.id;
  const sha = async (s) => {
    const dig = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
  const ck = await sha("39129492||10.1080/07853890.2024.2389302|postpartum haemorrhage|RR");
  db.prepare("INSERT INTO research_paper_numbers VALUES (?,?,?,?,?,?,?)").run(
    ck, "39129492", "10.1080/07853890.2024.2389302", "postpartum haemorrhage", "RR",
    JSON.stringify({
      measure: "RR", format: "estimate", estimate: 0.86, ciLower: 0.72, ciUpper: 1.02,
      quote: "PPH occurred in 186 of 1128 women in the TXA group and in 215 of 1117 women in the placebo group (16.5% vs. 19.2%; RR, 0.86; 95% CI, 0.72 to 1.02; p = 0.088).",
      location: "abstract", method: "ai", pmid: "39129492", doi: "10.1080/07853890.2024.2389302", label: "Zhang 2024",
    }),
    1000
  );
  const autoRes = await api(env, "POST", "v1/projects/" + pid + "/studies/auto-add", {
    outcome: "postpartum haemorrhage",
    measure: "RR",
    items: [{ pmid: "39129492", doi: "10.1080/07853890.2024.2389302" }],
  });
  assert.equal(autoRes.http, 200);
  assert.equal(autoRes.results[0].study.inputs.n1, 1128);
  assert.equal(autoRes.results[0].study.inputs.n2, 1117);
  assert.equal(autoRes.results[0].study.inputs.events1, 186);
  assert.equal(autoRes.results[0].study.inputs.events2, 215);

  // 3. Comma-formatted known total (6,246), measure token, and parenthetical abbreviations pass gateManuscript
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("s_z", pid, "Zhang 2024", "RR", JSON.stringify({ events1: 186, n1: 1128, events2: 215, n2: 1117 }), "{}", "186 of 1128 vs 215 of 1117", now, now, now);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("s_s", pid, "Sentilhes 2018", "RR", JSON.stringify({ events1: 156, n1: 1921, events2: 188, n2: 1918 }), "{}", "156 of 1921 vs 188 of 1918", now, now, now);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("s_i", pid, "Igboke 2022", "RR", JSON.stringify({ events1: 4, n1: 78, events2: 6, n2: 84 }), "{}", "4 vs 6", now, now, now);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("s_g", pid, "Gungorduk 2013", "RR", JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }), "{}", "RR 0.266", now, now, now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,manifest_json,result_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)").run(
    "r_p", pid, "RR", "random_reml", "knha", 0.95,
    JSON.stringify({ inputs: [{ id: "s_z", values: { events1: 186, n1: 1128, events2: 215, n2: 1117 } }, { id: "s_s", values: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }, { id: "s_i", values: { events1: 4, n1: 78, events2: 6, n2: 84 } }, { id: "s_g", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }] }),
    JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: -0.187, ciLower: -0.443, ciUpper: 0.068 }, heterogeneity: { q: 4.54, df: 3, i2: 0, tau2: 0 }, weights: [54, 42, 2.7, 1.3] }),
    "u-alice", now
  );
  const table = await tokenTable(env.RESEARCH_DB, pid, {});
  const evNums = await verifiedEvidenceNumbers(env.RESEARCH_DB, pid);
  const gPass = gateManuscript(
    [
      { id: "abstract", heading: "Abstract", text: "Across 3 of 4 trials (6,246 participants; participant totals were not reported for all trials), {{run:r_p.measure}} was {{run:r_p.estimate}}." },
      { id: "results", heading: "Results", text: "Sensitivity analyses (e.g. Sentilhes et al. 2018; RR 0.83) confirmed stability." },
    ],
    [],
    table,
    { traceableNumbers: evNums }
  );
  assert.equal(gPass.gatesPassed, true, JSON.stringify(gPass.gateFailures));

  // 4. Discussion strips [@dataset_...] from statistical result sentences while preserving dataset description
  const mcCreated = await api(env, "POST", "v1/projects", { title: "HF Mortality", studyType: "cohort" });
  const mcPid = mcCreated.project.id;
  llmResponder = async () => JSON.stringify({
    title: "Heart failure risk factors",
    sections: [
      { id: "abstract", heading: "Abstract", text: "We analysed 299 patients from the public cohort [@dataset_pmid32013925]." },
      { id: "introduction", heading: "Introduction", text: "Heart failure mortality remains substantial." },
      { id: "methods", heading: "Methods", text: "Data came from a published hospital cohort [@dataset_pmid32013925]." },
      { id: "results", heading: "Results", text: "There were 96 deaths [@dataset_pmid32013925]. Serum creatinine was associated with mortality (adjusted OR 1.92, p = 0.001)." },
      {
        id: "discussion",
        heading: "Discussion",
        text: "Our analysis used a previously published heart failure dataset [@dataset_pmid32013925]. Higher serum creatinine remained associated with mortality (adjusted OR 1.92) [@dataset_pmid32013925]. Ejection fraction violated proportional hazards (p = 0.042) [@dataset_pmid32013925].",
      },
      { id: "declarations", heading: "Declarations", text: "Ethics: public de-identified dataset. Review registration: [Author: insert PROSPERO]." },
    ],
  });
  const mcDraft = await api(env, "POST", "v1/projects/" + mcPid + "/ai-draft", {
    task: "manuscript_draft",
    input: {
      datasetSource: {
        doi: "10.1186/s12911-020-1023-5",
        pmid: "32013925",
        title: "Machine learning can predict survival of patients with heart failure",
        authors: ["Chicco D", "Jurman G"],
        journal: "BMC Med Inform Decis Mak",
        year: 2020,
      },
      masterchart: { rowCount: 299, variables: [{ name: "serum_creatinine", label: "serum creatinine", unit: "mg/dL", type: "numeric", missing: 0 }] },
      savedResults: "Adjusted OR 1.92, p = 0.001; p = 0.042.",
    },
  });
  assert.equal(mcDraft.http, 200);
  const resSecMc = mcDraft.draft.sections.find((s) => s.id === "results");
  assert.equal((resSecMc.text.match(/\[@dataset_pmid32013925\]/g) || []).length, 0);
  const declSecMc = mcDraft.draft.sections.find((s) => s.id === "declarations");
  assert.doesNotMatch(declSecMc.text, /Review registration/i);
  const discSec = mcDraft.draft.sections.find((s) => s.id === "discussion");
  assert.equal((discSec.text.match(/\[@dataset_pmid32013925\]/g) || []).length, 1);
  assert.match(discSec.text, /heart failure dataset \[@dataset_pmid32013925\]/);
  assert.doesNotMatch(discSec.text, /OR 1\.92\) \[@dataset_pmid32013925\]/);

  // 4b. manuscript_expand on meta-analysis receives Saved primary meta-analysis run summary + partial N guidance
  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    sections: [
      { id: "introduction", heading: "Introduction", text: Array(310).fill("intro").join(" ") + " [@s_z]." },
      { id: "discussion", heading: "Discussion", text: "Pooled {{run:r_p.estimate}} (95% CI {{run:r_p.ciLower}} to {{run:r_p.ciUpper}}). " + Array(810).fill("disc").join(" ") },
    ],
  });
  const expMeta = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: { studyType: "meta-analysis", introduction: "Short", discussion: "Short" },
  });
  assert.equal(expMeta.http, 200);
  assert.match(llmCalls[0].parts[0].text, /Saved primary meta-analysis run IS PRESENT/);
  assert.match(llmCalls[0].parts[0].text, /participant totals were not reported for all trials.*6246/);

  // 4c. gateManuscript allows numberless power-limited / negative methodological sentences, still blocks unlinked efficacy claims
  const negMethodOk = gateManuscript([
    { id: "discussion", heading: "Discussion", text: "The included studies had limited statistical power to detect a modest reduction in PPH. These findings do not establish a reliable reduction across subgroups." },
  ], [], {});
  assert.equal(negMethodOk.gatesPassed, true, JSON.stringify(negMethodOk.gateFailures));
  const posClaimBad = gateManuscript([
    { id: "discussion", heading: "Discussion", text: "Prophylactic TXA reduced postpartum blood loss across vaginal deliveries." },
  ], [], {});
  assert.equal(posClaimBad.gatesPassed, false);
  assert.ok(posClaimBad.gateFailures.some((f) => f.type === "unlinked_claim"));

  // 5. Client manuscript _applyManuscriptDraft clears exportNotice and runFieldValue n returns undefined on partial totals
  const ctxMan2 = {
    window: null,
    document: { getElementById: () => null, createElement: () => ({ id: "", textContent: "", innerHTML: "", style: {} }), head: { appendChild: () => {} } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    SMD: {
      screens: {},
      store: {
        getProject: () => ({ id: "p1", serverId: "p1" }),
        getActiveProject: () => ({ id: "p1", serverId: "p1" }),
        getState: () => ({ runs: { p1: [{ id: "r_part", measure: "RR", manifest: { inputs: [{ id: "s1", values: { n1: 100, n2: 100 } }, { id: "s2", values: { effect: 0.5 } }] }, result: { pooled: { effect: -0.2 }, weights: [50, 50] } }] }, studies: { p1: [] } }),
      },
      p2: { fileSlug: () => "txa", downloadBytes: async () => {}, friendlyError: (e) => ({ message: String(e) }) },
      api: { request: async () => ({}) },
    },
  };
  ctxMan2.window = ctxMan2;
  ctxMan2.globalThis = ctxMan2;
  ctxMan2.SMD_RESEARCH = ctxMan2.SMD;
  runInContext(read("research-screen-manuscript.js"), createContext(ctxMan2));
  const st2 = ctxMan2.SMD.screens.manuscript._getState();
  st2.projectId = "p1";
  st2.gateFailures = [{ type: "unlinked_claim", message: "stale" }];
  st2.exportNotice = "Fix before download: Claim needs a result";
  ctxMan2.SMD.screens.manuscript._applyManuscriptDraft(null, {
    title: "Updated",
    sections: [{ id: "abstract", heading: "Abstract", text: "Updated abstract text." }],
  }, { model: "test" });
  assert.equal(st2.gateFailures.length, 0);
  assert.equal(st2.exportNotice, null);
  assert.equal(ctxMan2.SMD.screens.manuscript._resolveToken("r_part", "n").resolved, false, "partial n must not resolve as a total");
});

test("A1/A2/D3: autoAddStudies handles PPH acronym, US spelling, primary outcome link, and OA counts over abstract estimate; run stats survive stripBareNumbers and gate", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA real outcome", studyType: "systematic_review" });
  const pid = created.project.id;

  // Zhang 2024 ("PPH occurred in 186 of 1128..."), Sentilhes 2018 ("The primary outcome was postpartum hemorrhage... The primary outcome occurred in 156 of 1921..."),
  // Igboke 2022 (abstract has RR 0.71 estimate, OA Table 4 has 4/78 vs 6/84 counts)
  netStub.byPmid.set("39129492", {
    title: "Zhang 2024",
    doi: "10.1080/07853890.2024.2389302",
    abstract: "PPH occurred in 186 of 1128 women in the TXA group and in 215 of 1117 women in the placebo group (16.5% vs. 19.2%; RR, 0.86; 95% CI, 0.72 to 1.02; p = 0.088).",
  });
  netStub.byPmid.set("30134136", {
    title: "Sentilhes 2018",
    doi: "10.1056/NEJMoa1800942",
    abstract: "The primary outcome was postpartum hemorrhage, defined as blood loss of at least 500 ml. The primary outcome occurred in 156 of 1921 women (8.1%) in the tranexamic acid group and in 188 of 1918 (9.8%) in the placebo group (relative risk, 0.83; 95% confidence interval [CI], 0.68 to 1.01; P=0.07). Women in the tranexamic acid group had a lower rate of provider-assessed clinically significant postpartum hemorrhage (7.8% vs. 10.4%; relative risk, 0.74; 95% CI, 0.61 to 0.91).",
  });
  netStub.byPmid.set("35241023", {
    title: "Igboke 2022",
    doi: "10.1186/s12884-022-04462-z",
    abstract: "PPH (blood loss > 500 ml) was 5.13% in the study arm compared to the control arm 7.14%- risk ratio (RR) 0.71; 95% CI: 0.38-1.79, p = 0.5956].",
  });
  netStub.epmcByPmid.set("35241023", {
    pmid: "35241023",
    pmcid: "PMC8896099",
    isOpenAccess: "Y",
    license: "cc by",
    doi: "10.1186/s12884-022-04462-z",
    title: "Igboke 2022",
  });
  netStub.xmlByPmcid.set("PMC8896099", [
    "<article><body>",
    "<table-wrap><caption><title>Table 4</title></caption>",
    "<table><thead><tr><th>Variable</th><th>Study group N = 78, n (%)</th><th>Placebo group N = 84, n (%)</th><th>RR (95%CI)</th></tr></thead>",
    "<tbody><tr><td>Blood loss &gt; 500 (ml)</td><td>4(5.13%)</td><td>6(7.14%)</td><td>0.71(0.38-1.79)</td></tr></tbody></table></table-wrap>",
    "</body></article>",
  ].join(""));

  llmCalls.length = 0;
  const autoRes = await api(env, "POST", "v1/projects/" + pid + "/studies/auto-add", {
    items: [{ pmid: "39129492" }, { pmid: "30134136" }, { pmid: "35241023" }],
    outcome: "Postpartum haemorrhage (blood loss 500 mL or more)",
    measure: "RR",
  });
  assert.equal(autoRes.http, 200);
  assert.equal(llmCalls.length, 0);
  assert.deepEqual(autoRes.results[0].fields, { events1: 186, total1: 1128, events2: 215, total2: 1117 });
  assert.deepEqual(autoRes.results[1].fields, { events1: 156, total1: 1921, events2: 188, total2: 1918 });
  assert.deepEqual(autoRes.results[2].fields, { events1: 4, total1: 78, events2: 6, total2: 84 });

  // Verify run heterogeneity & count numbers survive stripBareNumbers and gateManuscript
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("r_reml", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({
        k: 4,
        model: "random_reml",
        test: "knha",
        pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.097 },
        heterogeneity: { i2: 0, tau2: 0, q: 4.54, df: 3, p: 0.209 },
        weights: [2, 3, 40, 55],
      }),
      JSON.stringify({ inputs: [{ id: "st_1" }] }), "u-alice", now);
  llmResponder = async () => JSON.stringify({
    title: "TXA meta-analysis",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Pooling {{run:r_reml.k}} trials (k = 4) yielded RR {{run:r_reml.estimate}} (95% CI {{run:r_reml.ciLower}} to {{run:r_reml.ciUpper}}; p = 0.097; Q = 4.54, df = 3, tau^2 = 0.00, I^2 = 0.0%)." },
      { id: "introduction", heading: "Introduction", text: "Paragraph 1.\n\nParagraph 2." },
      { id: "methods", heading: "Methods", text: "REML and Knapp-Hartung." },
      { id: "results", heading: "Results", text: "Across k = 4 trials, RR {{run:r_reml.estimate}} (95% CI {{run:r_reml.ciLower}} to {{run:r_reml.ciUpper}}; Q = 4.54, df = 3, tau^2 = 0.00, I^2 = 0.0%)." },
      { id: "discussion", heading: "Discussion", text: "Discussion paragraph 1.\n\nDiscussion paragraph 2." },
    ],
  });
  const drafted = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { studyType: "systematic_review" },
  });
  assert.equal(drafted.http, 200);
  const absText = drafted.draft.sections.find((s) => s.id === "abstract").text;
  assert.match(absText, /Q = 4\.54, df = 3, tau\^2 = 0\.00, I\^2 = 0\.0%/);
  assert.match(absText, /p = 0\.097/);

  const evNums = await verifiedEvidenceNumbers(env.RESEARCH_DB, pid);
  const tokTab = await tokenTable(env.RESEARCH_DB, pid, {});
  const gated = gateManuscript(drafted.draft.sections, drafted.draft.references || [], tokTab, {
    requireRunTokens: true,
    traceableNumbers: evNums,
  });
  assert.equal(gated.gatesPassed, true, JSON.stringify(gated.gateFailures));

  // Verify manuscriptExpandSys prompts for paragraph breaks
  llmCalls.length = 0;
  llmResponder = async () => JSON.stringify({
    sections: [
      { id: "introduction", heading: "Introduction", text: "Para 1.\n\nPara 2." },
      { id: "discussion", heading: "Discussion", text: "Para 1.\n\nPara 2.\n\nPara 3.\n\nPara 4." },
    ],
  });
  await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_expand",
    input: { studyType: "systematic_review", introduction: "Short", discussion: "Short" },
  });
  assert.match(llmCalls[0].opts.system, /2 to 4 clear paragraphs separated by blank lines/);
  assert.match(llmCalls[0].opts.system, /4 to 6 clear paragraphs separated by blank lines/);
});

test("Plan10 pre-deploy polish: Call 1 keeps bare pooled CI numbers, manuscript hydrates serverStudies for run.n, and PRISMA 23a matches Cochrane review", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA meta", studyType: "systematic_review" });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("r_reml2", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({
        k: 4,
        model: "random_reml",
        test: "knha",
        pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.097 },
        heterogeneity: { i2: 0, tau2: 0, q: 4.40, df: 3, p: 0.221 },
        weights: [2, 3, 40, 55],
      }),
      JSON.stringify({ inputs: [{ id: "st_1" }] }), "u-alice", now);

  llmResponder = async () => JSON.stringify({
    title: "TXA meta-analysis",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Pooled RR {{run:r_reml2.estimate}} (95% CI {{run:r_reml2.ciLower}} to {{run:r_reml2.ciUpper}})." },
      { id: "introduction", heading: "Introduction", text: "Intro." },
      { id: "methods", heading: "Methods", text: "Methods." },
      { id: "results", heading: "Results", text: "Results RR {{run:r_reml2.estimate}} (95% CI {{run:r_reml2.ciLower}} to {{run:r_reml2.ciUpper}})." },
      { id: "discussion", heading: "Discussion", text: "The pooled RR of 0.83 (95% CI 0.64 to 1.07) remained uncertain." },
    ],
  });
  const drafted = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { studyType: "systematic_review" },
  });
  assert.equal(drafted.http, 200);
  const discText = drafted.draft.sections.find((s) => s.id === "discussion").text;
  assert.match(discText, /0\.83 \(95% CI 0\.64 to 1\.07\)/, "Call 1 stripBareNumbers keeps pooled REML RR and CI bounds");

  // Client loadManuscript hydrates serverStudies so {{run:id.n}} resolves after reload
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = {
    store: {
      getState: () => ({ runs: {}, studies: {} }),
      getActiveProject: () => ({ id: "p_rel", serverId: "p_rel", title: "TXA", studyType: "systematic_review" }),
      getProject: () => ({ id: "p_rel", serverId: "p_rel", title: "TXA", studyType: "systematic_review" }),
    },
    api: {
      request: async (_method, path) => {
        if (path.endsWith("/manuscript")) {
          return {
            manuscript: {
              version: 2,
              status: "draft",
              sections: [{ id: "results", heading: "Results", text: "Total {{run:r_n.n}} participants across {{run:r_n.k}} trials." }],
              references: [],
            },
          };
        }
        if (path.endsWith("/manuscript/versions")) return { versions: [] };
        if (path.includes("/runs?")) {
          return {
            runs: [{
              id: "r_n",
              measure: "RR",
              manifest: { inputs: [{ id: "st_a", values: { effect: 0.83, ciLower: 0.68, ciUpper: 1.01 } }] },
              result: { weights: [100], pooled: { effect: Math.log(0.83) } },
            }],
          };
        }
        if (path.includes("/studies?")) {
          return {
            studies: [{ id: "st_a", inputs: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }],
          };
        }
        return null;
      },
    },
    p2: {},
    ai: { state: () => ({}), barHtml: () => "", noteHtml: () => "", bind: () => {}, clearNote: () => {} },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.document = {
    head: { appendChild() {} },
    createElement: () => ({ id: "", textContent: "", style: {}, setAttribute() {} }),
    querySelector: () => null,
    getElementById: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  createContext(ctx);
  runInContext(read("research-screen-manuscript.js"), ctx, { filename: "research-screen-manuscript.js" });
  const m = ctx.SMD.screens.manuscript;
  const host = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  m.render(host);
  for (let i = 0; i < 40 && !m._getState().manuscript; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  const nTok = m._resolveToken("r_n", "n");
  assert.equal(nTok.resolved, true);
  assert.equal(nTok.formatted, "3839");

  // PRISMA 23a matches "A prior Cochrane review" directly with Discussion pointer
  const chkCtx = { window: {}, console };
  chkCtx.window = chkCtx; chkCtx.globalThis = chkCtx;
  createContext(chkCtx);
  runInContext(read("research-checklist.js"), chkCtx, { filename: "research-checklist.js" });
  const CHECK = chkCtx.SMD_RESEARCH_CHECKLIST;
  const prisma23a = {
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [{
      title: "Discussion",
      items: [{ num: "23a", topic: "Discussion", text: "Interpret in light of other evidence.", projectField: "manuscript" }],
    }],
  };
  const snap23a = {
    manuscript: {
      sections: [{
        heading: "Discussion",
        text: "Main findings paragraph.\n\nA prior Cochrane review evaluated TXA after vaginal birth and informs these results.",
      }],
    },
  };
  const filled23a = CHECK.fill(prisma23a, snap23a);
  assert.equal(filled23a.items[0].status, "auto");
  assert.deepEqual(JSON.parse(JSON.stringify(filled23a.items[0].pointer)), { section: "Discussion", paragraph: 1 });
});

test("Plan10 final polish: 4/approximately + doubled model + %% collapse + GRADE SoF latest run + checklist section/paragraph alignment", { skip: SKIP }, async () => {
  // 1. Server _ai_draft cleanup: 4/approximately -> 4 events & doubled model collapse
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA SR", studyType: "systematic_review" });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("st_1", pid, "Gungorduk 2013", "RR", JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }), JSON.stringify({ citation: "Gungorduk 2013. PMID 23023559." }), "4, 1.8% vs 15, 6.8%", now, now, now);
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("st_2", pid, "Sentilhes 2018", "RR", JSON.stringify({ events1: 156, n1: 1921, events2: 188, n2: 1918 }), JSON.stringify({ citation: "Sentilhes 2018. PMID 30134136." }), "156/1921 vs 188/1918", now, now, now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("run_pol", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 }, heterogeneity: { q: 4.4, df: 1, i2: 0, tau2: 0 }, weights: [10, 90] }),
      JSON.stringify({ inputs: [{ id: "st_1", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }, { id: "st_2", values: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }] }),
      "u-alice", now);
  llmResponder = async () => JSON.stringify({
    title: "TXA SR",
    sections: [
      { id: "abstract", heading: "Abstract", text: "The pooled random-effects estimate was {{run:run_pol.model}} RR {{run:run_pol.estimate}} (95% CI {{run:run_pol.ciLower}} to {{run:run_pol.ciUpper}})." },
      { id: "introduction", heading: "Introduction", text: "Intro [@st_1] [@st_2]." },
      { id: "methods", heading: "Methods", text: "Methods." },
      { id: "results", heading: "Results", text: "Trial counts were 156/1921 vs 188/1918 [@st_2] and 4/approximately versus 15/approximately [@st_1]. The random-effects result was {{run:run_pol.model}} RR {{run:run_pol.estimate}} (95% CI {{run:run_pol.ciLower}} to {{run:run_pol.ciUpper}})." },
      { id: "discussion", heading: "Discussion", text: "Discussion [@st_1]." },
    ],
  });
  const dr = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", { task: "manuscript_draft", input: { studyType: "systematic_review" } });
  assert.equal(dr.http, 200);
  const absRaw = dr.draft.sections.find((s) => s.id === "abstract").text;
  const resRaw = dr.draft.sections.find((s) => s.id === "results").text;
  assert.doesNotMatch(resRaw, /approximately/i);
  assert.match(resRaw, /4 events versus 15 events/);
  assert.doesNotMatch(absRaw, /random-effects estimate was \{\{run:run_pol\.model\}\}/i);

  // 2. Checklist screen resolveChecklistText collapses 0.0%% and doubled model phrasing
  const scCtx = { window: {}, console, setTimeout, clearTimeout, document: { querySelector: () => null, getElementById: () => null } };
  scCtx.window = scCtx; scCtx.globalThis = scCtx;
  scCtx.SMD = { screens: {}, store: { getState: () => ({}), getActiveProject: () => null }, p2: {}, api: {} };
  scCtx.SMD_RESEARCH = scCtx.SMD;
  createContext(scCtx);
  runInContext(read("research-screen-checklist.js"), scCtx, { filename: "research-screen-checklist.js" });
  const resolved = scCtx.SMD.screens.checklist._resolveChecklistText(
    "The pooled random-effects estimate was {{run:r1.model}} RR 0.83, I2 {{run:r1.i2}}%%.",
    { "r1.model": { value: "random_reml", formatted: "random-effects (REML)" }, "r1.i2": { value: 0, formatted: "0.0%" } },
    []
  );
  assert.equal(resolved, "The pooled random-effects (REML) estimate was RR 0.83, I2 0.0%.");

  // 3. GRADE SoF upgrades older run without counts to latest primaryRun with partial counts
  const GRADE = (await import("../research-grade.js")).default;
  const manCtx = {
    window: null, console, setTimeout, clearTimeout,
    document: { getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), head: { appendChild() {} }, addEventListener() {}, removeEventListener() {} },
    navigator: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    SMD_RESEARCH_GRADE: GRADE,
    SMD: { screens: {}, store: { getActiveProject: () => null, getProject: () => null, getState: () => ({}) }, p2: {}, api: {}, ai: { state: () => ({}), barHtml: () => "", noteHtml: () => "", bind() {}, clearNote() {} } },
  };
  manCtx.window = manCtx; manCtx.globalThis = manCtx; manCtx.SMD_RESEARCH = manCtx.SMD;
  createContext(manCtx);
  runInContext(read("research-screen-manuscript.js"), manCtx, { filename: "research-screen-manuscript.js" });
  const spec = manCtx.SMD.screens.manuscript._buildSrDocxSpec({
    studies: [],
    includedRecords: [],
    runs: [
      {
        id: "run_new", measure: "RR", model: "random_reml", createdTs: 2000,
        manifest: { measure: "RR", model: "random_reml", inputs: [{ id: "s1", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }, { id: "s2", values: { events1: 156, n1: 1921, events2: 188, n2: 1918 } }] },
        result: { pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) }, heterogeneity: { i2: 0 }, weights: [10, 90] },
      },
      {
        id: "run_old", measure: "RR", model: "random_reml", createdTs: 1000,
        manifest: { measure: "RR", model: "random_reml", inputs: [{ id: "s1", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }, { id: "s2", values: { effect: 0.83, ciLower: 0.68, ciUpper: 1.01 } }] },
        result: { pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) }, heterogeneity: { i2: 0 }, weights: [10, 90] },
      },
    ],
    gradeServerRows: [{ runId: "run_old", outcome: "PPH >= 500 mL", design: "rct", input: { imprecision: { level: "serious", reason: "CI crosses null", by: "clinician" } } }],
  });
  const gradeTbl = spec.tables.find((t) => t.id === "grade");
  assert.ok(gradeTbl && gradeTbl.rows.length === 1);
  assert.equal(gradeTbl.rows[0][1], "3839 (1 of 2 trials)");

  // 4. Checklist section/paragraph alignment for PRISMA 20b/22/23b/23c/23d & STROBE 13b*/16a/19
  const chkCtx = { window: {}, console };
  chkCtx.window = chkCtx; chkCtx.globalThis = chkCtx;
  createContext(chkCtx);
  runInContext(read("research-checklist.js"), chkCtx, { filename: "research-checklist.js" });
  const CHECK = chkCtx.SMD_RESEARCH_CHECKLIST;

  const prismaGuide = {
    id: "prisma2020", name: "PRISMA 2020",
    sections: [
      { title: "Results", items: [
        { num: "20b", topic: "Results of syntheses", text: "Present results of all statistical syntheses conducted.", projectField: "analysis" },
        { num: "22", topic: "Certainty of evidence", text: "Present assessments of certainty in the body of evidence.", projectField: "grade" },
      ] },
      { title: "Discussion", items: [
        { num: "23b", topic: "Discussion", text: "Discuss any limitations of the evidence included in the review.", projectField: "manuscript" },
        { num: "23c", topic: "Discussion", text: "Discuss any limitations of the review processes used.", projectField: "manuscript" },
        { num: "23d", topic: "Discussion", text: "Discuss implications of the results for practice, policy, and future research.", projectField: "manuscript" },
      ] },
    ],
  };
  const prismaSnap = {
    runs: [{ id: "r1", measure: "RR", effect: 0.83, ciLower: 0.64, ciUpper: 1.07, i2: 0, tau2: 0, q: 4.4 }],
    grade: [{ outcome: "PPH", certainty: "Moderate", downgrades: [{ domain: "imprecision" }] }],
    manuscript: {
      sections: [
        { heading: "Abstract", text: "Results: GRADE certainty was moderate, downgraded for imprecision." },
        { heading: "Methods", text: "Meta-analysis used REML and heterogeneity was assessed." },
        { heading: "Results", text: "Pooled RR was 0.83 (95% CI 0.64 to 1.07).\nGRADE certainty for PPH was moderate." },
        { heading: "Discussion", text: "Main findings showed RR 0.83 with serious imprecision.\nImportant limitations remain: participant totals were unavailable for one trial.\nThe absence of small-study tests reflects k < 10 and publication bias cannot be excluded.\nFor clinical practice, future trials should be adequately powered." },
      ],
    },
  };
  const pOut = CHECK.fill(prismaGuide, prismaSnap);
  assert.equal(pOut.items[0].pointer.section, "Results");
  assert.equal(pOut.items[1].pointer.section, "Results");
  assert.equal(pOut.items[2].status, "auto");
  assert.equal(pOut.items[2].pointer.paragraph, 1);
  assert.equal(pOut.items[3].status, "auto");
  assert.equal(pOut.items[3].pointer.paragraph, 2);
  assert.equal(pOut.items[4].status, "auto");
  assert.equal(pOut.items[4].pointer.paragraph, 3);

  const strobeGuide = {
    id: "strobe", name: "STROBE",
    sections: [
      { title: "Results", items: [
        { num: "13b*", topic: "Participants", text: "Give reasons for non-participation at each stage.", projectField: "manuscript" },
        { num: "16a", topic: "Main results", text: "Give unadjusted estimates and confounder-adjusted estimates.", projectField: "manuscript" },
      ] },
      { title: "Discussion", items: [
        { num: "19", topic: "Limitations", text: "Discuss limitations of the study.", projectField: "manuscript" },
      ] },
    ],
  };
  const strobeSnap = {
    manuscript: {
      sections: [
        { heading: "Methods", text: "Cohort design methods paragraph with retrospective data.\nVariables and outcomes definitions paragraph." },
        { heading: "Results", text: "Participants and follow-up: 299 adults analysed with zero exclusions.\nRegression results: Logistic and Cox unadjusted OR 1.05 and adjusted OR 1.05 (95% CI 1.03 to 1.08)." },
        { heading: "Discussion", text: "In this retrospective cohort of 299 adults, age predicted death.\nImportant limitations remain: retrospective data lacked setting and enrolment dates." },
      ],
    },
  };
  const sOut = CHECK.fill(strobeGuide, strobeSnap);
  assert.match(sOut.items[0].filled, /^Not applicable:/);
  assert.equal(sOut.items[0].pointer.section, "Results");
  assert.match(sOut.items[1].filled, /^Regression results:/);
  assert.equal(sOut.items[1].pointer.paragraph, 1);
  assert.match(sOut.items[2].filled, /^Important limitations remain:/);
  assert.equal(sOut.items[2].pointer.paragraph, 1);
});

test("Plan10 10/10 polish: Abstract search year + PRISMA 4/11/19 primary targets + STROBE 3/10/11/12a/16a/16b", { skip: SKIP }, async () => {
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA SR", studyType: "systematic_review" });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,filters_json,date_to,api_version,result_count,r2_key,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("srch_1", pid, "pubmed", "tranexamic acid", "{}", "2026-11-28", "v1", 97, "", "u-alice", now);
  llmResponder = async () => JSON.stringify({
    title: "TXA SR",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Methods: We searched PubMed in November. Results: Included 4 trials." },
      { id: "introduction", heading: "Introduction", text: "Intro." },
      { id: "methods", heading: "Methods", text: "Methods." },
      { id: "results", heading: "Results", text: "Results." },
      { id: "discussion", heading: "Discussion", text: "Discussion." },
    ],
  });
  const dr = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", { task: "manuscript_draft", input: { studyType: "systematic_review" } });
  assert.equal(dr.http, 200);
  const absTxt = dr.draft.sections.find((s) => s.id === "abstract").text;
  assert.match(absTxt, /searched PubMed in November 2026\./);

  const chkCtx = { window: {}, console };
  chkCtx.window = chkCtx; chkCtx.globalThis = chkCtx;
  createContext(chkCtx);
  runInContext(read("research-checklist.js"), chkCtx, { filename: "research-checklist.js" });
  const CHECK = chkCtx.SMD_RESEARCH_CHECKLIST;

  const pGuide = {
    id: "prisma2020", name: "PRISMA 2020",
    sections: [
      { title: "Introduction", items: [{ num: "4", topic: "Objectives", text: "Provide an explicit statement of the objectives.", projectField: "protocol" }] },
      { title: "Methods", items: [{ num: "11", topic: "Study risk of bias assessment", text: "Specify the methods used to assess risk of bias in the included studies.", projectField: "rob" }] },
      { title: "Results", items: [{ num: "19", topic: "Results of individual studies", text: "For all outcomes, present summary statistics and effect estimates.", projectField: "extraction" }] },
    ],
  };
  const pSnap = {
    protocol: { objectives: "Assess TXA for PPH.", population: "Vaginal birth", intervention: "TXA", comparator: "Placebo", outcomes: ["PPH"] },
    rob: [{ studyId: "s1", overall: "low", tool: "rob2" }],
    studies: [{ id: "s1", label: "Sentilhes 2018", measure: "RR", inputs: { effect: 0.83, ciLower: 0.68, ciUpper: 1.01 } }],
    manuscript: {
      sections: [
        { heading: "Abstract", text: "Objectives: Assess TXA for PPH." },
        { heading: "Introduction", text: "Background paragraph.\nObjectives paragraph: We aimed to assess TXA for PPH." },
        { heading: "Methods", text: "Search paragraph.\nRisk of bias was assessed using RoB 2 across five domains." },
        { heading: "Results", text: "Selection paragraph.\nIndividual study effect estimates were Sentilhes RR 0.83." },
        { heading: "Appendix: Search Strategies and Study Characteristics", text: "Sentilhes 2018 | Risk of bias: low (rob2) | Extracted data: RR 0.83." },
      ],
    },
  };
  const pOut = CHECK.fill(pGuide, pSnap);
  assert.equal(pOut.items[0].pointer.section, "Introduction");
  assert.equal(pOut.items[1].pointer.section, "Methods");
  assert.equal(pOut.items[2].pointer.section, "Results");

  const sGuide = {
    id: "strobe", name: "STROBE",
    sections: [
      { title: "Introduction", items: [{ num: "3", topic: "Objectives", text: "State specific objectives.", projectField: "manuscript" }] },
      { title: "Methods", items: [
        { num: "10", topic: "Study size", text: "Explain how the study size was arrived at.", projectField: "manuscript" },
        { num: "11", topic: "Quantitative variables", text: "Explain how quantitative variables were handled.", projectField: "manuscript" },
        { num: "12a", topic: "Statistical methods", text: "Describe all statistical methods, including control for confounding.", projectField: "manuscript" },
      ] },
      { title: "Results", items: [
        { num: "16a", topic: "Main results", text: "Give unadjusted and confounder-adjusted estimates.", projectField: "manuscript" },
        { num: "16b", topic: "Main results", text: "Report category boundaries when continuous variables were categorized.", projectField: "manuscript" },
      ] },
    ],
  };
  const sSnap = {
    manuscript: {
      sections: [
        { heading: "Introduction", text: "Heart failure background.\nPrior studies.\nThis cohort evaluated risk factors; the objective was to characterize associations." },
        { heading: "Methods", text: "Design: 299 adults, median 115 days.\nVariables: age, anaemia.\nBias and sample size: 299 patients, 96 deaths, 16.0 EPV in logistic and Cox models.\nStatistical analysis: Continuous variables reported as medians and interquartile ranges; multivariable logistic and Cox regression." },
        { heading: "Results", text: "Participants: 299 adults.\nRegression results: Logistic adjusted OR 1.05.\nIn Cox regression, adjusted HR 1.05." },
      ],
    },
  };
  const sOut = CHECK.fill(sGuide, sSnap);
  assert.equal(sOut.items[0].pointer.paragraph, 2);
  assert.equal(sOut.items[1].pointer.paragraph, 2);
  assert.equal(sOut.items[2].pointer.paragraph, 3);
  assert.equal(sOut.items[3].pointer.paragraph, 3);
  assert.match(sOut.items[4].filled, /Logistic adjusted OR 1\.05[\s\S]*In Cox regression, adjusted HR 1\.05/);
  assert.equal(sOut.items[5].pointer.section, "Results");
});

test("PRISMA 4/23b/23c, STROBE 20/21, and Abstract cleanups match live publication audit fixes", async () => {
  const ckCtx = { window: {}, console };
  ckCtx.window = ckCtx; ckCtx.globalThis = ckCtx;
  ckCtx.SMD = { screens: {} }; ckCtx.SMD_RESEARCH = ckCtx.SMD;
  createContext(ckCtx);
  runInContext(read("research-checklist.js"), ckCtx, { filename: "research-checklist.js" });
  const CHECK = ckCtx.SMD_RESEARCH_CHECKLIST;

  // PRISMA 4 -> Objectives paragraph, 23b -> evidence limitations, 23c -> review limitations
  const pGuide = {
    id: "prisma2020", name: "PRISMA 2020",
    sections: [
      { title: "Introduction", items: [{ num: "4", topic: "Objectives", text: "Objectives.", projectField: "protocol" }] },
      { title: "Discussion", items: [
        { num: "23b", topic: "Evidence limitations", text: "Discuss any limitations of the evidence included in the review.", projectField: "manuscript" },
        { num: "23c", topic: "Review limitations", text: "Discuss any limitations of the review processes used.", projectField: "manuscript" }
      ] }
    ]
  };
  const pSnap = {
    protocol: { question: "P: Women; I: TXA", objectives: "Evaluate prophylactic TXA." },
    manuscript: {
      sections: [
        { heading: "Introduction", text: "Background on PPH.\nPrior Cochrane reviews exist.\nThis systematic review evaluates randomised trials of TXA; the primary outcome is PPH." },
        { heading: "Discussion", text: "In this review, four trials contributed to pooling.\nIndividual trial results were not fully concordant for Gungorduk.\nStrengths include independent screening.\nWith only four studies, funnel-plot asymmetry and Egger regression were not conducted; limits in the breadth of outcomes remain." }
      ]
    }
  };
  const pOut = CHECK.fill(pGuide, pSnap);
  assert.equal(pOut.items[0].pointer.section, "Introduction");
  assert.equal(pOut.items[0].pointer.paragraph, 2);
  assert.equal(pOut.items[1].pointer.paragraph, 1);
  assert.equal(pOut.items[2].pointer.paragraph, 3);
  assert.ok(pOut.items[2].evidence.length > 0);

  // STROBE 20 -> Interpretation (not duplicating 18 at p0), 21 -> Generalisability paragraph 5
  const sGuide = {
    id: "strobe", name: "STROBE",
    sections: [
      { title: "Discussion", items: [
        { num: "18", topic: "Key results", text: "Key results.", projectField: "manuscript" },
        { num: "20", topic: "Interpretation", text: "Give a cautious overall interpretation.", projectField: "manuscript" },
        { num: "21", topic: "Generalisability", text: "Discuss generalisability.", projectField: "manuscript" }
      ] }
    ]
  };
  const sSnap = {
    manuscript: {
      sections: [
        { heading: "Discussion", text: "In this retrospective cohort of 299 adults, age and EF were associated with mortality.\nThe pattern for age and renal status is clinically coherent with prior work and external cohort validation notes.\nDifference between Cox and logistic models warrants caution.\nImportant limitations remain.\nSchoenfeld PH caveats.\nClinically, future cohorts are needed to test whether they generalize across independent populations." }
      ]
    }
  };
  const sOut = CHECK.fill(sGuide, sSnap);
  assert.equal(sOut.items[0].pointer.paragraph, 0);
  assert.notEqual(sOut.items[1].pointer.paragraph, 0);
  assert.equal(sOut.items[2].pointer.paragraph, 5);

  // AI Draft Abstract cleanup strips redundant ({{run:...k}}) and safe [@key] citations,
  // reorders References sequentially by first citation appearance, maps DB labels in Appendix A, and includes Authors & affiliations in Declarations
  const env = makeEnv();
  const created = await api(env, "POST", "v1/projects", { title: "TXA Review", studyType: "systematic_review" });
  const pid = created.project.id;
  const db = env.RESEARCH_DB._db;
  const now = Date.now();
  db.prepare("INSERT INTO research_studies (id,project_id,label,measure,inputs_json,locator_json,quote,verified,verified_by,verified_at,version,created_by,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?,1,'u-alice',?,1,'u-alice',?,?)")
    .run("st_abs1", pid, "Gungorduk 2013", "RR", JSON.stringify({ effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }), JSON.stringify({ citation: "Gungorduk 2013. PMID 23023559." }), "4, 1.8% vs 15, 6.8%", now, now, now);
  db.prepare("INSERT INTO research_runs (id,project_id,measure,model,test,level,result_json,manifest_json,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("run_abs1", pid, "RR", "random_reml", "knha", 0.95,
      JSON.stringify({ model: "random_reml", test: "knha", pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07), p: 0.09 }, heterogeneity: { q: 4.4, df: 1, i2: 0, tau2: 0 }, weights: [100] }),
      JSON.stringify({ inputs: [{ id: "st_abs1", values: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 } }] }),
      "u-alice", now);
  db.prepare("INSERT INTO research_search_runs (id,project_id,database,query,filters_json,date_to,api_version,result_count,r2_key,created_by,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("srch_abs1", pid, "europe_pmc", "txa[ti]", "{}", "2026-11-10", "v1", 97, "", "u-alice", now);
  llmResponder = async () => JSON.stringify({
    title: "TXA Review",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background: PPH matters [@bg_abs]. Objectives: Assess whether TXA works. Methods: Searched Europe PMC in November. Results: Four trials contributed to the pooled estimate ({{run:run_abs1.k}}). The pooled estimate was {{run:run_abs1.estimate}} (95% CI {{run:run_abs1.ciLower}} to {{run:run_abs1.ciUpper}}) [@st_abs1]. Conclusion: Interpret cautiously [@st_abs1]." },
      { id: "introduction", heading: "Introduction", text: "Prior reviews examined TXA [@bg_abs]." },
      { id: "results", heading: "Results", text: "Gungorduk reported 4 (1.8%) vs 15 (6.8%), pooled RR 0.266 [@st_abs1]." }
    ]
  });
  const dr = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { studyType: "systematic_review", backgroundRefs: [{ key: "bg_abs", pmid: "141414", citation: "Bg 2025. PMID 141414." }] }
  });
  assert.equal(dr.http, 200);
  const absText = dr.draft.sections.find((s) => s.id === "abstract").text;
  assert.match(absText, /November 2026/);
  assert.doesNotMatch(absText, /\(\{\{run:run_abs1\.k\}\}\)/);
  assert.doesNotMatch(absText, /\[@(?:st_abs1|bg_abs)\]/);
  assert.equal(dr.draft.references[0].key, "bg_abs", "first-cited background ref is numbered 1 before later study ref");
  assert.equal(dr.draft.references[1].key, "st_abs1");
  const appSec = dr.draft.sections.find((s) => s.id === "appendix");
  assert.match(appSec.text, /Europe PMC \(searched November 2026, 97 records\)/);
  const declSec = dr.draft.sections.find((s) => s.id === "declarations");
  assert.match(declSec.text, /Authors and affiliations:/);

  // PRISMA 19, 20b, 20c, 21 target Results, and 23b hits evidence-limitations sentence
  const pResGuide = {
    id: "prisma2020", name: "PRISMA 2020",
    sections: [
      { title: "Results", items: [
        { num: "19", topic: "Results of individual studies", text: "Present summary statistics and effect estimates.", projectField: "manuscript" },
        { num: "20b", topic: "Results of syntheses", text: "Present results of statistical syntheses and heterogeneity.", projectField: "manuscript" },
        { num: "20c", topic: "Investigations of heterogeneity", text: "Present results of investigations of heterogeneity.", projectField: "manuscript" },
        { num: "21", topic: "Reporting biases", text: "Present assessments of risk of bias due to missing results.", projectField: "manuscript" }
      ] },
      { title: "Discussion", items: [
        { num: "23b", topic: "Evidence limitations", text: "Discuss any limitations of the evidence included in the review.", projectField: "manuscript" }
      ] }
    ]
  };
  const pResSnap = {
    manuscript: {
      sections: [
        { heading: "Methods", text: "Pooled effect measures and heterogeneity were computed; sensitivity and reporting bias planned." },
        { heading: "Results", text: "Trial counts reported.\nSentilhes 2018 showed RR 0.83; Zhang 2024 showed RR 0.86.\nThe pooled random-effects REML estimate was RR 0.83 (I^2 = 0%).\nSensitivity leave-one-out analyses ranged from RR 0.78 to 0.90.\nWith four trials, funnel asymmetry and Egger tests were omitted." },
        { heading: "Discussion", text: "Principal findings agree with prior work.\nIncluded trials had limited blinding and participant totals were not reported for all outcomes, which limits precision." }
      ]
    },
    runs: [{ id: "r1", measure: "RR", model: "random_reml", result: { pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) }, heterogeneity: { i2: 0 }, weights: [50, 50] }, manifest: { inputs: [{ id: "s1" }, { id: "s2" }] } }],
    studies: [{ id: "s1", label: "Sentilhes 2018", measure: "RR", inputs: { effect: 0.83 } }]
  };
  const pResOut = CHECK.fill(pResGuide, pResSnap);
  assert.equal(pResOut.items[0].pointer.section, "Results");
  assert.equal(pResOut.items[1].pointer.section, "Results");
  assert.equal(pResOut.items[2].pointer.section, "Results");
  assert.equal(pResOut.items[3].pointer.section, "Results");
  assert.equal(pResOut.items[4].pointer.section, "Discussion");
  assert.equal(pResOut.items[4].pointer.paragraph, 1);

  // Methodological future-research precision statements in Discussion must not trip unlinked_claim,
  // while real unlinked efficacy claims must still be blocked
  const { gateManuscript } = await import("../functions/api/research/_manuscript.js");
  const tbl = {
    "run_txa.model": "random-effects (REML)",
    "run_txa.estimate": "0.83",
    "run_txa.ciLower": "0.64",
    "run_txa.ciUpper": "1.07",
  };
  const okDisc = gateManuscript([
    { id: "abstract", heading: "Abstract", text: "Methods: Searched. Results: Pooled {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." },
    { id: "results", heading: "Results", text: "The pooled {{run:run_txa.model}} estimate was {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." },
    { id: "discussion", heading: "Discussion", text: "Future trials should report prespecified outcomes. Complete reporting would allow more trials to contribute and improve the precision of future estimates." }
  ], [], tbl, { requireRunTokens: true });
  assert.equal(okDisc.gateFailures.filter((f) => f.type === "unlinked_claim").length, 0);

  const badDisc = gateManuscript([
    { id: "abstract", heading: "Abstract", text: "Methods: Searched. Results: Pooled {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." },
    { id: "results", heading: "Results", text: "The pooled {{run:run_txa.model}} estimate was {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." },
    { id: "discussion", heading: "Discussion", text: "TXA significantly improved mortality in all mothers." }
  ], [], tbl, { requireRunTokens: true });
  assert.equal(badDisc.gateFailures.filter((f) => f.type === "unlinked_claim").length, 1);

  // Sprint 3: duplicate .effect + .estimate collapse in server draft, PRISMA 6/7 DB labels,
  // PRISMA 23b limitations priority, STROBE 20 non-duplicate mapping, and CSV ** stripping
  llmResponder = async () => JSON.stringify({
    title: "TXA Review",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Methods: Searched Europe PMC in November 2026. Results: Pooled {{run:run_abs1.effect}} {{run:run_abs1.estimate}} (95% CI {{run:run_abs1.ciLower}} to {{run:run_abs1.ciUpper}})." },
      { id: "results", heading: "Results", text: "Estimate {{run:run_abs1.effect}} {{run:run_abs1.estimate}} [@st_abs1]." }
    ]
  });
  const drDup = await api(env, "POST", "v1/projects/" + pid + "/ai-draft", {
    task: "manuscript_draft",
    input: { studyType: "systematic_review" }
  });
  assert.equal(drDup.http, 200);
  const absDup = drDup.draft.sections.find((s) => s.id === "abstract").text;
  assert.equal((absDup.match(/\{\{run:run_abs1\.(?:effect|estimate)\}\}/g) || []).length, 1);

  const pSprint3 = CHECK.fill({
    id: "prisma2020", name: "PRISMA 2020",
    sections: [
      { title: "Methods", items: [{ num: "6", topic: "Sources", text: "Sources.", projectField: "search" }] },
      { title: "Discussion", items: [{ num: "23b", topic: "Evidence limitations", text: "Limitations.", projectField: "manuscript" }] }
    ]
  }, {
    searches: [{ database: "europe_pmc", lastSearchDate: "2026-11-10", resultCount: 92 }],
    manuscript: {
      sections: [
        { heading: "Discussion", text: "**Summary:** Participant totals were not reported for all trials.\nImportant limitations remain because only four trials supplied counts." }
      ]
    }
  });
  assert.match(pSprint3.items[0].filled, /^Europe PMC,/);
  assert.equal(pSprint3.items[1].pointer.paragraph, 1);
  assert.doesNotMatch(CHECK.toCsv(pSprint3), /\*\*/);

  const sSprint3 = CHECK.fill({
    id: "strobe", name: "STROBE",
    sections: [{ title: "Discussion", items: [
      { num: "18", topic: "Key results", text: "Key results.", projectField: "manuscript" },
      { num: "20", topic: "Interpretation", text: "Interpretation.", projectField: "manuscript" }
    ] }]
  }, {
    manuscript: {
      sections: [{
        heading: "Discussion",
        text: "In this retrospective cohort, age predicted death; results should not be interpreted as causal.\nThe Cox result should be interpreted cautiously given observational design."
      }]
    }
  });
  assert.equal(sSprint3.items[0].pointer.paragraph, 0);
  assert.equal(sSprint3.items[1].pointer.paragraph, 1);

  // PMID / PMCID identifiers inside Results must not trigger unresolved_token bare-number gate
  const okPmid = gateManuscript([
    { id: "abstract", heading: "Abstract", text: "Methods: Searched. Results: Pooled {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." },
    { id: "results", heading: "Results", text: "Omitting PMID 30134136 gave {{run:run_txa.estimate}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}})." }
  ], [], tbl, { requireRunTokens: true });
  assert.equal(okPmid.gateFailures.filter((f) => f.type === "unresolved_token").length, 0);
});
