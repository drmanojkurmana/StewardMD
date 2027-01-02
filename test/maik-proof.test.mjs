/* test/maik-proof.test.mjs — unit + endpoint tests for MaiK Proof Phase 1. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildSentenceProof, splitAnswerSentences, collectSources, extractFollowups, stripFollowups } = await import(new URL("../functions/_maik_proof.js", import.meta.url));
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const ProofFlags = require("../maik-proof-flags.js");
const MaiKProof = require("../maik-proof.js");

const MALARIA_PKG = {
  question: "uncomplicated P. falciparum malaria in Odisha",
  grounding: [
    {
      diseaseId: "malaria_pf",
      name: "Plasmodium falciparum malaria",
      provenance: ["ICMR 2019 Malaria Guidelines"],
      knowledge: [
        {
          section: "treatment",
          text: "In Odisha and North-Eastern states, give artemether-lumefantrine twice daily for 3 days for uncomplicated P. falciparum malaria.",
          source: { ref: "ICMR 2019 Malaria Guidelines", page: "p. 14" }
        },
        {
          section: "transmission",
          text: "Add single-dose primaquine 0.75 mg/kg on day 2 to clear gametocytes after checking G6PD status.",
          source: { ref: "NVBDCP Drug Policy 2013", page: "p. 8" }
        }
      ]
    }
  ],
  retrieved: [
    {
      diseaseId: "malaria_pf",
      section: "monitoring",
      text: "Monitor temperature and parasite clearance; parenteral artesunate is reserved for severe malaria.",
      source: { ref: "Harrison 22e" }
    }
  ],
  sources: [
    { n: 1, title: "ICMR 2019 Malaria Guidelines" },
    { n: 2, title: "StewardMD Knowledge Base" },
    { n: 3, title: "Standard internal-medicine reference" }
  ]
};

test("splitAnswerSentences preserves P. falciparum, decimals, and strips directives/cites", () => {
  const md = [
    "### Treatment",
    "In Odisha, treat uncomplicated P. falciparum malaria with **artemether-lumefantrine** BD for 3 days [1].",
    "- Add single-dose primaquine 0.75 mg/kg on day 2 [2].",
    "- Obtain baseline ECG in elderly cardiac patients.",
    "@@MORE@@",
    "@@REFINE: pregnancy | weight | renal function@@"
  ].join("\n");
  const sents = splitAnswerSentences(md);
  assert.equal(sents.length, 3);
  assert.equal(sents[0], "In Odisha, treat uncomplicated P. falciparum malaria with artemether-lumefantrine BD for 3 days.");
  assert.equal(sents[1], "Add single-dose primaquine 0.75 mg/kg on day 2.");
  assert.equal(sents[2], "Obtain baseline ECG in elderly cardiac patients.");
});

test("buildSentenceProof attaches matching source IDs and marks unsupported sentences", () => {
  const ans = [
    "In Odisha, treat uncomplicated P. falciparum malaria with artemether-lumefantrine BD for 3 days [1].",
    "Add single-dose primaquine 0.75 mg/kg on day 2.",
    "Obtain baseline serum potassium and magnesium before discharge."
  ].join(" ");
  const proof = buildSentenceProof(ans, MALARIA_PKG);
  assert.equal(proof.sentences.length, 3);
  assert.equal(proof.sentences[0].supported, true);
  assert.ok(proof.sentences[0].sources.includes(1), "Odisha artemether-lumefantrine matches source 1");
  assert.equal(proof.sentences[1].supported, true);
  assert.ok(proof.sentences[1].sources.includes(2), "primaquine 0.75 mg/kg matches source 2");
  assert.equal(proof.sentences[2].supported, false);
  assert.deepEqual(proof.sentences[2].sources, []);
});

test("buildSentenceProof rejects conflicting drug dose and different drug names", () => {
  const ans = [
    "Give primaquine 1.5 mg/kg on day 2.",
    "Treat with chloroquine 600 mg in Odisha."
  ].join(" ");
  const proof = buildSentenceProof(ans, MALARIA_PKG);
  assert.equal(proof.sentences[0].supported, false, "conflicting dose 1.5 mg/kg vs 0.75 mg/kg is not supported");
  assert.equal(proof.sentences[1].supported, false, "chloroquine is not in the retrieved sources");
});

test("buildSentenceProof normalizes 1 g == 1000 mg and supports multi-source sentences", () => {
  const pkg = {
    grounding: [{
      diseaseId: "la_max",
      name: "Local anesthetic max dose",
      knowledge: [
        { section: "dosing", text: "Plain lidocaine maximum dose is 4.5 mg/kg up to 300 mg in adults.", source: { ref: "ICMR 2020" } },
        { section: "dosing", text: "Plain ropivacaine maximum dose is 3 mg/kg up to 200 mg in adults; cefazolin 1000 mg IV prophylaxis.", source: { ref: "WHO Model Formulary" } }
      ]
    }],
    sources: [
      { n: 1, title: "ICMR 2020" },
      { n: 2, title: "WHO Model Formulary" }
    ]
  };
  const ans = "Maximum plain adult dose is 300 mg for lidocaine and 200 mg for ropivacaine. Give cefazolin 1 g IV pre-incision.";
  const proof = buildSentenceProof(ans, pkg);
  assert.equal(proof.sentences[0].supported, true);
  assert.deepEqual(proof.sentences[0].sources, [1, 2]);
  assert.equal(proof.sentences[1].supported, true);
  assert.deepEqual(proof.sentences[1].sources, [2]);
});

test("collectSources maps treatment dosing and protocol summaries cleanly", () => {
  const pkg = {
    grounding: [{ diseaseId: "sepsis", name: "Sepsis", knowledge: [] }],
    treatment: {
      default: {
        line: "Broad-spectrum empiric beta-lactam within 1 hour",
        dosing: [{ drug: "piperacillin-tazobactam", dose: "4.5 g", route: "IV", freq: "q6h" }],
        source: "Surviving Sepsis 2021"
      }
    },
    protocol: { title: "Sepsis bundle", summary: "Measure serum lactate and draw blood cultures before antibiotics." },
    sources: [{ n: 1, title: "Surviving Sepsis 2021" }, { n: 2, title: "StewardMD management protocol" }]
  };
  const srcs = collectSources(pkg);
  assert.equal(srcs.length, 2);
  assert.ok(srcs[0].passages[0].text.includes("piperacillin-tazobactam"));
  assert.ok(srcs[1].passages[0].text.includes("Measure serum lactate"));
});

async function callExplain(env, body, { stream = false, answer = "In Odisha, give artemether-lumefantrine BD for 3 days [1]. Avoid herbal supplements." } = {}) {
  let sentPayload = null;
  let genCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u && u.url ? u.url : u);
    if (url.indexOf("streamGenerateContent") >= 0) {
      genCalls++;
      sentPayload = JSON.parse(init.body);
      const frames = [answer.slice(0, 35), answer.slice(35)].map((t) =>
        "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }) + "\r\n\r\n"
      );
      const rs = new ReadableStream({
        start(c) {
          const enc = new TextEncoder();
          frames.forEach((f) => c.enqueue(enc.encode(f)));
          c.close();
        }
      });
      return new Response(rs, { status: 200, headers: { "content-type": "text/event-stream" } });
    }
    if (url.indexOf("generateContent") >= 0) {
      genCalls++;
      sentPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: answer }] }, finishReason: "STOP" }] }));
    }
    return new Response("{}");
  };
  try {
    const headers = { "Content-Type": "application/json" };
    if (stream) headers.Accept = "text/event-stream";
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain" + (stream ? "?stream=1" : ""), { method: "POST", headers, body: JSON.stringify(body) }),
      env: Object.assign({ AI_PROVIDER: "developer", GEMINI_API_KEY: "k" }, env || {}),
      params: { path: ["explain"] },
      waitUntil: () => {}
    });
    const raw = await res.text();
    return { raw, sentPayload, genCalls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("/explain JSON returns sentences + proofSources with zero extra model calls and unchanged prompt size", async () => {
  const pkg = Object.assign({}, MALARIA_PKG);
  const withProof = await callExplain({}, { package: pkg });
  const withoutProof = await callExplain({ MAIK_PROOF: "0" }, { package: pkg });

  assert.equal(withProof.genCalls, 1, "no second model call");
  assert.equal(
    JSON.stringify(withProof.sentPayload),
    JSON.stringify(withoutProof.sentPayload),
    "prompt length and tokens are 0% changed"
  );

  const j = JSON.parse(withProof.raw);
  assert.equal(j.mode, "grounded");
  assert.ok(Array.isArray(j.sentences) && j.sentences.length === 2);
  assert.equal(j.sentences[0].supported, true);
  assert.deepEqual(j.sentences[0].sources, [1]);
  assert.equal(j.sentences[1].supported, false);
  assert.ok(Array.isArray(j.proofSources) && j.proofSources.length === 3);

  const jOff = JSON.parse(withoutProof.raw);
  assert.equal(jOff.sentences, undefined);
  assert.equal(jOff.proofSources, undefined);
});

test("/explain SSE (default whole-answer stream and MAIK_LIVE_STREAM=1) attaches sentences on done", async () => {
  for (const extraEnv of [{}, { MAIK_LIVE_STREAM: "1" }]) {
    const { raw, genCalls } = await callExplain(extraEnv, { package: MALARIA_PKG }, { stream: true });
    assert.equal(genCalls, 1);
    const events = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
    const text = events.map((e) => e.delta || "").join("");
    assert.ok(text.includes("artemether-lumefantrine"));
    const done = events.find((e) => e.done === true);
    assert.ok(done, "done event emitted");
    assert.ok(Array.isArray(done.sentences) && done.sentences.length === 2);
    assert.equal(done.sentences[0].supported, true);
    assert.equal(done.sentences[1].supported, false);
    assert.ok(Array.isArray(done.proofSources) && done.proofSources.length === 3);
  }
});

test("smd_maik_proof flag defaults ON and supports toggle", () => {
  assert.equal(ProofFlags.defs().smd_maik_proof.def, true);
  assert.equal(ProofFlags.on(), true);
});

test("client maik-proof.js strips inline cites, highlights exact words, and embeds JSON safely", () => {
  assert.equal(
    MaiKProof.stripInlineCites("Give artemether-lumefantrine BD [1, 2].\n```js\nconst a = x[1];\n```"),
    "Give artemether-lumefantrine BD.\n```js\nconst a = x[1];\n```"
  );
  const hl = MaiKProof.highlightPassageHTML(
    "In Odisha, give artemether-lumefantrine twice daily for 3 days.",
    [{ text: "Treat with artemether-lumefantrine BD for 3 days in Odisha." }]
  );
  assert.ok(hl.includes('<mark class="maik-proof-hl">Odisha</mark>'));
  assert.ok(/<mark class="maik-proof-hl">[^<]*artemether-lumefantrine[^<]*<\/mark>/.test(hl));
  assert.ok(/<mark class="maik-proof-hl">[^<]*twice daily[^<]*<\/mark>/.test(hl));
  assert.ok(hl.includes('<mark class="maik-proof-hl">3 days</mark>'));

  const html = MaiKProof.renderSourcesControl({
    sentences: [{ text: "Test </script><img onerror=alert(1)>", sources: [1], supported: true }],
    sources: [{ id: 1, title: "ICMR 2019", passages: [{ text: "Passage text here." }] }]
  });
  assert.ok(html.includes('data-proof-open="1"'));
  assert.ok(!html.includes("</script><img"), "script breakout prevented");
});

test("client proof JS files are strict ES5 (no let/const/arrow/class/template/lookbehind)", () => {
  for (const file of ["../maik-proof-flags.js", "../maik-proof.js"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(src, /\b(let|const)\b/, file + " must be ES5 (no let/const)");
    assert.doesNotMatch(src, /\bclass\s+[A-Za-z_$]/, file + " must be ES5 (no class)");
    assert.doesNotMatch(src, /=>/, file + " must not use arrow functions");
    assert.doesNotMatch(src, /`/, file + " must not use template literals");
    assert.doesNotMatch(src, /\(\?<[=!]/, file + " must not use regex lookbehind");
  }
});

test("no em-dash or en-dash in app-facing proof strings or CSS", () => {
  for (const file of ["../maik-proof-flags.js", "../maik-proof.js", "../maik-proof.css"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(src, /[—–]/, file + " must not contain em-dash or en-dash");
  }
});

test("Phase 2: splitAnswerSentences skips Assumed framing line and keeps clinical claims aligned", () => {
  const md = [
    "Assumed: adult, normal renal function, not pregnant, ~70 kg",
    "",
    "### Danger signs",
    "- Altered sensorium requires IV artesunate [1].",
    "",
    "### Answer",
    "Give artemether-lumefantrine BD for 3 days [1].",
    "**Assumed:** normal hepatic function"
  ].join("\n");
  const sents = splitAnswerSentences(md);
  assert.equal(sents.length, 2);
  assert.equal(sents[0], "Altered sensorium requires IV artesunate.");
  assert.equal(sents[1], "Give artemether-lumefantrine BD for 3 days.");
});

test("Phase 2: KNOWLEDGE_SYS carries clinical section structure + conflict rule without exceeding Phase 1 prompt budget", async () => {
  const { KNOWLEDGE_SYS } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
  assert.ok(KNOWLEDGE_SYS.length <= 8373, "prompt must stay <= Phase 1 baseline (8373 chars), got " + KNOWLEDGE_SYS.length);
  for (const token of ["Assumed:", "### Danger signs", "### Answer", "### Check first", "### Steps", "### Do not", "SOURCE CONFLICTS", "plain prose"]) {
    assert.ok(KNOWLEDGE_SYS.includes(token), "KNOWLEDGE_SYS missing: " + token);
  }
  const { sentPayload } = await callExplain({}, { package: MALARIA_PKG, tier: 1 });
  const sys = sentPayload.systemInstruction.parts[0].text;
  assert.match(sys, /OUTPUT MODE — BOTTOM LINE ONLY:.*Danger signs.*Check first.*Steps.*Do not/);
});

test("Phase 2: computeCoverage computes honest coverage grades and omits when no sources", () => {
  const high = MaiKProof.computeCoverage([{ supported: true }, { supported: true }, { supported: true }, { supported: false }]);
  assert.equal(high.level, "high");
  assert.equal(high.pct, 75);
  assert.equal(high.text, "High reference coverage · 3/4 sentences");
  assert.doesNotMatch(high.text, /correct|accurate|true|verified/i);

  const mid = MaiKProof.computeCoverage([{ supported: true }, { supported: false }]);
  assert.equal(mid.level, "mid");
  assert.equal(mid.pct, 50);

  const low = MaiKProof.computeCoverage([{ supported: true }, { supported: false }, { supported: false }, { supported: false }]);
  assert.equal(low.level, "low");

  const none = MaiKProof.computeCoverage([{ supported: false }, { supported: false }]);
  assert.equal(none.level, "none");

  assert.equal(MaiKProof.renderCoverageHTML([{ supported: true }], false), "");
  assert.ok(MaiKProof.renderCoverageHTML([{ supported: true }], true).includes("High reference coverage · 1/1 sentence"));
});

test("Phase 2: parseClinicalStructure & renderStructuredHTML render calm cards, drop empty Danger signs, and keep chat prose plain", () => {
  const clinicalMd = [
    "Assumed: adult, normal renal function, 70 kg, not pregnant <script>alert(1)</script>",
    "",
    "### Danger signs",
    "- Altered consciousness or shock requires IV artesunate.",
    "",
    "### Answer",
    "Give artemether-lumefantrine BD for 3 days.",
    "",
    "### Check first",
    "- Check G6PD status.",
    "",
    "### Steps",
    "1. Start artemether-lumefantrine with fatty food.",
    "",
    "### Do not",
    "- Do not use chloroquine for P. falciparum."
  ].join("\n");

  const fakeMd = (s) => "<p>" + s.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</p>";
  const html = MaiKProof.renderStructuredHTML(clinicalMd, fakeMd);
  assert.ok(html.includes('class="maik-proof-assumed"'));
  assert.ok(!html.includes("<script>alert(1)</script>"), "escapes Assumed value");
  for (const cls of ["maik-sec--danger", "maik-sec--answer", "maik-sec--check", "maik-sec--steps", "maik-sec--donot"]) {
    assert.ok(html.includes(cls), "renders section card " + cls);
  }

  // Danger signs = "None." must be omitted
  const noDanger = "Assumed: normal kidneys\n\n### Danger signs\nNone.\n\n### Answer\nOral rehydration.";
  const noDangerParsed = MaiKProof.parseClinicalStructure(noDanger);
  assert.equal(noDangerParsed.sections.length, 1);
  assert.equal(noDangerParsed.sections[0].kind, "answer");

  // Non-clinical chat remains plain prose (no cards, no Assumed bar)
  const chat = "Good morning! Happy to help whenever you have a clinical question.";
  const chatParsed = MaiKProof.parseClinicalStructure(chat);
  assert.equal(chatParsed.hasStructure, false);
  const chatHtml = MaiKProof.renderStructuredHTML(chat, fakeMd);
  assert.ok(!chatHtml.includes("maik-sec"));
  assert.ok(!chatHtml.includes("maik-proof-assumed"));
});

test("every heading or list is a sheet; the own-knowledge label is never lost", () => {
  const secs = (md) => MaiKProof.parseClinicalStructure(md).sections;
  assert.deepEqual(secs("Intro.\n\n## Treatment\n- a").map((s) => s.title), ["Treatment"]);
  assert.deepEqual(secs("Intro.\n\n- a\n- b").map((s) => [s.title, s.md]), [["Key points", "- a\n- b"]]);
  const own = secs("Intro.\n\nFrom MaiK's own knowledge (not in the StewardMD Knowledge Base):\n## Treatment\n- a");
  assert.deepEqual(own.map((s) => s.title), ["From MaiK's own knowledge", "Treatment"]);
  assert.match(own[0].md, /Not in the StewardMD Knowledge Base/);
  assert.equal(MaiKProof.parseClinicalStructure("It is usually viral. Rest and fluids help.").hasStructure, false);
});

test("Phase 3: extractFollowups, stripFollowups, and splitAnswerSentences handle @@FOLLOWUP cleanly", () => {
  const md = [
    "### Answer",
    "In Odisha, treat uncomplicated P. falciparum malaria with artemether-lumefantrine BD for 3 days [1].",
    "@@FOLLOWUP: 1. What if the patient is pregnant? | \"When to check a repeat blood smear?\" | What if G6PD deficient? | What if the patient is pregnant? | Fourth ignored@@",
    "@@REFINE: pregnancy | weight | renal function@@"
  ].join("\n");
  const fus = extractFollowups(md);
  assert.deepEqual(fus, [
    "What if the patient is pregnant?",
    "When to check a repeat blood smear?",
    "What if G6PD deficient?"
  ]);
  const sents = splitAnswerSentences(md);
  assert.equal(sents.length, 1);
  assert.equal(sents[0], "In Odisha, treat uncomplicated P. falciparum malaria with artemether-lumefantrine BD for 3 days.");
  assert.ok(!stripFollowups(md).includes("@@FOLLOWUP:"));
});

test("Phase 3 & Lead Review: @@FOLLOWUP prompt gated on body.proof===1, forbidden in CliniX tutor/tier2, and <= +10% token budget", async () => {
  const { KNOWLEDGE_SYS, RAG_SYS, TUTOR_SYS } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
  // Without proof:1, base KNOWLEDGE_SYS and RAG_SYS carry zero FOLLOWUP tokens
  assert.ok(!KNOWLEDGE_SYS.includes("@@FOLLOWUP"), "KNOWLEDGE_SYS has no @@FOLLOWUP for legacy clients");
  assert.ok(!RAG_SYS.includes("@@FOLLOWUP"), "RAG_SYS has no @@FOLLOWUP for legacy clients");
  // CliniX tutor prompt still explicitly forbids @@FOLLOWUP:@@
  assert.match(TUTOR_SYS, /Do NOT emit @@MORE@@, @@FOLLOWUP:@@ or @@REFINE:@@/, "CliniX tutor prompt still forbids @@FOLLOWUP");

  const ansWithLeak = [
    "In Odisha, give artemether-lumefantrine BD for 3 days [1].",
    "@@FOLLOWUP: What if the patient is pregnant? | When to repeat blood smear? | Alternative if vomiting?@@"
  ].join("\n");

  // 1. Without proof:1 (legacy client) -> no FOLLOWUP instruction in prompt, no @@FOLLOWUP in response text
  for (const pkg of [MALARIA_PKG, Object.assign({}, MALARIA_PKG, { reasoning: { differential: [{ id: "malaria", name: "Malaria", confidence: 0.9 }] } })]) {
    const noProof = await callExplain({}, { package: pkg }, { answer: ansWithLeak });
    const sysNo = noProof.sentPayload.systemInstruction.parts[0].text;
    assert.ok(!sysNo.includes("@@FOLLOWUP"), "without proof:1, system prompt has no FOLLOWUP instruction");
    const jNo = JSON.parse(noProof.raw);
    assert.ok(!jNo.text.includes("@@FOLLOWUP"), "without proof:1, JSON response text never contains @@FOLLOWUP");
    assert.equal(jNo.followups, undefined);

    for (const extraEnv of [{}, { MAIK_LIVE_STREAM: "1" }]) {
      const sNo = await callExplain(extraEnv, { package: pkg }, { stream: true, answer: ansWithLeak });
      const events = sNo.raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
      const streamedText = events.map((e) => e.delta || "").join("");
      assert.ok(!streamedText.includes("@@FOLLOWUP"), "without proof:1, SSE streamed text never contains @@FOLLOWUP");
      const done = events.find((e) => e.done === true);
      assert.equal(done.followups, undefined);
    }
  }

  // 2. With proof:1 -> prompt adds FOLLOWUP instruction (within +10% token budget), CliniX tutor still forbids it
  const withProof = await callExplain({}, { package: MALARIA_PKG, proof: 1 }, { answer: ansWithLeak });
  const sysYes = withProof.sentPayload.systemInstruction.parts[0].text;
  assert.ok(sysYes.includes("@@FOLLOWUP:"), "with proof:1, system prompt carries @@FOLLOWUP instruction");
  const noProofSys = (await callExplain({}, { package: MALARIA_PKG }, { answer: ansWithLeak })).sentPayload.systemInstruction.parts[0].text;
  assert.ok(sysYes.length <= noProofSys.length * 1.10, "prompt growth with proof:1 stays <= +10% (" + noProofSys.length + " -> " + sysYes.length + ")");
  assert.ok(sysYes.length <= 8373, "system prompt stays <= Phase 1 baseline (8373 chars), got " + sysYes.length);

  // CliniX tutor even with proof:1 still forbids @@FOLLOWUP and does not get FOLLOW-UP CHIPS
  const tutorRes = await callExplain({}, { package: MALARIA_PKG, mode: "clinix-tutor", proof: 1 }, { answer: "Keep it brief." });
  const tutorSys = tutorRes.sentPayload.systemInstruction.parts[0].text;
  assert.match(tutorSys, /Do NOT emit @@MORE@@, @@FOLLOWUP:@@ or @@REFINE:@@/);
  assert.ok(!tutorSys.includes("FOLLOW-UP CHIPS:"));

  // tier:2 still forbids @@FOLLOWUP even with proof:1
  const { sentPayload } = await callExplain({}, { package: MALARIA_PKG, tier: 2, priorLead: "Artemether-lumefantrine.", proof: 1 });
  const sys2 = sentPayload.systemInstruction.parts[0].text;
  assert.match(sys2, /Do NOT write @@MORE@@, @@FOLLOWUP:@@ or @@REFINE:@@/);
  assert.ok(!sys2.includes("FOLLOW-UP CHIPS:"));
});

test("Phase 3 & Lead Note: /explain with proof:1 returns followups + proof + freecheck unsupported on the SAME done event", async () => {
  const ans = [
    "In Odisha, give artemether-lumefantrine 999 mg BD for 3 days [1].",
    "@@FOLLOWUP: What if the patient is pregnant? | When to repeat blood smear? | Alternative if vomiting?@@"
  ].join("\n");

  const jRes = await callExplain({}, { package: MALARIA_PKG, proof: 1 }, { answer: ans });
  assert.equal(jRes.genCalls, 1, "no extra model call");
  const j = JSON.parse(jRes.raw);
  assert.deepEqual(j.followups, [
    "What if the patient is pregnant?",
    "When to repeat blood smear?",
    "Alternative if vomiting?"
  ]);
  assert.ok(Array.isArray(j.sentences) && j.sentences.length === 1);
  assert.ok(Array.isArray(j.unsupported) && j.unsupported.includes("999 mg"), "JSON includes FreeCheck unsupported items alongside Proof fields");

  for (const extraEnv of [{}, { MAIK_LIVE_STREAM: "1" }]) {
    const sRes = await callExplain(extraEnv, { package: MALARIA_PKG, proof: 1 }, { stream: true, answer: ans });
    assert.equal(sRes.genCalls, 1, "SSE uses single model call");
    const events = sRes.raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
    const done = events.find((e) => e.done === true);
    assert.deepEqual(done.followups, j.followups, "done event carries followups");
    assert.ok(Array.isArray(done.sentences) && done.sentences.length === 1, "done event carries proof sentences");
    assert.ok(Array.isArray(done.proofSources) && done.proofSources.length === 3, "done event carries proofSources");
    assert.ok(Array.isArray(done.unsupported) && done.unsupported.includes("999 mg"), "same done event carries FreeCheck unsupported");
  }

  const offRes = await callExplain({ MAIK_PROOF: "0" }, { package: MALARIA_PKG, proof: 1 }, { answer: ans });
  const sysOff = offRes.sentPayload.systemInstruction.parts[0].text;
  assert.ok(!sysOff.includes("@@FOLLOWUP"), "MAIK_PROOF=0 suppresses FOLLOWUP prompt even when proof:1 sent");
  const jOff = JSON.parse(offRes.raw);
  assert.equal(jOff.followups, undefined);
  assert.equal(jOff.sentences, undefined);
});

test("Lead Note: buildSentenceProof reuses FreeCheck synonyms (lignocaine/lidocaine, amoxycillin/amoxicillin) & daily dose math", () => {
  const pkg = {
    grounding: [{
      diseaseId: "syn_test",
      name: "Synonyms",
      knowledge: [
        { section: "dosing", text: "Plain lidocaine maximum adult dose is 300 mg.", source: { ref: "ICMR 2020" } },
        { section: "dosing", text: "Give amoxicillin 1000 mg/day orally.", source: { ref: "ICMR 2020" } }
      ]
    }],
    sources: [{ n: 1, title: "ICMR 2020" }]
  };
  const proof = buildSentenceProof(
    "Plain lignocaine maximum adult dose is 300 mg. Give amoxycillin 500 mg BD orally.",
    pkg
  );
  assert.equal(proof.sentences.length, 2);
  assert.equal(proof.sentences[0].supported, true, "lignocaine matches lidocaine via FreeCheck synonym");
  assert.equal(proof.sentences[1].supported, true, "amoxycillin 500 mg BD matches amoxicillin 1000 mg/day via FreeCheck");
});

test("Phase 3: client parseFollowups and renderFollowupsHTML render 3 safe case-aware chips", () => {
  const md = "Give artemether-lumefantrine.\n@@FOLLOWUP: What if pregnant? | Repeat smear timing? | <script>bad</script> option?@@";
  const parsed = MaiKProof.parseFollowups(md, null);
  assert.equal(parsed.text, "Give artemether-lumefantrine.");
  assert.equal(parsed.followups.length, 3);
  const html = MaiKProof.renderFollowupsHTML(parsed.followups, { topic: "Plasmodium falciparum malaria", active: true });
  assert.ok(html.includes('class="maik-proof-fu"'));
  assert.ok(html.includes('data-maik-proof-fu="1"'));
  assert.ok(html.includes('data-maik-fu-topic="Plasmodium falciparum malaria"'));
  assert.ok(html.includes('data-maik-fu-active="1"'));
  assert.ok(!html.includes("<script>bad</script>"), "escapes HTML in follow-up text");
  assert.doesNotMatch(html, /[—–]/, "no em-dash or en-dash in follow-up markup");
});
