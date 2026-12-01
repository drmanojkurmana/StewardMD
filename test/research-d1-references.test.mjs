import "./helpers/json-import-attr.mjs";
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP = DatabaseSync ? false : "node:sqlite unavailable";

const CLAIMS = {
  "tok-alice": { sub: "u-alice", email: "alice@example.com", email_verified: true },
};
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: { ...realAuth, verifyFirebaseClaims: async (token) => CLAIMS[token] || null },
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
const { formatAuthorsVancouver, formatVancouverCitation, recordToVancouverMeta } = await import("../functions/api/research/_citations.js");
const { parseArticle } = await import("../functions/api/research/_connectors/pubmed_efetch.js");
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
    _m: m,
    async get(key, type) { const v = m.get(key); if (v == null) return null; return type === "json" ? JSON.parse(v) : v; },
    async put(key, value) { m.set(key, String(value)); },
    async delete(key) { m.delete(key); },
  };
}

function freshEnv() {
  const D = d1();
  D._db.exec(SCHEMA);
  D._m = D._db;
  return {
    RESEARCH_MODE: "pilot",
    RESEARCH_DB: D,
    RESEARCH_CONTACT_EMAIL: "support@example.com",
    RESEARCH_CALLBACK_SECRET: "test-secret",
    MAIK_KV: kvShim(),
  };
}

async function call(env, method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const req = new Request("https://stewardmd.in/api/research/" + path, {
    method, headers, ...(payload !== undefined ? { body: payload } : {}),
  });
  const res = await onRequest({ request: req, env, params: { path: path.split("?")[0].split("/").filter(Boolean) } });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { http: res.status, ...(data || {}) };
}

test("Vancouver formatting uses et al. only after 6 authors, includes volume(issue):pages, and handles preprints", () => {
  assert.equal(formatAuthorsVancouver(["A1", "A2", "A3", "A4", "A5", "A6"]), "A1, A2, A3, A4, A5, A6");
  assert.equal(formatAuthorsVancouver(["A1", "A2", "A3", "A4", "A5", "A6", "A7"]), "A1, A2, A3, A4, A5, A6, et al.");

  const chicco = formatVancouverCitation({
    authors: [{ family: "Chicco", given: "Davide" }, { family: "Jurman", given: "Giuseppe" }],
    title: "Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone",
    journal: "BMC Med Inform Decis Mak",
    year: 2020,
    volume: "20",
    issue: "1",
    pages: "16",
    doi: "10.1186/s12911-020-1023-5",
  });
  assert.equal(
    chicco,
    "Chicco D, Jurman G. Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone. BMC Med Inform Decis Mak. 2020;20(1):16. doi:10.1186/s12911-020-1023-5."
  );

  const preprint = recordToVancouverMeta({
    source: "europe_pmc",
    external_id: "10.21203/rs.3.rs-216447/v1",
    title: "TXA in high-risk pregnancy",
    authors_json: JSON.stringify(["Hasan CS", "Alalaf SK", "Khoshnaw SA"]),
    year: 2021,
    doi: "10.21203/rs.3.rs-216447/v1",
    metadata_json: JSON.stringify({ source: "PPR", bookOrReportDetails: { publisher: "Research Square" } }),
  });
  assert.ok(preprint.citation.includes("Research Square (Preprint). 2021. doi:10.21203/rs.3.rs-216447/v1."));
  assert.ok(!preprint.citation.includes("PPR."));
});

