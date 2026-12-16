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
