/* test/maik-one-at-a-time.test.mjs (owner 2026-11-30: "MaiK runs after search and rag run is done ... it should shutdown and
 * then maik model takes over"). The book search finishes, the search tools are released (Rust book maps closed, embedding
 * model freed), and only then does the model generate. A build without releaseEmbed still answers. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const SRC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");

function load(log, { releaseEmbed = true } = {}) {
  const Llama = { available: async () => ({ available: true, loaded: true }), load: async () => ({ loaded: true }),
    generate: async () => { log.push("generate"); return { text: "Amlodipine 5 to 10 mg once daily.", ms: 5 }; },
    cancel: async () => ({}), release: async () => ({ released: true }), addListener: () => ({ remove: () => {} }) };
  if (releaseEmbed) Llama.releaseEmbed = async () => { log.push("free-embed"); return { released: true }; };
  const passage = { heading: "Hypertension > Treatment", page: "p.1", text: "Amlodipine 5 to 10 mg once daily; losartan 50 to 100 mg once daily.", chunk: 1 };
  const book = { search: () => { log.push("search"); return [[12.5, 0]]; }, cite: () => passage, idfOf: () => 5, us: (w) => w };
  const win = {
    Capacitor: { isNativePlatform: () => true, Plugins: { Llama } },
    SMD_MAIK_RAG: require("../kb/ai/maik-lite-rag.js"), SMD_MAIK_GROUND: require("../kb/ai/maik-grounding.js"),
    SMD_MAIK_KB_STORE: { loadBook: () => Promise.resolve(book), releaseSearch: async () => { log.push("close-book"); } },
    SMD_MAIK_MODELS: { PACKS: { "maik-lite": { label: "MAiK Lite", nCtx: 4096, nPredict: 512, noThink: true } }, caps: () => ({ kb: true }), pathFor: async () => "/tmp/x.gguf", totalBytes: () => 1e9 },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }
  };
  new Function("window", "localStorage", SRC)(win, win.localStorage);
  return win.SMD_MAIK_LOCAL;
}

test("search, then release the search tools, then generate", async () => {
  const log = [];
  const r = await load(log).answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.ok(!r.error, JSON.stringify(r).slice(0, 200));
  const g = log.indexOf("generate");
  assert.ok(log.indexOf("search") >= 0 && log.indexOf("search") < log.indexOf("close-book"), log.join(","));
  assert.ok(log.indexOf("close-book") < g && log.indexOf("free-embed") < g && log.indexOf("free-embed") >= 0, log.join(","));
});

test("an app build without releaseEmbed still answers", async () => {
  const log = [];
  const r = await load(log, { releaseEmbed: false }).answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.ok(!r.error);
  assert.ok(log.includes("generate") && !log.includes("free-embed"));
});

/* Pixel 9, 2026-12-29: Stop before the first word was read as a blank answer and asked again (63 s of extra work), and Stop
 * during the search still started the model. */
test("Stop ends the answer: no second try, and no model run when stopped during the search", async () => {
  const src = (gen, onSearch) => {
    const Llama = { available: async () => ({ available: true, loaded: true }), load: async () => ({ loaded: true }), generate: gen,
      cancel: async () => ({}), release: async () => ({}), addListener: () => ({ remove() {} }) };
    const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama } }, SMD_MAIK_RAG: require("../kb/ai/maik-lite-rag.js"),
      SMD_MAIK_KB_STORE: { loadBook: async () => { if (onSearch) onSearch(); return { search: () => [], cite: () => ({}), idfOf: () => 5, us: (w) => w }; } },
      SMD_MAIK_MODELS: { PACKS: { "maik-lite": { label: "MAiK Lite", nCtx: 4096, nPredict: 512, noThink: true } }, caps: () => ({ kb: true }), pathFor: async () => "/tmp/x.gguf", totalBytes: () => 1e9 },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
    new Function("window", "localStorage", SRC)(win, win.localStorage);
    return win.SMD_MAIK_LOCAL;
  };
  let runs = 0, L = src(async () => { runs++; L.cancel(); return { text: "", ms: 1 }; });
  let r = await L.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.equal(r.error, "cancelled"); assert.equal(runs, 1, "asked once");
  runs = 0; L = src(async () => { runs++; return { text: "x", ms: 1 }; }, () => L.cancel());
  r = await L.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.equal(r.error, "cancelled"); assert.equal(runs, 0, "never asked");
  runs = 0; L = src(async () => { runs++; return { text: runs === 1 ? "" : "Amlodipine is a first choice.", ms: 1 }; });
  r = await L.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.equal(runs, 2, "a real blank answer is still asked again");
});

test("a guideline book that is not on the phone never holds up the question", async () => {
  const log = []; let fetched = 0;
  const KB = { GUIDE: true, installedCached: () => false, ensure: () => { fetched++; return new Promise(() => {}); }, loadBook: () => new Promise(() => {}) };
  const Llama = { available: async () => ({ available: true, loaded: true }), load: async () => ({ loaded: true }), generate: async () => { log.push("generate"); return { text: "Amlodipine is a first choice.", ms: 5 }; }, cancel: async () => ({}), release: async () => ({}), addListener: () => ({ remove() {} }) };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama } }, SMD_MAIK_RAG: require("../kb/ai/maik-lite-rag.js"), SMD_MAIK_KB_STORE: KB,
    SMD_MAIK_MODELS: { PACKS: { "maik-lite": { label: "MAiK Lite", nCtx: 4096, nPredict: 512, noThink: true } }, caps: () => ({ kb: true }), pathFor: async () => "/tmp/x.gguf", totalBytes: () => 1e9 }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  new Function("window", "localStorage", SRC)(win, win.localStorage);
  await win.SMD_MAIK_LOCAL.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.deepEqual(log, ["generate"]); assert.equal(fetched, 1, "the download starts in the background");
});
