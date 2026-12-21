/* test/maik-figs.test.mjs — MaiK figure HybridRAG (kb/ai/maik-figs.js + tools/build-figs-vec.mjs).
 * Pins: flag gating (off -> null), BM25 reuse via maik-lite-rag.js, int8 dense scoring,
 * RRF fusion (k=60), relevance floor filtering, max-2 cap, and 50-question fixture evaluation. */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { compactFigure, figureDocText, quantiseRows, DIMS } from "../tools/build-figs-vec.mjs";

const require = createRequire(import.meta.url);
const RAG = require("../kb/ai/maik-lite-rag.js");
const FIGS_PATH = require.resolve("../kb/ai/maik-figs.js");
const fresh = () => { delete require.cache[FIGS_PATH]; return require(FIGS_PATH); };

function withWindow(w, fn) {
  const prev = globalThis.window;
  globalThis.window = w;
  try { return fn(); } finally {
    if (prev === undefined) delete globalThis.window;
    else globalThis.window = prev;
  }
}
const ls = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem() {} });

test("flag gating: smd_redraw_figs defaults ON; localStorage 0 turns it off and search() resolves null", async () => {
  const F = fresh();
  F.reset();
  let fetched = false;
  const fetch = async () => { fetched = true; return { ok: false, status: 500 }; };
  const out = await withWindow({ localStorage: ls({ smd_redraw_figs: "0" }), location: { search: "" } }, () => F.search("acls cardiac arrest", { rag: RAG, fetch }));
  assert.equal(out, null);
  assert.equal(fetched, false, "must not fetch data when flag is off");

  assert.equal(withWindow({ localStorage: ls({}), location: { search: "" } }, () => F.flagOn()), true, "default ON");
  assert.equal(withWindow({ localStorage: ls({ smd_redraw_figs: "1" }), location: { search: "" } }, () => F.flagOn()), true);
  assert.equal(withWindow({ localStorage: ls({}), location: { search: "?redrawfigs=1" } }, () => F.flagOn()), true);
  assert.equal(withWindow({ localStorage: ls({ smd_redraw_figs: "1" }), location: { search: "?redrawfigs=0" } }, () => F.flagOn()), false);
});

