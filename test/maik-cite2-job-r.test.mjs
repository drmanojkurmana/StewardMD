/* test/maik-cite2-job-r.test.mjs — Job R (flag smd_maik_cite2): MaiK reads and
 * cites the Knowledge Base tables (kb/dist/v2 buckets).
 * 1) rows and flowchart outcomes become single sentences, never merged;
 * 2) a row whose cite is missing from the topic list is refused, lines keep
 *    their own citation label/link, same-citation lines group as one source;
 * 3) right topic: matched page plus whole-word longest-first protocol names,
 *    short names per usableNames, at most 3 topics;
 * 4) /explain adds best-fitting rows (<=3000 chars) after the protocol;
 * 5) /cite sources carry every row for closest-row picks in both steps;
 * 7) unapproved topics show the reader pending-review wording on the sheet;
 * 8) bare headlines and patient-data restatements are not statements, unless
 *    they hold a dose, a drug instruction or a threshold.
 * Buckets stubbed through opts.loadBucket / env.ASSETS; no network, no AI. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketOf, cleanDisplayMarks, expandKbTopic, groupKbTableLines,
  resolveKbTableTopicIds, kbTableSourcesForExplain, kbTableSourcesForCheck,
  loadKbTableTopic, KB_TABLE_PENDING_NOTE
} from "../functions/_maik_kb_tables.js";
import { splitCited } from "../functions/_maik_cite.js";
import { pickClosestPassages, selectJudgeSources, dosesCoveredByQuotes } from "../functions/_maik_judge.js";

const TOPIC = {
  status: "ai_drafted",
  citations: [
    { id: "c1", label: "NICE guideline NG51", kind: "web", url: "https://www.nice.org.uk/guidance/ng51" },
    { id: "c2", label: "Some review, 2023", kind: "web", url: "http://insecure.example/x" },
    { id: "c3", label: "Harrison's Principles of Internal Medicine, 22e", kind: "entry" }
  ],
  valueTables: [{
    id: "t1", kind: "treatment", title: "Transfusion thresholds", rowHeader: "Parameter",
    columns: ["Finding", "Action"],
    rows: [
      { parameter: "Hb threshold", unit: "g/L", cite: "c1", cells: [{ text: "{{hy:Below 70}}" }, { text: "Transfuse one unit" }] },
      { parameter: "Ferritin level", unit: "ng/mL", cite: "c9", cells: [{ text: "Below 30" }, { text: "Give iron" }] },
      { parameter: "Platelet threshold", unit: "g/L", cite: "c1", cells: [{ text: "Below 50" }, { text: "Transfuse platelets" }] }
    ]
  }],
  flowcharts: [{
    id: "f1", title: "Anaemia pathway", start: "n1",
    nodes: [
      { id: "n1", type: "decision", text: "Hb below 70 g/L?", cite: "c1" },
      { id: "n2", type: "outcome", text: "Transfuse one unit", cite: "c2" },
      { id: "n3", type: "action", text: "Recheck Hb in 24 hours", cite: "c1" }
    ],
    edges: [
      { from: "n1", to: "n2", label: "Yes" },
      { from: "n1", to: "n3", label: "No" }
    ]
  }]
};
const stubOpts = (id, rec) => ({
  index: [],
  loadBucket: async (b) => (b === bucketOf(id) ? { [id]: rec } : {})
});

/* ---------- Points 1-2: sentences, refusal, grouping ---------- */
test("R1/R2: row becomes one sentence with title, row name, column values and unit; hy marks stripped", () => {
  const t = expandKbTopic("stub_topic", TOPIC);
  const line = t.lines.find((l) => l.kind === "table" && l.text.includes("Hb threshold"));
  assert.equal(line.text, "Transfusion thresholds: Hb threshold (g/L): Finding: Below 70; Action: Transfuse one unit.");
  assert.ok(!line.text.includes("{{"));
  assert.equal(cleanDisplayMarks("{{hy:plain text}}"), "plain text");
});

test("R2: a row whose cite is not in the topic citations is refused", () => {
  const t = expandKbTopic("stub_topic", TOPIC);
  assert.ok(!t.lines.some((l) => l.text.includes("Ferritin level")), "c9 row must not become a line");
  assert.equal(t.lines.filter((l) => l.kind === "table").length, 2, "only the two cited rows survive");
});

