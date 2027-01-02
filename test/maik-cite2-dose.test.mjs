/* test/maik-cite2-dose.test.mjs — Job K with stubbed fetch:
 * 1) matched protocol dose lines reach prompt + checker under the protocol's own title
 * 2) after the answer, uncited dose statements are looked up in owned protocol/drug-index
 *    lines (drug AND condition, max 6 lines/drug) and re-judged with those extra sources
 * 3) still-unsourced dose statements keep the amber "No source found..." mark (client)
 * 4) dose rule at the END of the prompt next to the question, good+bad example, 20-cap
 * 5) fragments ("Age >=80 years") are checked joined to their lead-in line
 * 6) sheet names are neutral (sourceTitle); protocols keep their own title */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { onRequest, buildCite2DoseTail } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { splitCited } = await import(new URL("../functions/_maik_cite.js", import.meta.url));
const { buildJudge, claimNeedsWarn } = await import(new URL("../functions/_maik_judge.js", import.meta.url));
const { findDoseLines, loadOwnedDoseCorpus, conditionTermsOf, drugCanonsOf } = await import(new URL("../functions/_maik_dose_sources.js", import.meta.url));
const Proof = require("../maik-proof.js");

/* ---------- 5. Fragments ---------- */

test("splitCited joins short list fragments to the lead-in unit above them", () => {
  const md = [
    "**Reduce to 2.5 mg twice daily if at least two of these criteria are met:** [3]",
    "- Age ≥80 years",
    "- Weight ≤60 kg",
    "- Serum creatinine ≥133 µmol/L (≈1.5 mg/dL)",
    "- Standard dose: apixaban 5 mg orally twice daily. [3]"
  ].join("\n");
  const units = splitCited(md);
  const frags = units.filter((u) => u.checkText);
  assert.equal(frags.length, 3, "the three criteria fragments join the lead-in: " + JSON.stringify(units));
  assert.equal(frags[0].text, "Age ≥80 years");
  assert.match(frags[0].checkText, /Reduce to 2\.5 mg twice daily/);
  assert.match(frags[0].checkText, /Age ≥80 years/);
  assert.deepEqual(frags[0].checkCites, [3], "lead-in cites carry to the fragment check");
  assert.match(frags[2].checkText, /Weight ≤60 kg[\s\S]*Serum creatinine ≥133/);
  assert.ok(!units.some((u) => u.text === "Age ≥80 years" && !u.checkText), "no fragment is left to check alone");
  assert.ok(units.some((u) => u.text.startsWith("Standard dose: apixaban 5 mg")), "full sentence after the list stays its own unit");
});

test("splitCited remembers a dropped lead-in line for the fragments under it", () => {
  const md = [
    "**Key safety points:**",
    "Give apixaban 5 mg twice daily unless two criteria apply:",
    "- Age ≥80 years",
    "- Weight ≤60 kg"
  ].join("\n");
  const units = splitCited(md);
  const frag = units.find((u) => u.text === "Age ≥80 years");
  assert.ok(frag && frag.checkText && /unless two criteria apply/.test(frag.checkText), "fragment joined to dropped lead-in: " + JSON.stringify(units));
  assert.equal(claimNeedsWarn(frag.checkText), true, "joined checkText still warns when uncited");
  const judge = buildJudge([{ text: "Reduce apixaban when age is 80 or older and weight is 60 kg or less." }], [frag]);
  assert.ok(judge.user.includes("unless two criteria apply"), "judge sees the joined text");
});

/* ---------- 2. Owned dose-line lookup (pure + real corpus) ---------- */

test("findDoseLines: drug AND condition both required, at most 6 lines per drug", () => {
  const corpus = [
    { title: "Pulmonary embolism protocol", kind: "protocol", searchText: "acute pulmonary embolism PE", line: "Apixaban: 10 mg twice daily for 7 days, then 5 mg twice daily." },
    { title: "Atrial fibrillation protocol", kind: "protocol", searchText: "atrial fibrillation AF", line: "Apixaban: 5 mg orally twice daily." },
    ...Array.from({ length: 9 }, (_, i) => ({ title: "Pulmonary embolism protocol", kind: "protocol", searchText: "acute pulmonary embolism PE", line: "Apixaban extra line " + i + " 5 mg twice daily." }))
  ];
  const pe = findDoseLines([{ drugs: ["apixaban"], terms: ["pulmonary", "embolism"] }], corpus, { perDrug: 6 });
  const peText = pe.map((g) => g.lines.join(" ")).join(" ");
  assert.match(peText, /10 mg twice daily for 7 days/, "PE claim finds the PE apixaban line");
  assert.ok(!/5 mg orally twice daily/.test(peText.replace("then 5 mg twice daily", "")), "AF line does not leak into the PE claim");
  const total = pe.reduce((n, g) => n + g.lines.length, 0);
  assert.ok(total <= 6, "at most 6 extra lines per drug, got " + total);
  const af = findDoseLines([{ drugs: ["apixaban"], terms: ["atrial", "fibrillation"] }], corpus, { perDrug: 6 });
  assert.match(af.map((g) => g.lines.join(" ")).join(" "), /5 mg orally twice daily/, "AF claim finds the AF line");
  assert.ok(!af.some((g) => g.title === "Pulmonary embolism protocol"), "wrong-condition protocol excluded");
});

