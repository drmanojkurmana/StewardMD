/* test/maik-cite2-job-q.test.mjs — Job Q (flag smd_maik_cite2):
 * 1) second check picks closest lines from EVERY line of the picked protocol
 *    file, and source selection never slices cited picks away;
 * 2) protocol guideline sources (https only, cap 3) ride to the sheet;
 * 3) pre-built protocol papers: by-PMID fetch, no search, title gate;
 * 4) drug-class mention promotes NAMED members' monographs + interaction source;
 * 5) closing questions to the doctor are not statements (dose questions stay).
 * All network stubbed. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { protocolFullParts, protocolSourceText, protocolGuidelines, loadProtocolById, pickedProtocolSources, loadProtocolIndex } from "../functions/_maik_protocol_pick.js";
import { pickClosestPassages, selectJudgeSources, applyDoseCoverageGate } from "../functions/_maik_judge.js";
import { splitCited } from "../functions/_maik_cite.js";
import { loadInteractionRules, interactionSourcesFor, namedMembersOfMentionedClasses, mentionedClasses } from "../functions/_maik_interactions.js";
import { fetchPapersByPmids, protocolPaperEntries, paperTitleMatchesCondition } from "../functions/_maik_evidence.js";

const xmlArticle = ({ pmid, title, abstract }) =>
  "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID>" +
  "<Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal>" +
  "<ArticleTitle>" + title + "</ArticleTitle>" +
  "<Abstract><AbstractText>" + abstract + "</AbstractText></Abstract>" +
  "<ArticleDate><Year>2024</Year><Month>02</Month><Day>01</Day></ArticleDate>" +
  "<PublicationTypeList><PublicationType>Systematic Review</PublicationType></PublicationTypeList>" +
  "</Article></MedlineCitation></PubmedArticle>";
const xmlDoc = (articles) => "<?xml version=\"1.0\"?><PubmedArticleSet>" + articles.join("") + "</PubmedArticleSet>";

/* ---------- Point 1 ---------- */
test("Q1: hypotonic line is cut from the 6000 block but present in fullParts and picked from there", async () => {
  const proto = await loadProtocolById({}, "acute-ischaemic-stroke", { noCache: true });
  assert.ok(proto, "stroke protocol loads");
  const cut = protocolSourceText(proto, "stroke 3 hours, BP 200/110, thrombolysis possible?", { cap: 6000 });
  const full = protocolFullParts(proto);
  assert.ok(full.some((p) => p.includes("hypotonic")), "full file holds the line");
  assert.ok(!cut.includes("hypotonic"), "6000 block cuts it (the reported cause)");
  const src = { title: proto.title, kind: "protocol", text: cut, fullParts: full };
  const picks = pickClosestPassages([src], "Avoid hypotonic or glucose-containing IV fluids; use isotonic saline; oxygen only if SpO2 <94%", 3);
  assert.ok(picks.some((p) => p.passage.includes("hypotonic")), "second-check pick sees the full-file line: " + JSON.stringify(picks.map((p) => p.passage)));
  const picksCutOnly = pickClosestPassages([{ title: proto.title, kind: "protocol", text: cut }], "Avoid hypotonic or glucose-containing IV fluids; use isotonic saline", 3);
  assert.ok(!picksCutOnly.some((p) => p.passage.includes("hypotonic")), "cut block alone can never yield it");
});

test("Q1: pickedProtocolSources carries fullParts for every picked file", async () => {
  const index = await loadProtocolIndex({});
  const srcs = await pickedProtocolSources({}, ["acute-kidney-injury"], "creatinine rise", { index });
  assert.equal(srcs.length, 1);
  assert.ok(Array.isArray(srcs[0].fullParts) && srcs[0].fullParts.length > 20, "fullParts attached");
  assert.ok(srcs[0].fullParts.join(" ").includes("Stage 2:"), "stage lines present whole");
});

test("Q1: selectJudgeSources default cap 8, raised cap keeps every cited source", () => {
  const sources = Array.from({ length: 12 }, (_, i) => ({ title: "S" + i, text: "unique drugword" + i + " dose statement" }));
  const sents = [{ text: "unique drugword0 drugword1 drugword2 drugword3 drugword4 drugword5 drugword6 drugword7 drugword8 drugword9 drugword10 drugword11", cites: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }];
  assert.equal(selectJudgeSources(sources, sents).sources.length, 8, "default stays 8");
  assert.equal(selectJudgeSources(sources, sents, 24).sources.length, 12, "raised cap keeps all cited");
});