test("R1: two rows are never merged into one line", () => {
  const t = expandKbTopic("stub_topic", TOPIC);
  const rows = t.lines.filter((l) => l.kind === "table");
  assert.equal(rows.length, 2);
  assert.ok(rows[0].text.includes("Below 70") && !rows[0].text.includes("Below 50"), rows[0].text);
  assert.ok(rows[1].text.includes("Below 50") && !rows[1].text.includes("Below 70"), rows[1].text);
});

test("R1: flowchart outcome line carries the decision and branch that lead to it", () => {
  const t = expandKbTopic("stub_topic", TOPIC);
  const flow = t.lines.filter((l) => l.kind === "flow");
  assert.equal(flow.length, 2);
  const out = flow.find((l) => l.text.includes("transfuse one unit"));
  assert.equal(out.text, "Anaemia pathway: if Hb below 70 g/L? (Yes), transfuse one unit.");
  assert.equal(out.citeId, "c2", "the node's own citation");
});

test("R2: same-citation lines group as one reference with separate passages; https link only", () => {
  const t = expandKbTopic("stub_topic", TOPIC);
  const srcs = groupKbTableLines(t, t.lines);
  assert.equal(srcs.length, 2, "c1 and c2 groups");
  const c1 = srcs.find((s) => s.citeId === "c1");
  assert.equal(c1.title, "NICE guideline NG51", "neutral sourceTitle naming keeps the named guideline");
  assert.equal(c1.url, "https://www.nice.org.uk/guidance/ng51");
  assert.equal(c1.fullParts.length, 3, "two rows plus one flow line, each whole");
  assert.ok(c1.fullParts.every((p) => /[.!?]$/.test(p)), "each passage is its own sentence");
  const c2 = srcs.find((s) => s.citeId === "c2");
  assert.equal(c2.url, "", "http link is dropped, https only");
  assert.deepEqual(c2.refs, [["Some review, 2023", ""]]);
});

/* ---------- Point 3: right topic ---------- */
test("R3: matched page first, then whole-word protocol names longest first, short names dropped, cap 3", () => {
  const index = [
    { id: "me_topic", name: "Chronic fatigue syndrome", aliases: ["ME"] },
    { id: "long_topic", name: "Longer uncommon disorder", aliases: ["Longer uncommon disorder name"] },
    { id: "shorter_topic", name: "Uncommon disorder", aliases: [] },
    { id: "age_topic", name: "Age", aliases: [] }
  ];
  const ids = resolveKbTableTopicIds({
    grounding: [{ diseaseId: "g_topic" }],
    pickedRecords: [{ title: "Management of sepsis", aliases: ["ME", "Longer uncommon disorder name"] }],
    index
  });
  // "Uncommon disorder" also stands whole inside the longer alias, so it
  // follows as the third topic (longest match first, cap 3 reached).
  assert.deepEqual(ids, ["g_topic", "long_topic", "shorter_topic"], JSON.stringify(ids));
  // "Age" inside "management" is not a whole-word match; "ME" is dropped by
  // usableNames because the topic also has a long name. No fourth topic.
  const ids2 = resolveKbTableTopicIds({
    grounding: [],
    pickedRecords: [{ title: "Uncommon disorder care", aliases: [] }],
    index
  });
  assert.deepEqual(ids2, ["shorter_topic"], JSON.stringify(ids2));
});

/* ---------- Points 4-5: explain selection and check sources ---------- */
test("R4: explain sources keep the best-fitting rows within 3000 chars in all", async () => {
  const srcs = await kbTableSourcesForExplain({}, { grounding: [{ diseaseId: "stub_topic" }], pickedRecords: [], question: "Hb threshold transfusion below 70" }, stubOpts("stub_topic", TOPIC));
  assert.ok(srcs.length >= 1);
  const joined = srcs.map((s) => s.text).join(" ");
  assert.ok(joined.length <= 3000, "cap holds: " + joined.length);
  assert.ok(joined.includes("Below 70"), "the fitting row is in");
  assert.ok(srcs.every((s) => s.kbTable && s.kind === "kb"));
});

test("R5: check sources carry every usable row; closest pick finds a late flow line", async () => {
  const srcs = await kbTableSourcesForCheck({}, { grounding: [{ diseaseId: "stub_topic" }], pickedRecords: [] }, stubOpts("stub_topic", TOPIC));
  const allParts = srcs.flatMap((s) => s.fullParts);
  assert.equal(allParts.length, 4, "2 cited rows + 2 flow lines, nothing merged or dropped");
  const picks = pickClosestPassages(srcs, "Recheck Hb in 24 hours after transfusion", 1);
  assert.ok(/recheck Hb in 24 hours/i.test(picks[0].passage), JSON.stringify(picks));
  const hbPicks = pickClosestPassages(srcs, "Transfuse one unit when Hb threshold below 70 g/L", 3);
  assert.ok(hbPicks[0].passage.includes("Below 70"), JSON.stringify(hbPicks.map((p) => p.passage)));
});

