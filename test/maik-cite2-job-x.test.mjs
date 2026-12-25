/* test/maik-cite2-job-x.test.mjs — Job X (cite2 only): the quick pick also
 * names the likely condition, so the right Knowledge Base page is found.
 * Doctors describe the patient and do not name the disease ("head delivered
 * then retracted against the perineum" got only the postpartum haemorrhage
 * protocol); the same single pick call now also returns "d", resolved
 * server-side to topic ids (whole normalised equality, generics and
 * ambiguous aliases matching nothing) and to protocols, in both /explain
 * and /cite so [n] numbering agrees. Flag off stays byte-identical.
 * All model calls stubbed; index/bucket/protocol files served from disk.
 * No paid or live calls. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));
const tables = await import(new URL("../functions/_maik_kb_tables.js", import.meta.url));

const KB_INDEX = JSON.parse(readFileSync(join(repo, "kb/dist/kb-table-index.json"), "utf8"));
const TOPICS = KB_INDEX.topics || KB_INDEX;
const P_INDEX = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const PLIST = Array.isArray(P_INDEX) ? P_INDEX : (P_INDEX.protocols || P_INDEX.items);
const numOf = (id) => PLIST.findIndex((p) => p.id === id) + 1;
const PPH_NUM = numOf("postpartum-haemorrhage");
const SNAKE_NUM = numOf("snakebite-envenomation");

function stubAssets() {
  return {
    fetch: async (req) => {
      const u = String((req && req.url) || req || "");
      const path = u.replace(/^https:\/\/[^/]+/, "").split("?")[0].replace(/^\//, "");
      try {
        return new Response(readFileSync(join(repo, path), "utf8"), { status: 200, headers: { "Content-Type": "application/json" } });
      } catch (e) {
        return new Response("not found", { status: 404 });
      }
    }
  };
}

function openAiReply(content) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: String(content) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }
  }));
}

function parseJudgePrompt(userText) {
  const srcBlock = userText.split("<<<BEGIN UNTRUSTED>>>")[1].split("<<<END UNTRUSTED>>>")[0];
  const sources = [];
  srcBlock.split("\n").forEach((ln) => {
    const m = /^\[(\d+)\]\s+(.*)$/.exec(ln);
    if (m) sources.push({ n: Number(m[1]), line: m[2], text: m[2] });
  });
  const sentBlock = userText.split(/\nSENTENCES\n/)[1] || "";
  const sentences = [];
  sentBlock.split("\n").filter(Boolean).forEach((ln) => {
    const m = /^(\d+)\.\s+(.*)$/.exec(ln);
    if (m) sentences.push({ i: Number(m[1]), text: m[2].replace(/(\s*\[[^\]]*\]\s*)+$/, "") });
  });
  return { sources, sentences, userText };
}

// opts: {pickContent} fixed pick reply, {pickP, pickD}, {pickDelayMs}, {judge(parsed)->rows}
function makeFetch(opts) {
  opts = opts || {};
  const calls = { pick: [], judge: [], explain: [], pickCount: 0 };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const sys = body.messages && body.messages[0] && body.messages[0].role === "system" ? String(body.messages[0].content || "") : "";
      const userText = body.messages.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      if (sys.includes("You match a doctor's question")) {
        calls.pickCount++;
        calls.pick.push({ body, sys, userText });
        if (opts.pickDelayMs) {
          await new Promise((resolve, reject) => {
            const t = setTimeout(resolve, opts.pickDelayMs);
            if (init && init.signal) init.signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("Aborted"); e.name = "AbortError"; reject(e); }, { once: true });
          });
        }
        return openAiReply(opts.pickContent != null ? opts.pickContent : JSON.stringify({ p: opts.pickP || [], d: opts.pickD || [] }));
      }
      if (userText.includes("<<<BEGIN UNTRUSTED>>>")) {
        const parsed = parseJudgePrompt(userText);
        calls.judge.push(parsed);
        const rows = opts.judge ? opts.judge(parsed) : parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
        return openAiReply(JSON.stringify({ r: rows }));
      }
      calls.explain.push(userText);
      return openAiReply("Stub answer.");
    }
    if (u.includes("generateContent")) {
      calls.explain.push(init && init.body ? String(init.body) : "");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Stub answer." }] } }] }));
    }
    if (u.includes("eutils.ncbi") || u.includes("europepmc.org")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      if (u.includes("efetch")) return new Response("<PubmedArticleSet></PubmedArticleSet>");
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    return new Response("{}", { status: 200 });
  };
  return { fetchImpl, calls };
}

async function callApi(path, body, fetchImpl) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-jobx" },
        body: JSON.stringify(body)
      }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() },
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally {
    globalThis.fetch = real;
  }
}

function sourcesBlock(prompt) {
  return (prompt.split("=== SOURCES (numbered")[1] || "");
}

/* The [n] of the numbered chunk holding needle, in either prompt shape:
 * explain chunks start "[n] Title: ..." at a blank-line boundary; judge
 * sources start "[n] ..." at a line start and may continue over lines. */
