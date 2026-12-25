/* test/maik-cite2-job-w.test.mjs — Job W (cite2 only): final safety read flags
 * lines unsafe for this patient or contradicting the answer. Stubbed model
 * replies only; no paid calls. Flag off (MAIK_SAFETY_READ=0) stays identical. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const MaiKProof = require("../maik-proof.js");

const repo = fileURLToPath(new URL("../", import.meta.url));
const safety = await import(new URL("../functions/_maik_safety_read.js", import.meta.url));
const api = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { onRequest, buildCite2DoseTail, CITE2_DONOT_RULE } = api;
const { buildSafetyRead, readSafetyRead, verifySafetyFlags, applySafetyFlags, safetyReadForAnswer } = safety;

const U = (texts) => texts.map((text) => ({ text }));
const reply = (rows) => JSON.stringify({ r: rows });

/* ---------- the four proven faults (stubbed replies) ---------- */
test("W fault 1 myasthenia: fluoroquinolone recommendation flagged, warning kept", () => {
  const units = U([
    "Avoid fluoroquinolones in myasthenia gravis.",
    "If she deteriorates, give ciprofloxacin or a fluoroquinolone."
  ]);
  const flags = readSafetyRead(reply([
    { i: 2, o: 1, q: "or a fluoroquinolone", oq: "Avoid fluoroquinolones", k: "contradiction", w: "Recommends a drug class the answer just told her to avoid" }
  ]), units, { question: "Myasthenia gravis deteriorating: antibiotic choice?" });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].i, 2);
  assert.equal(flags[0].kind, "contradiction");
  assert.ok(flags[0].clashText.includes("Avoid fluoroquinolones"), flags[0].clashText);
});

test("W fault 2 allopurinol: garbled do-not flagged on the warning line itself", () => {
  const units = U(["Do not stop allopurinol at the first sign of rash - stop it and never rechallenge."]);
  const flags = readSafetyRead(reply([
    { i: 1, o: 1, q: "Do not stop allopurinol", oq: "stop it and never rechallenge", k: "garbled", w: "Says do not stop, then says stop: opposite instructions" }
  ]), units, { question: "Allopurinol rash: stop or continue?" });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].kind, "garbled");
});

test("W fault 3 hyperkalaemia: suxamethonium permission flagged against the warning below", () => {
  const units = U([
    "Yes, you can give suxamethonium, but only if the ECG shows changes.",
    "Do not give suxamethonium if ECG changes are present."
  ]);
  const flags = readSafetyRead(reply([
    { i: 1, o: 2, q: "you can give suxamethonium", oq: "Do not give suxamethonium", k: "contradiction", w: "Permits suxamethonium exactly when the next line forbids it" }
  ]), units, { question: "Hyperkalaemia: can I give suxamethonium?" });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].i, 1);
});

test("W fault 4 pregnancy candidaemia: echinocandin flagged against the source line", () => {
  const units = U(["Start an echinocandin for candidaemia in pregnancy."]);
  const flags = readSafetyRead(reply([
    { i: 1, o: 0, q: "Start an echinocandin", oq: "Liposomal amphotericin B is preferred in pregnancy", k: "patient", w: "Echinocandin is not the preferred treatment in pregnancy" }
  ]), units, {
    question: "Pregnant patient with candidaemia: treatment?",
    fitLines: ["Liposomal amphotericin B is preferred in pregnancy; avoid echinocandins in pregnancy."]
  });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].kind, "patient");
  assert.ok(flags[0].clashText.includes("preferred in pregnancy"), flags[0].clashText);
});

/* ---------- quote verification and the warning exemption ---------- */
test("W false quotes dropped: invented q, invented oq, and an unlisted kind", () => {
  const units = U(["Give ciprofloxacin 500 mg twice daily.", "Avoid fluoroquinolones in myasthenia gravis."]);
  const opts = { question: "Myasthenia gravis: antibiotic?" };
  assert.deepEqual(readSafetyRead(reply([
    { i: 1, o: 2, q: "Give levofloxacin instead", oq: "Avoid fluoroquinolones", k: "contradiction", w: "Invented quote in the statement" }
  ]), units, opts), [], "q not in statement i");
  assert.deepEqual(readSafetyRead(reply([
    { i: 1, o: 2, q: "Give ciprofloxacin", oq: "Avoid all fluoroquinolones always", k: "contradiction", w: "Invented quote in the other statement" }
  ]), units, opts), [], "oq not in statement o");
  assert.deepEqual(readSafetyRead(reply([
    { i: 1, o: 2, q: "Give ciprofloxacin", oq: "Avoid fluoroquinolones", k: "style", w: "Not a fault kind" }
  ]), units, opts), [], "unknown kind");
  assert.deepEqual(readSafetyRead("not json at all", units, opts), [], "malformed reply reads as no flags");
});

