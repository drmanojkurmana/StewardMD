/* The Knowledge Base search keeps word numbers, not word strings (2026-12-24): the old lists took about 690 MB on an iPhone
 * and iOS killed the page at 2 GB in the middle of a MaiK question. Same ranking as a plain reference scorer. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStewardAI } from "../kb/ai/interface.mjs";
const ch = (id, name, section, text, aliases) => ({ chunkId: id + "#" + section + "#1", diseaseId: id, diseaseName: name, section, text, aliases: aliases || "", source: { ref: "KB" } });
const chunks = [
  ch("acs", "Acute coronary syndrome", "management", "Give aspirin and clopidogrel. Aspirin first.", "mi heart attack"), ch("acs", "Acute coronary syndrome", "harrison.redFlag", "Shock or arrhythmia."),
  ch("pe", "Pulmonary embolism", "management", "Heparin. Aspirin is not enough."), ch("cdiff", "Clostridioides difficile", "management", "Oral vancomycin.", "c diff clostridium"), ch("copd", "COPD", "harrison.differential", "Asthma, heart failure.")
];
const ai = createStewardAI({ index: { chunks } }, { flags: { ai: true, ragRetrieval: true } });
test("ranking, scores, aliases and unknown words", () => {
  const top = (q) => ai.retrieve(q, 5).map((x) => x.chunkId);
  assert.equal(top("how to treat mi")[0], "acs#management#1");
  assert.equal(top("clostridium")[0], "cdiff#management#1");
  assert.deepEqual(top("zzqx"), []); assert.deepEqual(top(""), []); assert.deepEqual(top("constructor toString"), []);
  const N = chunks.length, idf = (d) => Math.log(1 + N / (1 + d));   // aspirin: twice in the first chunk, once in the pulmonary embolism one
  assert.deepEqual(ai.retrieve("aspirin", 5).map((x) => x.score), [(1 + Math.log(2)) * idf(2), idf(2)].map((x) => Math.round(x * 1000) / 1000));
  assert.equal(ai.hasTerm("vancomycin"), true); assert.equal(ai.hasTerm("zzqx"), false);
});
test("no list of word strings per chunk", () => {
  const src = readFileSync(new URL("../kb/ai/interface.mjs", import.meta.url), "utf8");
  assert.match(src, /new Int32Array/); assert.doesNotMatch(src, /\btoks: tokenize\(/);
});
