/* test/research-project-create-preserve.test.mjs
 * The New Project form sends the PICO question to POST /v1/projects. Older
 * server builds answer without researchQuestion, and the store then dropped
 * the value the person had just typed, so Ask MaiK drafted with an empty
 * question. adoptServerProject must keep the submitted fields.
 *
 * Synthetic data only.
 * Run: node --test test/research-project-create-preserve.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const store = require("../research-store.js");

test("adoptServerProject keeps the submitted research question when the response omits it", () => {
  const submitted = {
    title: "Heart failure cohort",
    discipline: "cardiology",
    specialty: "Cardiology",
    studyType: "Cohort study",
    researchQuestion: "P: adults with heart failure; O: all-cause mortality"
  };
  const proj = store.adoptServerProject({ id: "prj_seed_1", title: submitted.title, studyType: submitted.studyType }, submitted);
  assert.equal(proj.researchQuestion, submitted.researchQuestion);
  assert.equal(store.getProject("prj_seed_1").researchQuestion, submitted.researchQuestion);
  assert.equal(proj.discipline, "cardiology");
  assert.equal(proj.specialty, "Cardiology");
});

test("the server value still wins when it is present", () => {
  const proj = store.adoptServerProject(
    { id: "prj_seed_2", title: "Server title", studyType: "Cohort study", researchQuestion: "Server question" },
    { title: "Typed title", studyType: "Cross-Sectional / Master Chart Study", researchQuestion: "Typed question" }
  );
  assert.equal(proj.title, "Server title");
  assert.equal(proj.researchQuestion, "Server question");
});

test("adoptServerProject still works without a seed", () => {
  const proj = store.adoptServerProject({ id: "prj_seed_3", title: "Plain", studyType: "Case Report" });
  assert.equal(proj.title, "Plain");
  assert.equal(proj.researchQuestion, "");
  assert.equal(proj.discipline, "medicine");
});
