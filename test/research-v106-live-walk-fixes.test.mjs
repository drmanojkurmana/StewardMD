import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const projectsJs = fs.readFileSync(path.join(ROOT, "research-screen-projects.js"), "utf8");
const manuscriptJs = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
const researchJs = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");

test("v106: Create New Research Project uses novalidate inline blank/junk title guidance", () => {
  assert.match(projectsJs, /id="rmdNewProjForm" class="rmd-form" novalidate/);
  assert.match(projectsJs, /code:\s*"blank"/);
  assert.match(projectsJs, /code:\s*"junk"/);
  assert.match(projectsJs, /data-rmd-title-err="' \+ titleErr\.code \+ '"/);
  assert.match(projectsJs, /Please enter a project title/);
  assert.match(projectsJs, /This title looks like a placeholder or typo/);
});

test("v106: Study Design option labels fit 390px select and PICO textarea shows full placeholder", () => {
  assert.match(projectsJs, />Systematic Review \(PRISMA\)<\/option>/);
  assert.match(projectsJs, />RCT \(CONSORT\)<\/option>/);
  assert.match(projectsJs, />PG Dissertation \(Thesis\)<\/option>/);
  assert.match(projectsJs, /id="rmd_proj_q" name="researchQuestion" rows="4"/);
  assert.match(projectsJs, /placeholder="P: Heart failure; I: SGLT2i; C: Placebo; O: Death or hospitalization"/);
});

test("v106: locked Manuscript Word export button uses muted rmd-btn-subtle style", () => {
  assert.match(
    manuscriptJs,
    /manGateBlock\.blocked \? 'rmd-btn-subtle' : 'rmd-btn-primary'/
  );
});

test("v106: Submit checklist message distinguishes filled-awaiting-approval vs missing items", () => {
  assert.match(researchJs, /All reporting checklist items are filled\. Tap Approve on the Checklist tab\./);
});

test("v106 invariants: zero raw HTTP codes in edited guidance & zero literal em/en dashes", () => {
  assert.doesNotMatch(projectsJs, /HTTP\s+[45]\d\d/i);
  assert.equal(/[\u2013\u2014]/.test(projectsJs), false, "Literal em/en dash found in research-screen-projects.js");
});
