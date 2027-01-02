#!/usr/bin/env node
/* scripts/eval-maik-kb-sources.mjs - prove separate Knowledge Base sources search as well as
 * today's single guide1 book (StewardMD MaiK, offline). No model runs, nothing is uploaded.
 *
 *   node --max-old-space-size=8000 scripts/eval-maik-kb-sources.mjs [--kb-dir DIR] [--out FILE]
 *        [--chat N] [--exam N] [--word-only] [--seed N]
 *
 * Setups, both through the app's OWN code (no scoring is reimplemented here):
 *   A = today: one RAG.Book over maik-kb-guide1.jsonl (flag smd_maik_kb_sources off).
 *   B = new:   RAG.Book per source (standard/cancer/guidelines from kb-dir/out2), merged exactly
 *              the way kb/ai/maik-lite-kb-store.js loadSources() merges them (SRC.mergeHits,
 *              "source:localRow" refs, cite/loadRows/rowOk delegated). If kb/ai/maik-kb-sources.js
 *              exports unifyBookStats, it is applied first, as the store does.
 *   B-slim = B with the guidelines book's word pairs (bigrams) on <3 rows zeroed, the JS
 *              equivalent of the slimmed maik-kb-guidelines-s.mbx (no Rust toolchain here:
 *              setting a dropped pair's idf to 0 makes Book.search add exactly 0 for it).
 * The hybrid path is maik-local.js retrieveGrounding() itself, loaded the way
 * test/maik-book-vec.test.mjs loads it: meaning vectors join because the guideline book is
 * GUIDE, the dense pool is precomputed per question with kb/ai/maik-book-vec.js topRowsFor()
 * over the real int8 vector files (rows keep "i" = guide1 row number, so A and B compare by "i").
 * Query embeddings come from the local EmbeddingGemma server at http://127.0.0.1:8095
 * (POST /tokenize then /v1/embeddings, prefix "task: search result | query: ", as
 * ~/medgemma-train/compact/phone/build.mjs did). If it does not answer, word search only.
 *
 * Questions: the 539 exam prompts in ~/medgemma-train/compact/phone/prompts-cur.jsonl
 * (question text only; those prompts were used for evaluation, never training) plus N random
 * chat questions from ~/medgemma-train/chat/gtest.jsonl. Right-page labels: ruler.jsonl's gold
 * chunk -> chunks_dedup.jsonl position j -> guide1 row i = 55385 + j (the #3137-style harness
 * in ~/medgemma-train/compact/phone/build.mjs; sampled text match is asserted below).
 * Output JSON: per question the search top-5 "i" (keyword+meaning fused pool top-5 via
 * Book.searchP + BV.fuse, the pool retrieveGrounding reranks) and the final top-3 passages.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RAG = require("../kb/ai/maik-lite-rag.js");
const BV = require("../kb/ai/maik-book-vec.js");
const SRC = require("../kb/ai/maik-kb-sources.js");

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const KB_DIR = arg("--kb-dir", "/Users/mkk/.claude/jobs/93001407/tmp/kbbooks");
const OUT = arg("--out", path.join(os.tmpdir(), "eval-maik-kb-sources.json"));
const EXAM_N = Number(arg("--exam", 539));
const CHAT_N = Number(arg("--chat", 500));
const SEED = Number(arg("--seed", 42));
const HOME = os.homedir();
const PHONE = path.join(HOME, "medgemma-train/compact/phone");
const SCALE = 350.97271728515625;   // guide1 vec scale, kb/ai/maik-lite-kb-store.js BOOKS.guide1.native vec
const DIMS = 768;

function readJsonl(f) { const rows = []; for (const l of fs.readFileSync(f, "utf8").split("\n")) if (l.trim()) rows.push(JSON.parse(l)); return rows; }
function readVec(f, rows) { const b = fs.readFileSync(f); const v = new Int8Array(b.buffer, b.byteOffset, b.byteLength); if (v.length !== rows * DIMS) throw new Error(f + ": vec rows mismatch"); return v; }
function mulberry(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- questions ---------- */
function examQuestions() {
  const out = [];
  for (const l of fs.readFileSync(path.join(PHONE, "prompts-cur.jsonl"), "utf8").split("\n")) {
    if (!l.trim()) continue;
    const o = JSON.parse(l), m = /\n\n(.+?)\n\nOptions:/s.exec(o.p);
    out.push({ src: "exam", id: o.id, q: (m ? m[1] : o.p).trim() });
  }
  return out.slice(0, EXAM_N);
}
function chatQuestions(n) {
  const all = [];
  for (const name of ["gtest.jsonl", "judged.jsonl"]) {   // chat test sets (judged.jsonl carries 2,417 "q"s)
    const f = path.join(HOME, "medgemma-train/chat", name);
    if (!n || !fs.existsSync(f)) continue;
    for (const l of fs.readFileSync(f, "utf8").split("\n")) { if (!l.trim()) continue; try { const o = JSON.parse(l); const q = String(o.full || o.q || "").trim(); if (q.length > 8) all.push({ src: "chat", id: "chat:" + all.length, q }); } catch (e) {} }
  }
  const rnd = mulberry(SEED);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = all[i]; all[i] = all[j]; all[j] = t; }
  return all.slice(0, n);
}
/* gold guide1 row "i" per exam question text, or null */
function goldMap(guideRows) {
  try {
    const chunks = readJsonl(path.join(HOME, "medgemma-train/kaggle/enc/kit/lookup/chunks_dedup.jsonl"));
    const pos = {}; chunks.forEach((c, j) => { pos[c.id] = j; });
    for (let j = 0; j < chunks.length; j += 5000)   // same sampled check build.mjs ran
      if (guideRows[55385 + j].text.slice(0, 60) !== chunks[j].text.slice(0, 60)) throw new Error("gold offset mismatch at " + j);
    const map = {};
    for (const l of fs.readFileSync(path.join(HOME, "medgemma-train/ruler/ruler.jsonl"), "utf8").split("\n")) {
      if (!l.trim()) continue; const r = JSON.parse(l);
      if (r.question && pos[r.chunk] != null) map[r.question.trim()] = 55385 + pos[r.chunk];
    }
    return map;
  } catch (e) { console.error("right-page labels unavailable:", e.message); return {}; }
}

