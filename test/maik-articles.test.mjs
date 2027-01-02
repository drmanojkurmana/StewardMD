/* Every disease answer carries a real PubMed article (owner, 2026-12-27). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { articlesFor, articleFromPapers, withArticleCards, articleLines } from "../functions/_maik_articles.js";
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const DIR = new URL("../kb/dist/articles/", import.meta.url);
const all = Object.assign({}, ...readdirSync(DIR).filter((f) => /^b\d\d\.json$/.test(f)).map((f) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"))));
const ID = Object.keys(all).find((k) => /haemophilia_a/.test(k)) || Object.keys(all)[0];
const pkgOf = (id) => ({ question: "x", sources: [{ n: 1, title: "StewardMD Knowledge Base" }], grounding: [{ diseaseId: id, name: "Test", knowledge: [{ section: "harrison.pearl", text: "Bleeding into soft tissue is a common presentation of this condition.", source: { ref: "Standard textbooks: A; B" } }] }] });

test("every stored article is a complete PubMed record", () => {
  const ids = Object.keys(all);
  assert.ok(ids.length > 100);
  const bad = ids.filter((k) => !/^\d{4,9}$/.test(all[k].pmid) || !all[k].title || !all[k].journal || !/^\d{4}$/.test(all[k].year) || all[k].line.split(/\s+/).length < 5 || /<[a-z/]|&[a-z]+;/i.test(all[k].title + all[k].line));
  assert.deepEqual(bad.slice(0, 5).map((k) => [k, all[k]]), []);
});

test("cards go after the cited sources, never twice, and link to PubMed", async () => {
  const a = await articlesFor({}, pkgOf(ID));
  assert.equal(a.length, 1);
  const cards = withArticleCards([{ id: 1, title: "Rook", passages: [] }], a);
  assert.deepEqual(cards.map((c) => c.id), [1, 2]);
  assert.equal(cards[1].url, "https://pubmed.ncbi.nlm.nih.gov/" + a[0].pmid + "/");
  assert.equal(withArticleCards(cards, a).length, 2);
  assert.match(articleLines(a)[0], /PubMed \d+$/);
});

test("no stored article: the live search's best paper; nothing found: no card", async () => {
  assert.deepEqual(await articlesFor({}, pkgOf("no_such_page")), []);
  assert.deepEqual(articleFromPapers([]), []);
  const [p] = articleFromPapers([{ title: "No id" }, { pmid: "123456", title: "A review", site: "BMJ", year: "2024", text: "First sentence of the abstract, long enough to stand alone here. Second one. " + "word ".repeat(80) }]);
  assert.equal(p.pmid, "123456");
  assert.ok(p.line.startsWith("First sentence") && p.line.length <= 265);
});

test("the real answer route sends the article in the cards and in the fallback list", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => String(u).includes("runware") ? new Response(JSON.stringify({ choices: [{ message: { content: "### Answer\nBleeding into soft tissue is a common presentation." }, finish_reason: "stop" }], usage: {} })) : new Response("{}");
  try {
    const res = await onRequest({ request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "content-type": "application/json", origin: "https://stewardmd.in", "X-SMD-Device": "t" }, body: JSON.stringify({ package: pkgOf(ID), proof: 1 }) }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "x", APPCHECK_EMERGENCY_OFF: "1" }, params: { path: ["explain"] }, waitUntil() {} });
    const d = await res.json();
    assert.match(d.sourceNames[d.sourceNames.length - 1], new RegExp("PubMed " + all[ID].pmid));
    assert.ok(d.proofSources.some((s) => s.pmid === all[ID].pmid && s.passages[0].text === all[ID].line));
  } finally { globalThis.fetch = real; }
});