test("real owned corpus: PE apixaban claim finds the pulmonary embolism protocol line", async () => {
  const corpus = await loadOwnedDoseCorpus({ grounding: [{ diseaseId: "pe", name: "Pulmonary embolism" }] });
  assert.ok(corpus.length > 1000, "corpus built from owned protocols + treatments: " + corpus.length);
  const terms = conditionTermsOf({ grounding: [{ diseaseId: "pe", name: "Pulmonary embolism" }] }, "anticoagulation in acute PE", "", ["apixaban"]);
  const groups = findDoseLines([{ drugs: ["apixaban"], terms }], corpus, { perDrug: 6 });
  const flat = groups.flatMap((g) => g.lines.map((l) => g.title + " :: " + l));
  assert.ok(flat.some((x) => x.startsWith("Acute pulmonary embolism") && /10 mg/.test(x) && /twice daily/.test(x)), "PE protocol apixaban regimen found: " + flat.slice(0, 3).join(" | "));
  assert.ok(!flat.some((x) => x.startsWith("Atrial fibrillation")), "AF protocol excluded for a PE claim");
});

/* ---------- /cite integration with stubbed fetch ---------- */

function judgeSourcesOf(user) {
  const m = /\n<<<BEGIN UNTRUSTED>>>\n([\s\S]*?)\n<<<END UNTRUSTED>>>/.exec(user || "");
  const block = m ? m[1] : "";
  return block.split(/\n(?=\[\d+\] )/g).map((part) => {
    const mm = /^\[(\d+)\] ([\s\S]*)$/.exec(part.trim());
    return mm ? { n: Number(mm[1]), text: mm[2] } : null;
  }).filter(Boolean);
}

async function callCite({ pkg, answer, question, topic, judgeReply, cite2 }) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("europepmc") || u.includes("eutils.ncbi")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    if (u.includes("api.runware.ai")) {
      const msgs = JSON.parse(init.body).messages;
      if (msgs[0] && String(msgs[0].content || "").includes("You match a doctor's question")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ p: [] }) }, finish_reason: "stop" }] }));
      }
      if (msgs[0] && String(msgs[0].content || "").includes("final safety read")) {
        // Job W safety read: not a judge call; empty flags, never counted here.
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ r: [] }) }, finish_reason: "stop" }] }));
      }
      const user = msgs[1].content;
      calls.push(user);
      const content = judgeReply(calls.length, user);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }] }));
    }
    return new Response("{}");
  };
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/cite", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-doseK" }, body: JSON.stringify({ answer, question, topic, cite2, package: pkg }) }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["cite"] }, waitUntil: () => {}
    });
    return { data: await res.json(), calls };
  } finally { globalThis.fetch = real; }
}

function supportedBy(user, needle) {
  const srcs = judgeSourcesOf(user);
  const hit = srcs.find((s) => s.text.toLowerCase().includes(needle.toLowerCase()));
  if (!hit) return null;
  // Quote from the needle onward (Job N dose gate: the quote must carry the figure).
  const t = hit.text.replace(/\s+/g, " ").trim();
  const at = Math.max(0, t.toLowerCase().indexOf(needle.toLowerCase()));
  return { i: 1, s: hit.n, q: t.slice(at, at + 90), v: "supported" };
}

