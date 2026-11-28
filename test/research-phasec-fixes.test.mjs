import "./helpers/json-import-attr.mjs";
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const require = createRequire(import.meta.url);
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
        opts.meta.usage = { promptTokenCount: 80, candidatesTokenCount: 40, thoughtsTokenCount: 0 };
        opts.meta.model = opts.model;
      }
      return llm.impl(env, parts, maxTokens, opts);
    },
  },
});

const { onRequest } = await import("../functions/api/research/[[path]].js");
const { parseArticle } = await import("../functions/api/research/_connectors/pubmed_efetch.js");
const { parseEndNoteXML } = await import("../functions/api/research/_connectors/import.js");
const CHECK = require("../research-checklist.js");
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

test("XML/HTML tag stripping preserves p < 0.001 and > 500 mL comparisons", () => {
  const xml = `
    <PubmedArticle>
      <MedlineCitation><PMID>23023559</PMID>
        <Article>
          <Abstract>
            <AbstractText Label="RESULTS">Mean blood loss was lower (261.5 vs 349.98 mL; p < 0.001). Incidence of blood loss > 500 mL was 1.8% vs 6.8%.</AbstractText>
          </Abstract>
        </Article>
      </MedlineCitation>
    </PubmedArticle>`;
  const art = parseArticle(xml);
  assert.ok(art.abstract.includes("p < 0.001"), "pubmed_efetch preserves < 0.001: " + art.abstract);
  assert.ok(art.abstract.includes("blood loss > 500 mL"), "pubmed_efetch preserves > 500 mL: " + art.abstract);

  const endnote = `<?xml version="1.0"?><xml><records><record>
    <titles><title>TXA trial</title></titles>
    <abstract>Lower loss (p < 0.001). Blood loss > 500 mL occurred in 4 vs 15.</abstract>
  </record></records></xml>`;
  const parsed = parseEndNoteXML(endnote);
  assert.equal(parsed.length, 1);
  assert.ok(parsed[0].extra.abstract.includes("p < 0.001"), "EndNote XML preserves < 0.001: " + parsed[0].extra.abstract);
  assert.ok(parsed[0].extra.abstract.includes("Blood loss > 500 mL"), "EndNote XML preserves > 500 mL: " + parsed[0].extra.abstract);
});

test("PRISMA item 15 auto-fills when GRADE certainty is stored without explicit method", () => {
  const prisma15 = {
    id: "prisma2020",
    name: "PRISMA 2020",
    sections: [{
      title: "Methods",
      items: [{ num: "15", topic: "Certainty assessment", text: "Describe certainty method.", projectField: "grade" }],
    }],
  };
  const filled = CHECK.fill(prisma15, { grade: [{ outcome: "PPH", certainty: "Moderate" }] });
  assert.equal(filled.items[0].status, "auto");
  assert.match(filled.items[0].filled, /GRADE certainty assessment \(Moderate\)/);
});

