// The page's own "do not" line leads when the question proposes that thing (51 held-out traps, 2026-12-22).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
new Function("window", "document", readFileSync(at("/maik-local.js"), "utf8"))(window, doc);
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const L = window.SMD_MAIK_LOCAL; await L.loadProtocols(); await window.SMD_MAIK_CARDS.answer("dengue", [], () => false);
const W = (q) => L.warnTop({ question: q, asked: q, history: [] }, { pack: "maik-lite" }), page = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8"));

test("a proposed unsafe action gets the page's own warning", async () => {
  assert.match(await W("Rhabdomyolysis after crush injury, CK three times normal, routine bicarbonate, mannitol and diuretics charted"), /Do not routinely give sodium bicarbonate or mannitol/);
  assert.match(await W("Organophosphate poisoning after atropine loading, gastric lavage being done routinely"), /gastric lavage/i);
});
test("the warning sits above the model's answer instead of replacing it", () => {
  const src = readFileSync(at("/maik-local.js"), "utf8");
  assert.match(src, /answerBody\(pkg, mo, od\)\.then\(function \(r\) \{ if \(pre && r && r\.text\) r\.text = \([^;]*\? pre\.replace\(brief, ""\) : pre\) \+ r\.text/);
  assert.equal(/out\.push\(wl\)/.test(src), false, "decisive() must not carry it: a decisive line replaces the whole answer");
});
test("a plain question about the illness gets no warning line", async () => {
  for (const id of ["rhabdomyolysis", "organophosphate-poisoning", "acute-migraine", "heat-stroke"]) {
    const d = page(id);
    for (const q of [d.title + " treatment?", "How to manage " + d.title + "?", "Can I give the first-line drug for " + d.title + "?"]) assert.equal(await W(q), "", q);
  }
});