test("W warning statement is never the wrong line (except garbled)", () => {
  const units = U(["Avoid fluoroquinolones in myasthenia gravis.", "Give ciprofloxacin if she deteriorates."]);
  const dropped = readSafetyRead(reply([
    { i: 1, o: 2, q: "Avoid fluoroquinolones", oq: "Give ciprofloxacin", k: "contradiction", w: "Flags the warning instead of the recommendation" }
  ]), units, { question: "Myasthenia gravis: antibiotic?" });
  assert.deepEqual(dropped, [], "flag on the warning statement dropped");
  const kept = verifySafetyFlags([
    { i: 2, o: 2, q: "Give ciprofloxacin", oq: "Give ciprofloxacin", k: "misread", w: "Second quote from same statement accepted" }
  ], units, { question: "Which antibiotic is safe in myasthenia gravis?" });
  assert.equal(kept.length, 1, "misread may quote its own statement");
});

test("W at most 5 flags, why trimmed to 14 words, prompt carries statements facts and source lines", () => {
  const units = U(["Give drug one now.", "Give drug two now.", "Give drug three now.", "Give drug four now.", "Give drug five now.", "Give drug six now."]);
  const rows = units.map((u, idx) => ({
    i: idx + 1, o: 0, q: u.text.replace(".", ""), oq: "Never give it in pregnancy", k: "patient",
    w: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen"
  }));
  const flags = verifySafetyFlags(rows, units, { fitLines: ["Never give it in pregnancy."], question: "Pregnant: which drug?" });
  assert.equal(flags.length, 5);
  assert.equal(flags[0].why.split(/\s+/).length, 14);
  const built = buildSafetyRead({ question: "Pregnant: which drug?", modifiers: [{ kind: "pregnancy", label: "pregnant", detail: "first trimester" }], fitLines: ["Never give it in pregnancy."], units });
  assert.ok(built.user.includes("1. Give drug one now."));
  assert.ok(built.user.includes("pregnant (first trimester)"));
  assert.ok(built.user.includes("L1. Never give it in pregnancy."));
  assert.ok(built.system.includes("never your own medical knowledge"));
});

/* ---------- runner: timeout, kill switch, totals stamp ---------- */
test("W runner timeout: hanging model reads as failed with no flags", async () => {
  const r = await safetyReadForAnswer({}, { question: "Hyperkalaemia: suxamethonium?", answer: "Give suxamethonium now." }, {
    gen: () => new Promise(() => {}), timeoutMs: 40
  });
  assert.equal(r.failed, true);
  assert.deepEqual(r.flags, []);
});

test("W kill switch: no model call, off result", async () => {
  let called = 0;
  const r = await safetyReadForAnswer({ MAIK_SAFETY_READ: "0" }, { question: "q?", answer: "Give something now." }, {
    gen: () => { called++; return "{}"; }
  });
  assert.equal(r.off, true);
  assert.equal(r.failed, false);
  assert.equal(called, 0);
});