test("pubmed_efetch parseArticle extracts MedlineTA, volume, issue, and MedlinePgn", () => {
  const xml = `
    <PubmedArticle>
      <MedlineCitation>
        <PMID>30134136</PMID>
        <Article>
          <Journal>
            <JournalIssue><Volume>379</Volume><Issue>8</Issue><PubDate><Year>2018</Year></PubDate></JournalIssue>
            <Title>The New England journal of medicine</Title>
            <ISOAbbreviation>N Engl J Med</ISOAbbreviation>
          </Journal>
          <ArticleTitle>Tranexamic Acid for the Prevention of Blood Loss after Vaginal Delivery.</ArticleTitle>
          <Pagination><MedlinePgn>731-742</MedlinePgn></Pagination>
          <AuthorList>
            <Author><LastName>Sentilhes</LastName><Initials>L</Initials></Author>
          </AuthorList>
        </Article>
        <MedlineJournalInfo><MedlineTA>N Engl J Med</MedlineTA></MedlineJournalInfo>
      </MedlineCitation>
      <PubmedData><ArticleIdList><ArticleId IdType="doi">10.1056/NEJMoa1800942</ArticleId></ArticleIdList></PubmedData>
    </PubmedArticle>`;
  const art = parseArticle(xml);
  assert.equal(art.journalAbbrev, "N Engl J Med");
  assert.equal(art.volume, "379");
  assert.equal(art.issue, "8");
  assert.equal(art.pages, "731-742");
});