test("BM25 reuses maik-lite-rag.js over title + fact + tags and applies BM_MIN floor", async () => {
  const F = fresh();
  F.reset();
  const sample = [
    { id: "rdf-icu-006-p24", s: "/api/prep/bank/figs-redraw/critical-care/icu-006-p24.webp",
      t: "Seldinger technique for vascular cannulation",
      c: "A hollow needle punctures the vessel, a guidewire passes through, and a catheter is railroaded over the wire.",
      a: "Diagram of Seldinger guidewire cannulation",
      tg: ["seldinger technique", "vascular access", "central venous catheter", "guidewire"],
      sys: "Cardiovascular", k: "diagram", ar: 1.4 },
    { id: "rdf-trop-050-p81", s: "/api/prep/bank/figs-redraw/tropical-medicine/trop-050-p81.webp",
      t: "Life Cycle of Plasmodium Malaria Parasites",
      c: "Anopheles mosquito injects sporozoites that form liver hypnozoites before infecting erythrocytes.",
      a: "Malaria life cycle diagram",
      tg: ["malaria", "plasmodium", "anopheles mosquito", "hypnozoite"],
      sys: "Infectious diseases", k: "diagram", ar: 1.2 }
  ];
  const hit = await F.search("Seldinger technique guidewire vascular cannulation", { force: true, rag: RAG, data: sample, bmMin: 1 });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].id, "rdf-icu-006-p24");
  assert.equal(hit[0].f, "Redrawn figures");
  assert.equal(hit[0].lk, "redraw");
  assert.equal(hit[0].cr, "StewardMD original");

  // Below floor -> empty array
  const missed = await F.search("Seldinger", { force: true, rag: RAG, data: sample, bmMin: 999 });
  assert.deepEqual(missed, []);

  // Paired v1/v2/-g figures never occupy both slots; -v2 beats v1/-g, and PHOTO_PREMIUM beats -g
  const paired = [
    { id: "rdf-dup-1", s: "/api/prep/bank/figs-redraw/a/dup-1.webp", t: "Seldinger vascular cannulation", c: "Guidewire central venous catheter placement.", a: "A", tg: ["seldinger", "guidewire"], sys: "Critical care", k: "diagram", ar: 1 },
    { id: "rdf-dup-1-g", s: "/api/prep/bank/figs-redraw/a/dup-1-g.webp", t: "Seldinger vascular cannulation", c: "Guidewire central venous catheter placement.", a: "A", tg: ["seldinger", "guidewire"], sys: "Critical care", k: "diagram", ar: 1 },
    { id: "rdf-dup-1-v2", s: "/api/prep/bank/figs-redraw/a/dup-1-v2.webp", t: "Seldinger vascular cannulation", c: "Guidewire central venous catheter placement.", a: "A", tg: ["seldinger", "guidewire"], sys: "Critical care", k: "diagram", ar: 1 },
    { id: "rdf-photo-2", s: "/api/prep/bank/figs-redraw/a/photo-2.webp", t: "Central venous catheter anatomy", c: "Internal jugular vein Seldinger cannulation landmarks.", a: "B", tg: ["central venous catheter", "seldinger"], sys: "Critical care", k: "clinical_photo", ar: 1 },
    { id: "rdf-photo-2-g", s: "/api/prep/bank/figs-redraw/a/photo-2-g.webp", t: "Central venous catheter anatomy", c: "Internal jugular vein Seldinger cannulation landmarks.", a: "B", tg: ["central venous catheter", "seldinger"], sys: "Critical care", k: "clinical_photo", ar: 1 },
    { id: "rdf-pad-1", s: "/api/prep/bank/figs-redraw/a/pad-1.webp", t: "Malaria life cycle", c: "Plasmodium sporozoite liver stage.", a: "C", tg: ["malaria"], sys: "Medicine", k: "diagram", ar: 1 },
    { id: "rdf-pad-2", s: "/api/prep/bank/figs-redraw/a/pad-2.webp", t: "Retinal detachment", c: "Photoreceptor separation fundus exam.", a: "D", tg: ["retina"], sys: "Eye", k: "diagram", ar: 1 },
    { id: "rdf-pad-3", s: "/api/prep/bank/figs-redraw/a/pad-3.webp", t: "Pneumothorax chest drain", c: "Pleural space decompression intercostal tube.", a: "E", tg: ["pneumothorax"], sys: "Respiratory", k: "diagram", ar: 1 }
  ];
  const deduped = await F.search("Seldinger guidewire central venous catheter", { force: true, rag: RAG, data: paired, bmMin: 1 });
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].id, "rdf-dup-1-v2");
  assert.equal(deduped[1].id, "rdf-photo-2");
  assert.equal(deduped[1].k, "Clinical photo");
});

test("RRF fusion (k=60) combines BM25 + dense, respects relevance floor, caps at 2", () => {
  const F = fresh();
  // Consensus item (idx 2) appears in both at rank 1 and rank 0 -> RRF = 1/61 + 1/60 beats rank-0 singleton idx 0 (1/60)
  const bm = [[50, 0], [48, 2], [46, 1]];
  const dense = [[0.85, 2], [0.84, 3], [0.80, 1]];
  const res = F.fuse(bm, dense, { max: 2 });
  assert.equal(res.length, 2);
  assert.equal(res[0].idx, 2);
  assert.ok(Math.abs(res[0].rrf - (1 / 61 + 1 / 60)) < 1e-12);
  // idx 3 is rank 1 in dense (1/61) vs idx 1 rank 2+2 (1/62 + 1/62 = 2/62 > 1/61)
  assert.equal(res[1].idx, 1);

  // Off-topic noise below floor is filtered out even at rank 0
  const lowBm = [[10, 0]];
  const lowDense = [[0.55, 0], [0.50, 1]];
  assert.deepEqual(F.fuse(lowBm, lowDense), []);
  assert.deepEqual(F.fuse(lowBm, null), []);
});

