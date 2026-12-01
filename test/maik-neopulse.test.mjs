/* test/maik-neopulse.test.mjs — unit + setting + routing tests for NeoPulse (2026-12-01). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LOCAL_SRC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
const ENGINE_SRC = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");
const MODELS_SRC = readFileSync(new URL("../maik-models.js", import.meta.url), "utf8");
const REASONING_SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const HOME_SRC = readFileSync(new URL("../home.js", import.meta.url), "utf8");

function makeLS() {
  const m = new Map();
  return {
    _m: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  };
}

function loadLocal(opts = {}) {
  const calls = { generate: [], load: 0, cancel: 0, bookLoad: 0, ner: 0, embed: 0, statuses: [] };
  const Llama = {
    available: async () => ({ available: true, loaded: !opts.loadDelayMs }),
    load: async () => {
      calls.load++;
      if (opts.loadDelayMs) await new Promise((r) => setTimeout(r, opts.loadDelayMs));
      return { loaded: true };
    },
    generate: async (o) => {
      calls.generate.push(o);
      if (opts.hang) return new Promise(() => {});
      if (opts.genDelayMs) await new Promise((r) => setTimeout(r, opts.genDelayMs));
      if (opts.rejectWith) throw new Error(opts.rejectWith);
      if (opts.errorReply) return { error: opts.errorReply };
      return { text: opts.reply != null ? opts.reply : "", ms: 10 };
    },
    embed: async () => { calls.embed++; throw new Error("embed must not be called"); },
    cancel: async () => { calls.cancel++; return {}; },
    release: async () => ({ released: true }),
    addListener: () => ({ remove: () => {} })
  };
  const ls = makeLS();
  const win = {
    Capacitor: { isNativePlatform: () => true, Plugins: { Llama } },
    localStorage: ls,
    CustomEvent: function (name, init) { return { type: name, detail: init && init.detail }; },
    dispatchEvent: (ev) => { if (ev && ev.type === "maik:local-status") calls.statuses.push(ev.detail); },
    SMD_MAIK_KB_STORE: {
      loadBook: () => { calls.bookLoad++; throw new Error("loadBook must not be called"); },
      warm: () => { calls.bookLoad++; return Promise.resolve(null); },
      releaseSearch: async () => {}
    },
    SMD_OPENMED_NER: {
      status: () => ({ ok: true }),
      drugNames: async () => { calls.ner++; throw new Error("NER must not be called"); }
    },
    SMD_MAIK_MODELS: {
      PACKS: { "maik-lite": { label: "MAiK Lite", nCtx: 4096, nPredict: 512, noThink: true } },
      pathFor: async () => "/tmp/maik-lite.gguf",
      totalBytes: () => 1e9
    }
  };
  new Function("window", "localStorage", LOCAL_SRC)(win, ls);
  return { L: win.SMD_MAIK_LOCAL, calls, ls };
}

function loadEngineEnv(opts = {}) {
  const ls = makeLS();
  const calls = { fetch: [], cloud: [], retrieve: [], loadBook: 0, ner: 0, embed: 0, generate: [] };
  const Llama = {
    available: async () => ({ available: true, loaded: true, debugBuild: true, availableMemory: 0 }),
    load: async () => ({ loaded: true }),
    generate: async (o) => {
      calls.generate.push(o);
      return { text: opts.reply || "**Amoxicillin 500 mg** orally three times daily for 5 days.\n\n### Alternative\n- **Doxycycline 100 mg** twice daily for 7 days.", ms: 10 };
    },
    embed: async () => { calls.embed++; throw new Error("embed must not be called"); },
    cancel: async () => ({}),
    release: async () => ({ released: true }),
    addListener: () => ({ remove: () => {} })
  };
  const Filesystem = {
    stat: async () => ({ uri: "file:///tmp/maik-lite.gguf", size: 1e9 }),
    getUri: async () => ({ uri: "file:///tmp/maik-lite.gguf" })
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Filesystem, Llama } },
    localStorage: ls,
    navigator: { onLine: opts.onLine !== false },
    AI_PROXY: "https://stewardmd.in/api/ai",
    location: { search: "", protocol: "https:", hostname: "stewardmd.in" },
    addEventListener() {},
    document: { querySelector: () => null },
    fetch: async (url, init) => {
      const u = String(url);
      const body = init && init.body ? JSON.parse(init.body) : null;
      calls.fetch.push({ url: u, body });
      if (u.endsWith("/research") && body && body.snippetsOnly) {
        if (opts.searchResponse) return { ok: true, json: async () => opts.searchResponse };
        return {
          ok: true,
          json: async () => ({
            sources: [
              { title: "CDC CAP", url: "https://www.cdc.gov/cap", site: "CDC", snippet: "Amoxicillin 500 mg TID 5 days." },
              { title: "NICE CAP", url: "https://www.nice.org.uk/cap", site: "NICE", snippet: "Doxycycline 100 mg BD 7 days." }
            ],
            top: { url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "Amoxicillin 500 mg orally three times daily for 5 days." },
            tops: [
              { url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "Amoxicillin 500 mg orally three times daily for 5 days." },
              { url: "https://www.nice.org.uk/cap", title: "NICE CAP", site: "NICE", text: "Doxycycline 100 mg twice daily for 7 days if penicillin allergic." }
            ]
          })
        };
      }
      calls.cloud.push({ url: u, body });
      return { ok: true, json: async () => ({}) };
    },
    SMD_PRO: { isProSync: () => true, proKnown: () => true },
    SMD_MAIK_KB_STORE: {
      loadBook: () => { calls.loadBook++; throw new Error("loadBook must not be called"); },
      warm: () => { calls.loadBook++; return Promise.resolve(null); }
    },
    SMD_OPENMED_NER: { status: () => ({ ok: true }), drugNames: async () => { calls.ner++; throw new Error("ner must not be called"); } },
    SMD_MAIK_BOOK_VEC: { available: () => true, queryVec: async () => { calls.retrieve.push("queryVec"); throw new Error("queryVec must not be called"); } }
  };
  win.window = win;
  const rsStart = REASONING_SRC.indexOf("researchSnippets: function");
  const rsEnd = REASONING_SRC.indexOf("\n    },", rsStart) + 6;
  const rsSnippet = REASONING_SRC.slice(rsStart, rsEnd);
  win.SMD_AI = new Function(
    "fetch",
    "function aiBase(){return 'https://stewardmd.in/api/ai';} function aiOn(){return true;} function aiHeaders(){return Promise.resolve({'Content-Type':'application/json'});} function raceTimeout(p,ms,fb){return Promise.race([p,new Promise(function(r){var t=setTimeout(function(){r(fb);},ms);if(t&&t.unref)t.unref();})]);} return {" +
    "explain:function(){calls.cloud.push('explain');return Promise.resolve({});}," +
    "explainGrounded:function(){calls.cloud.push('explainGrounded');return Promise.resolve({});}," +
    "explainGroundedStream:function(){calls.cloud.push('explainGroundedStream');return Promise.resolve({});}," +
    "refine:function(){calls.cloud.push('refine');return Promise.resolve({});}," +
    "vivaJudge:function(){calls.cloud.push('vivaJudge');return Promise.resolve({});}," +
    "extract:function(){calls.cloud.push('extract');return Promise.resolve({});}," +
    "research:function(q,m){calls.cloud.push(['research',q,m]);return Promise.resolve({});}," +
    rsSnippet +
    "};"
  )((u, i) => win.fetch(u, i));
  new Function("window", "localStorage", "navigator", MODELS_SRC)(win, ls, win.navigator);
  new Function("window", "localStorage", "navigator", LOCAL_SRC)(win, ls, win.navigator);
  const origRet = win.SMD_MAIK_LOCAL.retrieveGrounding;
  win.SMD_MAIK_LOCAL.retrieveGrounding = (...a) => { calls.retrieve.push(a); return origRet.apply(null, a); };
  new Function("window", "localStorage", "navigator", ENGINE_SRC)(win, ls, win.navigator);

  const M = win.SMD_MAIK_MODELS, E = win.SMD_MAIK_ENGINE;
  M.setDevice({ platform: "android", ramGB: 8, at: 1 });
  ls.setItem("smd_maik_pack_maik-lite", "1");
  ls.setItem("smd_maik_packsha_maik-lite", M.PACKS["maik-lite"].files[0].sha256);
  ls.setItem("smd_maik_local_bypass", "1");
  M.setActivePack("maik-lite");
  E.install();
  E.setPref("local");
  return { win, M, E, L: win.SMD_MAIK_LOCAL, ls, calls };
}

test("NeoPulse setting defaults OFF, toggles smd_maik_neopulse, keeps ragLinked intact, and labels chip", () => {
  const { E, ls } = loadEngineEnv();
  assert.equal(E.KEY_NEOPULSE, "smd_maik_neopulse");
  assert.equal(E.NEOPULSE_LABEL, "NeoPulse");
  assert.equal(E.neopulseOn(), false);
  assert.equal(E.chipLabel(), "MAiK Lite");

  E.setRagLinked(true);
  assert.equal(E.setNeopulse(true), true);
  assert.equal(ls.getItem("smd_maik_neopulse"), "1");
  assert.equal(E.ragLinked(), true, "turning NeoPulse on does not overwrite saved KB setting");
  assert.equal(E.chipLabel(), "MAiK Lite \u00b7 NeoPulse");

  E.setPref("cloud");
  assert.equal(E.chipLabel(), "MaiK Cloud");
  E.setPref("rag");
  assert.match(E.chipLabel(), /MaiK Edge|KB only/);

  E.setPref("local");
  assert.equal(E.setNeopulse(false), false);
  assert.equal(ls.getItem("smd_maik_neopulse"), null);
  assert.equal(E.ragLinked(), true, "turning NeoPulse off preserves prior KB setting");
  assert.equal(E.chipLabel(), "MAiK Lite");
});

test("webPolish multi-source checks numbers and drugs across ALL sources, allows ChatGPT-style formatting, ends with From <site1>, <site2>.", async () => {
  const { L, calls } = loadLocal({
    reply: "**Amoxicillin 500 mg** three times daily for 5 days is first-line.\n\n### Penicillin allergy\n- Use **doxycycline 100 mg** twice daily for 7 days."
  });
  const tops = [
    { url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "First-line outpatient therapy is amoxicillin 500 mg three times daily for 5 days." },
    { url: "https://www.nice.org.uk/cap", title: "NICE CAP", site: "NICE", text: "For penicillin allergy, offer doxycycline 100 mg twice daily for 7 days." },
    { url: "https://www.idsociety.org/cap", title: "IDSA CAP", site: "CDC", text: "Reassess clinically at 48 hours." }
  ];
  const res = await L.webPolish("CAP treatment?", tops, { pack: "maik-lite", depth: "concise" });
  assert.equal(res.polished, true);
  assert.match(res.text, /^\*\*Amoxicillin 500 mg\*\*/);
  assert.match(res.text, /### Penicillin allergy/);
  assert.match(res.text, /From CDC, NICE\.$/);
  assert.equal(res.sources.length, 3);
  assert.equal(calls.generate[0].nPredict, 500);
  assert.equal(calls.bookLoad, 0);
  assert.equal(calls.ner, 0);
  assert.equal(calls.embed, 0);

  // Number absent from ALL sources still triggers fallback
  const badNum = loadLocal({ reply: "Give amoxicillin 875 mg twice daily." });
  const rBad = await badNum.L.webPolish("CAP?", tops, { pack: "maik-lite", depth: "brief" });
  assert.equal(rBad.polished, false);
  assert.match(rBad.text, /From CDC, NICE\.$/);
  assert.ok(!rBad.text.includes("875"));

  // Disallowed formatting (links, HTML, code fences, JSON, KB claim) still rejected
  for (const bad of [
    "See [CDC](https://www.cdc.gov/cap) for amoxicillin 500 mg.",
    "<div>Amoxicillin 500 mg</div>",
    "```\namoxicillin 500 mg\n```",
    '{"dose":"500 mg"}',
    "From StewardMD Knowledge Base: amoxicillin 500 mg."
  ]) {
    const check = L.webPolishCheck(bad, tops.map((t) => t.text).join("\n\n"));
    assert.equal(check.ok, false, "should reject: " + bad);
  }
});

