// Exam MCQs with options: the model's answer alone, and the named option wins over a wrong letter (iPhone bank run 2026-12-23).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.document = globalThis.document || { addEventListener() {}, createElement: () => ({ style: {} }), querySelector: () => null };
const M = createRequire(import.meta.url)("../maik-local.js")._mcq;

test("options are read only from a real A) B) list, also after the app flattens line breaks", () => {
  const flat = "In DIC except\nA) Fibrinogen decreased\nB) Thrombocytopenia\nC) Normal APTT\nAnswer with the option letter first.".replace(/\s+/g, " ");
  assert.deepEqual(M.options(flat), { A: "Fibrinogen decreased", B: "Thrombocytopenia", C: "Normal APTT" });
  assert.equal(M.options("BP 120/80 B. P. normal"), null);
  assert.deepEqual(M.options("In DIC except\nA) Fibrinogen decreased\nB) Thrombocytopenia\nC) Normal APTT"), { A: "Fibrinogen decreased", B: "Thrombocytopenia", C: "Normal APTT" });
  assert.equal(M.options("what is a) thing and b) other"), null);
  assert.equal(M.options("dose of paracetamol"), null);
});

test("the named option fixes a wrong letter; unclear answers stay as they are", () => {
  const o = { A: "Vitamin A", B: "Vitamin C", D: "Vitamin K", F: "Vitamin D" };
  assert.equal(M.fixLetter("D, Vitamin D.\n\nwhy", o), "F, Vitamin D.\n\nwhy");
  assert.equal(M.fixLetter("From MaiK's own knowledge\n\nNot in the StewardMD Knowledge Base.\n\nD) Vitamin D\nx", o).split("\n")[4], "F) Vitamin D");
  for (const t of ["F) Vitamin D", "D) Vitamin K", "A) Vitamin", "B", "Key points\nVitamin D is needed"]) assert.equal(M.fixLetter(t, o), t);
  assert.equal(M.fixLetter("anything", null), "anything");
});

test("a flattened MCQ is laid out one option per line before it reaches the model", () => {
  const q = "Which vitamin? A) Vitamin A B) Vitamin C C) Vitamin D Answer with the option letter first.";
  assert.equal(M.layout(q, M.options(q)), "Which vitamin?\nA) Vitamin A\nB) Vitamin C\nC) Vitamin D\nAnswer with the option letter first.");
});

test("short forms that are English words expand only in capitals (iPhone 2026-12-23)", async () => {
  globalThis.window = globalThis;
  await import("../kb/ai/maik-kb.js");
  const K = globalThis.MaiKKB;
  assert.equal(K.expandAbbrev("Stop all medicines in this elderly patient"), "Stop all medicines in this elderly patient");
  assert.match(K.expandAbbrev("ALL induction regimen"), /acute lymphoblastic leukemia/);
  assert.match(K.expandAbbrev("He has fever"), /^He has fever$/);
});