test("manuscript_draft includes all 13 included TXA records with stored study/record keys, full Vancouver refs, and persists via PUT /references", { skip: SKIP }, async () => {
  const env = freshEnv();
  env.MAIK_KV._m.set("maik:credit:em:alice@example.com", JSON.stringify({ balance: 100, day: "", chargedToday: 0 }));
  const proj = (await call(env, "POST", "v1/projects", "tok-alice", {
    title: "Prophylactic TXA for PPH", studyType: "systematic_review", researchQuestion: "Does TXA reduce PPH after vaginal birth?"
  })).project;
  const pid = proj.id;
  const now = Date.now();

  const records = [
    { id: "rec_pre", src: "europe_pmc", ext: "10.21203/rs.3.rs-216447/v1", title: "Hasan Trial", authors: ["Hasan CS", "Alalaf SK", "Khoshnaw SA"], year: 2021, doi: "10.21203/rs.3.rs-216447/v1", meta: { source: "PPR", bookOrReportDetails: { publisher: "Research Square" } } },
    { id: "rec_gung", src: "pubmed", ext: "23023559", title: "Gungorduk Trial", authors: ["Gungorduk K", "Asicioglu O", "Yildirim G", "Ark C", "Tekirdag AI", "Besimoglu B"], year: 2013, doi: "10.1055/s-0032-1326986", meta: { source: "Am J Perinatol", volume: "30", issue: "5", pages: "407-13" } },
    { id: "rec_kash", src: "pubmed", ext: "34024233", title: "Kashanian Trial", authors: ["Kashanian M", "Sistani A", "Sheikhansari N", "Taravat F"], year: 2022, doi: "10.1080/14767058.2021.1888911", meta: { source: "J Matern Fetal Neonatal Med", volume: "35", issue: "25", pages: "5611-5615" } },
    { id: "rec_sent", src: "pubmed", ext: "30134136", title: "TRAAP Trial", authors: ["Sentilhes L", "Winer N", "Azria E", "Senat MV", "Le Ray C", "Vardon D", "Perrotin F", "Desbriere R"], year: 2018, doi: "10.1056/NEJMoa1800942", meta: { source: "N Engl J Med", volume: "379", issue: "8", pages: "731-742" } },
  ];
  for (let i = 5; i <= 13; i++) {
    records.push({
      id: "rec_" + i, src: "pubmed", ext: String(40000000 + i), title: "TXA Trial " + i,
      authors: ["Author" + i + " A"], year: 2020 + (i % 5), doi: "10.1000/txa." + i,
      meta: { source: "J Obstet", volume: String(10 + i), issue: "1", pages: "1-8" },
    });
  }

  const stGung = (await call(env, "POST", "v1/projects/" + pid + "/studies", "tok-alice", {
    measure: "RR", label: "PMID 23023559", quote: "PPH 4/222 vs 15/220.",
    inputs: { events1: 4, n1: 222, events2: 15, n2: 220 },
    locator: { kind: "manual", citation: "PMID 23023559" },
  })).study;

  for (const r of records) {
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_records (id,project_id,source,external_id,title,authors_json,year,doi,metadata_json,created_ts) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).run(r.id, pid, r.src, r.ext, r.title, JSON.stringify(r.authors), r.year, r.doi, JSON.stringify(r.meta), now);
    env.RESEARCH_DB._db.prepare(
      "INSERT INTO research_reports (id,project_id,record_id,study_id,status,created_ts,updated_ts) VALUES (?,?,?,?,?,?,?)"
    ).run("rep_" + r.id, pid, r.id, r.id === "rec_gung" ? stGung.id : null, "included", now, now);
  }

  env.RESEARCH_DB._db.prepare(
    "INSERT INTO research_runs (id,project_id,measure,model,result_json,created_by,created_ts) VALUES ('r1',?,'RR','random_reml',?,'u-alice',?)"
  ).run(pid, JSON.stringify({ model: "random_reml", test: "knha", weights: [1], pooled: { effect: -0.18, ciLower: -0.44, ciUpper: 0.07 }, heterogeneity: { i2: 0 } }), now);

  llm.calls.length = 0;
  llm.impl = async () => JSON.stringify({
    title: "TXA for PPH: systematic review",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Pooled RR {{run:r1.effect}} ({{run:r1.ciLower}} to {{run:r1.ciUpper}})." },
      { id: "introduction", heading: "Introduction", text: "TXA has been tested in prior trials [@rec_kash]." },
      { id: "methods", heading: "Methods", text: "Thirteen studies met criteria [@" + stGung.id + ", @rec_sent, @rec_pre] and [@fake_hallucinated]." },
      { id: "results", heading: "Results", text: "Gungorduk reported lower PPH [@" + stGung.id + "] with pooled {{run:r1.effect}}." },
      { id: "discussion", heading: "Discussion", text: "Findings align with TRAAP [@rec_sent]." },
    ],
  });

  const draftRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
    task: "manuscript_draft", input: { title: "TXA for PPH", studyType: "systematic_review" },
  });
  assert.equal(draftRes.http, 200, JSON.stringify(draftRes));
  assert.equal(draftRes.draft.references.length, 13, "all 13 included TXA records in references");
  const gungRef = draftRes.draft.references.find((r) => r.studyId === stGung.id);
  assert.ok(gungRef, "Gungorduk cited by stored studyId");
  assert.equal(gungRef.key, stGung.id);
  assert.ok(gungRef.citation.includes("Gungorduk K"), gungRef.citation);
  assert.ok(gungRef.citation.includes("2013;30(5):407-13."), gungRef.citation);
  const sentRef = draftRes.draft.references.find((r) => r.pmid === "30134136");
  assert.ok(sentRef.citation.includes("Vardon D, et al."), "et al. after 6 authors: " + sentRef.citation);

  const methods = draftRes.draft.sections.find((s) => s.id === "methods");
  assert.ok(!methods.text.includes("fake_hallucinated"), "strips hallucinated citation key");
  assert.ok(methods.text.includes("[@" + stGung.id + ", @rec_sent, @rec_pre]"), "preserves stored study/record keys");

  const promptSent = llm.calls[0].parts[0].text;
  assert.ok(promptSent.includes("[@" + stGung.id + "]"), "prompt lists stored study id key");
  assert.ok(promptSent.includes("[@rec_kash]"), "prompt lists non-study included record key");

  /* Persist sections & references via PUT /manuscript/references and verify gates pass. */
  for (const sec of draftRes.draft.sections) {
    const pSec = await call(env, "PUT", "v1/projects/" + pid + "/manuscript/sections/" + sec.id, "tok-alice", {
      version: 1, heading: sec.heading, text: sec.text,
    });
    assert.equal(pSec.http, 200, JSON.stringify(pSec));
  }
  const pRefs = await call(env, "PUT", "v1/projects/" + pid + "/manuscript/references", "tok-alice", {
    version: 1, references: draftRes.draft.references,
  });
  assert.equal(pRefs.http, 200, JSON.stringify(pRefs));
  assert.equal(pRefs.references.length, 13);

  const gotMan = await call(env, "GET", "v1/projects/" + pid + "/manuscript", "tok-alice");
  assert.equal(gotMan.manuscript.references.length, 13);
  const gates = await call(env, "GET", "v1/projects/" + pid + "/manuscript/gates", "tok-alice");
  assert.equal(gates.http, 200);
  assert.equal(gates.gatesPassed, true, JSON.stringify(gates.gateFailures));
});