/* ---------- embedding server ---------- */
async function embedAll(questions) {
  const cacheF = OUT + ".qemb.json";
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheF, "utf8")); } catch (e) {}
  const post = async (p, b) => { const r = await fetch("http://127.0.0.1:8095" + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
  try { const h = await fetch("http://127.0.0.1:8095/health"); if (!h.ok) throw new Error("health " + h.status); }
  catch (e) { console.error("EmbeddingGemma server not answering (" + e.message + "): WORD SEARCH ONLY"); return null; }
  let done = 0;
  for (const q of questions) {
    const key = crypto.createHash("sha256").update(q.q).digest("hex").slice(0, 16);
    if (cache[key]) { q.qv = cache[key]; continue; }
    const t = (await post("/tokenize", { content: "task: search result | query: " + q.q, add_special: true })).tokens.slice(0, 512);
    const v = (await post("/v1/embeddings", { input: [t] })).data[0].embedding, n = Math.hypot.apply(null, v);
    q.qv = v.map((x) => x / n); cache[key] = q.qv;
    if (++done % 100 === 0) { fs.writeFileSync(cacheF, JSON.stringify(cache)); console.error("embedded", done); }
  }
  fs.writeFileSync(cacheF, JSON.stringify(cache));
  return true;
}

/* ---------- merged book: mirrors kb/ai/maik-lite-kb-store.js loadSources() ---------- */
function mergedBook(books) {   // books: {id: RAG.Book}
  return {
    multi: true, books, native: false,
    searchP(q, k) {
      k = k || 5; const ids = Object.keys(books);
      if (ids.length === 1) { const b = books[ids[0]]; return Promise.resolve(b.search(q, k)).then((hits) => hits.map((h) => [h[0], ids[0] + ":" + h[1]])); }
      return Promise.all(ids.map((id) => Promise.resolve(books[id].search(q, k)).then((hits) => ({ source: id, hits }))))
        .then((tagged) => SRC.mergeHits(tagged, k));
    },
    loadRows(refs) {
      const bySrc = {}; (refs || []).forEach((r) => { const p = SRC.parseRowRef(r); (bySrc[p.source] = bySrc[p.source] || []).push(p.row); });
      return Promise.all(Object.keys(bySrc).map((id) => (books[id].loadRows ? books[id].loadRows(bySrc[id]) : Promise.resolve())));
    },
    cite(ref) { const p = SRC.parseRowRef(ref); const b = books[p.source]; if (!b) throw new Error("source not loaded"); return b.cite(p.row); },
    idfOf(w) { const ids = Object.keys(books); for (let i = 0; i < ids.length; i++) { const v = books[ids[i]].idfOf && books[ids[i]].idfOf(w); if (v !== undefined) return v; } return undefined; },
    rowOk(ref) { const p = SRC.parseRowRef(ref); const b = books[p.source]; return !!(b && (b.rowOk ? b.rowOk(p.row) : (b.rows[p.row] && String(b.rows[p.row].text || "").length >= RAG.MIN_CHUNK))); },
  };
}
function slimZero(bk) {   // word pairs on <3 rows dropped the .mbx-s way; after unify, so the dropped pairs stay dropped
  bk.tid.forEach((id, term) => { if (term.indexOf("_") >= 0 && (bk.off[id + 1] - bk.off[id]) < 3) bk.idf[id] = 0; });
  return bk;
}

async function main() {
  const t0 = Date.now();
  const guideRows = readJsonl(path.join(KB_DIR, "maik-kb-guide1.jsonl"));
  const srcRows = {
    standard: readJsonl(path.join(KB_DIR, "out2/maik-kb-standard.jsonl")),
    cancer: readJsonl(path.join(KB_DIR, "out2/maik-kb-cancer.jsonl")),
    guidelines: readJsonl(path.join(KB_DIR, "out2/maik-kb-guidelines.jsonl")),
  };
  for (let i = 0; i < guideRows.length; i++) if (guideRows[i].i !== i) throw new Error("guide1 i != row at " + i);
  const questions = examQuestions().concat(chatQuestions(CHAT_N));
  const gold = goldMap(guideRows);
  questions.forEach((q) => { q.gold = gold[q.q] != null ? gold[q.q] : null; });
  console.error("questions", questions.length, "with right-page gold", questions.filter((q) => q.gold != null).length);

  const hybrid = process.argv.includes("--word-only") ? null : await embedAll(questions);
  /* dense pools (app code: BV.topRowsFor over the real int8 files), in each book's ref space */
  function denseFor(qv, vec, meta, rows) { return BV.topRowsFor(qv, vec, meta, BV.POOL, (i) => String(rows[i].text || "").length >= RAG.MIN_CHUNK); }
  if (hybrid) {
    const vecA = readVec(path.join(KB_DIR, "maik-kb-guide1.vec-q8.i8"), guideRows.length);
    /* The per-source .vec-q8.i8 files are the same vectors cut by each row's "i", so the merged
     * dense top-30 is the single-book top-30 remapped to "source:localRow" (each global top-30
     * row is inside its own source's top-30). One BV.topRowsFor per question, not four. */
    const refOfI = new Array(guideRows.length);
    for (const id of Object.keys(srcRows)) srcRows[id].forEach((r, local) => { refOfI[r.i] = id + ":" + local; });
    for (const q of questions) {
      q.denseA = denseFor(q.qv, vecA, { rows: guideRows.length, scale: SCALE }, guideRows);
      q.denseB = q.denseA.map((h) => [h[0], refOfI[guideRows[h[1]].i]]);
    }
    console.error("dense pools ready", Date.now() - t0, "ms");
  }

  console.error("building books...");
  const bookA = new RAG.Book(guideRows);
  const booksB = { standard: new RAG.Book(srcRows.standard), cancer: new RAG.Book(srcRows.cancer), guidelines: new RAG.Book(srcRows.guidelines) };
  const booksSlim = { standard: booksB.standard, cancer: booksB.cancer, guidelines: new RAG.Book(srcRows.guidelines) };
  if (SRC.unifyBookStats) { SRC.unifyBookStats([booksB.standard, booksB.cancer, booksB.guidelines]); SRC.unifyBookStats([booksSlim.standard, booksSlim.cancer, booksSlim.guidelines]); console.error("unifyBookStats applied (store merge fix present)"); }
  slimZero(booksSlim.guidelines);
  const setups = [
    { name: "A", book: bookA, dense: (q) => q.denseA, globalI: (ref) => guideRows[ref].i },
    { name: "B", book: mergedBook(booksB), dense: (q) => q.denseB, globalI: (ref) => { const p = SRC.parseRowRef(ref); return srcRows[p.source][p.row].i; } },
    { name: "B-slim", book: mergedBook(booksSlim), dense: (q) => q.denseB, globalI: (ref) => { const p = SRC.parseRowRef(ref); return srcRows[p.source][p.row].i; } },
  ];
  console.error("books built", Date.now() - t0, "ms");

  /* maik-local.js per setup, exactly the test/maik-book-vec.test.mjs harness shape */
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const localSrc = fs.readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
  let currentDense = null;
  function loadLocal(setup) {
    const win = {
      SMD_MAIK_RAG: RAG,
      SMD_MAIK_KB_STORE: { GUIDE: true, loadBook: () => Promise.resolve(setup.book), sourcesOn: () => setup.name !== "A", loadSources: () => Promise.resolve(setup.book) },
      SMD_MAIK_BOOK_VEC: { POOL: BV.POOL, available: () => !!currentDense, fuse: BV.fuse, topRows: async () => currentDense },
      SMD_MAIK_MODELS: { PACKS: { "maik-lite": { label: "L", nCtx: 4096, nPredict: 64, noThink: true } }, pathFor: async () => "/x", totalBytes: () => 1 },
    };
    globalThis.window = win;
    new Function("window", localSrc)(win);
    return win.SMD_MAIK_LOCAL;
  }

  const results = [];
  for (const setup of setups) {
    const L = loadLocal(setup);
    for (let qi = 0; qi < questions.length; qi++) {
      const q = questions[qi];
      currentDense = hybrid ? setup.dense(q) : null;
      /* search top-5: the fused pool retrieveGrounding reranks (Book.searchP + BV.fuse) */
      const h0 = await setup.book.searchP(q.q, currentDense ? BV.POOL : 20);
      const fused = currentDense ? BV.fuse(h0, currentDense, 20, RAG.MIN_SCORE) : h0;
      const top5 = fused.slice(0, 5).map((h) => setup.globalI(h[1]));
      const g = await L.retrieveGrounding("maik-lite", q.q, "", null);
      const top3 = g ? g.passages.map((p) => p.chunk) : [];
      const heads = g ? g.passages.map((p) => String(p.heading || "").slice(0, 90)) : [];
      results.push({ setup: setup.name, qi, top5, top3, heads });
      if ((qi + 1) % 200 === 0) console.error(setup.name, qi + 1, Date.now() - t0, "ms");
    }
  }

  /* ---------- metrics ---------- */
  const bySetup = {}; for (const s of setups) bySetup[s.name] = results.filter((r) => r.setup === s.name).sort((a, b) => a.qi - b.qi);
  const inter = (a, b) => a.filter((x) => b.indexOf(x) >= 0).length;
  function compare(name, other) {
    const A = bySetup.A, B = bySetup[name]; let t1 = 0, o3 = 0, o5 = 0, rpA = 0, rpB = 0, goldN = 0;
    const diffs = [];
    for (let i = 0; i < A.length; i++) {
      if (A[i].top5[0] === B[i].top5[0]) t1++;
      o3 += inter(A[i].top5.slice(0, 3), B[i].top5.slice(0, 3)) / 3;
      o5 += inter(A[i].top5, B[i].top5) / 5;
      const q = questions[A[i].qi];
      if (q.gold != null) { goldN++; if (A[i].top3.indexOf(q.gold) >= 0) rpA++; if (B[i].top3.indexOf(q.gold) >= 0) rpB++; }
      if (A[i].top5.slice(0, 3).join() !== B[i].top5.slice(0, 3).join() && diffs.length < 20)
        diffs.push({ q: q.q.slice(0, 160), gold: q.gold, aTop3: A[i].heads, bTop3: B[i].heads, aI: A[i].top5.slice(0, 3), bI: B[i].top5.slice(0, 3) });
    }
    const pct = (x) => Math.round(1000 * x / A.length) / 10;
    return { comparedTo: "A", questions: A.length, top1SamePct: pct(t1), top3OverlapPct: pct(o3), top5OverlapPct: pct(o5),
      rightPageAt3: goldN ? { labelled: goldN, A: Math.round(1000 * rpA / goldN) / 10, [name]: Math.round(1000 * rpB / goldN) / 10 } : null, diffExamples: diffs };
  }
  const summary = { when: new Date().toISOString(), hybrid: !!hybrid, unifyBookStats: !!SRC.unifyBookStats,
    rows: { A: guideRows.length, standard: srcRows.standard.length, cancer: srcRows.cancer.length, guidelines: srcRows.guidelines.length },
    questions: questions.length, ms: Date.now() - t0, B: compare("B"), "B-slim": compare("B-slim") };
  console.log(JSON.stringify(summary, null, 1));
  fs.writeFileSync(OUT, JSON.stringify({ summary, questions: questions.map((q) => ({ src: q.src, id: q.id, q: q.q, gold: q.gold })), results }, null, 1));
  console.error("wrote", OUT);
}
main().catch((e) => { console.error(e); process.exit(1); });