/* ---------- Point 2 ---------- */
test("Q2: protocolGuidelines keeps https only, cap 3, deduped", () => {
  const proto = { sources: [
    { org: "AHA", title: "Guideline A", year: 2026, url: "https://example.org/a" },
    { org: "Bad", title: "http link", year: 2020, url: "http://example.org/b" },
    { org: "Creds", title: "embedded creds", year: 2020, url: "https://user:pass@example.org/c" },
    { org: "WHO", title: "Guideline B", year: 2024, url: "https://example.org/d" },
    { org: "Dup", title: "same url", year: 2024, url: "https://example.org/a" },
    { org: "ESO", title: "Guideline C", year: 2025, url: "https://example.org/e" },
    { org: "Extra", title: "fourth valid", year: 2025, url: "https://example.org/f" }
  ] };
  const g = protocolGuidelines(proto);
  assert.equal(g.length, 3);
  assert.deepEqual(g.map((x) => x.org), ["AHA", "WHO", "ESO"]);
  assert.equal(g[0].year, "2026");
});

test("Q2: stroke protocol guidelines are real https sources, max 3", async () => {
  const proto = await loadProtocolById({}, "acute-ischaemic-stroke", { noCache: true });
  const g = protocolGuidelines(proto);
  assert.ok(g.length >= 1 && g.length <= 3);
  assert.ok(g.every((x) => x.url.startsWith("https://") && x.org && x.title));
});

test("Q2: client payload keeps https guidelines (cap 3) and drops http", async () => {
  const proof = (await import("../maik-proof.js")).default || (await import("../maik-proof.js"));
  const r = { cite2: true, sentences: [{ text: "Give aspirin.", sources: [1], supported: true }],
    proofSources: [{ id: 1, title: "Acute ischaemic stroke", passages: [{ text: "Give aspirin." }], guidelines: [
      { org: "AHA", title: "G1", year: "2026", url: "https://example.org/a" },
      { org: "Bad", title: "G2", year: "2020", url: "http://example.org/b" },
      { org: "WHO", title: "G3", year: "2024", url: "https://example.org/c" }
    ] }] };
  const payload = proof.buildPayload(r, null, null);
  assert.equal(payload.sources[0].guidelines.length, 2, JSON.stringify(payload.sources[0].guidelines));
  assert.ok(payload.sources[0].guidelines.every((x) => x.url.startsWith("https://")));
});

/* ---------- Point 5 ---------- */
test("Q5: closing questions to the doctor are skipped; dose-carrying questions stay counted", () => {
  const md = "### Answer\n- Give aspirin 75 mg daily.\n- Want the paediatric dose or the IV regimen for admission?\n- Do you want the dosing table?\n- Should I give 5 mg now?";
  const units = splitCited(md);
  const texts = units.map((u) => u.text);
  assert.ok(texts.some((t) => t.includes("aspirin 75 mg")), JSON.stringify(texts));
  assert.ok(!texts.some((t) => /paediatric dose/i.test(t)), "Want-the closing question dropped: " + JSON.stringify(texts));
  assert.ok(!texts.some((t) => /do you want/i.test(t)), "Do-you closing question dropped");
  assert.ok(texts.some((t) => /5 mg/.test(t)), "dose-carrying question stays a claim: " + JSON.stringify(texts));
});

/* ---------- Point 4 ---------- */
test("Q4: SSRI mention expands only to members the answer names; interaction source fires for the named pair", async () => {
  const rules = await loadInteractionRules({});
  assert.ok(rules, "real interaction rules load from disk");
  const q = "starting an SSRI in a 70 year old on aspirin";
  const answer = "Choose sertraline 25 mg daily. Add omeprazole 20 mg daily. Do not stop aspirin.";
  assert.deepEqual(mentionedClasses(q).map((c) => c.key), ["ssri"]);
  const named = ["sertraline", "aspirin", "omeprazole"];
  assert.deepEqual(namedMembersOfMentionedClasses(rules, named, [q, answer]), ["sertraline"], "omeprazole is a PPI but no PPI class mentioned; fluoxetine never named");
  assert.deepEqual(namedMembersOfMentionedClasses(rules, ["aspirin"], [q, answer]), [], "no member named -> nothing loaded");
  const srcs = interactionSourcesFor(rules, named, [q, answer]);
  assert.equal(srcs.length, 1);
  assert.equal(srcs[0].title, "StewardMD interaction rules");
  assert.ok(/aspirin with sertraline|sertraline with aspirin/.test(srcs[0].text), srcs[0].text);
  assert.ok(/bleeding/i.test(srcs[0].text), "named pair rule text: " + srcs[0].text);
  assert.deepEqual(interactionSourcesFor(rules, named, ["sertraline with aspirin"]), [], "no class mentioned -> no source");
});

