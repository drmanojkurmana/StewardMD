/* MaiK references name the real book or guideline, never "StewardMD Knowledge Base" (owner, 2026-12-27).
 * The packages here carry what a phone really sends: the app build replaces every book name with a
 * general "Standard textbooks: ..." line, so raw refs like "Harrison 22e" would hide the fault. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { cleanSourceName, nameSources } from "../functions/_maik_source_names.js";
import { NAMES } from "../functions/_maik_source_map.js";
import { buildSentenceProof, sourceNamesFor } from "../functions/_maik_proof.js";
import { evidenceStrength } from "../functions/_maik_cite.js";

const DERM = "Standard textbooks: Rook's Textbook of Dermatology; Fitzpatrick's Dermatology; Andrews' Diseases of the Skin";
const GENERIC = /StewardMD Knowledge Base|management protocol|Standard textbooks|Standard internal/;
const phonePkg = () => ({
  question: "acanthosis nigricans",
  sources: [{ n: 1, title: "StewardMD Knowledge Base" }, { n: 2, title: "StewardMD management protocol" }],
  grounding: [{ diseaseId: "acanthosis_nigricans", name: "Acanthosis nigricans", knowledge: [
    { section: "harrison.pearl", text: "Presents as symmetrical, velvety, hyperpigmented thickening of the skin at flexural sites.", source: { ref: DERM, page: "" } },
    { section: "management", text: "Treat the underlying insulin resistance with weight loss and metabolic screening.", source: { ref: DERM, page: "" } }] }]
});

test("the owner's screenshot: acanthosis nigricans shows its dermatology books, same numbering", () => {
  const names = sourceNamesFor(nameSources(phonePkg()));
  assert.deepEqual(names, Array(2).fill("Rook's Textbook of Dermatology; Fitzpatrick's Dermatology"));
  const pr = buildSentenceProof("It presents as symmetrical, velvety, hyperpigmented thickening of flexural skin.", nameSources(phonePkg()));
  assert.deepEqual(pr.sources.map((s) => s.id), [1, 2]);
  pr.sources.forEach((s) => assert.doesNotMatch(s.title, GENERIC));
  assert.ok(pr.sources.every((s) => s.passages.every((p) => !p.ref)), "installed apps turn a ref back into a general label");
});

test("treatment text uses the treatment record's own source, with its guideline", () => {
  const pkg = nameSources({ sources: [{ n: 1, title: "StewardMD management protocol" }], grounding: [{ diseaseId: "seizure_epilepsy", name: "Seizure", knowledge: [
    { section: "management", text: "Give a benzodiazepine first for an ongoing seizure.", source: { ref: "StewardMD management protocol" } }] }] });
  assert.match(sourceNamesFor(pkg)[0], /Harrison's Principles of Internal Medicine; NICE/);
});

test("a page with no usable source says so and names no book", () => {
  const pkg = nameSources({ sources: [{ n: 1, title: "StewardMD Knowledge Base" }], grounding: [{ diseaseId: "no_such_page", name: "Rare thing", knowledge: [
    { section: "overview", text: "A rare thing with a long description.", source: { ref: DERM } }] }] });
  assert.equal(sourceNamesFor(pkg)[0], "StewardMD page: Rare thing (no outside reference recorded)");
});

test("names carry no edition, chapter, page or internal note", () => {
  assert.equal(cleanSourceName("Harrison 22e \u00b7 NCS status epilepticus guideline"), "Harrison's Principles of Internal Medicine; NCS status epilepticus guideline");
  assert.equal(cleanSourceName("Harrison 22e \u00b7 rev. Harrison 22e 116-117,"), "Harrison's Principles of Internal Medicine");
  assert.equal(cleanSourceName("Robbins Basic Pathology 10th Edition (topic map; text rewritten, no verbatim text)"), "Robbins Basic Pathology");
  assert.equal(cleanSourceName("Neurogenetics references"), "");
  assert.equal(cleanSourceName(DERM), "", "a general reading list is never shown as the source of a line");
  assert.deepEqual(NAMES.filter((n) => /\b\d+e\b|\bpp?\. ?\d|\bchapter\b|\bedition\b|topic map|verbatim|stewardmd/i.test(n)), []);
});

test("a textbook is never badged as a guideline because a guideline is named beside it", () => {
  const st = evidenceStrength({ title: "Harrison's Principles of Internal Medicine; WHO", kind: "kb", text: "Plain text.", refs: "" });
  assert.notEqual(st && st.label, "Guideline");
});

test("the name map matches the knowledge base data", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/build-maik-source-names.mjs", import.meta.url)), "--check"], { stdio: "pipe" });
});

test("a misspelt disease is corrected on the phone before MaiK asks what was meant", () => {
  const HOME = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  const fix = HOME.indexOf("SMD_MAIK_ENGINE.fixTerm(q).then(null"), ask = HOME.indexOf("Could you tell me the condition, symptoms");
  assert.ok(fix > 0 && fix < ask);
  globalThis.window = globalThis.window || {};
  const E = createRequire(import.meta.url)("../edge-router.js");
  const spell = (E && E.spell) || (globalThis.window.SMD_EDGE || globalThis.SMD_EDGE).spell;
  assert.equal(spell("Acanthodis Nugrixans", { acanthosis: 1, nigricans: 1, acidosis: 1 }).text, "acanthosis nigricans");
});
