/* test/maik-web-polish.test.mjs — unit + routing tests for on-device webPolish (2026-12-01).
 *
 * Covers:
 * - cleanWebText (HTML, entities, markdown, nav/cookie boilerplate, raw JSON, code fences, trailing "...", ~2000-char sentence cut)
 * - webPolishCheck (numbers, unit-attached numbers, drug names, raw HTML/JSON/code/links/KB claims)
 * - webPolish fallbacks (empty output, number mismatch, drug mismatch, markup noise, timeout, error) with mocked Llama
 * - zero book/KB/NER/embed calls in webPolish
 * - routing on local engine (Research chip & composer Research toggle): zero Gemini/cloud calls, zero retrieveGrounding/loadBook
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanWebText as serverCleanWebText } from "../functions/_search.js";

const LOCAL_SRC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
const ENGINE_SRC = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");
const MODELS_SRC = readFileSync(new URL("../maik-models.js", import.meta.url), "utf8");
const REASONING_SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const HOME_SRC = readFileSync(new URL("../home.js", import.meta.url), "utf8");

function loadLocal(opts = {}) {
  const calls = { generate: [], cancel: 0, bookLoad: 0, ner: 0, embed: 0 };
  const Llama = {
    available: async () => ({ available: true, loaded: true }),
    load: async () => ({ loaded: true }),
    generate: async (o) => {
      calls.generate.push(o);
      if (opts.hang) return new Promise(() => {});
      if (opts.rejectWith) throw new Error(opts.rejectWith);
      if (opts.errorReply) return { error: opts.errorReply };
      return { text: opts.reply != null ? opts.reply : "", ms: 10 };
    },
    embed: async () => { calls.embed++; throw new Error("embed must not be called"); },
    cancel: async () => { calls.cancel++; return {}; },
    release: async () => ({ released: true }),
    addListener: () => ({ remove: () => {} })
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, Plugins: { Llama } },
    SMD_MAIK_KB_STORE: {
      loadBook: () => { calls.bookLoad++; throw new Error("loadBook must not be called"); },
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
  new Function("window", LOCAL_SRC)(win);
  return { L: win.SMD_MAIK_LOCAL, calls };
}

test("cleanWebText (client + server) strips HTML, entities, markdown, boilerplate, code, JSON, trailing ellipsis", () => {
  const dirty = [
    "Skip to main content",
    "Accept all cookies",
    "<!-- nav -->",
    "<nav><a href='https://cdc.gov'>Menu</a></nav>",
    "<script>alert(1)</script>",
    "## Outpatient Pneumonia &amp; Treatment",
    "Give **amoxicillin** 500&nbsp;mg three times daily for 5&#8211;7&nbsp;days &mdash; see [CDC guide](https://www.cdc.gov/pna).",
    "```js\nconsole.log('noise');\n```",
    "![logo](https://www.cdc.gov/logo.png)",
    "Privacy policy",
    "Read more..."
  ].join("\n");

  for (const fn of [loadLocal().L.cleanWebText, serverCleanWebText]) {
    const out = fn(dirty, 2000);
    assert.ok(!/<script|<nav|alert\(1\)|console\.log|Accept all cookies|Skip to main content|Privacy policy/.test(out), "junk stripped: " + out);
    assert.ok(!/&amp;|&nbsp;|&#8211;|&mdash;|\*\*|##|https?:\/\/|\.\.\.$|\u2014/.test(out), "markup/entities/ellipsis/em-dash stripped: " + out);
    assert.match(out, /Outpatient Pneumonia & Treatment/);
    assert.match(out, /Give amoxicillin 500 mg three times daily/);
    assert.equal(fn('{"results":[{"title":"x","snippet":"y"}]}', 2000), "", "raw JSON blob is rejected");
  }
});

test("cleanWebText trims to ~2000 chars at a sentence boundary", () => {
  const sentence = "Amoxicillin 500 mg orally three times daily is recommended for adults with mild community-acquired pneumonia. ";
  const longText = sentence.repeat(25); // ~2700 chars
  const { L } = loadLocal();
  const c1 = L.cleanWebText(longText, 2000);
  const c2 = serverCleanWebText(longText, 2000);
  assert.equal(c1, c2);
  assert.ok(c1.length <= 2000 && c1.length >= 1500, "length=" + c1.length);
  assert.ok(c1.endsWith("."), "cuts cleanly at sentence boundary: " + c1.slice(-30));
});

test("webPolishCheck enforces numbers, drug names, and clean output", () => {
  const { L } = loadLocal();
  const src = "Give amoxicillin 500 mg three times daily for 5 days. Alternative is doxycycline 100 mg twice daily; 0.5 g IV if unable to tolerate oral.";
  assert.equal(L.webPolishCheck("Amoxicillin 500mg three times daily for 5 days, or doxycycline 100 mg twice daily (.5 g IV).", src).ok, true);
  assert.equal(L.webPolishCheck("Amoxicillin 750 mg for 5 days.", src).reason, "number");
  assert.equal(L.webPolishCheck("Azithromycin 500 mg for 5 days.", src).reason, "drug");
  assert.equal(L.webPolishCheck("", src).reason, "empty");
  assert.equal(L.webPolishCheck("```json\n{}\n```", src).reason, "code-fence");
  assert.equal(L.webPolishCheck("<div>Amoxicillin 500 mg</div>", src).reason, "html-noise");
  assert.equal(L.webPolishCheck("See https://cdc.gov for amoxicillin 500 mg.", src).reason, "links");
  assert.equal(L.webPolishCheck("Verified against the StewardMD Knowledge Base: amoxicillin 500 mg.", src).reason, "kb-claim");
});

test("webPolish polishes top source via generateText only (no book/NER/embed), nPredict ~350, temp 0.1-0.2", async () => {
  const { L, calls } = loadLocal({
    reply: "For mild outpatient CAP, give amoxicillin 500 mg three times daily for 5 days."
  });
  const top = {
    url: "https://www.cdc.gov/pneumonia/treatment",
    title: "CDC Pneumonia Guidance",
    site: "CDC",
    text: "<p>For mild outpatient community-acquired pneumonia, give amoxicillin 500&nbsp;mg three times daily for 5 days...</p>"
  };
  const res = await L.webPolish("CAP outpatient treatment?", top, { pack: "maik-lite" });
  assert.equal(res.engine, "local");
  assert.equal(res.mode, "web-polish");
  assert.equal(res.polished, true);
  assert.match(res.text, /500 mg/);
  assert.match(res.text, /From CDC\.$/);
  assert.ok(!/StewardMD Knowledge Base/i.test(res.text));
  assert.deepEqual(res.sources, [{ title: "CDC Pneumonia Guidance", url: top.url, site: "CDC" }]);

  assert.equal(calls.generate.length, 1);
  assert.equal(calls.generate[0].nPredict, 350);
  assert.ok(calls.generate[0].temperature >= 0.1 && calls.generate[0].temperature <= 0.2);
  assert.equal(calls.bookLoad, 0);
  assert.equal(calls.ner, 0);
  assert.equal(calls.embed, 0);
});

test("webPolish falls back to cleaned source text on empty, number mismatch, drug mismatch, error, and timeout", async () => {
  const top = {
    url: "https://www.nice.org.uk/guidance/ng138",
    title: "NICE CAP",
    site: "NICE",
    text: "<div>Offer amoxicillin 500 mg three times daily for 5 days.</div><script>bad()</script>..."
  };
  const expectedClean = "Offer amoxicillin 500 mg three times daily for 5 days.";

  for (const cfg of [
    { name: "empty", opts: { reply: "   " } },
    { name: "number mismatch", opts: { reply: "Offer amoxicillin 875 mg twice daily for 5 days." } },
    { name: "drug mismatch", opts: { reply: "Offer clarithromycin 500 mg twice daily for 5 days." } },
    { name: "error reply", opts: { errorReply: "model failed" } },
    { name: "rejected promise", opts: { rejectWith: "native crash" } }
  ]) {
    const { L } = loadLocal(cfg.opts);
    const r = await L.webPolish("CAP dose?", top, { pack: "maik-lite" });
    assert.equal(r.polished, false, cfg.name + " should not mark polished");
    assert.equal(r.mode, "web-polish");
    assert.equal(r.engine, "local");
    assert.ok(r.text.startsWith(expectedClean), cfg.name + " returned cleaned text: " + r.text);
    assert.match(r.text, /From NICE\.$/);
    assert.ok(!/<script|<div|\.\.\./.test(r.text));
  }

  // Timeout case: resolves cleanly (never hangs) and cancels native runner
  const timed = loadLocal({ hang: true });
  const rt = await timed.L.webPolish("CAP dose?", top, { pack: "maik-lite", timeoutMs: 25 });
  assert.equal(rt.polished, false);
  assert.ok(rt.text.startsWith(expectedClean));
  assert.equal(timed.calls.cancel, 1);
});

test("routing: local engine + Research chip and composer Research route use researchSnippets(fetchTop:true) + webPolish with ZERO Gemini/cloud or loadBook calls", async () => {
  const fetchCalls = [];
  const cloudCalls = [];
  const retrieveCalls = [];
  const ls = { _d: {}, getItem(k) { return k in this._d ? this._d[k] : null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
  const Llama = {
    available: async () => ({ available: true, loaded: true, debugBuild: true, availableMemory: 0 }),
    load: async () => ({ loaded: true }),
    generate: async () => ({ text: "Give amoxicillin 500 mg orally for 5 days.", ms: 5 }),
    cancel: async () => ({}),
    release: async () => ({}),
    excludeFromBackup: async () => ({}),
    addListener: () => ({ remove: () => {} })
  };
  const Filesystem = {
    stat: async () => ({ uri: "file:///tmp/maik-lite.gguf", size: 1e9 }),
    getUri: async () => ({ uri: "file:///tmp/maik-lite.gguf" })
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Filesystem, Llama } },
    localStorage: ls,
    navigator: { onLine: true },
    AI_PROXY: "https://stewardmd.in/api/ai",
    fetch: async (url, init) => {
      const u = String(url);
      const body = init && init.body ? JSON.parse(init.body) : null;
      fetchCalls.push({ url: u, body });
      if (u.endsWith("/research")) {
        if (body && body.snippetsOnly) {
          return {
            ok: true,
            json: async () => ({
              sources: [{ title: "CDC CAP", url: "https://www.cdc.gov/cap", site: "CDC", snippet: "Amoxicillin 500 mg for 5 days." }],
              top: { url: "https://www.cdc.gov/cap", title: "CDC CAP", site: "CDC", text: "Amoxicillin 500 mg orally for 5 days." }
            })
          };
        }
        cloudCalls.push({ url: u, body });
      } else {
        cloudCalls.push({ url: u, body });
      }
      return { ok: true, json: async () => ({}) };
    },
    SMD_PRO: { isProSync: () => true, proKnown: () => true },
    SMD_MAIK_KB_STORE: { loadBook: () => { retrieveCalls.push("loadBook"); throw new Error("must not call"); } },
    SMD_OPENMED_NER: { status: () => ({ ok: true }), drugNames: async () => { retrieveCalls.push("ner"); throw new Error("must not call"); } }
  };
  win.window = win;
  win.location = { search: "", protocol: "https:", hostname: "stewardmd.in" };
  // Extract the real researchSnippets implementation from reasoning.js and attach a minimal SMD_AI surface
  const rsStart = REASONING_SRC.indexOf("researchSnippets: function");
  const rsEnd = REASONING_SRC.indexOf("\n    },", rsStart) + 6;
  assert.ok(rsStart > 0 && rsEnd > rsStart, "researchSnippets found in reasoning.js");
  const rsSnippet = REASONING_SRC.slice(rsStart, rsEnd);
  win.SMD_AI = new Function(
    "fetch",
    "function aiBase(){return 'https://stewardmd.in/api/ai';} function aiOn(){return true;} function aiHeaders(){return Promise.resolve({'Content-Type':'application/json'});} function raceTimeout(p,ms,fb){return Promise.race([p,new Promise(function(r){var t=setTimeout(function(){r(fb);},ms);if(t&&t.unref)t.unref();})]);} return {" +
    "explain:function(){cloudCalls.push('explain');return Promise.resolve({});}," +
    "explainGrounded:function(){cloudCalls.push('explainGrounded');return Promise.resolve({});}," +
    "explainGroundedStream:function(){cloudCalls.push('explainGroundedStream');return Promise.resolve({});}," +
    "refine:function(){cloudCalls.push('refine');return Promise.resolve({});}," +
    "vivaJudge:function(){cloudCalls.push('vivaJudge');return Promise.resolve({});}," +
    "extract:function(){cloudCalls.push('extract');return Promise.resolve({});}," +
    "research:function(q,m){cloudCalls.push(['research',q,m]);return Promise.resolve({});}," +
    rsSnippet +
    "};"
  )((u, i) => win.fetch(u, i));
  new Function("window", "localStorage", "navigator", MODELS_SRC)(win, ls, win.navigator);
  new Function("window", "localStorage", "navigator", LOCAL_SRC)(win, ls, win.navigator);
  // Spy on retrieveGrounding after maik-local loads
  const origRet = win.SMD_MAIK_LOCAL.retrieveGrounding;
  win.SMD_MAIK_LOCAL.retrieveGrounding = (...a) => { retrieveCalls.push(["retrieveGrounding", a]); return origRet.apply(null, a); };
  new Function("window", "localStorage", "navigator", ENGINE_SRC)(win, ls, win.navigator);

  const M = win.SMD_MAIK_MODELS, E = win.SMD_MAIK_ENGINE;
  M.setDevice({ platform: "android", ramGB: 8, at: 1 });
  ls.setItem("smd_maik_pack_maik-lite", "1");
  ls.setItem("smd_maik_packsha_maik-lite", M.PACKS["maik-lite"].files[0].sha256);
  ls.setItem("smd_maik_local_bypass", "1");
  M.setActivePack("maik-lite");
  E.install();
  E.setPref("local");

  // 1) researchSnippets without opts preserves old payload shape
  await win.SMD_AI.researchSnippets("CAP");
  assert.equal(fetchCalls[0].body.fetchTop, undefined);

  // 2) Local engine research (what both Research chip and composer Research toggle call on local)
  const r = await win.SMD_AI.research("CAP treatment", undefined, [{ q: "CAP", a: "..." }]);
  assert.equal(r.engine, "local");
  assert.equal(r.mode, "web-polish");
  assert.equal(r.polished, true);
  assert.match(r.text, /500 mg/);
  assert.match(r.text, /From CDC\.$/);
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[1].body.snippetsOnly, true);
  assert.equal(fetchCalls[1].body.fetchTop, true);
  assert.equal(cloudCalls.length, 0, "ZERO cloud AI / Gemini calls");
  assert.equal(retrieveCalls.length, 0, "ZERO retrieveGrounding / loadBook / NER calls");

  // 3) Untrusted-only fallback: never sends untrusted sites to the model
  win.fetch = async () => ({
    ok: true,
    json: async () => ({
      sources: [{ title: "Forum post", url: "https://reddit.com/r/med", site: "reddit.com", snippet: "bad", untrusted: true }],
      top: null
    })
  });
  let genCount = 0;
  Llama.generate = async () => { genCount++; return { text: "bad" }; };
  const ru = await win.SMD_AI.research("CAP treatment");
  assert.equal(genCount, 0, "untrusted results must never reach the model");
  assert.match(ru.text, /Forum post/);

  // 4) Offline returns short error immediately without calling fetch or model
  win.navigator.onLine = false;
  const ro = await win.SMD_AI.research("CAP treatment");
  assert.equal(ro.error, "offline");
  assert.match(ro.message, /network/i);

  // 5) home.js source check: no "Evidence Review needs MaiK Cloud" toast, composer toggle routes via maikRunResearch
  assert.ok(!HOME_SRC.includes("Evidence Review needs MaiK Cloud"), "old local toast must be gone");
  assert.match(HOME_SRC, /if \(_researchMode\) \{\s*var _rp = maikPinScope\(q\);\s*maikRunResearch\(_rp \? _rp\.question : q\);\s*return;\s*\}/);
});