/* ---------- Point 3 ---------- */
test("Q3: by-PMID fetch makes one efetch call, no search, and gates on condition-in-title", async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
    if (u.includes("efetch")) {
      return new Response(xmlDoc([
        xmlArticle({ pmid: "111", title: "Stroke thrombolysis systematic review", abstract: "Thrombolysis benefit in acute stroke." }),
        xmlArticle({ pmid: "222", title: "Unrelated headache review", abstract: "Headache management." })
      ]), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const entries = [
      { pmid: "111", title: "Stroke thrombolysis systematic review", journal: "Lancet", year: "2024", pubtype: "Systematic Review" },
      { pmid: "222", title: "Unrelated headache review", journal: "Lancet", year: "2024", pubtype: "Review" }
    ];
    const papers = await fetchPapersByPmids({}, entries, { phrases: ["stroke"] });
    assert.equal(papers.length, 1, "off-title paper gated out");
    assert.equal(papers[0].pmid, "111");
    assert.ok(papers[0].abstract.includes("Thrombolysis benefit"));
    assert.equal(calls.length, 1, "exactly one network call: " + JSON.stringify(calls));
    assert.ok(calls[0].includes("efetch") && calls[0].includes("id=111"), calls[0]);
    assert.ok(!calls.some((u) => u.includes("esearch")), "no search performed");
  } finally { globalThis.fetch = realFetch; }
});

test("Q3: title gate and stored-index lookup", () => {
  assert.ok(paperTitleMatchesCondition("Acute ischaemic stroke guideline", ["ischaemic stroke"]));
  assert.ok(!paperTitleMatchesCondition("Headache review", ["ischaemic stroke"]));
  const index = { version: 1, protocols: { "acute-ischaemic-stroke": { title: "Stroke", papers: [{ pmid: "9", title: "Stroke review", journal: "J", year: "2024", pubtype: "Review" }] } } };
  assert.equal(protocolPaperEntries(index, "acute-ischaemic-stroke").length, 1);
  assert.deepEqual(protocolPaperEntries(index, "nope"), []);
  assert.deepEqual(protocolPaperEntries(null, "acute-ischaemic-stroke"), []);
});

/* ---------- Integration: prelookup + stored papers ---------- */
test("Q4 integration: cite2Prelookup adds NAMED member monograph + interaction source", async () => {
  const { cite2Prelookup } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
  const units = [
    { text: "Choose sertraline 25 mg daily", cites: [] },
    { text: "Add omeprazole 20 mg daily for gastroprotection", cites: [] },
    { text: "Do not stop aspirin without cardiology input", cites: [] }
  ];
  const ctx = { rawQ: "starting an SSRI in a 70 year old on aspirin", cleanTopic: "depression", pubmedTopic: "depression" };
  const pre = await cite2Prelookup({}, {}, units, ctx, []);
  const titles = pre.extras.map((s) => s.title);
  assert.ok(titles.some((t) => /sertraline/i.test(t)), "sertraline monograph loaded: " + JSON.stringify(titles));
  assert.ok(!titles.some((t) => /fluoxetine/i.test(t)), "unnamed SSRI member not loaded: " + JSON.stringify(titles));
  const ix = pre.extras.find((s) => s.title === "StewardMD interaction rules");
  assert.ok(ix, "interaction source present: " + JSON.stringify(titles));
  assert.ok(/bleeding/i.test(ix.text), ix.text);
}, { timeout: 60000 });

test("Q3 integration: fetchProtocolPapers skips search when stored list exists", async () => {
  const { fetchProtocolPapers } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    if (u.includes("efetch")) return new Response(xmlDoc([xmlArticle({ pmid: "111", title: "Stroke thrombolysis systematic review", abstract: "Benefit shown." })]), { status: 200 });
    return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
  };
  try {
    const index = { version: 1, protocols: { "acute-ischaemic-stroke": { title: "Stroke", papers: [{ pmid: "111", title: "Stroke thrombolysis systematic review", journal: "Lancet", year: "2024", pubtype: "Systematic Review" }] } } };
    const papers = await fetchProtocolPapers({}, { id: "acute-ischaemic-stroke", title: "Acute ischaemic stroke", aliases: ["stroke"] }, { budgetMs: 3000, limit: 6, indexOpts: { index } });
    assert.equal(papers.length, 1);
    assert.ok(!calls.some((u) => u.includes("esearch")), "no search: " + JSON.stringify(calls));
    const missing = await fetchProtocolPapers({}, { id: "not-stored", title: "X", aliases: [] }, { indexOpts: { index } });
    assert.equal(missing, null, "no stored list -> null (caller falls back to search)");
  } finally { globalThis.fetch = realFetch; }
});

/* ---------- Wrong-claim cases stay blocked ---------- */
test("Q1/Q5: dose-coverage gate still blocks a cited line whose quote lacks the dose", () => {
  const units = [{ text: "Check capillary glucose immediately, hypoglycaemia below 60 mg/dL (3.3 mmol/L) mimics stroke" }];
  const sources = [{ title: "Stroke protocol", text: "Check capillary glucose immediately. Give oxygen." }];
  const verdicts = [{ status: "cited", source: 1, quote: "Check capillary glucose immediately", sources: [{ source: 1, quote: "Check capillary glucose immediately", status: "cited" }] }];
  const out = applyDoseCoverageGate(units, verdicts, sources);
  assert.equal(out[0].status, "uncited", "60 mg/dL not in quote -> blocked");
});