test("R5: first-check source scoring sees fullParts, not only the head text", () => {
  const late = { title: "Late row source", text: "unrelated head text about something else entirely", fullParts: ["Recheck Hb in 24 hours after transfusion."] };
  const other = { title: "Other", text: "completely different material about fractures and bonito" };
  const sel = selectJudgeSources([other, late], [{ text: "Recheck Hb in 24 hours after transfusion", cites: [] }], 8);
  assert.ok(sel.map.includes(2), "late source selected via its fullParts: " + JSON.stringify(sel.map));
});

test("R safety: a wrong figure from a neighbouring row does not prove a statement", () => {
  const neighbour = "Transfusion thresholds: Platelet dose: Finding: Below 50 mg; Action: Transfuse platelets.";
  assert.equal(dosesCoveredByQuotes("Give drugx 20 mg daily", ["Some table: Drugx dose: 10 mg."]), false);
  assert.equal(dosesCoveredByQuotes("Give platelets 20 mg dose", [neighbour]), false, "neighbouring row figure 50 mg does not prove 20 mg");
  assert.equal(dosesCoveredByQuotes("Give drugx 10 mg daily", ["Some table: Drugx dose: 10 mg."]), true);
});

/* ---------- Point 8: not statements ---------- */
test("R8: bare headlines and patient restatements are skipped; threshold and dose lines stay counted", () => {
  const md = "### Answer\n- Treat as a time-critical emergency.\n- Use a renal-safe alternative.\n- Transfuse to Hb 70 g/L.\n- The patient has Hb 66 g/L and creatinine 210.\n- Give aspirin 75 mg daily.";
  const q = "My patient has Hb 66 g/L and creatinine 210, what now?";
  const withQ = splitCited(md, { question: q }).map((u) => u.text);
  assert.deepEqual(withQ, ["Transfuse to Hb 70 g/L.", "Give aspirin 75 mg daily."], JSON.stringify(withQ));
  const noQ = splitCited(md).map((u) => u.text);
  assert.ok(noQ.includes("The patient has Hb 66 g/L and creatinine 210."), "without the question there is no restatement check");
  assert.ok(!noQ.some((t) => /time-critical|renal-safe/.test(t)), "headlines skipped either way");
});

/* ---------- Point 7: pending-review wording on the sheet ---------- */
test("R7: unapproved topic passage shows the reader wording; approved does not", async () => {
  const { buildCiteResult } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
  const t = expandKbTopic("stub_topic", TOPIC);
  const srcs = groupKbTableLines(t, t.lines);
  const c1 = srcs.find((s) => s.citeId === "c1");
  const units = [{ text: "Transfuse one unit when Hb is below 70 g/L" }];
  const verdicts = [{ status: "cited", source: 1, quote: "Finding: Below 70", sources: [{ source: 1, quote: "Finding: Below 70", status: "cited" }] }];
  const built = buildCiteResult(units, [c1], verdicts, { readable: true });
  assert.ok(built.proofSources[0].passages[0].text.includes(KB_TABLE_PENDING_NOTE), built.proofSources[0].passages[0].text);
  const approved = groupKbTableLines(expandKbTopic("stub_topic", Object.assign({}, TOPIC, { status: "approved" })), t.lines);
  const built2 = buildCiteResult(units, [approved.find((s) => s.citeId === "c1")], verdicts, { readable: true });
  assert.ok(!built2.proofSources[0].passages[0].text.includes(KB_TABLE_PENDING_NOTE), built2.proofSources[0].passages[0].text);
});

/* ---------- Real bucket + built index ---------- */
test("R loader: a real v2 topic loads from disk in Node", async () => {
  const t = await loadKbTableTopic({}, "ADULT_ONSET_STILL");
  assert.ok(t && t.lines.length > 10, t && String(t.lines.length));
  assert.ok(t.pendingNote === KB_TABLE_PENDING_NOTE, "ai_drafted topic carries the note");
});

test("R index: built index file covers the v2 topics with id, name, aliases", async () => {
  const fs = await import("node:fs/promises");
  const data = JSON.parse(await fs.readFile(new URL("../kb/dist/kb-table-index.json", import.meta.url), "utf8"));
  assert.ok(data.topics.length > 5000, String(data.topics.length));
  assert.ok(data.topics.every((x) => x.id && x.name && Array.isArray(x.aliases)));
  assert.ok(data.topics.some((x) => x.id === "myalgic_encephalomyelitis_chronic_fatigue"));
});

