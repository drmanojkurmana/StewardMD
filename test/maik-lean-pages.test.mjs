// 2026-12-18: the model reads the sentences that answer the question, and a follow-up never gets another disease's figure.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => { const f = new URL("../" + String(p).replace(/^\//, "").split("?")[0], import.meta.url); return { ok: existsSync(f), json: async () => JSON.parse(readFileSync(f, "utf8")), text: async () => readFileSync(f, "utf8") }; };
window.SMD_MAIK_RAG = require("../kb/ai/maik-lite-rag.js"); window.SMD_MAIK_CARDS = require("../maik-cards.js");
const M = require("../maik-local.js"), F = require("../kb/ai/maik-figs.js");

test("a long page is cut to whole sentences that answer the question", () => {
  const filler = "The committee reviewed the available evidence and noted wide variation in\npractice between the participating centres over several years. ".repeat(12);
  const page = filler + "Scrub typhus is treated with doxycycline 100 mg\ntwice daily for 7 days. Azithromycin 500 mg is used in pregnancy. " + filler;
  const out = M.trimToQuestion(page, "dose of doxycycline in scrub typhus", 400);
  assert.ok(out.length <= 420); assert.match(out, /doxycycline 100 mg twice daily for 7 days\./);
  assert.equal(M.trimToQuestion("Short page.\nOne fact.", "x", 400), "Short page.\nOne fact.");
});

test("a figure answers the question asked in the chat, or nothing is shown", async () => {
  if (window.SMD_MAIK_CARDS.load) await window.SMD_MAIK_CARDS.load();
  const ask = async (q, topic) => ((await F.search(q, { force: true, topic })) || []).map((x) => x.t).join(" ; ");
  assert.equal(await ask("what if that test is negative", "nephrotic syndrome"), "");
  assert.doesNotMatch(await ask("pathogenesis", "measles"), /typhoid|transplacental/i);
  assert.doesNotMatch(await ask("pathogenesis", "acute myeloid leukemia"), /chronic/i);
  assert.equal(await ask("when do I refer", "pulmonary embolism"), "");
  assert.match(await ask("pathogenesis", "pulmonary embolism"), /Pathophysiology of pulmonary embolism/i);
  assert.match(await ask("which single test is most useful", "hyperkalemia"), /ECG/);
});

test("library search keeps the fused order (2026-12-18: exam 79.0% to 81.6%); the encyclopedia still needs the topic word", () => {
  const c = (heading, both, score) => ({ score, both, p: { heading, text: heading }, hay: heading.toLowerCase() });
  const F = { anchors: ["whiplash"], expansion: [], mods: [], topk: 5 }, pool = () => [c("Guide > Neck sprain", true, 1), c("Guide > Dermatitis", false, 9), c("Guide > Whiplash", false, 2)];
  const heads = (mixed) => M.rerankPassages(pool(), { ...F, mixed }).map((x) => x.p.heading);
  assert.deepEqual(heads(true), ["Guide > Neck sprain", "Guide > Dermatitis"], "fused order, third page dropped as far weaker");
  assert.deepEqual(heads(false), ["Guide > Whiplash"]);
});

test("a sentence repeated inside one paragraph ends the answer; a comparison table with shared phrases is whole", () => {
  const loop = "Continue ceftriaxone and check the fever chart daily. " + "Re-evaluate the need for steroids if the patient is not critically ill, as they are not indicated. ".repeat(30);
  assert.equal(M.isLooping(loop), true);
  const kept = M.collapseRepeats(loop, 2);
  assert.ok(kept.length < 220, kept); assert.match(kept, /^Continue ceftriaxone/); assert.match(kept, /not indicated\.$/);
  const table = "| Condition | CSF |\n|---|---|\n" + ["Bacterial", "Viral", "Fungal", "Tuberculous", "Sarcoid", "Lymphoma"].map((d) => `| ${d} | CSF: **lymphocytic pleocytosis**, **raised protein**, **low glucose**; onset over days |`).join("\n");
  assert.equal(M.isLooping(table), false); assert.equal(M.collapseRepeats(table, 2), table);
});
