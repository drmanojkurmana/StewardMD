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
    OPHTHALMOS: "eye", FUNDX: "eye", ENDOLAB: "scope", research: "think", PREP: "study", clinix: "clinix", CLINIX: "clinix", SURGX: "surgery",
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

test("every loader the owner gave is used somewhere, 58 looks in all, and none turns in a circle", () => {
  const { LOOKS, SLOT_LOOKS, KINDS, kindOfTokens } = createRequire(import.meta.url)("../smd-loader.js");
  assert.equal(LOOKS.length, 58);
  assert.equal(new Set(LOOKS).size, 58);
  const used = new Set(Object.values(SLOT_LOOKS).flat());
  for (const l of LOOKS) assert.ok(used.has(l), "not used anywhere: " + l);
  for (const l of used) assert.ok(LOOKS.includes(l), "unknown look: " + l);
  for (const k of KINDS) assert.ok(SLOT_LOOKS[k] && SLOT_LOOKS[k].length, "no looks for " + k);
  // The 3 fixed drawings and the 5 styles x 9 specialties from StewardMD-Specialty-Loaders.html.
  for (const l of ["ausc", "aperture", "signature"]) assert.ok(LOOKS.includes(l), l);
  for (const st of ["pen", "focus", "dots", "layers", "motion"])
    for (const sp of ["surgery", "medicine", "gyn", "obs", "endo", "gastro", "neuro", "cardio", "pulmo"]) assert.ok(LOOKS.includes(st + "-" + sp), st + "-" + sp);
  assert.ok(!LOOKS.includes("pulse"), "the spinner is gone");
  assert.ok(SLOT_LOOKS.heart.includes("pen-cardio") && SLOT_LOOKS.breath.includes("pen-pulmo") && SLOT_LOOKS.surgery.includes("pen-surgery") &&
    SLOT_LOOKS.scope.includes("pen-endo") && SLOT_LOOKS.ctg.includes("pen-obs"), "specialties sit in their modules");
  assert.equal(kindOfTokens(["surgxRoot"]), "surgery");
  assert.equal(kindOfTokens(["clinixRoot"]), "clinix");
});

test("no rotating ring or spinner is left in the loader styles", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../smd-loader.js", import.meta.url), "utf8");
  assert.ok(!/smd-ld-dial|smdLdSpin|smd-ld-pl\b/.test(src));
  assert.ok(!/rotate\(360deg\)/.test(src));
});

test("loaders dismiss fast and touch-and-hold pauses them (owner 2026-12-20)", () => {
  const { TIMING } = createRequire(import.meta.url)("../smd-loader.js");
  assert.deepEqual(TIMING, { duringGrace: 150, holdCap: 900, openGrace: 250, releaseGrace: 350, holdEngage: 280, exitFade: 200 });
  const src = createRequire(import.meta.url)("node:fs").readFileSync(new URL("../smd-loader.js", import.meta.url), "utf8");
  assert.ok(src.includes("c.pending || c.held"), "settle must not dismiss while held");
  assert.ok(src.includes('classList.add("held")') && src.includes("pauseFacts()"), "hold pauses animation and facts");
  assert.ok(src.includes("> 12) endPress(e, true)"), "a swipe cancels the hold before it engages");
  assert.ok(!src.includes("Date.now() + 700"), "no 700ms artificial wait after ready");
});
