/* test/bugcompass-cover.test.mjs: an escaped bug must say what to add/swap so
 * it does not escape. Owner 2026-12-23, Pip-Taz + clindamycin vs CRE: every
 * CRE-covering add-on is a second beta-lactam (hard-excluded), so finishThem
 * used to return no suggestions at all and the bug sheet stayed silent.
 *
 * node --test test/bugcompass-cover.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
globalThis.document = {
  createElement: () => ({ style: {}, classList: { add() {} } }),
  head: { appendChild() {} },
  body: { appendChild() {} },
};
const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
for (const f of ["antibiogram.js", "bug-compass-safety.js", "bug-compass-engine.js", "bug-compass-art.js", "bug-compass-ui.js"]) {
  vm.runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
}
const E = globalThis.BC_ENGINE;
const ctx = { site: "general", scope: "india", useLocal: false };

test("Pip-Taz + clindamycin vs CRE: swap suggestions, not silence", () => {
  const ft = E.finishThem(["piptazo", "clindamycin"], [{ id: "cre", must: true }], ctx);
  assert.equal(ft.mode, "swap");
  const got = ft.suggestions.map((s) => s.removeDrug + "->" + (s.addDrugs || [s.addDrug]).join("+"));
  assert.ok(got.includes("piptazo->aztreonam_avibactam"), got.join(", "));
  assert.ok(got.includes("piptazo->ceftazidime_avibactam+aztreonam"), got.join(", "));
  for (const s of ft.suggestions) {
    const next = ["piptazo", "clindamycin"].filter((x) => x !== s.removeDrug).concat(s.addDrugs);
    assert.equal(E.union(next, "cre", ctx).status, "expected", next.join("+"));
  }
});

test("a plain add still wins when an add-on covers the bug", () => {
  const ft = E.finishThem(["piptazo"], [{ id: "mrsa", must: true }], ctx);
  assert.equal(ft.mode, "add");
  assert.ok(ft.suggestions.length > 0);
});

test("bug sheet answers 'what to add so it doesn't escape' first", () => {
  const ui = globalThis.BC_UI;
  ui._state.explainTarget = "cre";
  ui._state.explainDrugs = ["piptazo", "clindamycin"];
  const html = ui.renderExplainHtml(ctx);
  assert.match(html, /What to add so it doesn't escape/);
  assert.match(html, /Adding on top won't cover it\. Swap one drug out instead:/);
  assert.match(html, /Aztreo-Avi/);
  assert.match(html, /Ceftaz-Avi \+ .*Aztreonam/);
  assert.ok(html.indexOf("What to add") < html.indexOf("Why this result"));
});
