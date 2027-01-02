/* test/maik-neopulse.test.mjs — unit + setting + routing tests for NeoPulse (2026-12-01). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LOCAL_SRC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
const ENGINE_SRC = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");
const MODELS_SRC = readFileSync(new URL("../maik-models.js", import.meta.url), "utf8");
const REASONING_SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const HOME_SRC = readFileSync(new URL("../home.js", import.meta.url), "utf8");
const SCOPE_SRC = readFileSync(new URL("../kb/ai/maik-scope.js", import.meta.url), "utf8");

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
  let tokenListener = null;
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
      if (opts.streamChunks && tokenListener) {
        for (const ch of opts.streamChunks) {
          await new Promise((r) => setTimeout(r, opts.chunkDelayMs || 10));
          tokenListener({ text: ch });
        }
        return { text: opts.streamChunks.join(""), ms: 15 };
      }
      if (opts.genDelayMs) await new Promise((r) => setTimeout(r, opts.genDelayMs));
      if (opts.rejectWith) throw new Error(opts.rejectWith);
      if (opts.errorReply) return { error: opts.errorReply };
      return { text: opts.reply != null ? opts.reply : "", ms: 10 };
    },
    embed: async () => { calls.embed++; throw new Error("embed must not be called"); },
    cancel: async () => { calls.cancel++; return {}; },
    release: async () => ({ released: true }),
    addListener: (_ev, fn) => { tokenListener = fn; return { remove: () => { tokenListener = null; } }; }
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
  new Function("window", "localStorage", "navigator", SCOPE_SRC)(win, ls, win.navigator);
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

test("webPolish depth caps: legacy (250/500/800) and NeoPulse (Short 150, Balanced 350, Detailed 700)", async () => {
  for (const [depth, expected] of [["brief", 250], ["concise", 500], ["detailed", 800]]) {
    const { L, calls } = loadLocal({ reply: "Amoxicillin 500 mg for 5 days." });
    await L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", depth });
    assert.equal(calls.generate[0].nPredict, expected, `legacy depth=${depth} -> nPredict=${expected}`);
  }
  for (const [depth, expected] of [["brief", 150], ["concise", 350], ["detailed", 700]]) {
    const { L, calls } = loadLocal({ reply: "Amoxicillin 500 mg for 5 days." });
    await L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", depth, neopulse: true });
    assert.equal(calls.generate[0].nPredict, expected, `neopulse depth=${depth} -> nPredict=${expected}`);
    assert.match(calls.generate[0].system, /You are given the user's QUESTION and up to two web SOURCES/);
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
  assert.deepEqual(slowLoad.calls.statuses.map((s) => s.stage), ["thinking", "writing"]);

  // Hanging generation after load STILL times out and cancels cleanly
  const hangGen = loadLocal({ loadDelayMs: 20, hang: true });
  const rHang = await hangGen.L.webPolish("CAP?", { url: "https://cdc.gov/x", site: "CDC", text: "Amoxicillin 500 mg for 5 days." }, { pack: "maik-lite", timeoutMs: 30 });
  assert.equal(hangGen.calls.load, 1);
  assert.equal(hangGen.calls.cancel, 1);
  assert.equal(rHang.polished, false);
});

test("routing with NeoPulse ON makes 1 researchSnippets (fetchTop+topCount:2), 1 generate, ZERO Gemini/retrieveGrounding/loadBook/queryVec/NER", async () => {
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
  assert.equal(calls.fetch[0].body.topCount, 2);
  assert.equal(calls.generate.length, 1);
  assert.equal(calls.generate[0].nPredict, 350);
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

test("NeoPulse footer discLabel says web-sourced only when web answer shown, and says found no web source on none", () => {
  const { E } = loadEngineEnv();
  E.setNeopulse(true);
  assert.ok(!/web-sourced/i.test(E.discLabel()), "idle NeoPulse does not claim web-sourced before an answer: " + E.discLabel());

  E.syncDisc("web");
  assert.equal(E.discLabel(), "On-device \u00b7 NeoPulse (web-sourced), verify independently");

  E.syncDisc("none");
  assert.equal(E.discLabel(), "On-device \u00b7 NeoPulse found no web reference");

  E.syncDisc("local");
  assert.ok(!/web-sourced/i.test(E.discLabel()), "bypassed local turn does not claim web-sourced: " + E.discLabel());

  E.syncDisc(null);
  assert.ok(!/web-sourced/i.test(E.discLabel()), "reset clears web-sourced");
});

test("cleanWebText + webPolish drops bibliography/citation lines and selects question-relevant sentences", async () => {
  const { L } = loadLocal({
    reply: "**Hippocrates of Kos** is known as the father of medicine for establishing medicine as a rational profession."
  });
  const bibPage = [
    "Aphorismorum Hippocrates sectiones septem. Translated and edited by Francois Rabelais. Lyon, 1543.",
    "Printed for the Sydenham Society, London, 1849.",
    "The Genuine Works of Hippocrates, 1849.",
    "Smith J, Jones K, Brown L, et al. Classical Medical Texts. Oxford University Press, 1995.",
    "Hippocratic Corpus Studies. ISBN 978-0-19-814000-0.",
    "1. Adams F. Works of Hippocrates. doi:10.1000/hippocrates.1849.",
    "Historical reception across medieval Europe spanned several centuries of commentary and translation.",
    "Manuscripts were copied in monasteries throughout the Mediterranean basin and preserved in libraries.",
    "Hippocrates of Kos is widely regarded as the father of medicine because he separated medicine from superstition and established it as a clinical discipline.",
    "His clinical observations emphasized careful bedside examination of symptoms and prognosis."
  ].join("\n");

  const selected = L.cleanWebText(bibPage, 900, "Who is the father of medicine?");
  assert.ok(!/Translated|Printed for|Sydenham Society|Oxford University Press|ISBN|doi:|et al\.|1543|1849|1995/i.test(selected), "bibliography dropped: " + selected);
  assert.match(selected, /father of medicine/i);

  const res = await L.webPolish("Who is the father of medicine?", [
    { url: "https://nih.gov/hippocrates", site: "NIH", text: bibPage },
    { url: "https://who.int/history", site: "WHO", text: "Public health history spans ancient Greece and modern epidemiology." }
  ], { pack: "maik-lite" });
  assert.equal(res.polished, true);
  assert.match(res.text, /father of medicine/i);
  assert.ok(!/Sydenham|Rabelais|1543/i.test(res.text));

  // Normal clinical page: dosing buried after 1500 chars of epidemiology is selected for dosing question
  const intro = "Community-acquired pneumonia remains a leading cause of hospitalization worldwide across seasonal peaks. ".repeat(16);
  const clinicalPage = intro + "\nFirst-line outpatient antibiotic therapy in healthy adults is amoxicillin 500 mg orally three times daily for 5 days.\nFor penicillin-allergic adults, doxycycline 100 mg twice daily is an effective alternative.";
  const clinSel = L.cleanWebText(clinicalPage, 900, "First-line antibiotic dose for adult community acquired pneumonia");
  assert.match(clinSel, /amoxicillin 500 mg/i);
  assert.ok(clinSel.length <= 900);

  // When nothing scores, falls back to cleaned text as today
  const fb = L.cleanWebText("Amoxicillin 500 mg orally three times daily for 5 days.", 900, "completely unrelated zebra query");
  assert.equal(fb, "Amoxicillin 500 mg orally three times daily for 5 days.");
});

test("home.js routes normal questions through NeoPulse when active, shows no-guess card on no-result/offline, and bypasses once on click", () => {
  assert.match(HOME_SRC, /function maikNeopulseActive\(\)/);
  assert.match(HOME_SRC, /if \(maikNeopulseActive\(\)\)/);
  assert.match(HOME_SRC, /active \|\| _hasImg/);
  assert.match(HOME_SRC, /maikRunResearch\([^)]*neopulse:\s*true/);
  assert.match(HOME_SRC, /"Searching the web"/);
  assert.match(HOME_SRC, /"Thinking"/);
  assert.match(HOME_SRC, /"Writing"/);
  assert.match(HOME_SRC, /NeoPulse answers medical questions only\./);
  assert.match(HOME_SRC, /maik-np-notice/);
  assert.match(HOME_SRC, /No trusted web reference found, so I did not guess\./);
  assert.match(HOME_SRC, /Answer from MaiK\\?'s own knowledge/);
  assert.match(HOME_SRC, /data-maik-np-fallback/);
  assert.match(HOME_SRC, /syncDisc\("none"\)/);
  assert.match(HOME_SRC, /syncDisc\([^)]*"web"/);
});

test("Task 7: NeoPulse medical-only gate refuses non-medical locally with ZERO web/Llama calls and allows medical/news/follow-up", async () => {
  const { win, E, calls } = loadEngineEnv();
  E.setNeopulse(true);

  for (const bad of ["Who is cm of Tamil Nadu", "Did delimitation bill pass", "best biryani in Hyderabad"]) {
    calls.fetch.length = 0;
    calls.generate.length = 0;
    const r = await win.SMD_AI.research(bad, undefined, [], { neopulse: true });
    assert.equal(r.blocked, true, "must block: " + bad);
    assert.equal(r.error, "non-medical");
    assert.equal(r.message, "NeoPulse answers medical questions only.");
    assert.equal(calls.fetch.length, 0, "no web call for: " + bad);
    assert.equal(calls.generate.length, 0, "no model call for: " + bad);
  }

  for (const good of [
    ["latest FDA drug safety communication", []],
    ["recent CDSCO recall", []],
    ["first-line antibiotic for CAP", []],
    ["When did that happen", [{ q: "What is ESBL?", a: "Extended-spectrum beta-lactamases." }]]
  ]) {
    assert.equal(E.isNeoPulseMedical(good[0], good[1]), true, "must allow: " + good[0]);
  }
});

test("Task 6 & Task 8: streaming emits Thinking -> Writing, delivers multiple deltas, replaces on check failure, and formats page date", async () => {
  const deltas = [];
  const { L, calls } = loadLocal({
    streamChunks: ["First ", "line ", "amoxicillin 500 mg ", "for 5 days."],
    chunkDelayMs: 75
  });
  const res = await L.webPolish(
    "CAP dose?",
    { url: "https://www.cidrap.umn.edu/cap", site: "cidrap.umn.edu", date: "2026-12-02", text: "Give amoxicillin 500 mg for 5 days." },
    { pack: "maik-lite", neopulse: true },
    (acc) => deltas.push(acc)
  );
  assert.equal(res.polished, true);
  assert.equal(calls.generate[0].stream, true);
  assert.deepEqual(calls.statuses.map((s) => s.stage), ["thinking", "writing"]);
  assert.ok(deltas.length >= 2, "expected multiple streaming deltas, got " + deltas.length);
  assert.match(res.text, /From cidrap\.umn\.edu, 2 Dec 2026\.$/);

  // Check failure after streaming -> fallback includes "Shown from the source text to keep numbers exact."
  const badStream = loadLocal({
    streamChunks: ["Give ", "amoxicillin ", "875 mg."],
    chunkDelayMs: 75
  });
  const badRes = await badStream.L.webPolish(
    "CAP dose?",
    { url: "https://cdc.gov/cap", site: "CDC", text: "Give amoxicillin 500 mg orally for 5 days." },
    { pack: "maik-lite", neopulse: true },
    () => {}
  );
  assert.equal(badRes.polished, false);
  assert.equal(badRes.checkFailed, true);
  assert.match(badRes.text, /500 mg/);
  assert.match(badRes.text, /Shown from the reference text to keep numbers exact\./);
  assert.ok(!badRes.text.includes("875"));
});

test("Task 9 & Task 11: client rejects PMC interstitial and guards incomplete treatment answers (CAP & organophosphate)", async () => {
  const { L } = loadLocal();
  const pmc = "Checking your browser before accessing pmc.ncbi.nlm.nih.gov ... Click here if you are not automatically redirected after 5 seconds";
  assert.equal(L.isJunkWebPage(pmc), true);
  assert.equal(L.cleanWebText(pmc, 1200, "paracetamol adult dose"), "");

  // CAP treatment question where CDC source only had table intro (no antibiotics/doses)
  const capNoTx = loadLocal({
    reply: "The table below outlines the most recent guidance for outpatient community-acquired pneumonia."
  });
  const rCap = await capNoTx.L.webPolish(
    "first-line antibiotic for CAP in adults treated as outpatients",
    { url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "The table below outlines the most recent guidance for outpatient community-acquired pneumonia." },
    { pack: "maik-lite", neopulse: true }
  );
  assert.equal(rCap.incomplete, true);
  assert.equal(rCap.polished, false);
  assert.equal(rCap.text, "The references I found did not include the treatment details.");
  assert.equal(rCap.sources.length, 1);

  // Organophosphate poisoning treatment question where source only had 0.5% hypochlorite decontamination (no atropine/pralidoxime)
  const opNoAntidote = loadLocal({
    reply: "Remove contaminated clothing and wash skin with soap and 0.5% hypochlorite solution."
  });
  const rOp = await opNoAntidote.L.webPolish(
    "How to treat organophosphate poisoning",
    { url: "https://www.who.int/op", title: "WHO OP", site: "WHO", text: "Remove contaminated clothing and wash skin with soap and 0.5% hypochlorite solution." },
    { pack: "maik-lite", neopulse: true }
  );
  assert.equal(rOp.incomplete, true);
  assert.equal(rOp.text, "The references I found did not include the treatment details.");
  assert.equal(rOp.sources[0].url, "https://www.who.int/op");
});

// iPhone 2026-12-02: web answers opened with "Per standard international guidelines," although the
// sources were two web pages; and a Short fallback printed whole page text.
test("NeoPulse: no invented guideline attribution; Short fallback stays short", async () => {
  const src = [{ url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "First-line outpatient therapy is amoxicillin 500 mg three times daily for 5 days." }];
  const { L } = loadLocal({ reply: "Per standard international guidelines, amoxicillin 500 mg three times daily for 5 days is first-line." });
  const res = await L.webPolish("CAP treatment?", src, { pack: "maik-lite", depth: "concise", neopulse: true });
  assert.equal(res.polished, true);
  assert.doesNotMatch(res.text, /^Per standard/);
  assert.match(res.text, /^\*?\*?Amoxicillin/i);

  const long = "Amoxicillin 500 mg three times daily for 5 days is first-line therapy for outpatients. ".repeat(20);
  const bad = loadLocal({ reply: "Give amoxicillin 875 mg twice daily." });
  const rb = await bad.L.webPolish("CAP?", [{ url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: long }], { pack: "maik-lite", depth: "brief", neopulse: true });
  assert.equal(rb.polished, false);
  assert.ok(rb.text.length < 700, "Short fallback trimmed, got " + rb.text.length);
});
