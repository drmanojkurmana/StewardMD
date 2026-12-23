/* test/scribe-drugsuggest.test.mjs - brand names are suggested for a word that sounds like a medicine, and ordinary words are left alone. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const S = createRequire(import.meta.url)("../scribe-drugsuggest.js");
const WORDS = new Set(JSON.parse(readFileSync(new URL("../data/scribe/ordinary-words.json", import.meta.url), "utf8")).split(" "));
const isKnown = (k) => WORDS.has(k) || k === "metformin";
const ROWS = [{ name: "Crocin", n: 12 }, { name: "Cromol", n: 1 }, { name: "Closin", n: 1 }, { name: "Volini", n: 9 }, { name: "Rifagut", n: 4, st: true, fm: true }, { name: "Raftag", n: 1 }];
const run = (text, rows) => S.suggest(text, { isKnown, lookup: async (letters) => (rows || ROWS).filter((r) => letters.includes(r.name[0].toLowerCase())) });

test("a misheard brand gets the right name among its suggestions, and the text is not changed", async () => {
  const text = "Take Crosion 650 twice daily", out = await run(text);
  assert.equal(out[0].from, "Crosion"); assert.equal(text.slice(out[0].index, out[0].index + 7), "Crosion");
  assert.equal(out[0].options[0], "Crocin"); assert.ok(out[0].options.length <= 3);
});

test("names that start with another letter but sound the same are looked up", async () => {
  assert.equal((await run("apply Wollinie gel twice"))[0].options[0], "Volini");
});

test("ordinary words, known medicines and words outside a prescription are left alone", async () => {
  assert.deepEqual(await run("take sugar-free syrup, bilirubin 2 mg, metformin tablet"), []);
  assert.deepEqual(await run("Mr Crosion has a headache"), []);
});

test("nothing close means no suggestion, and one word is asked about once", async () => {
  assert.deepEqual(await run("take Zzyvarquon tablet"), []);
  assert.equal((await run("start Crosion 650, stop Crosion 650")).length, 1);
});

test("a word that is itself a brand is not questioned", async () => {
  assert.deepEqual(await run("take Closin 650"), []);
});

test("the database query carries the word only as bound values, and one brand's variants are counted together", () => {
  const q = S.lookupQuery("vw", { word: "Wollinie", strengths: ["650"], forms: ["gel"] });
  assert.equal(q.sql.split("?").length - 1, q.vals.length); assert.deepEqual(q.vals, ["%650%", "%gel%", "v%", "w%", 5, 12]);
  assert.deepEqual(S.rowsFrom([{ w: "Telwake-CT", n: 2, st: 0, fm: 1 }, { w: "Telwake", n: 3, st: 1, fm: 0 }, { w: "A1", n: 9 }], () => false), [{ name: "Telwake", n: 5, st: true, fm: true, generic: false }]);
});

test("no pattern from the transcript can reach the database: only letters are handed over", () => {
  for (const w of ["Wollinie", "x' OR 1=1", "%"]) assert.match(S.firstLetters(w), /^[a-z]*$/);
});
