import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const SRC = require("../kb/ai/maik-kb-sources.js");
const RAG = require("../kb/ai/maik-lite-rag.js");
const ENGINE = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");

function lsStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
const long = (t) => t + " " + "clinical detail ".repeat(30);

test("flag off by default: legacy nested choice stays, sources UI hidden", () => {
  assert.equal(SRC.sourcesOn(lsStore()), false);
  assert.equal(SRC.sourcesOn(lsStore({ smd_maik_kb_sources: "1" })), true);
  const m = new Map(); const ls = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const win = { localStorage: ls, addEventListener() {}, document: { querySelector: () => null }, SMD_EMBED_LOCAL: { packReady: () => false } };
  const mod = { exports: {} };
  new Function("window", "localStorage", "module", ENGINE)(win, ls, mod);
  const E = win.SMD_MAIK_ENGINE || mod.exports;
  assert.match(E.bookExtrasHTML(), /data-me-booklevel="guide"/, "flag off keeps radio-like levels");
  assert.doesNotMatch(E.bookExtrasHTML(), /data-me-src=/);
  assert.doesNotMatch(E.bookExtrasHTML(), /—/);
});

test("flag on: four tickable rows with all four states and real checkboxes", () => {
  const ls = lsStore({ smd_maik_kb_sources: "1" });
  global.localStorage = ls;
  try {
    const win = { localStorage: ls, addEventListener() {}, document: { querySelector: () => null },
      SMD_EMBED_LOCAL: { packReady: () => false }, SMD_MAIK_KB_SOURCES: SRC,
      SMD_MAIK_KB_STORE: { sourceState: (id) => id === "cancer" ? { downloading: true, frac: 0.5, installed: false, err: null } : id === "guidelines" ? { downloading: false, frac: 0, installed: false, err: "network 503" } : { downloading: false, frac: 1, installed: id === "standard", err: null } } };
    const mod = { exports: {} };
    new Function("window", "localStorage", "module", ENGINE)(win, ls, mod);
    const h = (win.SMD_MAIK_ENGINE || mod.exports).kbSourcesHTML();
    assert.equal((h.match(/<input type="checkbox" data-me-src=/g) || []).length, 4);
    assert.match(h, /data-me-srcremove="standard"/); assert.match(h, /data-me-srccancel="cancer"/);
    assert.match(h, /data-me-srcretry="guidelines"/); assert.match(h, /Download failed: network 503/);
    assert.match(h, /Meaning search pack/); assert.doesNotMatch(h, /—|\bbook\b/i);
  } finally { delete global.localStorage; }
});

test("sizes are exact sums of that source files only", () => {
  for (const s of SRC.SOURCES) assert.equal(SRC.totalBytes(s), s.files.reduce((a, f) => a + f.bytes, 0));
  const g = SRC.byId("guidelines");
  assert.equal(SRC.totalBytes(g), g.files.reduce((a, f) => a + f.bytes, 0), "no double-counted search data");
});

test("split: no hash in two sources, Harrison-style dup kept in most specific source", () => {
  const harrison = long("Harrison notes on heart failure management with diuretics and monitoring");
  const rows = [
    { text: long("Fever and cough in children need fluids and rest"), headings: ["Fever"] },
    { text: harrison, headings: ["Heart failure"] },
    { text: harrison, headings: ["Heart failure"], source: "cancer" },
    { text: long("Cancer chemotherapy for lymphoma needs staging and cycles"), source: "cancer" },
    { text: long("Guideline care for diabetes needs HbA1c checks"), headings: ["Guideline diabetes"] },
    { text: long("Fever and cough in children need fluids and rest!"), headings: ["Fever"] },
  ];
  const { sources, report } = SRC.splitRows(rows);
  assert.ok(report.exactRemoved >= 1);
  assert.equal(SRC.hashesOverlap(sources.standard, sources.cancer), false);
  assert.equal(SRC.hashesOverlap(sources.standard, sources.guidelines), false);
  assert.equal(SRC.hashesOverlap(sources.cancer, sources.guidelines), false);
  const allHashes = [...sources.standard, ...sources.cancer, ...sources.guidelines].map((r) => SRC.textHash(r.text));
  assert.equal(new Set(allHashes).size, allHashes.length, "no row text hash appears in two sources");
  assert.ok(sources.cancer.some((r) => r.text === harrison), "kept in Cancer notes");
  assert.ok(!sources.standard.some((r) => r.text === harrison));
});

test("near-duplicate: shingle Jaccard at stated threshold", () => {
  const base = "Patients with pneumonia need antibiotics and oxygen support and fluids and rest and monitoring and review every single day in the ward setting";
  const a = base, b = base.replace(/setting$/, "unit");
  assert.ok(SRC.isNearDup(a, b), "near dup detected at 0.8");
  assert.equal(SRC.NEAR_THRESHOLD, 0.8);
  const { report } = SRC.splitRows([{ text: a }, { text: b, source: "guidelines" }]);
  assert.ok(report.nearRemoved + report.exactRemoved >= 1, JSON.stringify(report));
});