test("webPolish depth caps follow Short ~250, Balanced ~500, Detailed ~800", async () => {
  for (const [depth, expected] of [["brief", 250], ["concise", 500], ["detailed", 800]]) {
    const { L, calls } = loadLocal({ reply: "Amoxicillin 500 mg for 5 days." });
    await L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", depth });
    assert.equal(calls.generate[0].nPredict, expected, `depth=${depth} -> nPredict=${expected}`);
  }
});

test("webPolish timeout starts AFTER ensureLoaded finishes (slow cold load does not trigger premature fallback)", async () => {
  // Cold load takes 120ms, timeoutMs is 45ms, generate takes 5ms -> MUST succeed without fallback!
  const slowLoad = loadLocal({
    loadDelayMs: 120,
    genDelayMs: 5,
    reply: "**Amoxicillin 500 mg** for 5 days."
  });
  const res = await slowLoad.L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", timeoutMs: 45 });
  assert.equal(slowLoad.calls.load, 1);
  assert.equal(slowLoad.calls.generate.length, 1);
  assert.equal(slowLoad.calls.cancel, 0);
  assert.equal(res.polished, true, "slow cold load must not eat the post-load generation timeout");
  assert.deepEqual(slowLoad.calls.statuses.map((s) => s.stage), ["loading", "writing"]);

  // Hanging generation after load STILL times out and cancels cleanly
  const hangGen = loadLocal({ loadDelayMs: 20, hang: true });
  const rHang = await hangGen.L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", timeoutMs: 30 });
  assert.equal(hangGen.calls.load, 1);
  assert.equal(hangGen.calls.cancel, 1);
  assert.equal(rHang.polished, false);
});

