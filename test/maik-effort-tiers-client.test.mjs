/* test/maik-effort-tiers-client.test.mjs — client unit tests for MaiK effort tiers:
 * reasoning.js (effort payload + tierInfo/tierNote SSE & JSON threading + maikCompose),
 * home.js (effortTiersOn kill switch, depth<->effort mapping, account-scoped quota state,
 * 3-way effort bar HTML, CSS/token checks). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const REASONING_SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const HOME_SRC = readFileSync(new URL("../home.js", import.meta.url), "utf8");
const CSS_SRC = readFileSync(new URL("../maik-polish.css", import.meta.url), "utf8");
const INDEX_SRC = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const SW_SRC = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

function makeReasoningClient({ isNative = false, fetchImpl, xhrCtor } = {}) {
  const iG = REASONING_SRC.indexOf("explainGrounded: function (pkg, opts) {");
  const jG = REASONING_SRC.indexOf("\n    },\n    // Phase 2 — STREAMING", iG);
  const iS = REASONING_SRC.indexOf("explainGroundedStream: function (pkg, opts, onDelta) {");
  const jS = REASONING_SRC.indexOf("\n    },\n    // Imaging Assist", iS);
  assert.ok(iG > -1 && jG > iG && iS > -1 && jS > iS, "reasoning.js explain methods found");
  const srcG = REASONING_SRC.slice(iG, jG + 6);
  const srcS = REASONING_SRC.slice(iS, jS + 6);
  const win = {
    SMD_IS_NATIVE: isNative,
    CapacitorWebFetch: isNative ? fetchImpl : undefined,
    CapacitorWebXMLHttpRequest: xhrCtor ? { fullObject: xhrCtor } : undefined,
    TextDecoder: globalThis.TextDecoder,
  };
  const factory = new Function(
    "fetch", "ReadableStream", "AbortController", "TextDecoder", "setTimeout", "clearTimeout", "window",
    "function aiBase(){return '/api/ai';} function aiOn(){return true;}" +
    "function aiHeaders(){return Promise.resolve({'Content-Type':'application/json'});} function withAppCheck(h){return h;}" +
    "function raceTimeout(p){return p;}" +
    "return {" + srcG + ", " + srcS + "};"
  );
  return factory(fetchImpl, globalThis.ReadableStream, globalThis.AbortController, globalThis.TextDecoder, setTimeout, clearTimeout, win);
}

test("client reasoning.js: explainGrounded sends effort and returns tierInfo/tierNote", async () => {
  let sentBody = null;
  const cli = makeReasoningClient({
    fetchImpl: async (_u, init) => {
      sentBody = JSON.parse(init.body);
      return new Response(JSON.stringify({
        text: "Answer at Medium.",
        mode: "grounded",
        tierInfo: { requested: "high", actual: "medium", highUsed: 2, highLimit: 2, highRemaining: 0, canUseHigh: true, downgraded: true, reason: "high-daily-limit", note: "Daily Detailed limit (2 per day) reached. Answered as Balanced." },
        tierNote: "Daily Detailed limit (2 per day) reached. Answered as Balanced.",
      }), { status: 200 });
    },
  });
  const res = await cli.explainGrounded({ question: "DKA?" }, { depth: "detailed", effort: "high" });
  assert.equal(sentBody.effort, "high");
  assert.equal(sentBody.depth, "detailed");
  assert.equal(res.tierInfo.actual, "medium");
  assert.equal(res.tierNote, "Daily Detailed limit (2 per day) reached. Answered as Balanced.");
});

test("client reasoning.js: explainGroundedStream sends effort and passes tierInfo/tierNote from Web SSE done", async () => {
  let sentBody = null;
  const sse = 'data: {"delta":"Luna answer."}\n\ndata: {"done":true,"tierInfo":{"requested":"low","actual":"low","model":"openai:gpt@6-luna","canUseHigh":false,"highLimit":2,"highUsed":0,"highRemaining":0}}\n\n';
  const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(sse)); c.close(); } });
  const cli = makeReasoningClient({
    fetchImpl: async (_u, init) => {
      sentBody = JSON.parse(init.body);
      return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    },
  });
  const res = await cli.explainGroundedStream({ question: "CAP?" }, { depth: "brief", effort: "low" }, () => {});
  assert.equal(sentBody.effort, "low");
  assert.equal(res.tierInfo.actual, "low");
  assert.equal(res.tierInfo.model, "openai:gpt@6-luna");
});

test("client reasoning.js: explainGroundedStream sends effort and passes tierInfo/tierNote from Native XHR SSE done", async () => {
  let sentBody = null;
  class FakeXHR {
    open() {}
    setRequestHeader() {}
    send(b) {
      sentBody = JSON.parse(b);
      this.responseText = 'data: {"delta":"Med answer."}\n\n';
      if (this.onprogress) this.onprogress();
      this.responseText += 'data: {"done":true,"tierInfo":{"requested":"high","actual":"medium","canUseHigh":true,"highUsed":2,"highLimit":2,"highRemaining":0},"tierNote":"Daily Detailed limit (2 per day) reached. Answered as Balanced."}\n\n';
      if (this.onload) this.onload();
    }
    abort() {}
  }
  const cli = makeReasoningClient({ isNative: true, fetchImpl: async () => {}, xhrCtor: FakeXHR });
  const res = await cli.explainGroundedStream({ question: "Sepsis?" }, { depth: "detailed", effort: "high" }, () => {});
  assert.equal(sentBody.effort, "high");
  assert.equal(res.tierInfo.actual, "medium");
  assert.equal(res.tierNote, "Daily Detailed limit (2 per day) reached. Answered as Balanced.");
});

test("client reasoning.js: maikCompose renders tierNote and honours smd_maik_aitiers=0", () => {
  const i = REASONING_SRC.indexOf("function maikEsc(s)");
  const j = REASONING_SRC.indexOf("// Safe Markdown", i);
  const slice = REASONING_SRC.slice(i, j);
  const makeCompose = (lsVal) => {
    const ls = { getItem: (k) => (k === "smd_maik_aitiers" ? lsVal : null) };
    return new Function("localStorage", "rIco", slice + "\nreturn maikCompose;")(ls, () => "");
  };
  const pkg = { reasoning: { differential: [] } };
  const htmlOn = makeCompose(null)(pkg, { text: "Manage DKA.", tierNote: "Daily Detailed limit (2 per day) reached. Answered as Balanced." });
  assert.match(htmlOn, /class="maik-note maik-tiernote"/);
  assert.match(htmlOn, /Daily Detailed limit \(2 per day\) reached\. Answered as Balanced\./);
  const htmlOff = makeCompose("0")(pkg, { text: "Manage DKA.", tierNote: "Daily Detailed limit (2 per day) reached. Answered as Balanced." });
  assert.doesNotMatch(htmlOff, /maik-tiernote/);
});

test("client home.js: effortTiersOn defaults ON and honours ?aitiers=0/1", () => {
  const i = HOME_SRC.indexOf("function effortTiersOn()");
  const j = HOME_SRC.indexOf("function flagged()", i);
  assert.ok(i > -1 && j > i);
  const slice = HOME_SRC.slice(i, j);
  function runWith(search, initial) {
    const store = Object.assign({}, initial || {});
    const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    return new Function("location", "localStorage", slice + "\nreturn effortTiersOn();")({ search: search || "" }, ls);
  }
  assert.equal(runWith(""), true, "ships ON by default");
  assert.equal(runWith("?aitiers=0"), false);
  assert.equal(runWith("", { smd_maik_aitiers: "0" }), false);
  assert.equal(runWith("?aitiers=1", { smd_maik_aitiers: "0" }), true);
});

test("client home.js: effort helpers map depth, gate free vs paid, isolate cache per account, and avoid dashes", () => {
  const i = HOME_SRC.indexOf("  var MAIK_EFFORT = ");
  const j = HOME_SRC.indexOf("  function maikShellHTML()", i);
  assert.ok(i > -1 && j > i, "effort helpers + MAIK_LEN present before maikShellHTML");
  const slice = HOME_SRC.slice(i, j);

  function makeEnv({ email = "", proState = null, engine = "cloud", on = true } = {}) {
    const store = {};
    const ls = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    };
    let curEmail = email;
    let curPro = proState;
    const win = {
      SMD_ACCOUNT: { profile: () => (curEmail ? { email: curEmail } : {}) },
      SMD_PRO: { proState: () => curPro, tierSync: () => (curPro && curPro.tier) || "" },
      SMD_MAIK_ENGINE: { effective: () => engine },
    };
    const api = new Function(
      "window", "document", "localStorage",
      "function effortTiersOn(){ return " + (!!on) + "; }" +
      "function maikAcctKey(){ return window.SMD_ACCOUNT.profile().email ? 'u_' + window.SMD_ACCOUNT.profile().email : 'd_guest'; }" +
      "function maikEscH(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;'); }" +
      "function maikHaptic(){}" +
      "var MK = { lock: '<svg></svg>' };" +
      slice +
      "\nreturn { maikEffortFromDepth, maikReadEffortState, maikSaveEffortState, maikSetEffort, maikEffortPref, maikEffortBarHTML, maikEffortMetaText, maikLenPref };"
    )(win, { getElementById: () => null }, ls);
    return {
      api,
      store,
      setAccount: (e, p) => { curEmail = e; curPro = p; },
    };
  }

  // Mapping
  const free = makeEnv({ email: "free@example.com", proState: { pro: false, effortTiers: { enabled: true, canUseHigh: false, highUsed: 0, highLimit: 2, highRemaining: 0 } } });
  assert.equal(free.api.maikEffortFromDepth("brief"), "low");
  assert.equal(free.api.maikEffortFromDepth("normal"), "medium");
  assert.equal(free.api.maikEffortFromDepth("concise"), "medium");
  assert.equal(free.api.maikEffortFromDepth("detailed"), "high");

  // Free user cannot pick High, sees lock + "High: Pro only"
  assert.equal(free.api.maikSetEffort("high"), false);
  assert.equal(free.api.maikSetEffort("low"), true);
  assert.equal(free.api.maikLenPref(), "short");
  assert.equal(free.api.maikEffortPref(), "low");
  const freeHtml = free.api.maikEffortBarHTML();
  assert.match(freeHtml, /data-maik-effort="high" disabled/);
  assert.match(freeHtml, /High: Pro only/);
  assert.doesNotMatch(freeHtml, /[\u2013\u2014]/, "no em/en-dash");

  // Paying subscriber can pick High and sees remaining count
  const paid = makeEnv({ email: "paid@example.com", proState: { pro: true, effortTiers: { enabled: true, canUseHigh: true, highUsed: 1, highLimit: 2, highRemaining: 1 } } });
  assert.equal(paid.api.maikSetEffort("high"), true);
  assert.equal(paid.api.maikLenPref(), "long");
  const paidHtml = paid.api.maikEffortBarHTML();
  assert.doesNotMatch(paidHtml, /data-maik-effort="high" disabled/);
  assert.match(paidHtml, /1\/2 High left/);
  assert.doesNotMatch(paidHtml, /[\u2013\u2014]/, "no em/en-dash");

  // Account isolation: updating paid@example.com never bleeds into other@example.com
  paid.api.maikSaveEffortState({ canUseHigh: true, highUsed: 2, highLimit: 2, highRemaining: 0 });
  assert.equal(paid.api.maikReadEffortState().highRemaining, 0);
  paid.setAccount("other@example.com", null);
  assert.equal(paid.api.maikReadEffortState().canUseHigh, false, "switched account does not inherit previous account's paid HIGH access");

  // Hidden on non-cloud engine or kill switch off
  const localEnv = makeEnv({ email: "paid@example.com", engine: "local" });
  assert.match(localEnv.api.maikEffortBarHTML(), /id="maikEffortBar" hidden/);
  const offEnv = makeEnv({ email: "paid@example.com", on: false });
  assert.match(offEnv.api.maikEffortBarHTML(), /id="maikEffortBar" hidden/);
});

test("CSS and cache-bust tokens are wired for effort tiers", () => {
  assert.match(CSS_SRC, /\.maik-effort\[hidden\]\{display:none\}/);
  assert.match(CSS_SRC, /\.maik-effort-opt\{[^}]*min-height:44px;height:44px/);
  assert.match(CSS_SRC, /\.maik-effort-opt:focus-visible\{outline:2px solid var\(--mk-teal\)!important/);
  assert.match(CSS_SRC, /\.maik-tiernote\{/);
  assert.match(INDEX_SRC, /maik-polish\.css\?v=[^"]*aitiers1/);
  assert.match(INDEX_SRC, /reasoning\.js\?v=[^"]*aitiers1/);
  assert.match(INDEX_SRC, /maik-engine\.js\?v=[^"]*aitiers1/);
  assert.match(INDEX_SRC, /home\.js\?v=[^"]*aitiers1/);
  assert.match(SW_SRC, /aitiers1/);
});