function numberOfNeedle(prompt, needle) {
  const chunks = prompt.split(/\n\n(?=\[\d+\] )/);
  for (const ch of chunks) {
    const m = /^\[(\d+)\] /.exec(ch.trimStart()) || /\[(\d+)\] /.exec(ch.slice(0, 12));
    if (m && ch.includes(needle)) return Number(m[1]);
  }
  const lines = prompt.split("\n");
  let cur = null;
  for (const ln of lines) {
    const m = /^\[(\d+)\]\s+/.exec(ln);
    if (m) cur = Number(m[1]);
    if (cur != null && ln.includes(needle)) return cur;
  }
  return null;
}

/* ---------- Point 2: condition name -> topic id (whole equality) ---------- */
test("X2: real index resolves shoulder dystocia, perforated peptic ulcer, anorexia nervosa by name", () => {
  assert.deepEqual(tables.resolveConditionTopicIds(["Shoulder dystocia"], TOPICS), ["shoulder_dystocia"]);
  assert.deepEqual(tables.resolveConditionTopicIds(["Perforated peptic ulcer"], TOPICS), ["peptic_ulcer_perforation"]);
  assert.deepEqual(tables.resolveConditionTopicIds(["Anorexia nervosa"], TOPICS), ["anorexia_nervosa"]);
});

test("X2: 'Pregnancy' matches nothing (never the nephrostomy page through its stray alias)", () => {
  assert.deepEqual(tables.resolveConditionTopicIds(["Pregnancy"], TOPICS), []);
  assert.deepEqual(tables.resolveConditionTopicIds(["pregnancy"], TOPICS), []);
});

test("X2: an alias shared by two or more topics matches nothing", () => {
  // Real data: "Still disease" is an alias of two topics.
  assert.deepEqual(tables.resolveConditionTopicIds(["Still disease"], TOPICS), []);
  // Real data: "peptic ulcer perforation" is an alias of two topics (the
  // precise topic's NAME "Perforated peptic ulcer" above still matches).
  assert.deepEqual(tables.resolveConditionTopicIds(["peptic ulcer perforation"], TOPICS), []);
  const synth = [
    { id: "topic_a", name: "Alpha disorder", aliases: ["shared name"] },
    { id: "topic_b", name: "Beta disorder", aliases: ["shared name"] }
  ];
  assert.deepEqual(tables.resolveConditionTopicIds(["shared name"], synth), []);
});

test("X2: neonatal hypoglycaemia matches neonatal_hypoglycemia, both spellings", () => {
  assert.deepEqual(tables.resolveConditionTopicIds(["neonatal hypoglycaemia"], TOPICS), ["neonatal_hypoglycemia"]);
  assert.deepEqual(tables.resolveConditionTopicIds(["Neonatal hypoglycemia"], TOPICS), ["neonatal_hypoglycemia"]);
});

test("X2: name beats alias, acute/chronic drops only as second try, bracketed suffix ignored, generics blocked", () => {
  const synth = [
    { id: "by_name", name: "Gamma disease", aliases: ["delta alias"] },
    { id: "by_alias", name: "Epsilon disease", aliases: ["gamma disease"] },
    { id: "porphyria_topic", name: "Intermittent porphyria", aliases: [] },
    { id: "pregnancy_trap", name: "Emergency widget stents", aliases: ["Pregnancy"] },
    { id: "sepsis_topic", name: "Sepsis care bundle", aliases: ["sepsis"] }
  ];
  // A topic NAME match wins over another topic's alias for the same words.
  assert.deepEqual(tables.resolveConditionTopicIds(["Gamma disease"], synth), ["by_name"]);
  // Exact form misses, second try drops the leading acute.
  assert.deepEqual(tables.resolveConditionTopicIds(["Acute intermittent porphyria"], synth), ["porphyria_topic"]);
  // Bracketed suffix on the condition is dropped (whole-name rule).
  assert.deepEqual(tables.resolveConditionTopicIds(["Gamma disease (revised)"], synth), ["by_name"]);
  // Bare states match nothing even with a topic alias standing ready.
  assert.deepEqual(tables.resolveConditionTopicIds(["Pregnancy"], synth), []);
  assert.deepEqual(tables.resolveConditionTopicIds(["sepsis"], synth), []);
  assert.deepEqual(tables.resolveConditionTopicIds(["Acute sepsis"], synth), []);
  // Not a substring rule: part of a name is not the name.
  assert.deepEqual(tables.resolveConditionTopicIds(["Gamma"], synth), []);
});

