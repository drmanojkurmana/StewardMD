/* test/maik-proof.test.mjs — unit + endpoint tests for MaiK Proof Phase 1. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildSentenceProof, splitAnswerSentences, collectSources } = await import(new URL("../functions/_maik_proof.js", import.meta.url));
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