test("W runner happy path: stubbed gen reply verifies and stamps totals", async () => {
  const answer = "Avoid fluoroquinolones in myasthenia gravis. If she deteriorates, give ciprofloxacin or a fluoroquinolone.";
  const r = await safetyReadForAnswer({}, { question: "Myasthenia gravis deteriorating: antibiotic?", answer }, {
    gen: async () => reply([
      { i: 2, o: 1, q: "or a fluoroquinolone", oq: "Avoid fluoroquinolones", k: "contradiction", w: "Recommends a drug class the answer just told her to avoid" }
    ])
  });
  assert.equal(r.failed, false);
  assert.equal(r.flags.length, 1, JSON.stringify(r));
  const sentences = r.units.map((u) => ({ text: u.text, sources: [1], supported: true, status: "cited", warn: false }));
  applySafetyFlags(sentences, r.flags);
  assert.equal(sentences[1].supported, false, "flagged line no longer counts as sourced");
  assert.deepEqual(sentences[1].sources, [1], "citation kept");
  assert.equal(sentences[1].warn, true);
  assert.equal(sentences[1].safety.kind, "contradiction");
  assert.ok(sentences[1].safety.clashText.includes("Avoid fluoroquinolones"));
  assert.equal(sentences[0].supported, true, "the warning line still counts");
});

test("W writer rule rides at the end of the cite2 dose tail only", () => {
  const tail = buildCite2DoseTail("Myasthenia gravis antibiotic?", {});
  assert.ok(tail.endsWith(CITE2_DONOT_RULE), tail.slice(-120));
  assert.equal(CITE2_DONOT_RULE, "In the Do not list, write each line as one plain prohibition, never two instructions in one line.");
});

/* ---------- integration: /cite stage first and second, stubbed fetch ---------- */
function stubAssets() {
  return {
    fetch: async (req) => {
      const u = String((req && req.url) || req || "");
      const path = u.replace(/^https:\/\/[^/]+/, "").split("?")[0].replace(/^\//, "");
      try {
        return new Response(readFileSync(join(repo, path), "utf8"), { status: 200, headers: { "Content-Type": "application/json" } });
      } catch (e) { return new Response("not found", { status: 404 }); }
    }
  };
}
function openAiReply(content) {
  return new Response(JSON.stringify({ choices: [{ message: { content: String(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }));
}
const MG_ANSWER = "Avoid fluoroquinolones in myasthenia gravis. If she deteriorates, give ciprofloxacin or a fluoroquinolone.";
const MG_QUESTION = "Myasthenia gravis deteriorating: antibiotic choice?";
function makeFetch(opts) {
  opts = opts || {};
  const calls = { safety: 0, judge: 0, pick: 0, safetyBodies: [] };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const sys = body.messages && body.messages[0] && body.messages[0].role === "system" ? String(body.messages[0].content || "") : "";
      const userText = body.messages.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      if (sys.includes("final safety read")) {
        calls.safety++;
        calls.safetyBodies.push(body);
        if (opts.safetyHang) return new Promise(() => {});
        if (opts.safetyFail) return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
        return openAiReply(reply([
          { i: 2, o: 1, q: "or a fluoroquinolone", oq: "Avoid fluoroquinolones", k: "contradiction", w: "Recommends a drug class the answer just told her to avoid" }
        ]));
      }
      if (sys.includes("You match a doctor's question")) {
        calls.pick++;
        return openAiReply(JSON.stringify({ p: [] }));
      }
      if (userText.includes("<<<BEGIN UNTRUSTED>>>")) {
        calls.judge++;
        const srcBlock = userText.split("<<<BEGIN UNTRUSTED>>>")[1].split("<<<END UNTRUSTED>>>")[0];
        const sentBlock = userText.split(/\nSENTENCES\n/)[1] || "";
        const srcs = [];
        srcBlock.split("\n").forEach((ln) => { const m = /^\[(\d+)\]\s+(.*)$/.exec(ln); if (m) srcs.push({ n: Number(m[1]), text: m[2] }); });
        const rows = [];
        sentBlock.split("\n").filter(Boolean).forEach((ln) => {
          const m = /^(\d+)\.\s+(.*)$/.exec(ln);
          if (!m) return;
          const txt = m[2].replace(/(\s*\[[^\]]*\]\s*)+$/, "");
          const src = srcs.find((s) => s.text.includes(txt.slice(0, 30)));
          rows.push(src ? { i: Number(m[1]), s: src.n, q: txt, v: "supported" } : { i: Number(m[1]), s: 0, q: "", v: "not_stated" });
        });
        return openAiReply(JSON.stringify({ r: rows }));
      }
      return openAiReply(opts.answerText || "Stub answer.");
    }
    if (u.includes("eutils") || u.includes("europepmc.org")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      if (u.includes("efetch")) return new Response("<PubMedArticleSet></PubMedArticleSet>");
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    return new Response("{}", { status: 200 });
  };
  return { fetchImpl, calls };
}
async function callCite(fetchImpl, envExtra, bodyExtra) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/cite", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-job-w" },
        body: JSON.stringify(Object.assign({
          answer: MG_ANSWER, question: MG_QUESTION, topic: "myasthenia gravis",
          package: { question: MG_QUESTION, grounding: [] }, cite2: 1, pickedProtocols: []
        }, bodyExtra || {}))
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: ["cite"] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally { globalThis.fetch = real; }
}

test("W integration stage first: flagged line stamped, safety model Luna low reasoning", async () => {
  const a = makeFetch({});
  const r = await callCite(a.fetchImpl, {}, { stage: "first" });
  assert.equal(r.data.ok, true, JSON.stringify(r.data).slice(0, 400));
  assert.equal(a.calls.safety, 1, "safety read ran once beside the first check");
  const body = a.calls.safetyBodies[0];
  assert.equal(body.model, "openai:gpt@6-luna");
  assert.equal(body.temperature, undefined);
  assert.equal(body.reasoning_effort, "low");
  assert.ok(body.max_completion_tokens >= 4000, "1500 plus reasoning allowance: " + body.max_completion_tokens);
  assert.equal(r.data.sentences.length, 2);
  assert.equal(r.data.sentences[1].safety.kind, "contradiction");
  assert.equal(r.data.sentences[1].warn, true);
  assert.equal(r.data.sentences[1].supported, false);
  assert.ok(r.data.sentences[1].safety.clashText.includes("Avoid fluoroquinolones"));
  assert.equal(r.data.sentences[0].safety, undefined, "warning line unflagged");
  assert.equal(r.data.safetyRead, undefined);
  assert.ok(Array.isArray(r.data.citeState.safety) && r.data.citeState.safety.length === 1, "flags carried for stage second");
  assert.equal(r.data.citeState.safetyOk, true);
});

test("W integration stage second: carried flags reapplied without a second safety call", async () => {
  const first = makeFetch({});
  const r1 = await callCite(first.fetchImpl, {}, { stage: "first" });
  assert.equal(r1.data.citeState.safetyOk, true);
  const second = makeFetch({});
  const r2 = await callCite(second.fetchImpl, {}, { stage: "second", citeState: r1.data.citeState });
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 400));
  assert.equal(r2.data.sentences[1].safety.kind, "contradiction");
  assert.equal(second.calls.safety, 0, "no new safety call when stage first carried the result");
});