test("every combination searches and merges; single source order unchanged", async () => {
  const mk = (texts) => new RAG.Book(texts.map((t) => ({ text: long(t), headings: [t.split(" ")[0]] })));
  const bStd = mk(["pneumonia fever cough antibiotics"]), bCa = mk(["lymphoma cancer chemotherapy staging"]);
  const search = (bk, q) => bk.search(q, 5);
  const single = search(bStd, "pneumonia fever");
  const mergedSingle = SRC.mergeHits([{ source: "standard", hits: single }], 5);
  assert.deepEqual(mergedSingle.map((h) => h[0]), single.map((h) => h[0]), "single-source scores/order stable");
  assert.equal(mergedSingle[0][1], "standard:" + single[0][1]);
  const both = SRC.mergeHits([{ source: "standard", hits: search(bStd, "pneumonia") }, { source: "cancer", hits: search(bCa, "lymphoma cancer") }], 5);
  assert.ok(both.length >= 2);
  for (const combo of [[], ["standard"], ["cancer"], ["guidelines"], ["standard", "cancer", "guidelines"]]) {
    const tagged = combo.map((id) => ({ source: id, hits: id === "cancer" ? search(bCa, "lymphoma") : search(bStd, "pneumonia") }));
    assert.ok(Array.isArray(SRC.mergeHits(tagged, 5)));
  }
});

test("unifyBookStats: merged sources rank like the single book they were split from", () => {
  const std = [
    { text: long("pneumonia fever cough sputum antibiotics oxygen in the ward"), headings: ["Pneumonia"], pages: [1] },
    { text: long("heart failure breathlessness oedema diuretics and fluid restriction"), headings: ["Heart failure"], pages: [2] },
    { text: long("diabetes glucose insulin metformin diet and exercise review"), headings: ["Diabetes"], pages: [3] },
  ];
  const gui = [
    { text: long("pneumonia guideline recommends antibiotics and oxygen and review"), headings: ["Pneumonia guideline"], pages: [1] },
    { text: long("asthma inhaler salbutamol spacer technique for children at home"), headings: ["Asthma"], pages: [2] },
    { text: long("heart failure guideline diuretics monitoring weight and salt intake"), headings: ["Heart failure guideline"], pages: [3] },
  ];
  const single = new RAG.Book([...std, ...gui]);
  const mkB = () => ({ standard: new RAG.Book(std.map((r) => ({ ...r }))), guidelines: new RAG.Book(gui.map((r) => ({ ...r }))) });
  const mergedTop = (books, q, k) => SRC.mergeHits([{ source: "standard", hits: books.standard.search(q, k) }, { source: "guidelines", hits: books.guidelines.search(q, k) }], k)
    .map((h) => { const p = SRC.parseRowRef(h[1]); return p.source === "standard" ? p.row : std.length + p.row; });
  for (const q of ["pneumonia antibiotics", "heart failure diuretics", "asthma inhaler"]) {
    const before = mkB();
    assert.ok(SRC.unifyBookStats([before.standard, before.guidelines]), "stats applied");
    assert.equal(before.standard.avg, single.avg);
    assert.equal(before.guidelines.idfOf("pneumonia"), single.idfOf("pneumonia"));
    assert.equal(before.standard.idfOf("asthma"), single.idfOf("asthma"), "idfOf answers for terms absent from that source, from the union vocabulary");
    assert.deepEqual(mergedTop(before, q, 3), single.search(q, 3).map((h) => h[1]), "merged top-3 = single-book top-3 for: " + q);
  }
  assert.equal(SRC.unifyBookStats([{ tid: {}, off: null, idf: null, n: 1, avg: 1 }]), null, "unenumerable book: nothing mutated, null returned");
});

test("meaning search needs pack tick plus a vector source installed", () => {
  const ls = lsStore({ smd_maik_kb_sources: "1", smd_maik_kb_src_meaning: "1", smd_maik_kb_src_guidelines: "1" });
  assert.equal(SRC.meaningOn({ meaning: true, guidelines: true }, ls), true);
  assert.equal(SRC.meaningOn({ meaning: true, guidelines: false }, ls), false);
  assert.equal(SRC.meaningOn({ meaning: false, guidelines: true }, ls), false);
});

test("remove deletes files and cleanup plans only old nested files", () => {
  assert.deepEqual(SRC.cleanupPlan(["maik-lite-kb-onco1.jsonl", "maik-kb-guide1.mbx", "keep.txt"]), ["maik-lite-kb-onco1.jsonl", "maik-kb-guide1.mbx"]);
  assert.equal(SRC.rowState(SRC.byId("standard"), { installed: true }).action, "Remove");
  assert.equal(SRC.rowState(SRC.byId("standard"), { downloading: true, frac: 0.25 }).action, "Cancel");
  assert.equal(SRC.rowState(SRC.byId("standard"), { err: "x" }).action, "Retry");
  assert.equal(SRC.rowState(SRC.byId("standard"), {}).action, "Download");
});
