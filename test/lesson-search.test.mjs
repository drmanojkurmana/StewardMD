// Lessons inside the learning modules can be found from the app's search (owner 2026-12-25: MaiK and search knew only each module's front page).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const S = createRequire(import.meta.url)("../search.js"), read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const MODS = [["OPHTHALMOS", "ophthalmos", "Ophthalmós"], ["TOKOS", "tokos", "Tokós"], ["NARKE", "narke", "Anaesthetica"], ["NEURON", "neuron", "Neûron"], ["OTOS", "otos", "Otós"], ["KARDIA", "kardia", "KardiQ X"]];
const all = MODS.flatMap((m) => S.lessonItems(JSON.parse(read(m[1] + "/learn/index.json")), m));

test("every listed lesson of every module is an item with a title", () => {
  for (const m of MODS) {
    const ix = JSON.parse(read(m[1] + "/learn/index.json")), ids = ix.units.flatMap((u) => u.lessons);
    assert.equal(all.filter((x) => x.id.startsWith(m[1] + ":")).length, ids.length, m[1]);
  }
});
test("what a student types finds the lesson", () => {
  for (const [q, re] of [["glaucoma lesson", /glaucoma/i], ["learn squint", /squint/i], ["shoulder dystocia", /shoulder dystocia/i], ["plax", /parasternal|plax/i], ["bppv", /BPPV/]]) assert.match(S.rank(q, all, { limit: 3 }).map((x) => x.title + " " + x.id).join(" | "), re, q);
});
test("the modules can open one lesson", () => {
  assert.match(read("specialty-shell.js"), /host\.openLesson = openLessonById/); assert.match(read("specialty-learn.js"), /openLesson: openLesson, _w: W/);
  assert.match(read("ophthalmos-learn.js"), /A\.lesson = /); assert.match(read("ophthalmos.js"), /ACTIONS: ACTIONS/);
  assert.equal(S.lessonItems(null, MODS[0]).length, 0);
});
