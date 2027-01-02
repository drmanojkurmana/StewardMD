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
test("cord prolapse and shoulder dystocia open for their questions, not for look-alikes", async () => {
  for (const [q, id] of [["membranes ruptured, cord felt in vagina, fetal heart 80", "umbilical-cord-prolapse"], ["cord prolapse, wait for theatre?", "umbilical-cord-prolapse"],
    ["head delivered but shoulders stuck, what next", "shoulder-dystocia"], ["shoulder dystocia, fundal pressure?", "shoulder-dystocia"]]) assert.equal(page(q), id, q);
  for (const q of ["spinal cord compression", "frozen shoulder in diabetic", "vocal cord palsy", "shoulder dislocation reduction"]) assert.doesNotMatch(page(q), /^(?:umbilical-cord|shoulder-dystocia)/, q);
});
