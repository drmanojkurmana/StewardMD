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
  assert.deepEqual(autoRes.results[0].fields, { events1: 4, total1: 78, events2: 6, total2: 84 });
  assert.match(llmCalls[0].parts[0].text, /Study group N = 78, n \(%\) Placebo group N = 84/);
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
  assert.equal((byId.get("abstract").match(/\[@dataset_pmid32013925\]/g) || []).length, 1);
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
});