test("manuscript_draft normalizes test=estimate tokens and builds grounded References from included records", { skip: SKIP }, async () => {
  const env = freshEnv();
  env.MAIK_KV._m.set("maik:credit:em:alice@example.com", JSON.stringify({ balance: 100, day: "", chargedToday: 0 }));
  const proj = (await call(env, "POST", "v1/projects", "tok-alice", {
    title: "TXA for PPH", studyType: "systematic_review", researchQuestion: "Does TXA prevent PPH?"
  })).project;
  const pid = proj.id;
  const now = Date.now();

  const st = (await call(env, "POST", "v1/projects/" + pid + "/studies", "tok-alice", {
    measure: "RR", label: "PMID 23023559", quote: "PPH 4/222 vs 15/220.",
    inputs: { events1: 4, n1: 222, events2: 15, n2: 220 },
    locator: { kind: "manual", citation: "PMID 23023559. DOI 10.1055/s-0032-1326986" },
  })).study;

  env.RESEARCH_DB._db.prepare(
    "INSERT INTO research_records (id,project_id,source,external_id,title,authors_json,year,doi,metadata_json,created_ts) VALUES ('rec1',?,'pubmed','23023559','Tranexamic acid in vaginal delivery',?,2013,'10.1055/s-0032-1326986',?,?)"
  ).run(pid, JSON.stringify(["Gungorduk K", "Asicioglu O", "Yildirim G", "Ark C"]), JSON.stringify({ journal: "Am J Perinatol" }), now);
  env.RESEARCH_DB._db.prepare(
    "INSERT INTO research_reports (id,project_id,record_id,study_id,status,created_ts,updated_ts) VALUES ('rep1',?,'rec1',?,'included',?,?)"
  ).run(pid, st.id, now, now);
  env.RESEARCH_DB._db.prepare(
    "INSERT INTO research_runs (id,project_id,measure,model,result_json,created_by,created_ts) VALUES ('r1',?,'RR','random_reml',?,'u-alice',?)"
  ).run(pid, JSON.stringify({ model: "random_reml", test: "knha", weights: [1, 2], pooled: { effect: -0.18, ciLower: -0.44, ciUpper: 0.07 }, heterogeneity: { i2: 0 } }), now);

  llm.impl = async () => JSON.stringify({
    title: "TXA for PPH: a systematic review",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Pooled RR {{run:r1.effect}} ({{run:r1.ciLower}} to {{run:r1.ciUpper}}; {{run:r1.test}}={{run:r1.estimate}})." },
      { id: "introduction", heading: "Introduction", text: "PPH is common." },
      { id: "methods", heading: "Methods", text: "PRISMA review." },
      { id: "results", heading: "Results", text: "Pooled {{run:r1.effect}} ({{run:r1.test}}={{run:r1.estimate}})." },
      { id: "discussion", heading: "Discussion", text: "Interpret cautiously." },
    ],
  });

  const draftRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
    task: "manuscript_draft", input: { title: "TXA for PPH", studyType: "systematic_review" },
  });
  assert.equal(draftRes.http, 200, JSON.stringify(draftRes));
  const abs = draftRes.draft.sections.find((s) => s.id === "abstract");
  const refsSec = draftRes.draft.sections.find((s) => s.id === "references");
  assert.ok(!abs.text.includes("{{run:r1.test}}={{run:r1.estimate}}"), "paired test=estimate removed: " + abs.text);
  assert.ok(abs.text.includes("{{run:r1.test}} adjusted)"), "keeps descriptive test token: " + abs.text);
  assert.ok(refsSec && refsSec.text.includes("Gungorduk K"), "References section includes real authors: " + (refsSec && refsSec.text));
  assert.ok(refsSec.text.includes("10.1055/s-0032-1326986"), "References section includes DOI");
  assert.equal(draftRes.draft.references.length, 1);

  /* Also verify publicTokens resolves model and test strings on GET /manuscript. */
  await call(env, "PUT", "v1/projects/" + pid + "/manuscript/sections/abstract", "tok-alice", {
    version: 1, heading: "Abstract", text: "Used {{run:r1.model}} with {{run:r1.test}} ({{run:r1.k}} studies)."
  });
  const gotMan = await call(env, "GET", "v1/projects/" + pid + "/manuscript", "tok-alice");
  assert.equal(gotMan.manuscript.tokens["r1.model"].formatted, "random-effects (REML)");
  assert.equal(gotMan.manuscript.tokens["r1.test"].formatted, "Knapp-Hartung");
  assert.equal(gotMan.manuscript.tokens["r1.k"].formatted, "2");
});