test("int8 dense vectors + hybrid search work when embedder is ready and degrade silently when missing", async () => {
  const F = fresh();
  F.reset();
  const sample = [
    { id: "rdf-a", s: "/api/prep/bank/figs-redraw/a.webp", t: "Alpha Figure", c: "Cardiology aortic valve stenosis.", a: "A", tg: ["aortic stenosis"], k: "diagram", ar: 1 },
    { id: "rdf-b", s: "/api/prep/bank/figs-redraw/b.webp", t: "Beta Figure", c: "Pneumothorax chest drain insertion.", a: "B", tg: ["pneumothorax"], k: "diagram", ar: 1 }
  ];
  const row0 = new Float32Array(DIMS); row0[0] = 1;
  const row1 = new Float32Array(DIMS); row1[1] = 1;
  const { scale, q } = quantiseRows([row0, row1], DIMS);
  const vec = { meta: { rows: 2, dims: DIMS, scale, ids: ["rdf-a", "rdf-b"] }, vec: q };

  // Query vector matches rdf-b even if query text uses synonym "collapsed lung" absent from BM25
  const qv = new Float32Array(DIMS); qv[1] = 1;
  const embedder = { packReady: () => true, embedAvailable: () => true, embedText: async () => qv };
  const hy = await F.search("collapsed lung emergency", { force: true, rag: RAG, data: sample, vec, embedder });
  assert.equal(hy.length, 1);
  assert.equal(hy[0].id, "rdf-b");

  // Broken embedder silently falls back to BM25-only (never throws)
  const broken = { packReady: () => true, embedAvailable: () => true, embedText: async () => { throw new Error("native err"); } };
  const bmOnly = await F.search("pneumothorax chest drain insertion", { force: true, rag: RAG, data: sample, vec, embedder: broken, bmMin: 1 });
  assert.equal(bmOnly.length, 1);
  assert.equal(bmOnly[0].id, "rdf-b");
});

test("build-figs-vec helpers strip internal provenance and bundle data matches the bank without its 2 library-only photos", () => {
  const compacted = compactFigure({
    id: "rdf-x", src: "/api/prep/bank/figs-redraw/x.webp", title: "T", caption: "C", alt: "A",
    tags: ["t1"], system: "Cardiology", kind: "diagram", w: 1600, h: 800,
    provenance: { book: "secret", page: 99 }
  });
  assert.equal("provenance" in compacted, false);
  assert.equal(compacted.ar, 2);
  assert.equal(figureDocText(compacted), "T. C. t1");

  const data = JSON.parse(readFileSync(new URL("../kb/ai/maik-figs-data.json", import.meta.url), "utf8"));
  const vecMeta = JSON.parse(readFileSync(new URL("../kb/ai/maik-figs-vec.json", import.meta.url), "utf8"));
  const vecBin = readFileSync(new URL("../kb/ai/maik-figs-vec.i8", import.meta.url));
  assert.equal(data.items.length, 7002);
  assert.equal(vecMeta.rows, 7002);
  assert.equal(vecMeta.ids.length, 7002);
  assert.equal(vecBin.byteLength, 7002 * 768);
  assert.equal(vecMeta.dims, 768);
  assert.equal(vecMeta.docPrefix, "title: none | text: ");
  assert.equal(vecMeta.queryPrefix, "task: search result | query: ");

  const procs = data.items.filter((x) => x.k === "procedure");
  assert.equal(procs.length, 31);
  const vecIdSet = new Set(vecMeta.ids);
  const F = fresh();
  for (const p of procs) {
    assert.ok(p.id.startsWith("rdf-proc-"));
    assert.ok(vecIdSet.has(p.id), `missing vector id ${p.id}`);
    assert.equal("provenance" in p, false);
    assert.equal(F.viewerItem(p).k, "Procedure");
  }
});

