import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
window.SMD_MAIK_CARDS = require("../maik-cards.js");
window.SMD_MAIK_RAG = { TOPK: 3 };
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
new Function("window", "document", readFileSync(at("/maik-local.js"), "utf8"))(window, doc);

const L = window.SMD_MAIK_LOCAL;
const P = await L.loadProtocols();
await window.SMD_MAIK_CARDS.answer("dengue", [], () => false);

const j = JSON.parse(readFileSync(at("/kb/ai/maik-proto-vec.json"), "utf8"));
const v = new Int8Array(Buffer.from(j.v, "base64"));
function row(id, from = 0) {
  const n = j.ids.indexOf(id, from);
  assert.ok(n >= 0, "missing vector row for " + id);
  const a = Array.from(v.slice(n * j.dims, (n + 1) * j.dims)), m = Math.hypot(...a);
  return a.map((x) => x / m);
}
const add = (a, b) => a.map((x, i) => x + b[i]);

function topPageVec(idA, idB) {
  const a = row(idA, 0), b = row(idB, 0);
  return add(a, b);
}

test("(a) uncertain near() pair attaches two protocol passages ahead of other passages within slice(0, 3)", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const q = "zzpair two uncertain findings";
  window.SMD_MAIK_NEAR_PAIR = true;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => topPageVec("septic-arthritis", "scabies") };
  try {
    await L.near(q);
    assert.equal(L.chatProtocol({ question: q, asked: q, history: [] }, P), null);
    const base = {
      RAG: window.SMD_MAIK_RAG,
      passages: [
        { heading: "Book > Chapter 1", text: "Other passage one." },
        { heading: "Book > Chapter 2", text: "Other passage two." }
      ]
    };
    const r = await L.withProtocol(base, { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.equal(r.passages.length, 3);
    assert.equal(r.passages[0].curated, true);
    assert.equal(r.passages[0].full, true);
    assert.equal(r.passages[1].curated, true);
    assert.equal(r.passages[1].full, true);
    assert.ok(r.passages[0].heading.startsWith("StewardMD Protocol > "));
    assert.ok(r.passages[1].heading.startsWith("StewardMD Protocol > "));
    assert.deepEqual(
      new Set([r.passages[0].protocol, r.passages[1].protocol]),
      new Set(["septic-arthritis", "scabies"])
    );
    assert.ok(r.passages[0].text.length <= 600);
    assert.ok(r.passages[1].text.length <= 600);
    assert.equal(r.passages[2].heading, "Book > Chapter 1");
    assert.match(r.evidenceText, /\[1\] \(StewardMD Protocol >/);
    assert.match(r.evidenceText, /\[2\] \(StewardMD Protocol >/);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
  }
});

test("(b) kill switch SMD_MAIK_NEAR_PAIR === false attaches none", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const qOff = "zzpair disabled before near";
  const qFlip = "zzpair disabled after near";
  const base = { RAG: window.SMD_MAIK_RAG, passages: [{ heading: "Book > X", text: "Keep me." }] };
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => topPageVec("septic-arthritis", "scabies") };
  try {
    window.SMD_MAIK_NEAR_PAIR = false;
    await L.near(qOff);
    const r1 = await L.withProtocol(base, { question: qOff, asked: qOff, history: [] }, "maik-lite", P);
    assert.equal(r1, base);

    window.SMD_MAIK_NEAR_PAIR = true;
    await L.near(qFlip);
    window.SMD_MAIK_NEAR_PAIR = false;
    const r2 = await L.withProtocol(base, { question: qFlip, asked: qFlip, history: [] }, "maik-lite", P);
    assert.equal(r2, base);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
  }
});

test("(c) single confident near() pick still attaches one page", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const q = "zzpair single confident pick";
  window.SMD_MAIK_NEAR_PAIR = true;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("depression-adult", j.pages) };
  try {
    await L.near(q);
    assert.equal((L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id, "depression-adult");
    const r = await L.withProtocol({ RAG: window.SMD_MAIK_RAG, passages: [] }, { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.equal(r.passages.length, 1);
    assert.equal(r.passages[0].protocol, "depression-adult");
    assert.equal(r.passages[0].full, true);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
  }
});

test("follow-up question keeps the pair from the earlier turn", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const q1 = "zzpair first turn ambiguous";
  const q2 = "what about his dose?";
  window.SMD_MAIK_NEAR_PAIR = true;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => topPageVec("septic-arthritis", "scabies") };
  try {
    await L.near(q1);
    const pkg = { question: q2, asked: q2, history: [{ q: q1, a: "Some reply." }] };
    const r = await L.withProtocol({ RAG: window.SMD_MAIK_RAG, passages: [] }, pkg, "maik-lite", P);
    assert.equal(r.passages.length, 2);
    assert.deepEqual(
      new Set([r.passages[0].protocol, r.passages[1].protocol]),
      new Set(["septic-arthritis", "scabies"])
    );
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
  }
});

test("safety guards drop blocked candidates from the pair", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const wasDisease = window.SMD_MAIK_CARDS.disease;
  window.SMD_MAIK_NEAR_PAIR = true;
  try {
    const cases = [
      ["zzpair paracetamol mg for an adult", "paracetamol-overdose", "scabies"],
      ["zzpair sore lid bump", "acute-conjunctivitis", "scabies"],
      ["zzpair routine checkup no bleed", "lower-gi-bleeding", "scabies"]
    ];
    for (const [q, blocked, kept] of cases) {
      window.SMD_MAIK_BOOK_VEC = { queryVec: async () => topPageVec(blocked, kept) };
      await L.near(q);
      const r = await L.withProtocol({ RAG: window.SMD_MAIK_RAG, passages: [] }, { question: q, asked: q, history: [] }, "maik-lite", P);
      assert.deepEqual(r.passages.map((p) => p.protocol), [kept], q);
    }

    const qOther = "zzpair known disease without protocol";
    const base = { RAG: window.SMD_MAIK_RAG, passages: [] };
    window.SMD_MAIK_CARDS.disease = () => ({ id: "some-disease" });
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => topPageVec("septic-arthritis", "scabies") };
    await L.near(qOther);
    const rOther = await L.withProtocol(base, { question: qOther, asked: qOther, history: [] }, "maik-lite", P);
    assert.equal(rOther, base, "other(q) must block pair candidates");
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
    window.SMD_MAIK_CARDS.disease = wasDisease;
  }
});

test("best page score below 0.60 attaches none", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_PAIR;
  const q = "zzpair weak score vector";
  const base = { RAG: window.SMD_MAIK_RAG, passages: [] };
  window.SMD_MAIK_NEAR_PAIR = true;
  // Alternating sign vector stays nearly orthogonal to real embeddings (score well below 0.60).
  const weak = new Array(j.dims).fill(0).map((_, k) => (k % 2 ? -1 : 1));
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => weak };
  try {
    await L.near(q);
    const r = await L.withProtocol(base, { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.equal(r, base);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_PAIR = wasFlag;
  }
});