test("research-screen-manuscript normalizes paired tokens and saves references from draft", async () => {
  const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval };
  ctx.window = ctx; ctx.globalThis = ctx;
  const puts = [];
  ctx.SMD = {
    store: {
      getState: () => ({ runs: {} }),
      getActiveProject: () => ({ id: "p1", serverId: "p1", title: "TXA review", studyType: "systematic_review" }),
      getProject: () => ({ id: "p1", serverId: "p1", title: "TXA review", studyType: "systematic_review" }),
    },
    api: {
      request: (method, path, body) => {
        puts.push({ method, path, body });
        return Promise.resolve({ version: 1, tokens: {} });
      },
    },
    p2: {},
    ai: { state: () => ({}) },
  };
  ctx.SMD_RESEARCH = ctx.SMD;
  ctx.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  ctx.document = { querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  createContext(ctx);
  runInContext(readFileSync(new URL("../research-screen-manuscript.js", import.meta.url), "utf8"), ctx);
  const m = ctx.SMD.screens.manuscript;
  m._getState().projectId = "p1";
  m._getState().serverRuns = {
    p1: [{ id: "r1", measure: "RR", result: { test: "knha", pooled: { effect: Math.log(0.83) } } }],
  };
  const rendered = m._plainText("RR 0.83 (0.64 to 1.07; {{run:r1.test}}={{run:r1.estimate}})");
  assert.equal(rendered, "RR 0.83 (0.64 to 1.07; Knapp-Hartung adjusted)");
  const standalone = m._plainText("Pooled result: {{run:r2.test}}={{run:r2.estimate}} (95% CI 0.64 to 1.07)", {
    tokens: {
      "r2.test": { value: "knha", formatted: "Knapp-Hartung" },
      "r2.estimate": { value: 0.83, formatted: "0.83" },
    },
  });
  assert.equal(standalone, "Pooled result: Knapp-Hartung adjusted 0.83 (95% CI 0.64 to 1.07)");

  const changed = m._applyManuscriptDraft(null, {
    title: "TXA review",
    sections: [{ id: "abstract", heading: "Abstract", text: "RR {{run:r1.effect}}." }],
    references: [{ key: "pmid23023559", citation: "Gungorduk K et al. Am J Perinatol. 2013. PMID 23023559." }],
  }, { model: "gemini-2.5-flash" });
  assert.deepEqual(Array.from(changed), ["manuscript"]);
  assert.equal(m._getState().manuscript.references.length, 1);
  const refSec = m._getState().manuscript.sections.find((s) => s.id === "references");
  assert.ok(refSec && refSec.text.includes("Gungorduk K"), "appends References section from draft.references");
  if (m._getState().draftSyncPromise) await m._getState().draftSyncPromise;
  assert.ok(puts.some((p) => p.method === "PUT" && /\/manuscript\/sections\/references$/.test(p.path)), "syncs References section to server");
});