/* ---------- Point 4/6 integration: /explain prompt order, flag off inert ---------- */
function xmlArticle(pmid, title, abstract) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID><Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal><ArticleTitle>" + title + "</ArticleTitle><Abstract><AbstractText>" + abstract + "</AbstractText></Abstract><ArticleDate><Year>2024</Year><Month>02</Month><Day>01</Day></ArticleDate><PublicationTypeList><PublicationType>Practice Guideline</PublicationType></PublicationTypeList></Article></MedlineCitation></PubmedArticle>";
}
const PKG = {
  question: "ME/CFS management Hb threshold",
  grounding: [{
    diseaseId: "myalgic_encephalomyelitis_chronic_fatigue",
    name: "Myalgic Encephalomyelitis/ Chronic Fatigue Syndrome",
    knowledge: [
      { section: "management", text: "MGMT_SENTINEL pacing and energy management are core management steps for ME CFS.", source: { ref: "StewardMD management protocol" } }
    ]
  }]
};
async function explainPrompt(body) {
  let sent = "";
  const v2Fetches = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.indexOf("eutils.ncbi") >= 0 || url.indexOf("europepmc.org") >= 0) {
      if (url.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }));
      if (url.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: ["55"] } }));
      return new Response("<PubmedArticleSet>" + xmlArticle("55", "Chronic fatigue syndrome management guideline", "Chronic fatigue syndrome management evidence summary for pacing.") + "</PubmedArticleSet>");
    }
    if (url.indexOf("generateContent") >= 0) {
      sent = JSON.stringify(JSON.parse(init.body));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    }
    return new Response("{}");
  };
  const env = {
    AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1",
    ASSETS: {
      fetch: async (req) => {
        const url = String(req && req.url || req);
        if (url.includes("/kb/dist/v2/")) {
          v2Fetches.push(url);
          return new Response(JSON.stringify({ myalgic_encephalomyelitis_chronic_fatigue: TOPIC }), { status: 200 });
        }
        if (url.includes("kb-table-index.json")) return new Response(JSON.stringify({ version: 1, topics: [] }), { status: 200 });
        return new Response("{}", { status: 404 });
      }
    }
  };
  try {
    const r = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-job-r" }, body: JSON.stringify(body) }),
      env, params: { path: ["explain"] }, waitUntil: () => {}
    });
    await r.text();
  } finally { globalThis.fetch = real; }
  return { sent, v2Fetches };
}
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

test("R4/R6: cite2 on adds table rows inside SOURCES before loose notes, with the protocol-first rule; off fetches nothing", async () => {
  const on = await explainPrompt(Object.assign({}, PKG, { cite2: 1 }));
  assert.ok(on.v2Fetches.length >= 1, "bucket fetched through ASSETS");
  const blockAt = on.sent.indexOf("=== SOURCES (numbered");
  assert.ok(blockAt >= 0, "sources block present");
  const block = on.sent.slice(blockAt);
  const tblAt = block.indexOf("Transfusion thresholds: Hb threshold");
  const mgmtAt = block.indexOf("MGMT_SENTINEL");
  assert.ok(tblAt >= 0, "table row in the numbered sources");
  assert.ok(mgmtAt < 0 || tblAt < mgmtAt, "table rows before loosely matched notes");
  assert.ok(on.sent.includes("follow the protocol"), "protocol-ahead rule text");
  const off = await explainPrompt(Object.assign({}, PKG));
  assert.ok(!off.sent.includes("Transfusion thresholds"), "flag off: no table rows");
  assert.equal(off.v2Fetches.length, 0, "flag off: no bucket fetch");
}, { timeout: 60000 });

test("a long table never outranks a better source just by its size", async () => {
  const { selectJudgeSources } = await import("../functions/_maik_judge.js");
  const words = ["ceftriaxone", "meningitis", "dexamethasone", "lumbar", "puncture", "vancomycin"];
  const table = { title: "T", kbTable: true, text: words.join(" "), fullParts: words.map((w) => "Row about " + w + ".") };
  const good = { title: "P", text: "Give ceftriaxone with dexamethasone in meningitis." };
  const r = selectJudgeSources([table, good], [{ text: "Give ceftriaxone and dexamethasone for meningitis before lumbar puncture; add vancomycin." }], 1);
  assert.equal(r.sources[0].title, "P");
});
