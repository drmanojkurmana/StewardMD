import "./helpers/json-import-attr.mjs";
/* ResearchMD Humanizer: locked-token round-trip, rejection on changed numbers/citations/
 * tokens/drugs, academic register enforcement, pricing quote, and MIT attribution.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/research-humanizer.test.mjs
 */
import { test, mock, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const HUMANIZER = require("../research-humanizer.js");

let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP = DatabaseSync ? false : "node:sqlite unavailable";

const CLAIMS = {
  "tok-alice": { sub: "u-alice", email: "alice@example.com", email_verified: true },
  "tok-viewer": { sub: "u-viewer", email: "viewer@example.com", email_verified: true },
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
        opts.meta.usage = { promptTokenCount: 180, candidatesTokenCount: 110, thoughtsTokenCount: 0 };
        opts.meta.model = opts.model;
      }
      return llm.impl(env, parts, maxTokens, opts);
    },
  },
});

const { onRequest } = await import("../functions/api/research/[[path]].js");
const { quoteTaskPricing, researchPricingView } = await import("../functions/api/research/_credits.js");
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
    RESEARCH_QUEUE: { _messages: [], async send(m) { this._messages.push(m); } },
    RESEARCH_CONTACT_EMAIL: "support@example.com",
    RESEARCH_CALLBACK_SECRET: "test-secret",
    MAIK_KV: kvShim(),
    GEMINI_API_KEY: "test-key",
  };
}

function fundWallet(env, email, inr) {
  env.MAIK_KV._m.set("maik:credit:em:" + email, JSON.stringify({ balance: inr, day: "", chargedToday: 0 }));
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
  return { status: res.status, json: data };
}