test("50-question fixture (test/fixtures/maik-figs-questions.json) has valid schema and strong BM25 hit@2", async () => {
  const F = fresh();
  F.reset();
  const fixtures = JSON.parse(readFileSync(new URL("./fixtures/maik-figs-questions.json", import.meta.url), "utf8"));
  const data = JSON.parse(readFileSync(new URL("../kb/ai/maik-figs-data.json", import.meta.url), "utf8"));
  const idSet = new Set(data.items.map((x) => x.id));
  assert.equal(fixtures.questions.length, 50);
  for (const item of fixtures.questions) {
    assert.ok(item.q && item.expected.length > 0, `invalid fixture ${item.id}`);
    for (const id of item.expected) assert.ok(idSet.has(id), `missing expected id ${id}`);
  }
  let hits = 0;
  for (const item of fixtures.questions) {
    const res = await F.search(item.q, { force: true, rag: RAG, data });
    assert.ok(res.length <= 2);
    if (res.some((r) => item.expected.includes(r.id))) hits++;
  }
  assert.ok(hits >= 44, `BM25 hit@2 expected >=44/50, got ${hits}/50`);
});

test("kb/ai/maik-figs.js uses ES5 syntax only (no let/const/arrow/class/template literals)", () => {
  const src = readFileSync(FIGS_PATH, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.equal(/\b(let|const|class)\b/.test(src), false, "no ES6 declarations");
  assert.equal(/=>|`/.test(src), false, "no arrow functions or template literals");
});

test("a figure is about the disease asked and answers the question, or nothing is shown (owner 2026-12-17)", async () => {
  const req = createRequire(import.meta.url), F = fresh();
  const data = JSON.parse(readFileSync(new URL("../kb/ai/maik-figs-data.json", import.meta.url), "utf8"));
  const was = { fetch: globalThis.fetch, cards: globalThis.SMD_MAIK_CARDS };
  globalThis.fetch = async (p) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(".." + p, import.meta.url), "utf8")) });
  try {
    const C = req("../maik-cards.js");
    await C.answer("dka", [], null);   // loads the disease lists
    globalThis.SMD_MAIK_CARDS = C;
    const titles = async (q, topic) => { F.reset(); return (await F.search(q, { force: true, rag: RAG, data, topic })).map((x) => x.t); };
    // These used to carry a vaping-injury algorithm, a diarrhoea table, a genetics chart and the parasite's life cycle.
    for (const q of ["Etiology pathogenesis pathophysiology and management of Pneumonia CAP", "CAP", "clinical features and treatment of leptospirosis", "tuberculous meningitis diagnosis and treatment", "malaria treatment"])
      assert.deepEqual(await titles(q), [], q);
    assert.deepEqual((await titles("acute severe asthma in adult management")).sort(), ["Emergency Management Algorithm for Acute Asthma Exacerbation", "Stepwise Pharmacological Management of Adult Asthma"]);
    assert.ok((await titles("DKA")).every((t) => !/pediatric/i.test(t)), "no children's chart for an adult question");
    assert.ok((await titles("atrial fibrillation management")).every((t) => !/without/i.test(t)));
    assert.ok((await titles("what is the dose", "nasopharyngeal carcinoma")).every((t) => /nasopharyngeal/i.test(t)), "a follow-up keeps the topic");
  } finally { globalThis.fetch = was.fetch; if (was.cards) globalThis.SMD_MAIK_CARDS = was.cards; else delete globalThis.SMD_MAIK_CARDS; }
});

test("a new question needs no topic, a follow-up must match it, and one shared word is no match (owner 2026-12-19)", async () => {
  const F = fresh(), data = JSON.parse(readFileSync(new URL("../kb/ai/maik-figs-data.json", import.meta.url), "utf8"));
  const titles = async (q, o) => (await F.search(q, { force: true, rag: RAG, data, ...o })).map((x) => x.t);
  assert.match((await titles("Seldinger technique central venous cannulation"))[0], /Seldinger/);
  assert.ok((await titles("brachial plexus anatomy")).every((t) => /brachial plexus/i.test(t)));
  assert.match((await titles("glaucoma: treatment", { topic: "glaucoma" }))[0], /glaucoma/i);
  assert.deepEqual(await titles("hip joint: pathogenesis", { topic: "hip joint" }), []);
  for (const q of ["explain the anatomy of the hip joint", "hello", "amoxicillin dose"]) assert.deepEqual(await titles(q), [], q);
  assert.ok((await titles("myocardial infarction ECG")).every((t) => /ecg|electrocardio/i.test(t)));
  const first = await F.search("brachial plexus anatomy", { force: true, rag: RAG, data });
  assert.ok((await F.search("brachial plexus anatomy", { force: true, rag: RAG, data, shown: first.map((x) => x.s) })).every((x) => !first.some((y) => y.s === x.s)), "not shown twice in a chat");
});

test("the checked placements of the disease's own page reach the answer (owner 2026-12-19)", async () => {
  const req = createRequire(import.meta.url), F = fresh(), read = (p) => JSON.parse(readFileSync(new URL(".." + p.split("?")[0], import.meta.url), "utf8"));
  const was = {}; for (const k of ["fetch", "SMD_MAIK_CARDS", "SMD_IMGLIB", "location", "document", "localStorage"]) was[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  try {
    set("fetch", async (p) => ({ ok: true, json: async () => read(p) })); set("location", { search: "" }); set("localStorage", ls({}));
    const C = req("../maik-cards.js"); await C.answer("dka", [], null); set("SMD_MAIK_CARDS", C);
    assert.ok(C.kbIds("appendicitis").includes("acute_appendicitis"));
    const data = read("/kb/ai/maik-figs-data.json");
    new Function("window", readFileSync(new URL("../image-library.js", import.meta.url), "utf8"))(globalThis);   // the real library over the real placement files
    assert.equal(typeof globalThis.SMD_IMGLIB.placed, "function");
    const ask = (q, topic) => F.search(q, { force: true, rag: RAG, data, topic });
    for (const [q, t, k] of [["psoriasis", /psoriasis/i], ["tetralogy of Fallot", /fallot/i], ["appendicitis CT", /append/i, /^CT$/], ["multiple sclerosis MRI", /sclerosis/i, /^MRI$/], ["vitiligo", /vitiligo/i]]) {
      const r = await ask(q);
      assert.ok(r.length > 0 && r.length <= 2, q);
      assert.ok(r.every((x) => t.test(x.t) && (!k || k.test(x.k))), q + ": " + r.map((x) => x.t + "/" + x.k));
    }
    const scan = (c) => F._rank("pneumonia x ray", ["CAP"], [{ s: "a.webp", t: "Chest film", k: "X-ray", c }]).length;
    assert.equal(scan("Right lower lobe pneumonia."), 1);
    for (const c of ["No evidence of pneumonia.", "Lung collapse mimics pneumonia."]) assert.equal(scan(c), 0, c);
    assert.ok((await ask("35 year old man with a wrist injury")).every((x) => /wrist/i.test(x.t)), "a new question carries nothing from the last disease, and an age is no match");
    for (const [q, t] of [["hepatitis B treatment", /hepatitis b/i], ["hepatitis C treatment", /hepatitis c/i], ["type 1 diabetes", /type 1/i], ["type 2 diabetes treatment", /type 2/i], ["non small cell lung cancer", /non.small/i], ["type 2 respiratory failure", /respiratory/i]])
      assert.ok((await ask(q)).every((x) => t.test(x.t)), q);
    assert.match((await ask("management of absent distal pulse and limb vascular injury after fracture"))[0].t, /limb vascular/i);   // the disease list holds a bare "distal"
    for (const q of ["psoriasis: when to refer", "monitoring in pneumonia", "leptospirosis clinical features and treatment", "normal sodium level"]) assert.deepEqual(await ask(q), [], q);
  } finally { for (const k in was) was[k] ? Object.defineProperty(globalThis, k, was[k]) : delete globalThis[k]; }
});