test("X2: a condition equal to a protocol title/alias resolves to that protocol, appended after picks, max 3", () => {
  const idx = pick && PLIST;
  assert.deepEqual(pick.protocolIdsForConditions(["Anorexia nervosa"], idx, []), ["eating-disorders"]);
  assert.deepEqual(pick.protocolIdsForConditions(["Anorexia nervosa"], idx, ["eating-disorders"]), [], "already picked: no duplicate");
  assert.deepEqual(pick.protocolIdsForConditions(["anorexia"], idx, []), [], "protocol aliases are 'Anorexia nervosa', not bare 'anorexia'");
  const synth = [
    { id: "proto-a", title: "Alpha care", aliases: [] },
    { id: "proto-b", title: "Beta care", aliases: ["Beta care"] },
    { id: "proto-c", title: "Gamma care", aliases: [] }
  ];
  assert.deepEqual(pick.protocolIdsForConditions(["Beta care", "Gamma care"], synth, ["proto-a", "proto-x"]), ["proto-b"], "third slot only; picks keep order");
});

/* ---------- Point 1: the pick call itself ---------- */
test("X1: one call returns ids + conditions; prompt line and maxTokens 100; pickProtocols unchanged", async () => {
  const env = { RUNWARE_API_KEY: "rw-test", ASSETS: stubAssets() };
  const f = makeFetch({ pickP: [SNAKE_NUM], pickD: ["Snakebite envenoming"] });
  const r = await pick.pickProtocolsAndConditions(env, "saanp ne kaata hai, ASV kab dena hai", { fetchImpl: f.fetchImpl });
  assert.deepEqual(r, { ids: ["snakebite-envenomation"], conditions: ["Snakebite envenoming"] });
  assert.equal(f.calls.pickCount, 1, "still a single call");
  assert.ok(f.calls.pick[0].sys.includes("Also add \"d\": the 1 or 2 most likely conditions this patient has, as standard textbook disease names, even if the question does not name them. Reply {\"p\":[numbers],\"d\":[\"name\"]}."), "working prompt line verbatim");
  assert.equal(f.calls.pick[0].body.max_completion_tokens, 100, "maxTokens raised to 100");
  const f2 = makeFetch({ pickP: [SNAKE_NUM], pickD: ["Snakebite envenoming"] });
  assert.deepEqual(await pick.pickProtocols(env, "saanp ne kaata hai, ASV kab dena hai", { fetchImpl: f2.fetchImpl }), ["snakebite-envenomation"], "pickProtocols keeps its ids-only return");
});

test("X1: a missing 'd', bad JSON and a timeout behave as today", async () => {
  const env = { RUNWARE_API_KEY: "rw-test", ASSETS: stubAssets() };
  const noD = makeFetch({ pickContent: JSON.stringify({ p: [SNAKE_NUM] }) });
  assert.deepEqual(await pick.pickProtocolsAndConditions(env, "kya karu", { fetchImpl: noD.fetchImpl }), { ids: ["snakebite-envenomation"], conditions: [] });
  const bad = makeFetch({ pickContent: "not json at all" });
  assert.deepEqual(await pick.pickProtocolsAndConditions(env, "kya karu", { fetchImpl: bad.fetchImpl }), { ids: [], conditions: [] });
  assert.deepEqual(await pick.pickProtocols(env, "kya karu", { fetchImpl: bad.fetchImpl }), []);
  const slow = makeFetch({ pickP: [SNAKE_NUM], pickD: ["Snakebite envenoming"], pickDelayMs: 5000 });
  const t0 = Date.now();
  assert.deepEqual(await pick.pickProtocolsAndConditions(env, "kya karu", { fetchImpl: slow.fetchImpl, timeoutMs: 150 }), { ids: [], conditions: [] });
  assert.ok(Date.now() - t0 < 1500, "timeout bounded the pick");
});