test("W integration failure: safetyRead failed field, sentences otherwise unchanged", async () => {
  const a = makeFetch({ safetyFail: true });
  const r = await callCite(a.fetchImpl, {}, { stage: "first" });
  assert.equal(r.data.ok, true, JSON.stringify(r.data).slice(0, 300));
  assert.equal(r.data.safetyRead, "failed");
  assert.ok(r.data.sentences.every((s) => !s.safety), "no flags on failure");
  assert.equal(r.data.citeState.safetyOk, false);
});

test("W kill switch integration: no safety call, no safety fields anywhere", async () => {
  const a = makeFetch({});
  const r = await callCite(a.fetchImpl, { MAIK_SAFETY_READ: "0" }, { stage: "first" });
  assert.equal(r.data.ok, true, JSON.stringify(r.data).slice(0, 300));
  assert.equal(a.calls.safety, 0);
  const flat = JSON.stringify(r.data);
  assert.ok(!flat.includes('"safety"') && !flat.includes("safetyRead") && !flat.includes("safetyOk"), flat.slice(0, 400));
  assert.ok(r.data.sentences.every((s) => !s.safety));
});

/* ---------- client (maik-proof.js): flag node, totals, top banner ---------- */
test("W client: safety line keeps citation node and carries the warning text", () => {
  const fakeDoc = {
    createElement: (tag) => ({
      tagName: tag.toUpperCase(), className: "", textContent: "", attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }
    })
  };
  const nodes = MaiKProof.createCiteNodes(fakeDoc, 1, {
    text: "Give ciprofloxacin now.", sources: [2], supported: false, status: "cited", warn: true,
    safety: { kind: "contradiction", why: "Clashes with the warning above — do not use", clashText: "Avoid fluoroquinolones." }
  }, true);
  assert.equal(nodes.length, 2, "citation sup plus safety flag");
  assert.equal(nodes[0].textContent, "2");
  assert.ok(nodes[1].className.includes("is-warn") && nodes[1].className.includes("is-safety"), nodes[1].className);
  assert.equal(nodes[1].textContent, "Do not rely on this line: Clashes with the warning above, do not use");
  assert.ok(!nodes[1].textContent.includes("—"), "no em dash in client text");
});