test("POST /citations/suggest returns verified PubMed Vancouver citations and paper-card verifies Chicco & Jurman DOI", { skip: SKIP }, async () => {
  const env = freshEnv();
  const proj = (await call(env, "POST", "v1/projects", "tok-alice", {
    title: "Heart failure cohort", studyType: "cohort", researchQuestion: "Risk factors for mortality in chronic heart failure"
  })).project;
  const pid = proj.id;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("esearch.fcgi")) {
      return new Response(JSON.stringify({ esearchresult: { idlist: ["32013925"] } }), { status: 200 });
    }
    if (u.includes("esummary.fcgi")) {
      return new Response(JSON.stringify({
        result: {
          uids: ["32013925"],
          "32013925": {
            uid: "32013925",
            title: "Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone.",
            authors: [{ name: "Chicco D" }, { name: "Jurman G" }],
            source: "BMC Med Inform Decis Mak",
            pubdate: "2020 Feb 3",
            volume: "20",
            issue: "1",
            pages: "16",
            articleids: [{ idtype: "doi", value: "10.1186/s12911-020-1023-5" }, { idtype: "pubmed", value: "32013925" }],
          },
        },
      }), { status: 200 });
    }
    if (u.includes("idconv") || u.includes("efetch.fcgi")) {
      return new Response(JSON.stringify({ status: "ok", records: [] }), { status: 200 });
    }
    if (u.includes("api.crossref.org/works")) {
      const work = {
        DOI: "10.1186/s12911-020-1023-5",
        title: ["Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone"],
        author: [{ family: "Chicco", given: "Davide" }, { family: "Jurman", given: "Giuseppe" }],
        "container-title": ["BMC Med Inform Decis Mak"],
        published: { "date-parts": [[2020]] },
        volume: "20",
        issue: "1",
        page: "16",
      };
      return new Response(JSON.stringify(u.includes("filter=") ? { message: { items: [work] } } : { message: work }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const sug = await call(env, "POST", "v1/projects/" + pid + "/citations/suggest", "tok-alice", {
      claim: "Heart failure carries high short-term mortality worldwide.",
      sectionId: "introduction",
      limit: 5,
    });
    assert.equal(sug.http, 200, JSON.stringify(sug));
    assert.equal(sug.references.length, 1);
    assert.equal(sug.references[0].pmid, "32013925");
    assert.ok(sug.references[0].citation.includes("Chicco D, Jurman G."));
    assert.ok(sug.references[0].citation.includes("2020;20(1):16."));

    const cardRes = await call(env, "POST", "v1/projects/" + pid + "/paper-card", "tok-alice", {
      link: "10.1186/s12911-020-1023-5",
    });
    assert.equal(cardRes.http, 200, JSON.stringify(cardRes));
    assert.equal(cardRes.card.volume, "20");
    assert.equal(cardRes.card.pages, "16");
    assert.ok(cardRes.card.citation.includes("Chicco D, Jurman G."), cardRes.card.citation);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Client resolveCitations, DOCX References, uncited claim detection, and applyCitationToManuscript", async () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder, Uint8Array };
  ctx.window = ctx; ctx.globalThis = ctx;
  const puts = [];
  const storage = new Map();
  ctx.SMD = {
    store: {
      getState: () => ({ runs: {} }),
      getActiveProject: () => ({ id: "p1", serverId: "p1", title: "Cohort", studyType: "cohort" }),
      getProject: () => ({ id: "p1", serverId: "p1", title: "Cohort", studyType: "cohort" }),
    },
    api: {
      request: (method, path, body) => {
        puts.push({ method, path, body });
        return Promise.resolve({ version: 1, tokens: {}, references: body && body.references });
      },
    },
    p2: {},
    ai: { state: () => ({}) },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(readFileSync(new URL("../research-screen-manuscript.js", import.meta.url), "utf8"), ctx);
  const m = ctx.SMD.screens.manuscript;
  m._getState().projectId = "p1";
  m._getState().manuscript = {
    version: 1,
    title: "Heart Failure Cohort",
    authors: ["Author A"],
    sections: [
      { id: "introduction", heading: "Introduction", text: "Heart failure causes high mortality worldwide. Prior studies reported elevated risk with renal dysfunction [@ref_b]. This study aimed to evaluate predictors." },
      { id: "methods", heading: "Methods", text: "Data came from a public cohort [@dataset_source]." },
      { id: "results", heading: "Results", text: "Observed 96 deaths." },
      { id: "discussion", heading: "Discussion", text: "Serum creatinine predicts mortality." },
    ],
    references: [
      { key: "dataset_source", citation: "Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20(1):16. doi:10.1186/s12911-020-1023-5.", doi: "10.1186/s12911-020-1023-5" },
      { key: "ref_b", citation: "Smith A. J Cardiol. 2019;10:1-5. PMID 12345.", pmid: "12345" },
    ],
  };

  assert.equal(m._resolveCitations("Cohort [@dataset_source] and [@ref_b]."), "Cohort [1] and [2].");

  const introClaims = m._findUncitedClaims(m._getState().manuscript.sections[0].text, "introduction");
  assert.equal(introClaims.length, 1);
  assert.equal(introClaims[0].sentence, "Heart failure causes high mortality worldwide.");

  const added = m._applyCitationToManuscript(m._getState().manuscript.sections[0], introClaims[0].sentence, {
    key: "pmid99999",
    citation: "Jones B. Heart. 2021;107:10-15. PMID 99999.",
    pmid: "99999",
    doi: "10.1136/heartjnl-2021-1",
  });
  assert.equal(added, true);
  assert.ok(m._getState().manuscript.sections[0].text.includes("Heart failure causes high mortality worldwide [@pmid99999]."));
  assert.equal(m._getState().manuscript.references.length, 3);
  if (m._getState().draftSyncPromise) await m._getState().draftSyncPromise;
  const refPutIdx = puts.findIndex((p) => p.method === "PUT" && p.path.endsWith("/manuscript/references"));
  const secPutIdx = puts.findIndex((p) => p.method === "PUT" && p.path.endsWith("/manuscript/sections/introduction"));
  assert.ok(refPutIdx >= 0 && secPutIdx >= 0 && refPutIdx < secPutIdx, "PUT /manuscript/references runs before section PUT");
  const refSec = m._getState().manuscript.sections.find((s) => s.id === "references");
  assert.ok(refSec && refSec.text.includes("PMID 99999.") && refSec.text.includes("doi:10.1136/heartjnl-2021-1."));

  const docxBytes = m._buildDocxBytes(m._getState().manuscript);
  const docxStr = Buffer.from(docxBytes).toString("utf8");
  assert.ok(docxStr.includes("Heart failure causes high mortality worldwide [3]."), "DOCX resolves in-text citation to [3]");
  assert.ok(docxStr.includes("1. Chicco D, Jurman G."), "DOCX contains numbered References section");
  assert.ok(docxStr.includes("3. Jones B. Heart. 2021;107:10-15. PMID 99999."));

  // Verify sectionSidebarItems for a Case Series project with pre-existing Results section includes CARE sections & primary hints
  const csSidebar = m._sectionSidebarItems(
    { sections: [{ id: "results", heading: "Results", text: "n = 5" }] },
    { studyType: "Case series" }
  );
  assert.ok(csSidebar.some((s) => s.id === "casePresentation"), "Case Series sidebar keeps Case Presentation");
  const csRes = csSidebar.find((s) => s.id === "results");
  assert.ok(csRes && /Participant characteristics/.test(csRes.hint), "Case Series Results uses primary hint, not SR hint");
});

test("SMD_redactPHI preserves valid DOIs and PMIDs while still redacting phone numbers", () => {
  const src = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
  const start = src.indexOf("function redactPHI(");
  const end = src.indexOf("window.SMD_redactPHI = redactPHI;");
  assert.ok(start > 0 && end > start, "redactPHI boundaries found");
  const slice = src.slice(start, end) + "window.SMD_redactPHI = redactPHI;";
  const ctx = { window: {}, console };
  createContext(ctx);
  runInContext(slice, ctx);
  const input = JSON.stringify({
    datasetSource: { doi: "10.1186/s12911-020-1023-5", pmid: "PMID 32013925" },
    note: "Call 9876543210 regarding doi:10.1016/j.ejogrb.2010.05.008.",
  });
  const out = ctx.window.SMD_redactPHI(input);
  assert.ok(out.includes("10.1186/s12911-020-1023-5"), "Chicco & Jurman DOI preserved: " + out);
  assert.ok(out.includes("PMID 32013925"), "PMID preserved: " + out);
  assert.ok(out.includes("10.1016/j.ejogrb.2010.05.008"), "trailing period excluded cleanly: " + out);
  assert.ok(!out.includes("9876543210"), "phone number still redacted: " + out);
});

test("applyManuscriptDraft resolves [@key] tokens to numbered citations and orders References by first appearance", async () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.SMD = {
    store: {
      getState: () => ({ runs: {} }),
      getActiveProject: () => ({ id: "p_draft_cites", serverId: "p_draft_cites", title: "CAP NLR", studyType: "Retrospective Cohort Study" }),
      getProject: () => ({ id: "p_draft_cites", serverId: "p_draft_cites", title: "CAP NLR", studyType: "Retrospective Cohort Study" }),
    },
    api: { request: () => Promise.resolve({ version: 1, tokens: {} }) },
    p2: {},
    ai: { state: () => ({}) },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(readFileSync(new URL("../research-screen-manuscript.js", import.meta.url), "utf8"), ctx);
  const m = ctx.SMD.screens.manuscript;
  m._getState().projectId = "p_draft_cites";
  m._getState().manuscript = { id: "m1", projectId: "p_draft_cites", version: 1, title: "CAP NLR", sections: [], references: [] };
  m._applyManuscriptDraft(null, {
    title: "CAP NLR",
    sections: [
      { id: "introduction", heading: "Introduction", text: "NLR predicts CAP mortality [@pmid31115235]." },
      { id: "discussion", heading: "Discussion", text: "Consistent with prior work [@pmid34911288] [@pmid31115235]." },
    ],
    references: [
      { key: "pmid34911288", pmid: "34911288", citation: "Alzoubi O, Khanfar A. Monaldi Arch Chest Dis. 2021. PMID 34911288." },
      { key: "pmid31115235", pmid: "31115235", citation: "Ge YL, Zhang HF. Clin Lab. 2019. PMID 31115235." },
    ],
  }, { model: "gemini-2.5-flash" });
  const intro = m._getState().manuscript.sections.find((s) => s.id === "introduction");
  const disc = m._getState().manuscript.sections.find((s) => s.id === "discussion");
  const refs = m._getState().manuscript.sections.find((s) => s.id === "references");
  assert.ok(intro && intro.text.includes("[1]") && !intro.text.includes("[@pmid"), "Introduction converts [@pmid31115235] to [1]");
  assert.ok(disc && disc.text.includes("[2]") && disc.text.includes("[1]") && !disc.text.includes("[@pmid"), "Discussion resolves keys in first-appearance order");
  assert.ok(refs && /^1\.\s+Ge YL/.test(refs.text), "References ordered by first appearance");
  if (m._getState().draftSyncPromise) await m._getState().draftSyncPromise;
});