test("X1: KV cache stores ids+conditions under the bumped prefix, never question text; identifiers never cached", async () => {
  const store = new Map();
  const kv = {
    get: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null),
    put: async (k, v) => { store.set(k, v); }
  };
  const env = { RUNWARE_API_KEY: "rw-test", ASSETS: stubAssets() };
  const f1 = makeFetch({ pickP: [SNAKE_NUM], pickD: ["Snakebite envenoming"] });
  assert.deepEqual(await pick.pickProtocolsAndConditions(env, "Saanp ne kaata hai, ASV kab dena hai", { fetchImpl: f1.fetchImpl, kv }), { ids: ["snakebite-envenomation"], conditions: ["Snakebite envenoming"] });
  const f2 = makeFetch({ pickP: [], pickD: [] });
  assert.deepEqual(await pick.pickProtocolsAndConditions(env, "saanp  ne kaata hai, asv kab dena hai", { fetchImpl: f2.fetchImpl, kv }), { ids: ["snakebite-envenomation"], conditions: ["Snakebite envenoming"] }, "second identical question served from KV with its conditions");
  assert.equal(f2.calls.pickCount, 0);
  assert.equal(store.size, 1);
  const key = [...store.keys()][0];
  const value = [...store.values()][0];
  assert.ok(key.startsWith("maik:pick3:"), "bumped prefix: " + key);
  assert.ok(!key.toLowerCase().includes("saanp") && !value.toLowerCase().includes("saanp") && !value.toLowerCase().includes("kaata"), "no question text in key or value");
  const f3 = makeFetch({ pickP: [SNAKE_NUM], pickD: ["Snakebite envenoming"] });
  const r3 = await pick.pickProtocolsAndConditions(env, "bed 1234567 saanp ne kaata hai ASV kab dena hai", { fetchImpl: f3.fetchImpl, kv });
  assert.deepEqual(r3.conditions, ["Snakebite envenoming"], "identifier question still picks");
  assert.equal(f3.calls.pickCount, 1);
  assert.equal(store.size, 1, "identifier question not cached");
});

/* ---------- Point 3: ordering inside the topic resolution ---------- */
test("X3: condition topics sit after matched pages, before protocol-found pages, cap 3", () => {
  const index = [
    { id: "matched_topic", name: "Matched condition", aliases: [] },
    { id: "cond_topic", name: "Condition topic", aliases: [] },
    { id: "proto_topic", name: "Protocol linked disorder", aliases: [] }
  ];
  const ids = tables.resolveKbTableTopicIds({
    grounding: [{ diseaseId: "matched_topic" }],
    pickedRecords: [{ title: "Care of protocol linked disorder", aliases: [] }],
    index,
    conditionIds: ["cond_topic"]
  });
  assert.deepEqual(ids, ["matched_topic", "cond_topic", "proto_topic"]);
  const capped = tables.resolveKbTableTopicIds({
    grounding: [{ diseaseId: "matched_topic" }, { diseaseId: "cond_topic" }, { diseaseId: "proto_topic" }],
    pickedRecords: [{ title: "Care of protocol linked disorder", aliases: [] }],
    index,
    conditionIds: ["cond_topic"]
  });
  assert.equal(capped.length, 3, "limit of 3 topics holds");
  // Raw condition names resolve in place too (same slot).
  const byName = tables.resolveKbTableTopicIds({
    grounding: [{ diseaseId: "matched_topic" }],
    pickedRecords: [],
    index,
    conditions: ["Condition topic"]
  });
  assert.deepEqual(byName, ["matched_topic", "cond_topic"]);
});

test("X3: explain and check sources both carry the condition topic's rows", async () => {
  const ex = await tables.kbTableSourcesForExplain({}, { grounding: [], pickedRecords: [], question: "head delivered then retracted against the perineum", conditionIds: ["shoulder_dystocia"] }, { index: TOPICS });
  assert.ok(ex.length >= 1 && ex.every((s) => s.topicId === "shoulder_dystocia"), "explain rows are the shoulder table rows");
  assert.ok(ex.map((s) => s.text).join(" ").includes("Brachial plexus"), "shoulder table lines reach explain");
  const ck = await tables.kbTableSourcesForCheck({}, { grounding: [], pickedRecords: [], question: "head delivered then retracted against the perineum", conditions: ["Shoulder dystocia"] }, { index: TOPICS });
  assert.ok(ck.length >= 1 && ck.every((s) => s.topicId === "shoulder_dystocia"), "check rows are the same topic");
});

