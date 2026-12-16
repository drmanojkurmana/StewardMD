import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { FACTS } = createRequire(import.meta.url)("../smd-loader.js");

test("wider loading wording needs an ellipsis, so real titles are left alone", () => {
  const { isWideText } = createRequire(import.meta.url)("../skeletons.js");
  for (const t of ["Building your feed…", "Generating your plan...", "Connecting to the ward…", "Please wait"]) assert.ok(isWideText(t), t);
  for (const t of ["Getting started", "Opening hours", "Checklist", "Building 4, Ward 2"]) assert.ok(!isWideText(t), t);
});

test("loader facts are unique, short enough to read, and safe to place as HTML", () => {
  assert.ok(FACTS.length >= 60);
  assert.equal(new Set(FACTS).size, FACTS.length);
  for (const f of FACTS) {
    assert.ok(f.length <= 125, "too long: " + f);
    assert.ok(!/[<>&—–]/.test(f), "bad character: " + f);
  }
});

test("each module gets the loader that fits it, and anything unknown gets the quiet spinner", () => {
  const { kindFor, KINDS } = createRequire(import.meta.url)("../smd-loader.js");
  const want = { KARDIOX: "heart", THOREX: "breath", NARKE: "capno", TOKOS: "ctg", ATLAS: "scan", SKNX: "image",
    OPHTHALMOS: "eye", FUNDX: "eye", ENDOLAB: "scope", research: "think", PREP: "study", clinix: "study",
    ward: "pulse", queue: "pulse", calculators: "pulse", icu: "pulse", undefined: "pulse" };
  for (const [name, kind] of Object.entries(want)) assert.equal(kindFor(name === "undefined" ? undefined : name), kind, name);
  for (const k of KINDS) assert.equal(kindFor(k), k);
});

test("a placeholder takes its kind from the module root it sits in, by exact id or root class only", () => {
  const { kindOfTokens } = createRequire(import.meta.url)("../smd-loader.js");
  assert.equal(kindOfTokens(["", "a3d-stage", "smdAtlas"]), "scan");
  assert.equal(kindOfTokens(["thorexRoot"]), "breath");
  assert.equal(kindOfTokens(["pn-root"]), "study");
  assert.equal(kindOfTokens(["researchMD"]), "think");
  // ward.js and icu.js use tx- classes: a prefix alone must never turn a ward screen into the lungs.
  assert.equal(kindOfTokens(["tx-row", "w-card", "smdWard"]), "");
  assert.equal(kindOfTokens(["constructor", "toString"]), "");
});

test("funny lines are short, safe as HTML, and come about one in four, never two in a row", () => {
  const { JOKES, FACTS: F, nextLine } = createRequire(import.meta.url)("../smd-loader.js");
  assert.ok(JOKES.length >= 10);
  assert.equal(new Set(JOKES).size, JOKES.length);
  for (const j of JOKES) {
    assert.ok(j.length <= 110, "too long: " + j);
    assert.ok(!/[<>&—–]/.test(j), "bad character: " + j);
    assert.ok(!F.includes(j), "also a fact: " + j);
  }
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const st = {}, seen = new Map(); let jokes = 0, prev = false;
  for (let i = 0; i < 4000; i++) {
    const l = nextLine(st, rnd), j = JOKES.includes(l);
    assert.ok(j || F.includes(l));
    assert.ok(!(j && prev), "two funny lines in a row");
    if (j) jokes++; prev = j;
  }
  assert.ok(jokes / 4000 > 0.17 && jokes / 4000 < 0.3, "share of funny lines " + jokes / 4000);
  // No repeat until the pile has run out: the first FACTS.length facts are all different.
  const st2 = {}, facts = [];
  while (facts.length < F.length) { const l = nextLine(st2, rnd); if (!JOKES.includes(l)) facts.push(l); }
  assert.equal(new Set(facts).size, F.length);
});