test("/cite: uncited dose claim is re-judged with owned lines naming drug + condition", async () => {
  const pkg = {
    grounding: [{ diseaseId: "atrial_fib", name: "Atrial fibrillation", knowledge: [
      { section: "overview", text: "Atrial fibrillation stroke prevention uses oral anticoagulation.", source: { ref: "Harrison 22e" } }
    ] }]
  };
  const answer = "Apixaban 5 mg orally twice daily is the standard dose in atrial fibrillation.";
  const { data, calls } = await callCite({
    pkg, answer, question: "apixaban dose in AF", topic: "atrial fibrillation", cite2: 1,
    judgeReply: (n, user) => {
      if (n === 1) return { r: [{ i: 1, s: 1, q: "Atrial fibrillation stroke prevention uses oral anticoagulation", v: "not_stated" }] };
      const row = supportedBy(user, "5 mg orally twice daily");
      assert.ok(row, "second judge call carries an owned apixaban line: " + user.slice(0, 600));
      return { r: [row] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(calls.length, 2, "exactly one extra judge pass for the uncited dose claim");
  assert.equal(data.sentences[0].supported, true, "dose claim now sourced from the owned line");
  assert.equal(data.sentences[0].text, "Apixaban 5 mg orally twice daily is the standard dose in atrial fibrillation.", "model sentence untouched");
  const titles = (data.proofSources || []).map((s) => s.title);
  assert.ok(titles.length >= 1 && titles[0] !== "StewardMD Drug Index / protocol", "no raw drug-index/protocol title in sheet: " + titles.join(" | "));
});

test("/cite: without cite2 there is no dose lookup (flag off = no change)", async () => {
  const pkg = {
    grounding: [{ diseaseId: "atrial_fib", name: "Atrial fibrillation", knowledge: [
      { section: "overview", text: "Atrial fibrillation stroke prevention uses oral anticoagulation.", source: { ref: "Harrison 22e" } }
    ] }]
  };
  const { data, calls } = await callCite({
    pkg, answer: "Apixaban 5 mg orally twice daily is the standard dose in atrial fibrillation.", question: "apixaban dose in AF", topic: "atrial fibrillation", cite2: undefined,
    judgeReply: () => ({ r: [] })
  });
  assert.equal(calls.length, 1, "single judge pass when cite2 off");
  assert.equal(data.sentences[0].supported, false);
  assert.equal(data.sentences[0].warn, true, "uncited dose claim still flagged warn");
});

test("/cite: sheet titles neutral via sourceTitle; protocol keeps its own title and dose lines", async () => {
  const pkg = {
    grounding: [{ diseaseId: "pe", name: "Pulmonary embolism", knowledge: [
      { section: "harrison.pearl", text: "HARRISON_SENTINEL pulmonary embolism risk stratification uses haemodynamics and troponin.", source: { ref: "Harrison's Principles of Internal Medicine 22e" } }
    ] }],
    protocol: {
      id: "pulmonary-embolism",
      title: "Acute pulmonary embolism: risk stratification and treatment",
      summary: "Anticoagulate by haemodynamic risk.",
      lines: ["Apixaban: 10 mg orally twice daily for 7 days, then 5 mg twice daily. Can be started without parenteral lead-in."]
    },
    treatment: { default: {
      line: "management", steps: ["Start anticoagulation."], source: null,
      dosing: [{ drug: "rivaroxaban", dose: "15 mg twice daily for 21 days, then 20 mg once daily", route: "PO", freq: "twice daily" }]
    } }
  };
  const answer = "Apixaban 10 mg orally twice daily for 7 days is the pulmonary embolism regimen.";
  const { data, calls } = await callCite({
    pkg, answer, question: "anticoagulation in acute PE", topic: "pulmonary embolism", cite2: 1,
    judgeReply: (n, user) => {
      const row = supportedBy(user, "10 mg orally twice daily for 7 days");
      assert.ok(row, "protocol dose line reached the checker in call " + n + ": " + user.slice(0, 500));
      return { r: [row] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(data.sentences[0].supported, true);
  assert.equal(data.proofSources[0].title, "Acute pulmonary embolism: risk stratification and treatment", "protocol shows its own title");
  const allTitles = (data.proofSources || []).map((s) => s.title).join(" | ");
  assert.ok(!/Harrison's Principles/i.test(allTitles), "raw Harrison title never reaches the sheet: " + allTitles);
  assert.ok(calls[0].includes("15 mg twice daily"), "treatment dosing still reaches checker");
});

/* ---------- 4. Prompt tail ---------- */

test("dose tail: at the end next to the question, one good and one bad example, 20-cap unless Detailed", () => {
  const tail = buildCite2DoseTail("apixaban dose in AF", {});
  assert.ok(tail.startsWith("\n\n=== CLINICIAN QUESTION ===\napixaban dose in AF\nDOSE RULE"), "question repeated directly before the rule");
  assert.match(tail, /Good: "Apixaban 10 mg twice daily for 7 days, then 5 mg twice daily \[n\]"/);
  assert.match(tail, /Bad: "Apixaban 10 mg twice daily"/);
  assert.match(tail, /"Apixaban, dose: check local protocol"/);
  assert.match(tail, /State each dose once/);
  assert.match(tail, /20 statements at most/);
  assert.match(tail, /unless Detailed was chosen/);
  const det = buildCite2DoseTail("apixaban dose in AF", { unlimited: true });
  assert.match(det, /No statement limit for this answer: Detailed was chosen/);
  assert.ok(!/Limit the whole answer to 20/.test(det), "Detailed lifts the cap");
});

async function explainSent(body) {
  let sent = "";
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.indexOf("eutils.ncbi") >= 0 || url.indexOf("europepmc.org") >= 0) {
      if (url.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    if (url.indexOf("generateContent") >= 0) {
      sent = JSON.stringify(JSON.parse(init.body));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    }
    return new Response("{}");
  };
  try {
    const r = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-doseK2" }, body: JSON.stringify(body) }),
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["explain"] }, waitUntil: () => {}
    });
    await r.text();
  } finally { globalThis.fetch = real; }
  return sent;
}

const EXPLAIN_PKG = {
  question: "anticoagulation in acute PE",
  grounding: [{ diseaseId: "pe", name: "Pulmonary embolism", knowledge: [
    { section: "management", text: "Anticoagulate pulmonary embolism by haemodynamic risk class.", source: { ref: "StewardMD management protocol" } }
  ] }],
  protocol: {
    id: "pulmonary-embolism", title: "Acute pulmonary embolism: risk stratification and treatment",
    summary: "Give a DOAC for low risk PE.",
    lines: ["Apixaban: 10 mg orally twice daily for 7 days, then 5 mg twice daily."]
  }
};

test("/explain cite2 on: protocol dose lines in prompt, dose rule LAST after sources; off: neither", async () => {
  const sent = await explainSent({ package: EXPLAIN_PKG, depth: "concise", tier: 1, cite2: 1 });
  assert.ok(sent.includes("Protocol dose lines:"), "protocol dose lines reach the prompt");
  assert.ok(sent.includes("Apixaban: 10 mg orally twice daily for 7 days"), "apixaban regimen line present");
  const ruleAt = sent.indexOf("DOSE RULE for this answer");
  const srcAt = sent.indexOf("=== SOURCES (numbered");
  assert.ok(ruleAt > srcAt && srcAt > 0, "dose rule sits at the END, after the sources block");
  assert.ok(sent.includes("dose: check local protocol"), "bad-example deferral phrase present");
  assert.ok(sent.includes("Acute pulmonary embolism: risk stratification and treatment"), "protocol own title in sources");

  const det = await explainSent({ package: EXPLAIN_PKG, depth: "detailed", cite2: 1 });
  assert.ok(det.includes("No statement limit for this answer: Detailed was chosen"), "Detailed lifts the 20-statement cap");

  const off = await explainSent({ package: { question: EXPLAIN_PKG.question, grounding: EXPLAIN_PKG.grounding }, depth: "concise", tier: 1 });
  assert.ok(!off.includes("DOSE RULE for this answer"), "no dose tail when cite2 off");
  assert.ok(!off.includes("=== SOURCES (numbered"), "no sources block when cite2 off");
});

/* ---------- 3+6. Client sheet/marker (pure helpers, no DOM) ---------- */

function fakeDoc() {
  return {
    createElement: (tag) => ({
      tagName: String(tag).toUpperCase(), className: "", textContent: "", attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }
    })
  };
}

test("client: warn sentence gets the amber 'No reference found. Check before use.' mark", () => {
  const nodes = Proof.createCiteNodes(fakeDoc(), 0, { text: "Apixaban 7 mg daily.", sources: [], supported: false, status: "uncited", warn: true }, true);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].textContent, "No reference found. Check before use.");
  assert.match(nodes[0].className, /is-warn/);
});

test("client: neutral titles pass through; sheet control appears for warn-only answers", () => {
  assert.equal(Proof.cite2KbTitle("Standard internal-medicine reference", "Harrison's Principles of Internal Medicine 22e"), "Standard internal-medicine reference");
  assert.equal(Proof.cite2KbTitle("StewardMD Drug Index", ""), "StewardMD Drug Index");
  assert.equal(Proof.cite2KbTitle("Acute pulmonary embolism: risk stratification and treatment", ""), "Acute pulmonary embolism: risk stratification and treatment");
  const ctrl = Proof.renderSourcesControl({ sentences: [{ text: "Apixaban 7 mg daily.", sources: [], supported: false, warn: true }], sources: [] });
  assert.match(ctrl, /without a reference · View passages/, "sheet reachable when only unsourced dose statements exist");
  assert.equal(Proof.renderSourcesControl({ sentences: [{ text: "Rest well.", sources: [], supported: false }], sources: [] }), "");
});

test("drugCanonsOf finds the claim drug for the lookup", () => {
  assert.deepEqual(drugCanonsOf("Apixaban 5 mg orally twice daily is standard."), ["apixaban"]);
});