describe("ResearchMD Humanizer", () => {
  test("client module and modified UI files stay ES5-safe with no em or en dashes", () => {
    const stripForEs5 = (code) => code
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''");
    for (const f of ["research-humanizer.js", "research-screen-manuscript.js", "research-screen-sources.js"]) {
      const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
      assert.equal(/[\u2014\u2013]/.test(src), false, f + " must contain no em or en dashes");
      const stripped = stripForEs5(src);
      assert.equal(/^\s*(?:let|const|class)\s+[A-Za-z_$]/m.test(stripped), false, f + " must be ES5");
      assert.equal(/=>/.test(stripped), false, f + " must not use arrow functions");
      assert.equal(stripped.indexOf("`") >= 0, false, f + " must not use template literals");
      assert.doesNotThrow(() => new vm.Script(src, { filename: f }));
    }
    const copyHtml = readFileSync(new URL("../copyright.html", import.meta.url), "utf8");
    assert.ok(copyHtml.indexOf("blader/humanizer") >= 0 && copyHtml.indexOf("MIT License") >= 0, "copyright.html credits blader/humanizer MIT");
  });

  test("locked-token round-trip preserves numbers, units, doses, p values, CIs, drugs, citations, Table/Figure refs, and run tokens", () => {
    const original = [
      "In this pivotal study, we delve into metformin 500 mg twice daily and aspirin 75 mg across 1,240 patients with COVID-19 (32.5% mortality, RR {{run:run_1.estimate}}, 95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}, p < 0.001, I2 {{run:run_1.i2}}) [@who2023; @colditz1994].",
      "It is important to note that Table 1 and Figure 2A demonstrate 30-day survival with 95% CI 0.34 to 0.70 and p = 0.042 (Smith et al., 2022) [1, 2]."
    ].join("\n\n");

    const locked = HUMANIZER.lockParagraphs(original, { extraDrugs: ["metformin", "aspirin"] });
    assert.equal(locked.paragraphs.length, 2);
    for (const lp of locked.paragraphs) {
      assert.equal(/\d/.test(lp.masked), false, "masked paragraph contains zero digits: " + lp.masked);
      assert.equal(/\{\{run:/.test(lp.masked), false, "masked paragraph hides run tokens");
      assert.equal(/\[@/.test(lp.masked), false, "masked paragraph hides citation keys");
      assert.equal(/Table 1|Figure 2A/.test(lp.masked), false, "masked paragraph hides table/figure refs");
      assert.equal(/metformin|aspirin/i.test(lp.masked), false, "masked paragraph hides drug names");
    }

    const p0Rewritten = locked.paragraphs[0].masked
      .replace("In this pivotal study, we delve into ", "We evaluated ")
      .replace("across ", "in ");
    const p1Rewritten = locked.paragraphs[1].masked
      .replace("It is important to note that ", "");

    const restored = HUMANIZER.restoreAndVerify(locked, {
      paragraphs: [
        { index: 0, after: p0Rewritten, tellsRemoved: ["stock_ai_word", "inflated_significance"] },
        { index: 1, after: p1Rewritten, tellsRemoved: ["staged_runup"] }
      ]
    }, { extraDrugs: ["metformin", "aspirin"] });

    assert.equal(restored.ok, true, restored.error || "restoration succeeded");
    assert.ok(restored.text.indexOf("metformin 500 mg twice daily") >= 0);
    assert.ok(restored.text.indexOf("aspirin 75 mg") >= 0);
    assert.ok(restored.text.indexOf("1,240") >= 0);
    assert.ok(restored.text.indexOf("32.5%") >= 0);
    assert.ok(restored.text.indexOf("{{run:run_1.estimate}}") >= 0);
    assert.ok(restored.text.indexOf("95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}") >= 0);
    assert.ok(restored.text.indexOf("p < 0.001") >= 0);
    assert.ok(restored.text.indexOf("I2 {{run:run_1.i2}}") >= 0);
    assert.ok(restored.text.indexOf("[@who2023; @colditz1994]") >= 0);
    assert.ok(restored.text.indexOf("Table 1") >= 0);
    assert.ok(restored.text.indexOf("Figure 2A") >= 0);
    assert.ok(restored.text.indexOf("95% CI 0.34 to 0.70") >= 0);
    assert.ok(restored.text.indexOf("p = 0.042") >= 0);
    assert.ok(restored.text.indexOf("(Smith et al., 2022)") >= 0);
    assert.ok(restored.text.indexOf("[1, 2]") >= 0);
    assert.equal(/pivotal|delve|important to note/i.test(restored.text), false, "AI tells removed");
  });

  test("rejects output when the model changes a number, drops a token, adds a citation, swaps a drug, or breaks register", () => {
    const src = "In this pivotal trial, metformin 500 mg reduced mortality in 120 patients (95% CI 0.34 to 0.70, p = 0.01, RR {{run:run_1.estimate}}) [@who2023]. Table 1 summarizes baseline characteristics.";
    const locked = HUMANIZER.lockParagraphs(src, { extraDrugs: ["metformin"] });
    const goodMasked = locked.paragraphs[0].masked.replace("In this pivotal trial, ", "In this trial, ");

    const addedNumber = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: goodMasked + " Including 45 controls." }] });
    assert.equal(addedNumber.ok, false, "rejects newly added number");

    const alteredDigit = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: goodMasked.replace(locked.paragraphs[0].order[0], "99") }] });
    assert.equal(alteredDigit.ok, false, "rejects digit replacing locked placeholder");

    const droppedPlaceholder = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: goodMasked.replace(locked.paragraphs[0].order[1], "") }] });
    assert.equal(droppedPlaceholder.ok, false, "rejects dropped locked placeholder/token");

    const inventedCite = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: goodMasked + " [@invented2025]." }] });
    assert.equal(inventedCite.ok, false, "rejects invented citation");

    const inventedDrug = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: goodMasked + " Combined with atorvastatin." }] });
    assert.equal(inventedDrug.ok, false, "rejects invented drug");

    const chatRegister = HUMANIZER.restoreAndVerify(locked, { paragraphs: [{ index: 0, after: "Honestly, let's look at " + goodMasked }] });
    assert.equal(chatRegister.ok, false, "rejects conversational first-person chat register");
  });

  test("server /ai-draft task=humanize locks input before LLM, rejects altered number with 422, and returns valid paragraphs", { skip: SKIP }, async () => {
    const env = freshEnv();
    fundWallet(env, "alice@example.com", 200);
    const pr = await call(env, "POST", "v1/projects", "tok-alice", {
      title: "Metformin in sepsis",
      studyType: "rct",
      researchQuestion: "Does metformin reduce mortality in sepsis?",
    });
    assert.equal(pr.status, 201);
    const pid = pr.json.project.id;

    const sourceText = "It is important to note that metformin 500 mg showed pivotal benefit across 120 patients (95% CI 0.34 to 0.70, RR {{run:run_1.estimate}}) [@who2023].";

    /* 1. Happy path: LLM sees placeholders, not raw numbers/drugs/tokens/citations */
    llm.calls.length = 0;
    llm.impl = async (_env, parts) => {
      const promptText = String(parts[0] && parts[0].text ? parts[0].text : "");
      assert.equal(promptText.indexOf("120") >= 0, false, "raw number 120 masked before LLM");
      assert.equal(promptText.indexOf("0.34") >= 0, false, "raw CI bound masked before LLM");
      assert.equal(promptText.toLowerCase().indexOf("metformin") >= 0, false, "drug name masked before LLM");
      assert.equal(promptText.indexOf("{{run:") >= 0, false, "run token masked before LLM");
      assert.equal(promptText.indexOf("[@who2023]") >= 0, false, "citation masked before LLM");
      const m = promptText.match(/\[\{"index":0,"text":(".*?")\}\]/);
      const maskedIn = m ? JSON.parse(m[1]) : "";
      const rewritten = maskedIn
        .replace("It is important to note that ", "")
        .replace("pivotal ", "");
      return JSON.stringify({
        paragraphs: [{ index: 0, after: rewritten, tellsRemoved: ["staged_runup", "stock_ai_word"] }]
      });
    };

    const okRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "humanize",
      input: { sectionId: "discussion", sectionHeading: "Discussion", journalId: "bmj_open", text: sourceText }
    });
    assert.equal(okRes.status, 200, JSON.stringify(okRes.json));
    assert.equal(okRes.json.draft.task, "humanize");
    assert.ok(okRes.json.draft.humanized.indexOf("metformin 500 mg") >= 0);
    assert.ok(okRes.json.draft.humanized.indexOf("95% CI 0.34 to 0.70") >= 0);
    assert.ok(okRes.json.draft.humanized.indexOf("{{run:run_1.estimate}}") >= 0);
    assert.ok(okRes.json.draft.humanized.indexOf("[@who2023]") >= 0);
    assert.equal(/important to note|pivotal/i.test(okRes.json.draft.humanized), false);

    /* 2. Rejection path: LLM invents a number -> 422 invalid_draft */
    llm.impl = async (_env, parts) => {
      const promptText = String(parts[0] && parts[0].text ? parts[0].text : "");
      const m = promptText.match(/\[\{"index":0,"text":(".*?")\}\]/);
      const maskedIn = m ? JSON.parse(m[1]) : "";
      return JSON.stringify({
        paragraphs: [{ index: 0, after: maskedIn + " Overall, 99 trials agreed.", tellsRemoved: [] }]
      });
    };
    const badRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "humanize",
      input: { sectionId: "discussion", text: sourceText }
    });
    assert.equal(badRes.status, 422, "changed/added number rejected with 422");
    assert.equal(badRes.json.error.code, "invalid_draft");

    /* 3. Viewer role rejected (403) and empty wallet rejected (402) */
    const addViewer = await call(env, "POST", "v1/projects/" + pid + "/members", "tok-alice", {
      uid: "u-viewer",
      role: "viewer"
    });
    assert.ok(addViewer.status === 200 || addViewer.status === 201);
    const viewerRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-viewer", {
      task: "humanize",
      input: { sectionId: "discussion", text: sourceText }
    });
    assert.equal(viewerRes.status, 403);

    fundWallet(env, "alice@example.com", 0);
    const emptyRes = await call(env, "POST", "v1/projects/" + pid + "/ai-draft", "tok-alice", {
      task: "humanize",
      input: { sectionId: "discussion", text: sourceText }
    });
    assert.equal(emptyRes.status, 402);
  });

  test("pricing catalogue quotes humanize and sources screen credits blader/humanizer MIT licence", () => {
    const view = researchPricingView({});
    assert.ok(view.tasks.humanize && view.tasks.humanize.maxMt >= view.tasks.humanize.minMt, "humanize in pricing view");
    const qSmall = quoteTaskPricing({}, "humanize", 1200);
    const qLarge = quoteTaskPricing({}, "humanize", 12000);
    assert.ok(qLarge.maxMt > qSmall.maxMt, "humanize quote scales with input size");

    const srcCode = readFileSync(new URL("../research-screen-sources.js", import.meta.url), "utf8");
    const ctx = { window: null, document: { head: { appendChild: () => {} } } };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(srcCode, ctx);
    const container = { innerHTML: "" };
    ctx.SMD_RESEARCH.screens.sources.render(container);
    assert.ok(container.innerHTML.indexOf("Humanizer (blader/humanizer)") >= 0, "sources screen lists blader/humanizer");
    assert.ok(container.innerHTML.indexOf("MIT License") >= 0, "sources screen lists MIT License");
    assert.ok(container.innerHTML.indexOf("https://github.com/blader/humanizer") >= 0, "sources screen links to blader/humanizer");
  });
});
