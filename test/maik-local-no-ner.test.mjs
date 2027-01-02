/* test/maik-local-no-ner.test.mjs (owner 2026-12-01: crash right after the last token when the
 * 133 MB ONNX drug tagger runs alongside the resident chat model; one run at a time).
 * Verifies that a grounded offline answer does not invoke window.SMD_OPENMED_NER by default, and
 * runs it once when localStorage smd_maik_local_ner === "1". */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SRC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");

function load(store) {
  const nerCalls = [];
  const Llama = {
    available: async () => ({ available: true, loaded: true }),
    load: async () => ({ loaded: true }),
    generate: async () => ({ text: "Amlodipine 5 to 10 mg once daily.", ms: 5 }),
    cancel: async () => ({}),
    release: async () => ({ released: true }),
    releaseEmbed: async () => ({ released: true }),
    addListener: () => ({ remove: () => {} })
  };
  const passage = {
    heading: "Hypertension > Treatment",
    page: "p.1",
    text: "Amlodipine 5 to 10 mg once daily; losartan 50 to 100 mg once daily.",
    chunk: 1
  };
  const book = {
    search: () => [[12.5, 0]],
    cite: () => passage,
    idfOf: () => 5,
    us: (w) => w
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, Plugins: { Llama } },
    SMD_MAIK_RAG: require("../kb/ai/maik-lite-rag.js"),
    SMD_MAIK_GROUND: require("../kb/ai/maik-grounding.js"),
    SMD_MAIK_KB_STORE: { loadBook: () => Promise.resolve(book), releaseSearch: async () => {} },
    SMD_MAIK_MODELS: {
      PACKS: { "maik-lite": { label: "MAiK Lite", nCtx: 4096, nPredict: 512, noThink: true } },
      caps: () => ({ kb: true }),
      pathFor: async () => "/tmp/x.gguf",
      totalBytes: () => 1e9
    },
    SMD_OPENMED_NER: {
      status: (k) => ({ ok: k === "pharma" }),
      drugNames: async (src) => {
        nerCalls.push(src);
        return ["amlodipine"];
      }
    },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    }
  };
  new Function("window", "localStorage", SRC)(win, win.localStorage);
  return { local: win.SMD_MAIK_LOCAL, nerCalls };
}

test("default: grounded offline answer skips SMD_OPENMED_NER.drugNames and still answers", async () => {
  const { local, nerCalls } = load({});
  const r = await local.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.ok(!r.error, JSON.stringify(r).slice(0, 200));
  assert.equal(r.grounded, true);
  assert.match(r.text, /Amlodipine/i);
  assert.equal(nerCalls.length, 0);
});

test("opt-in: smd_maik_local_ner = '1' calls SMD_OPENMED_NER.drugNames once", async () => {
  const { local, nerCalls } = load({ smd_maik_local_ner: "1" });
  const r = await local.answer({ question: "Treatment of hypertension?" }, { pack: "maik-lite" }, null);
  assert.ok(!r.error, JSON.stringify(r).slice(0, 200));
  assert.equal(r.grounded, true);
  assert.match(r.text, /Amlodipine/i);
  assert.equal(nerCalls.length, 1);
});
