/* Owner 2027-01-02 (COPD screenshot): "Send them down never above main parts.
 * Always at last down." The figure card and the Pictures and animations strip
 * sit below every main part on topic screens, for every topic. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const between = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, "missing " + start);
  const j = src.indexOf(end, i + start.length);
  assert.ok(j > i, "missing " + end);
  return src.slice(i, j);
};

test("CliniX topic: numbered parts first, figure card + strip last", () => {
  const body = between(read("clinix-screens.js"), "function renderDisease(", "\n  function renderChapter(");
  const rail = body.indexOf('class="cx-rail"');
  const slot = body.indexOf("cx-redraw-slot");
  assert.ok(rail > 0 && slot > rail, "figure slot must come after the numbered rail");
  assert.ok(body.indexOf("cxAssess") < slot, "figure slot must come after Assess yourself");
  assert.ok(!/before:\s*rail/.test(body), "strip must not be inserted before the rail");
});

test("CliniX presentation: figures after the tab content", () => {
  const body = between(read("clinix-screens.js"), "function renderPresentation(", "\n  function generateScriptForPresentation(");
  assert.ok(body.indexOf("cx-tabs") < body.indexOf("cx-redraw-slot"));
  assert.ok(body.indexOf("cx-redraw-slot") > body.lastIndexOf("cx-pres-card"));
});

test("Drugs: figure card and strip below the monograph", () => {
  const src = read("api.js");
  const body = between(src, "function renderDetail(", "brands (all filters");
  assert.ok(body.indexOf('id="dbMono"') < body.indexOf('id="dbFigs"'));
  assert.ok(!/before:\s*monoHost/.test(src));
  assert.ok(src.includes('host.querySelector("#dbFigs")'), "late figure card fills the below-monograph slot");
});

test("Knowledge Library: strip appended after the article, not before it", () => {
  assert.ok(!/before:\s*kbContent/.test(read("reasoning.js")));
});

test("SurgX: strip after sources and disclaimer", () => {
  const src = read("surgx-screens.js");
  assert.ok(src.indexOf("sgx-disclaim") < src.indexOf('id="sgxRelated"'));
});
