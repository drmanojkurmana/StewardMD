/* test/maik-diag.test.mjs — on-screen MaiK diagnostics (Labs flag smd_maik_diag, default OFF). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const LOCAL_SRC = read("maik-local.js");
const HOME_SRC = read("home.js");

function fakeLS(seed = {}) {
  const s = { ...seed };
  return {
    getItem: (k) => (k in s ? s[k] : null),
    setItem: (k, v) => { s[k] = String(v); },
    removeItem: (k) => { delete s[k]; },
    _s: s
  };
}

async function loadEnv({
  diagFlag = null,
  mlxReady = false,
  mlxLoadFails = false,
  memSeq = [],
  totalBytes = 1.8e9,
  bookDelayMs = 0,
  loadDelayMs = 0,
  mlxFailDelayMs = 0,
  prefillDelayMs = 0,
  streamEvents = [{ text: "Aspirin 300 mg ", count: 1 }, { text: "stat.", count: 1 }],
  withBook = false
} = {}) {
  let now = 100000;
  const FakeDate = function (...args) { return new Date(...args); };
  FakeDate.now = () => now;
  FakeDate.UTC = Date.UTC;
  FakeDate.parse = Date.parse;

  const ls = fakeLS(diagFlag == null ? {} : { smd_maik_diag: diagFlag });
  let memIdx = 0;
  let llamaLoaded = false;
  let mlxLoaded = false;
  let listener = null;
  let availCalls = 0;
  let bootDone = false;

  const nextMem = () => {
    if (!bootDone || !memSeq.length) return {};
    const v = memSeq[Math.min(memIdx, memSeq.length - 1)];
    memIdx++;
    return v;
  };

  const makePlugin = (kind) => ({
    available: async () => {
      if (bootDone) availCalls++;
      const m = nextMem();
      const loaded = kind === "mlx" ? mlxLoaded : llamaLoaded;
      return Object.assign({ available: true, loaded, debugBuild: false }, m);
    },
    load: async () => {
      if (kind === "mlx" && mlxLoadFails) {
        now += mlxFailDelayMs;
        throw new Error("mlx load failed");
      }
      now += loadDelayMs;
      if (kind === "mlx") mlxLoaded = true;
      else llamaLoaded = true;
      return { loaded: true };
    },
    generate: async () => {
      now += prefillDelayMs;
      let full = "";
      for (const ev of streamEvents) {
        if (ev.dt) now += ev.dt;
        full += ev.text;
        if (listener) listener({ text: ev.text, count: ev.count });
      }
      return { text: full, ms: prefillDelayMs };
    },
    cancel: async () => ({}),
    release: async () => {
      if (kind === "mlx") mlxLoaded = false;
      else llamaLoaded = false;
      return { released: true };
    },
    addListener: (name, cb) => {
      if (name === "llamaToken") listener = cb;
      return { remove: () => { if (listener === cb) listener = null; } };
    }
  });

  const Llama = makePlugin("llama");
  const Mlx = makePlugin("mlx");

  const passage = {
    heading: "STEMI > Management",
    page: "p.1",
    text: "Aspirin 300 mg chewed immediately for STEMI.",
    chunk: 1
  };
  const book = {
    search: () => [[12.5, 0]],
    cite: () => passage,
    idfOf: () => 5,
    us: (w) => w
  };

  const win = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { Llama, Mlx } },
    localStorage: ls,
    SMD_MAIK_MODELS: {
      PACKS: {
        "maik-clinical-compact": { label: "MAiK Clinical Compact", nCtx: 4096, nPredict: 512, noThink: true }
      },
      caps: () => ({ kb: true }),
      pathFor: async () => "/docs/maik-models/clinical-compact.gguf",
      totalBytes: () => totalBytes,
      mlxReady: () => mlxReady,
      mlxBytes: () => 2.6e9,
      mlxPaths: async () => ({ files: { "config.json": "/docs/maik-models/config.json" } })
    }
  };

  if (withBook) {
    win.SMD_MAIK_RAG = require("../kb/ai/maik-lite-rag.js");
    win.SMD_MAIK_GROUND = require("../kb/ai/maik-grounding.js");
    win.SMD_MAIK_KB_STORE = {
      loadBook: () => {
        now += bookDelayMs;
        return Promise.resolve(book);
      },
      releaseSearch: async () => {}
    };
  }

  new Function("window", "localStorage", "Date", LOCAL_SRC)(win, ls, FakeDate);
  // Let boot probeDebug() settle before counting answer()-specific L.available() calls.
  await Promise.resolve();
  bootDone = true;
  return { L: win.SMD_MAIK_LOCAL, ls, getAvailCalls: () => availCalls };
}

test("flag off: lastDiag() is null and answer() adds no diag or extra available() calls", async () => {
  const { L, getAvailCalls } = await loadEnv({
    diagFlag: null,
    mlxReady: true,
    memSeq: [{ availableMemory: 5.1e9 }],
    streamEvents: [{ text: "Aspirin 300 mg stat.", count: 1 }]
  });
  assert.equal(L.lastDiag(), null);
  const r = await L.answer({ question: "Treatment of STEMI?" }, { pack: "maik-clinical-compact" }, () => {});
  assert.ok(!r.error);
  assert.equal(r.diag, undefined);
  assert.equal(L.lastDiag(), null);
  // Only the single preflight L.available() inside ensureLoaded ran.
  assert.equal(getAvailCalls(), 1);
});

test("flag on: MLX run collects engine, book, load, prefill, first word, tok/s, tokens, memory, pack", async () => {
  const { L, ls } = await loadEnv({
    diagFlag: "1",
    mlxReady: true,
    withBook: true,
    bookDelayMs: 400,
    loadDelayMs: 1200,
    prefillDelayMs: 1900,
    memSeq: [
      { availableMemory: 5.1e9, memoryIsHardLimit: true }, // before search
      { availableMemory: 5.0e9, memoryIsHardLimit: true }, // ensureLoaded preflight
      { availableMemory: 4.3e9, memoryIsHardLimit: true }  // after answer
    ],
    streamEvents: [
      { text: "Aspirin ", count: 1, dt: 0 },
      { text: "300 ", count: 28, dt: 2500 },
      { text: "mg.", count: 29, dt: 2500 }
    ]
  });

  const r = await L.answer({ question: "STEMI management?" }, { pack: "maik-clinical-compact" }, () => {});
  assert.ok(!r.error, JSON.stringify(r));

  const d = L.lastDiag();
  assert.ok(d && typeof d === "object");
  assert.equal(d.engine, "mlx");
  assert.equal(d.mlxFallback, false);
  assert.equal(d.pack, "maik-clinical-compact");
  assert.equal(d.bookMs, 400);
  assert.equal(d.loadMs, 1200);
  assert.equal(d.prefillMs, 1900);
  assert.equal(d.firstWordMs, 3100);
  assert.equal(d.tokens, 58);
  assert.equal(d.tokPerSec, 11.4); // 57 tokens over 5.0 s = 11.4 tok/s
  assert.equal(d.memBefore, 5.1e9);
  assert.equal(d.memAfter, 4.3e9);

  const line = L.formatDiag(d);
  assert.match(line, /^Engine mlx \| maik-clinical-compact \| load 1\.2 s \| prefill 1\.9 s \| first word 3\.1 s \| 11\.4 tok\/s \| 58 tokens \| memory 5\.1 to 4\.3 GB free \| knowledge base 0\.4 s$/);
  assert.ok(!/NaN|undefined|null/.test(line), line);

  // Turning flag off hides lastDiag()
  ls.setItem("smd_maik_diag", "0");
  assert.equal(L.lastDiag(), null);
});

test("flag on: warm model reports loadMs = 0 and prefillMs === firstWordMs", async () => {
  const { L } = await loadEnv({
    diagFlag: "1",
    mlxReady: true,
    loadDelayMs: 1000,
    prefillDelayMs: 800,
    memSeq: [{ availableMemory: 4.5e9 }],
    streamEvents: [
      { text: "Hello ", count: 1, dt: 0 },
      { text: "doctor.", count: 5, dt: 500 }
    ]
  });
  await L.answer({ question: "STEMI?" }, { pack: "maik-clinical-compact" }, () => {});
  assert.equal(L.lastDiag().loadMs, 1000);

  await L.answer({ question: "Dose of aspirin?" }, { pack: "maik-clinical-compact" }, () => {});
  const warm = L.lastDiag();
  assert.equal(warm.loadMs, 0);
  assert.equal(warm.prefillMs, 800);
  assert.equal(warm.firstWordMs, 800);
  assert.equal(warm.tokPerSec, 10);
  assert.match(L.formatDiag(warm), /\| load 0 s \| prefill 0\.8 s \| first word 0\.8 s \|/);
});

test("flag on: MLX fallback reports engine llama + mlx fallback; subsequent turn stays llama without fallback note", async () => {
  const { L } = await loadEnv({
    diagFlag: "1",
    mlxReady: true,
    mlxLoadFails: true,
    mlxFailDelayMs: 200,
    loadDelayMs: 800,
    prefillDelayMs: 1000,
    // 3.1 GB passes MLX/Llama preflight while staying below the 8K threshold so loadAt(4096) runs once per engine.
    totalBytes: 2.2e9,
    memSeq: [{ availableMemory: 3.1e9, memoryIsHardLimit: true }],
    streamEvents: [
      { text: "First ", count: 1, dt: 0 },
      { text: "second.", count: 4, dt: 400 }
    ]
  });

  await L.answer({ question: "STEMI?" }, { pack: "maik-clinical-compact" }, () => {});
  const d1 = L.lastDiag();
  assert.equal(d1.engine, "llama");
  assert.equal(d1.mlxFallback, true);
  assert.equal(d1.loadMs, 1000);
  assert.equal(d1.prefillMs, 1000);
  assert.equal(d1.firstWordMs, 2000);
  const line1 = L.formatDiag(d1);
  assert.match(line1, /Engine llama \(mlx fallback\)/);

  // Next answer: already on llama, did not fall back during this answer
  await L.answer({ question: "NSTEMI?" }, { pack: "maik-clinical-compact" }, () => {});
  const d2 = L.lastDiag();
  assert.equal(d2.engine, "llama");
  assert.equal(d2.mlxFallback, false);
  assert.equal(d2.loadMs, 0);
  assert.doesNotMatch(L.formatDiag(d2), /mlx fallback/);
});

test("flag on: unknown memory (0 or missing) is omitted cleanly without NaN or undefined", async () => {
  const { L } = await loadEnv({
    diagFlag: "1",
    mlxReady: false,
    prefillDelayMs: 500,
    memSeq: [{ availableMemory: 0 }, {}, { availableMemory: 0 }],
    streamEvents: [{ text: "Only one token.", count: 1, dt: 0 }]
  });
  await L.answer({ question: "STEMI?" }, { pack: "maik-clinical-compact" }, () => {});
  const d = L.lastDiag();
  assert.equal(d.engine, "llama");
  assert.equal(d.memBefore, null);
  assert.equal(d.memAfter, null);
  assert.equal(d.tokPerSec, null); // single event, 0ms decode interval -> omitted
  const line = L.formatDiag(d);
  assert.doesNotMatch(line, /memory/i);
  assert.doesNotMatch(line, /tok\/s/i);
  assert.doesNotMatch(line, /book/i);
  assert.doesNotMatch(line, /NaN|undefined|null/);
});

test("home.js gates diagnostic DOM line on smd_maik_diag and strips .maik-diag from copy/save/export", () => {
  assert.match(HOME_SRC, /function maikDiagOn\(\)\s*\{[\s\S]*?smd_maik_diag[\s\S]*?=== "1"/);
  assert.match(HOME_SRC, /maikDiagOn\(\)\s*&&\s*r\s*&&\s*!r\.error\s*&&\s*r\.engine === "local"/);
  assert.match(HOME_SRC, /_de\.className = "maik-diag"/);
  const stripped = HOME_SRC.match(/\.maik-diag/g) || [];
  assert.equal(stripped.length, 4, "expected .maik-diag stripped in all 4 export/copy/save paths");
});