/* ---------- Points 3+5 through /explain ---------- */
test("X3+5: shoulder-dystocia description brings its page in beside the picked PPH protocol; conditions never shown as a diagnosis", async () => {
  const pkg = { question: "Head delivered then retracted against the perineum, what do I do now", grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [PPH_NUM], pickD: ["Shoulder dystocia"] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pickedConditions, ["Shoulder dystocia"]);
  assert.deepEqual(r.data.pickedProtocols, ["shoulder-dystocia", "postpartum-haemorrhage"], "the named condition's own protocol goes first (page added 2026-12-25)");
  const prompt = calls.explain.join("\n");
  const block = sourcesBlock(prompt);
  assert.ok(block.includes("Postpartum haemorrhage"), "picked protocol still a numbered source");
  assert.ok(block.includes("Brachial plexus"), "condition topic rows are numbered sources");
  assert.ok(!/the diagnosis is/i.test(prompt), "conditions are a search aid, never told to the writer as a diagnosis");
});

test("X3: perforated peptic ulcer description brings its page in", async () => {
  const pkg = { question: "Sudden severe epigastric pain with board-like rigidity, what now", grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [], pickD: ["Perforated peptic ulcer"] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pickedConditions, ["Perforated peptic ulcer"]);
  assert.ok(sourcesBlock(calls.explain.join("\n")).includes("Free subdiaphragmatic gas"), "perforation table rows in sources");
});

test("X3+2: anorexia nervosa resolves to its topic AND the eating disorders protocol", async () => {
  const pkg = { question: "BMI 14.5, bradycardia 42, amenorrhoea, intense fear of weight gain, how do I manage", grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [], pickD: ["Anorexia nervosa"] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pickedProtocols, ["eating-disorders"], "condition protocol appended after the (empty) picks");
  const block = sourcesBlock(calls.explain.join("\n"));
  assert.ok(block.includes("Eating disorders"), "eating disorders protocol is a numbered source");
  assert.ok(block.includes("Weight, height, BMI"), "anorexia topic rows are numbered sources too");
});