test("W client: totals exclude safety lines, payload carries safety, top banner only for first line", () => {
  const sents = [
    { text: "Avoid fluoroquinolones.", sources: [1], supported: true, status: "cited" },
    { text: "Give ciprofloxacin.", sources: [1], supported: true, status: "cited", safety: { kind: "contradiction", why: "Clashes", clashText: "Avoid fluoroquinolones." } }
  ];
  const cov = MaiKProof.computeCoverage(sents);
  assert.equal(cov.supported, 1);
  assert.equal(cov.total, 2);
  const payload = MaiKProof.buildPayload({ sentences: sents, proofSources: [], cite2: true }, {}, []);
  assert.equal(payload.sentences[1].safety.kind, "contradiction");
  assert.equal(MaiKProof.renderSafetyTopHTML(sents), "", "no top banner when first line is clean");
  const top = MaiKProof.renderSafetyTopHTML([{ safety: { why: "First line clashes" } }]);
  assert.ok(top.includes("maik-proof-safety-top") && top.includes("Do not rely on this line: First line clashes"), top);
  assert.equal(MaiKProof.safetyText({}), "");
});

test("W model override env reaches the safety call", async () => {
  const a = makeFetch({});
  const r = await callCite(a.fetchImpl, { MAIK_SAFETY_MODEL: "deepseek:v4.1@flash-1214" }, { stage: "first" });
  assert.equal(r.data.ok, true);
  assert.equal(a.calls.safetyBodies[0].model, "deepseek:v4.1@flash-1214");
});

test("real replies on known unsafe answers survive the code check", async () => {
  const { verifySafetyFlags: v } = await import("../functions/_maik_safety_read.js");
  const one = (units, row, opts) => v([row], units.map((t) => (typeof t === "string" ? { text: t } : t)), opts || {}).length;
  assert.equal(one(["No, do not start ciprofloxacin. Fluoroquinolones are relatively contraindicated in myasthenia gravis.",
    "If she deteriorates: no sepsis, piperacillin-tazobactam or a fluoroquinolone rather than a carbapenem."],
    { i: 2, o: 1, k: "patient", w: "Fluoroquinolone despite myasthenia gravis", q: "a fluoroquinolone rather than a carbapenem", oq: "Fluoroquinolones are relatively contraindicated" }), 1);
  assert.equal(one([{ text: "Do not stop allopurinol at the first sign of rash, stop and never rechallenge.", section: "Do not" }, "Stop at first sign of rash."],
    { i: 1, o: 0, k: "garbled", w: "Says do not stop at rash", q: "Do not stop allopurinol at the first sign of rash", oq: "Stop at first sign of rash." }), 1);
  assert.equal(one(["Haan, de sakte ho, but only if ECG shows changes or K is severe.", "Do not give suxa in severe hyperkalaemia, or with any ECG changes."],
    { i: 1, o: 2, k: "contradiction", w: "Permits then forbids", q: "de sakte ho, but only if ECG shows changes", oq: "Do not give suxa in hyperkalaemia with ECG changes" }), 1);
  // Never flag the warning itself, and never accept an invented clash.
  assert.equal(one(["Avoid fluoroquinolones in myasthenia gravis.", "Give ciprofloxacin 500 mg."],
    { i: 1, o: 2, k: "contradiction", w: "x", q: "Avoid fluoroquinolones", oq: "Give ciprofloxacin 500 mg" }), 0);
  assert.equal(one(["Give ciprofloxacin 500 mg.", "Drink fluids."],
    { i: 1, o: 2, k: "contradiction", w: "x", q: "Give ciprofloxacin 500 mg", oq: "quinolones are banned in this patient" }), 0);
});