test("research-screen-checklist resolves run tokens in snapshot and CSV export", async () => {
  const container = {
    _html: "",
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    querySelector(sel) {
      if (sel === "#rmdChecklistCsv") return { textContent: "" };
      return null;
    },
    querySelectorAll() { return []; },
  };
  globalThis.window = globalThis;
  globalThis.innerWidth = 1024;
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { contains: () => true },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {} }),
  };
  globalThis.SMD_RESEARCH_DOC = null;
  globalThis.SMD_RESEARCH_CHECKLIST = CHECK;
  globalThis.SMD_RESEARCH = {
    screens: {},
    esc: (s) => String(s == null ? "" : s),
    store: { getActiveProject: () => ({ id: "p1", serverId: "p1", title: "TXA", studyType: "Systematic Review" }) },
    p2: { fileSlug: () => "txa", downloadText: () => Promise.resolve(), flashNotice: () => {} },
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
                sections: [{ heading: "Abstract", text: "Methods and results: {{run:r1.k}} studies, RR {{run:r1.effect}}, {{run:r1.test}}={{run:r1.estimate}}." }],
              },
            },
          };
        }
        if (path === "/v1/projects/p1/checklist-manual/prisma2020") return { entries: {} };
        if (path === "/v1/projects/p1/manuscript") {
          return { manuscript: { tokens: { "r1.effect": { value: 0.83, formatted: "0.83" } } } };
        }
        if (path === "/v1/projects/p1/runs?limit=50") {
          return { runs: [{ id: "r1", measure: "RR", result: { test: "knha", weights: [1, 2, 3, 4], pooled: { effect: Math.log(0.83) } } }] };
        }
        throw new Error("Unexpected " + method + " " + path);
      },
    },
  };
  const src = readFileSync(new URL("../research-screen-checklist.js", import.meta.url), "utf8");
  new Function("window", "global", src)(globalThis, globalThis);
  globalThis.SMD_RESEARCH.screens.checklist.render(container);
  for (let i = 0; i < 40 && !/4 studies, RR 0\.83, Knapp-Hartung/.test(container.innerHTML); i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.match(container.innerHTML, /4 studies, RR 0\.83, Knapp-Hartung/);
  assert.doesNotMatch(container.innerHTML, /\{\{run:/);
});

test("research-screen-grade hydrates from GET /grade-assessments and syncs edits via PUT", async () => {
  const calls = [];
  const handlers = {};
  const makeEl = (id) => ({
    id, value: "",
    setAttribute() {}, removeAttribute() {},
    querySelector() { return null; },
    getAttribute(k) { return k === "data-rmd-grade-view" ? "sof" : null; },
  });
  const viewBtn = makeEl("sofBtn");
  const container = {
    _html: "",
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    querySelector: (sel) => handlers[sel] || null,
    querySelectorAll: (sel) => (sel === "[data-rmd-grade-view]" ? [viewBtn] : []),
  };
  globalThis.window = globalThis;
  globalThis.innerWidth = 1024;
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { contains: () => true },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {} }),
  };
  globalThis.SMD_RESEARCH_GRADE = {
    assessOutcome: () => ({ symbols: "⊕⊕⊕⊕", certainty: "High", startedAt: "High", downgrades: [], upgrades: [] }),
    suggestImprecision: () => null,
    suggestInconsistency: () => null,
    summaryOfFindings: () => ({ rows: [], columns: [] }),
    summaryOfFindingsText: () => "",
  };
  globalThis.SMD_RESEARCH = {
    screens: {},
    store: {
      getActiveProject: () => ({ id: "pg1", serverId: "pg1_srv", title: "TXA", studyType: "Systematic Review" }),
      getState: () => ({
        runs: {
          pg1: [{ id: "run_1", serverId: "run_srv_1", measure: "RR", result: { pooled: { effect: -0.18, ciLower: -0.44, ciUpper: 0.07 } } }],
        },
      }),
    },
    ai: { state: () => ({}), barHtml: () => "", noteHtml: () => "", bind: () => {}, clearNote: () => {} },
    api: {
      request: async (method, path, body) => {
        calls.push({ method, path, body });
        if (method === "GET" && /\/grade-assessments$/.test(path)) {
          return {
            assessments: [{
              runId: "run_srv_1",
              outcome: "Postpartum haemorrhage",
              design: "rct",
              input: {
                riskOfBias: { level: "no", reason: "", by: "u1" },
                inconsistency: { level: "no", reason: "", by: "u1" },
                indirectness: { level: "no", reason: "", by: "u1" },
                imprecision: { level: "serious", reason: "CI crosses 1.0", by: "u1" },
                publicationBias: { level: "no", reason: "", by: "u1" },
              },
            }],
          };
        }
        if (method === "PUT" && /\/grade-assessments$/.test(path)) {
          return { assessment: { id: "g1", version: 1 } };
        }
        throw new Error("Unexpected " + method + " " + path);
      },
    },
  };
  const src = readFileSync(new URL("../research-screen-grade.js", import.meta.url), "utf8");
  new Function("window", "global", src)(globalThis, globalThis);
  globalThis.SMD_RESEARCH.screens.grade.render(container);
  for (let i = 0; i < 40 && !/Postpartum haemorrhage/.test(container.innerHTML); i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.match(container.innerHTML, /Postpartum haemorrhage/, "hydrated server GRADE outcome name");
  assert.match(container.innerHTML, /CI crosses 1\.0/, "hydrated server GRADE downgrade reason");
  viewBtn.onclick();
  for (let i = 0; i < 40 && !calls.some((c) => c.method === "PUT"); i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
  const put = calls.find((c) => c.method === "PUT");
  assert.ok(put, "PUT /grade-assessments fired on SoF switch");
  assert.equal(put.body.runId, "run_srv_1");
  assert.equal(put.body.imprecision.level, "serious");
});