/* ---------- Point 4: /explain and /cite number the same ---------- */
test("X4: /explain and /cite number the condition page source the same", async () => {
  const question = "Head delivered then retracted against the perineum, what do I do now";
  const pkg = { question, grounding: [] };
  const a = makeFetch({ pickP: [PPH_NUM], pickD: ["Shoulder dystocia"] });
  const r1 = await callApi("explain", { package: pkg, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200);
  const nExplain = numberOfNeedle(sourcesBlock(a.calls.explain.join("\n")), "Brachial plexus");
  assert.ok(nExplain >= 1, "condition source numbered in explain");

  // The app echoes pickedProtocols only; /cite derives the same conditions
  // server-side (stub pick answers the same p/d here, as KV/temp-0 would).
  const b = makeFetch({
    pickP: [PPH_NUM], pickD: ["Shoulder dystocia"],
    judge(parsed) { return parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" })); }
  });
  const r2 = await callApi("cite", {
    answer: "Call for help and assess for brachial plexus injury.",
    question, topic: "shoulder dystocia", package: pkg, cite2: 1,
    pickedProtocols: ["postpartum-haemorrhage"]
  }, b.fetchImpl);
  assert.equal(r2.data.ok, true);
  const judgeText = b.calls.judge.map((c) => c.userText).join("\n");
  const nCite = numberOfNeedle(judgeText, "Brachial plexus");
  assert.equal(nCite, nExplain, "same source, same [n] in both steps");
});

/* ---------- Flag off stays byte-identical ---------- */
test("flag off: no pick runs, no condition fields, no condition sources", async () => {
  const pkg = { question: "Head delivered then retracted against the perineum, what do I do now", grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [PPH_NUM], pickD: ["Shoulder dystocia"] });
  const r = await callApi("explain", { package: pkg }, fetchImpl);
  assert.equal(r.status, 200);
  assert.equal(calls.pickCount, 0, "flag off: no pick ran");
  assert.equal(r.data.pickedProtocols, undefined);
  assert.equal(r.data.pickedConditions, undefined);
  assert.ok(!sourcesBlock(calls.explain.join("\n")).includes("Brachial plexus"), "no condition page without cite2");
});

/* ---------- 2026-12-25: a named condition whose page has a slightly different name ---------- */
test("a condition named 'in pregnancy' opens the plain disease page only when that page covers pregnancy", async () => {
  const kb = tables;
  const index = await kb.loadKbTableIndex({});
  const ids = (c) => kb.conditionTopicIds({}, [c], index);
  for (const c of ["Acute toxoplasmosis in pregnancy", "Maternal toxoplasmosis", "Toxoplasmosis during pregnancy"]) assert.deepEqual(await ids(c), ["toxoplasmosis"], c);
  // Real page, but silent on pregnancy: stays closed.
  const silent = [];
  for (const t of index) {
    if (silent.length) break;
    if (t.aliases.length && /^[a-z ]+$/i.test(t.name) && (await ids(t.name))[0] === t.id) {
      const topic = await kb.loadKbTableTopic({}, t.id);
      if (topic && topic.lines.length && !/pregnan/i.test(topic.lines.map((l) => l.text).join(" "))) silent.push(t);
    }
  }
  assert.ok(silent.length, "a page silent on pregnancy exists");
  assert.deepEqual(await ids(silent[0].name + " in pregnancy"), [], silent[0].name);
  assert.deepEqual(await ids("Hypertension in pregnancy"), [], "a generic word never opens a page");
  assert.deepEqual(await ids("Toxoplasmosis"), ["toxoplasmosis"], "plain names are unchanged");
});

test("two pages sharing an alias: the one whose name fits is opened", () => {
  const index = [{ id: "a", name: "Disorders of the pleura", aliases: ["massive haemothorax"] }, { id: "b", name: "Haemothorax", aliases: ["massive haemothorax"] }, { id: "c", name: "One thing", aliases: ["shared"] }, { id: "d", name: "Other thing", aliases: ["shared"] }];
  assert.deepEqual(tables.resolveConditionTopicIds(["Massive haemothorax"], index), ["b"]);
  assert.deepEqual(tables.resolveConditionTopicIds(["Shared"], index), [], "still ambiguous: no page");
});

test("a protocol title with a comma or bracket tail matches on its main name, only when one protocol has it", () => {
  const index = [{ id: "ptb", title: "Pulmonary tuberculosis, drug-susceptible (adult, NTEP)", aliases: [] }, { id: "x1", title: "Croup, mild", aliases: [] }, { id: "x2", title: "Croup, severe", aliases: [] }, { id: "aes", title: "Acute encephalitis syndrome (AES) and Japanese encephalitis", aliases: [] }];
  assert.equal(pick.conditionProtocolId("Pulmonary tuberculosis", index), "ptb");
  assert.equal(pick.conditionProtocolId("Acute encephalitis syndrome", index), "aes");
  assert.equal(pick.conditionProtocolId("Croup", index), null);
});

/* ---------- 2026-12-25: a fast reaction with skin and breathing signs always opens the anaphylaxis page ---------- */
test("possible anaphylaxis is recognised from trigger + minutes + skin + airway/breathing/circulation, not from less", () => {
  const yes = ["Asthmatic eats grilled mackerel and within 20 minutes develops flushing over face and neck, nausea and mild wheeze, SpO2 94%",
    "24m bee sting 10 min ago, hives all over, bp 78/40", "30f inj ceftriaxone ke 5 min baad khujli, chakatte aur saans phool rahi hai",
    "8yo ate cashew, lip swelling and stridor within 10 minutes", "after contrast injection, 3 minutes later urticaria and collapse"];
  const no = ["urticaria on and off for 6 weeks after eating prawns, no wheeze", "ate peanuts, itchy hives within 10 minutes, no wheeze, no breathlessness, bp 120/80",
    "asthma, wheeze for 2 days after a cold", "28f 8 wks postpartum itchy raised red welts appearing and disappearing", "bupivacaine block 2 min ago, metallic taste, seizure, bp 66/34"];
  for (const q of yes) assert.equal(pick.possibleAnaphylaxis(q), true, q);
  for (const q of no) assert.equal(pick.possibleAnaphylaxis(q), false, q);
});

test("possible anaphylaxis: the page is opened first and the writer is told when to give adrenaline", async () => {
  const pkg = { question: "Woman with asthma eats mackerel and within 20 minutes develops flushing of face and neck, headache and mild wheeze, SpO2 94%. How to manage?", grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [], pickD: ["Scombroid poisoning"] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.data.pickedProtocols[0], "anaphylaxis");
  assert.deepEqual(r.data.pickedConditions, ["Anaphylaxis", "Scombroid poisoning"]);
  const prompt = calls.explain.join("\n");
  assert.match(prompt, /ANAPHYLAXIS IS POSSIBLE/);
  assert.match(sourcesBlock(prompt), /IM adrenaline/);
});