test("routing with NeoPulse ON makes 1 researchSnippets (fetchTop+topCount:3), 1 generate, ZERO Gemini/retrieveGrounding/loadBook/queryVec/NER", async () => {
  const { win, E, calls } = loadEngineEnv();
  E.setNeopulse(true);

  const res = await win.SMD_AI.research("outpatient CAP treatment", undefined, [{ q: "CAP", a: "prior" }], { depth: "concise", neopulse: true });
  assert.equal(res.engine, "local");
  assert.equal(res.mode, "web-polish");
  assert.equal(res.polished, true);
  assert.match(res.text, /From CDC, NICE\.$/);

  assert.equal(calls.fetch.length, 1);
  assert.equal(calls.fetch[0].body.snippetsOnly, true);
  assert.equal(calls.fetch[0].body.fetchTop, true);
  assert.equal(calls.fetch[0].body.topCount, 3);
  assert.equal(calls.generate.length, 1);
  assert.equal(calls.generate[0].nPredict, 500);
  assert.equal(calls.cloud.length, 0);
  assert.equal(calls.retrieve.length, 0);
  assert.equal(calls.loadBook, 0);
  assert.equal(calls.ner, 0);
  assert.equal(calls.embed, 0);
});

test("NeoPulse untrusted-only or offline returns fallback error for home.js to answer locally", async () => {
  const untrusted = loadEngineEnv({
    searchResponse: {
      sources: [{ title: "Blog", url: "https://example.com/a", site: "example.com", snippet: "bad", untrusted: true }],
      top: null,
      tops: []
    }
  });
  untrusted.E.setNeopulse(true);
  const ru = await untrusted.win.SMD_AI.research("CAP?", undefined, [], { neopulse: true });
  assert.equal(ru.error, "no-results");
  assert.equal(ru.reason, "no-trusted");
  assert.equal(untrusted.calls.generate.length, 0);

  const offline = loadEngineEnv({ onLine: false });
  offline.E.setNeopulse(true);
  const ro = await offline.win.SMD_AI.research("CAP?", undefined, [], { neopulse: true });
  assert.equal(ro.error, "offline");
  assert.equal(offline.calls.fetch.length, 0);
});

test("home.js routes normal questions through NeoPulse when active, skips web for case/image/offline with notice", () => {
  assert.match(HOME_SRC, /function maikNeopulseActive\(\)/);
  assert.match(HOME_SRC, /if \(maikNeopulseActive\(\)\)/);
  assert.match(HOME_SRC, /active \|\| _hasImg/);
  assert.match(HOME_SRC, /maikRunResearch\([^)]*neopulse:\s*true/);
  assert.match(HOME_SRC, /"Searching the web"/);
  assert.match(HOME_SRC, /"Loading MaiK"/);
  assert.match(HOME_SRC, /"Writing"/);
  assert.match(HOME_SRC, /maik-np-notice/);
});
