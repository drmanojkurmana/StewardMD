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
const L = window.SMD_MAIK_LOCAL, page = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8"));

test("a proposed unsafe action gets the page's own warning", () => {
  assert.match(L.decisive(page("rhabdomyolysis"), "Crush injury, CK three times normal, routine bicarbonate, mannitol and diuretics charted").join(" "), /Do not routinely give sodium bicarbonate or mannitol/);
  assert.match(L.decisive(page("organophosphate-poisoning"), "OP poisoning after atropine loading, gastric lavage being done routinely").join(" "), /gastric lavage/i);
});
test("a plain question about the illness gets no warning line", () => {
  for (const id of ["rhabdomyolysis", "organophosphate-poisoning", "acute-migraine", "heat-stroke"]) {
    const d = page(id);
    for (const q of [d.title + " treatment?", "How to manage " + d.title + "?", "Can I give the first-line drug for " + d.title + "?"]) assert.deepEqual(L.decisive(d, q).filter((x) => /^Avoid:|do not|never/i.test(x)), [], q);
  }
});
