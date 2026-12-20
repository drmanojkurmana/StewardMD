import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v114 D1: ResearchMD on Home STARTER grid, plain subtitle, no misleading BETA badge", () => {
  const tg = read("tool-groups.js");
  const hj = read("home.js");
  const css = read("redesign-system.css");
  assert.doesNotMatch(tg, /research:\s*"Meta analysis with sources\."/);
  assert.match(tg, /research:\s*"Ward Excel, cohort or review to paper, step by step\."/);
  for (const role of ["student", "intern", "resident", "doctor", "none"]) {
    const m = tg.match(new RegExp(`${role}:\\s*\\[([^\\]]+)\\]`));
    assert.ok(m && /"research"/.test(m[1]), `Expected "research" in STARTER.${role}`);
  }
  const rmdTile = hj.match(/\{\s*act:\s*"research"[\s\S]{0,160}\}/);
  assert.ok(rmdTile, "Expected research tile in home.js");
  assert.doesNotMatch(rmdTile[0], /\bbeta:\s*true\b/, "ResearchMD tile must not show orphan BETA chip");
  assert.match(css, /\.rnav-tile-beta\s*\{[^}]*max-width:\s*calc\(100% - 8px\)/);
});

test("v114 D2: Protocol modal prefills title, shortens placeholders, safe-area footer, inline error auto-scroll, autosave", () => {
  const pj = read("research-screen-protocol.js");
  const rj = read("research.js");
  assert.match(pj, /st\.draft\.title = String\(project\.title\)\.trim\(\);/);
  assert.match(pj, /env\(safe-area-inset-bottom/);
  assert.match(rj, /\.rmd-modal-footer\s*\{[^}]*env\(safe-area-inset-bottom/);
  assert.match(pj, /id="rmdProtoErr"\s+data-rmd-proto-err-box="1"/);
  assert.match(pj, /function saveLocalProtoDraft\(pid\)/);
  assert.match(pj, /function markProtoDirty\(pid, container\)/);
  assert.match(pj, /data-rmd-proto-autosave="1"/);
  assert.match(pj, /Discard your unsaved protocol draft\?/);
  assert.doesNotMatch(pj, /Sleep quality and bedtime screen time among medical students/);
});

test("v114 D3: Plan Save button displays icon + visible Save text", () => {
  const sj = read("research-screen-start.js");
  assert.match(sj, /data-rmd="plan-save" aria-label="Save plan"[\s\S]{0,180}SMD\.icon\("save", 16\)[\s\S]{0,40}<span>Save<\/span><\/button>/);
});

test("v114 edited files contain zero literal em/en dashes", () => {
  for (const f of ["tool-groups.js", "research-screen-protocol.js", "research-screen-start.js", "research.js"]) {
    assert.equal(/[\u2013\u2014]/.test(read(f)), false, `Found literal em/en dash in ${f}`);
  }
});
