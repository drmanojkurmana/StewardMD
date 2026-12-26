import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
const CARDS = window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
// The app's own drug list: both guards below ask it, so a test without it proves nothing about the phone.
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
const src = readFileSync(at("/maik-local.js"), "utf8");
new Function("window", "document", src)(window, doc);
const L = window.SMD_MAIK_LOCAL, P = await L.loadProtocols(); await CARDS.answer("dengue", [], () => false);

// Draft pages of 2026-12-24: each opens for its own question and stays shut for its look-alike.
const page = (q) => (L.chatProtocol(L.readable({ question: q, asked: q, history: [] }, P), P) || {}).id || "-";
test("the eight new pages open for their questions", () => {
  for (const [q, id] of [
    ["bachche ne battery nigal li", "button-battery-ingestion"], ["membranes ruptured, cord felt in vagina, fetal heart 80", "umbilical-cord-prolapse"],
    ["head delivered but shoulders stuck, what next", "shoulder-dystocia"], ["bipolar on lithium, level 3.8, confused with coarse tremor", "lithium-poisoning"],
    ["electric shock from high tension wire, small burn on hand", "electrical-injury"], ["itching with curdy white discharge, 28f", "vulvovaginal-candidiasis"],
    ["8 weeks pregnant tsh 5.6 anti tpo positive", "raised-tsh-in-pregnancy"], ["uric acid 8.6 in routine test, no joint pain, start allopurinol?", "asymptomatic-hyperuricaemia"],
  ]) assert.equal(page(q), id, q);
});
test("look-alikes keep their own page", () => {
  const NEW = /^(?:button-battery|umbilical-cord|shoulder-dystocia|lithium-poisoning|electrical-injury|vulvovaginal|raised-tsh|asymptomatic-hyper)/;
  for (const q of ["electric shock pain in cheek on brushing", "drank battery acid", "spinal cord compression", "oral thrush in hiv", "acute gout uric acid 9 with red toe", "tsh 12 with weight gain, not pregnant", "dc shock for vt",
    "frozen shoulder in diabetic", "tumour lysis uric acid 12 after chemo no pain", "lithium starting dose bipolar", "pregnant with hyperthyroidism tsh 0.01"]) assert.doesNotMatch(page(q), NEW, q);
});
test("the pages' own warnings answer a dangerous proposal", async () => {
  const ask = async (q) => ((await L.answer({ question: q, asked: q, history: [] }, { pack: "maik-lite" }).catch(() => null)) || {}).text || "";
  assert.match(await ask("induce vomiting for swallowed button battery?"), /Do not induce vomiting/);
  assert.match(await ask("lithium overdose activated charcoal de dun?"), /Do not give activated charcoal/);
  assert.match(await ask("electrical burn diclofenac ok?"), /Avoid NSAIDs/);
});
