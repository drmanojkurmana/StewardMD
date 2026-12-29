/* PrepNucleus Tests & Assessment Engine M1 (prep-assess.js, prep-profiles.js, prep/assess/profiles/*.json).
 * What must hold:
 *  - every profile is valid, carries provenance for each format/navigation/scoring rule, and the official numbers checked
 *    against the stored bulletins (NEET-PG 2026: 180 Q, 5 x 36 x 42 min, +4/-1; INI-CET Jan 2026: 200, 4 x 50 x 45, +1/-1/3;
 *    FMGE Oct 2026: 2 parts x 150, no negative marking, pass 150/300, official subject blueprint; NEET-SS 2025: 150,
 *    3 x 50 x 50, +4/-1; USMLE Step 1 blocks of 20 in 30 min from 2026-05-14, provisional; INI-SS provisional;
 *    PLAB 1, AMC CAT MCQ, MCCQE Part I official, USMLE Step 2 CK provisional; MRCP Part 1, MRCP Part 2 Written,
 *    MRCS Part A provisional);
 *  - every profile carries a calibration block (status, items studied, sources, date; aggregate stats only, no item
 *    text), every profile's bank status, and the Tests tab plan scope (only the plan exam, pooled exams strict);
 *  - client and server read one source: prep.js MOCKS equals the pre-flag literal, functions/_prep-arena.js SCHEMES and
 *    functions/_prep-core.js EXAM_PROFILES equal what they were, and prep-profiles.js is the up-to-date compile;
 *  - assemble(): eligible items only, no duplicate id or stem, official quotas never filled from other subjects (shrink,
 *    with the reason), deviations recorded, refusal below the minimum, seeded determinism, daily 10 = exactly 10;
 *  - scoring per exam; locked section clock (no reopen, auto close at 0, never gains time, resume charges the gap, clock
 *    moved back ends the section); daily completion idempotent; session pack/unpack; rank shown only from N >= 100.
 * node --test test/prep-assess.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const A = require("../prep-assess.js");
const PP = require("../prep-profiles.js");
const P = require("../prep.js");
const ROOT = new URL("../", import.meta.url);

test("prep-profiles.js is the up-to-date compile of prep/assess/profiles/*.json", () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("../tools/prep-profiles-build.mjs", import.meta.url)), "--check"], { encoding: "utf8" });
  assert.match(out, /up to date/);
  const files = fs.readdirSync(new URL("prep/assess/profiles/", ROOT)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(PP.ids.slice().sort(), files);
  for (const id of files) assert.deepEqual(PP.profiles[id], JSON.parse(fs.readFileSync(new URL("prep/assess/profiles/" + id + ".json", ROOT), "utf8")), id);
});

test("every profile validates; official rules have a source; no dashes", () => {
  assert.deepEqual(A.profileIds(), ["neet-pg", "ini-cet", "fmge", "neet-ss", "ini-ss", "usmle-step1", "usmle-step2-ck", "plab-1", "amc-mcq", "mccqe-1", "mrcp-part1", "mrcp-part2-written", "mrcs-part-a"]);
  for (const id of A.profileIds()) assert.deepEqual(A.validateProfile(A.profile(id)), [], id);
  // the validator catches drift
  const bad = JSON.parse(JSON.stringify(A.profile("neet-pg"))); bad.format.sections[0].questions = 40;
  assert.ok(A.validateProfile(bad).some((e) => /sections add up/.test(e)));
  const nos = JSON.parse(JSON.stringify(A.profile("neet-pg"))); nos.provenance = nos.provenance.filter((r) => r.field !== "/scoring/incorrect");
  assert.ok(A.validateProfile(nos).some((e) => /no provenance for \/scoring\/incorrect/.test(e)));
  const unsrc = JSON.parse(JSON.stringify(A.profile("fmge"))); unsrc.provenance[0].src = "NOPE";
  assert.ok(A.validateProfile(unsrc).some((e) => /without a reference/.test(e)));
});

test("official numbers as checked in the stored bulletins (2026-10-10)", () => {
  const pg = A.profile("neet-pg");
  assert.equal(pg.status, "official"); assert.equal(pg.format.questions, 180); assert.equal(pg.format.duration_min, 210);
  assert.deepEqual(pg.format.sections.map((s) => [s.id, s.questions, s.minutes]), [["A", 36, 42], ["B", 36, 42], ["C", 36, 42], ["D", 36, 42], ["E", 36, 42]]);
  assert.deepEqual([pg.scoring.correct, pg.scoring.incorrect, pg.scoring.unanswered], [4, -1, 0]);
  assert.equal(pg.navigation.return_to_closed_section, false); assert.equal(pg.navigation.early_section_submit, false);
  assert.equal(pg.blueprint.kind, "none");
  const ini = A.profile("ini-cet");
  assert.deepEqual([ini.format.questions, ini.format.duration_min, ini.format.sections.length, ini.format.sections[0].questions, ini.format.sections[0].minutes], [200, 180, 4, 50, 45]);
  assert.equal(ini.scoring.correct, 1); assert.ok(Math.abs(ini.scoring.incorrect + 1 / 3) < 1e-12);
  assert.ok(ini.format.item_types.includes("multiple_correct"));
  assert.equal(ini.item_styles[0].style, "statement_combination"); assert.equal(ini.item_styles[0].share, null, "share not in the prospectus: no invented quota");
  const fm = A.profile("fmge");
  assert.equal(fm.scoring.incorrect, 0, "FMGE: no negative marking"); assert.deepEqual(fm.scoring.pass, { marks: 150, of: 300 });
  assert.equal(fm.format.parts, 2); assert.equal(fm.format.sections.length, 6); assert.equal(fm.blueprint.kind, "official_counts");
  assert.equal(A.provOf(fm, "/scoring/correct").official, false, "FMGE +1 is inferred, and says so");
  assert.equal(fm.blueprint.subjects.medicine, 33); assert.equal(fm.blueprint.subjects.surgery, 32); assert.equal(fm.blueprint.unmapped.radiotherapy, 5);
  const ss = A.profile("neet-ss");
  assert.deepEqual([ss.format.questions, ss.format.sections.length, ss.scoring.correct, ss.scoring.incorrect], [150, 3, 4, -1]);
  const us = A.profile("usmle-step1");
  assert.equal(us.status, "provisional", "guessing penalty and block return rule not verified");
  assert.equal(us.format.block_max_items, 20); assert.equal(us.format.sections[0].minutes, 30); assert.equal(us.format.sections.length, 14);
  // INI-SS January 2026 Prospectus Part A (owner-supplied, 5.1 p13): Stage I 80 single-correct MCQs, 90 min, +1/-1/3, 50% to qualify
  const is = A.profile("ini-ss");
  assert.equal(is.status, "official"); assert.deepEqual([is.format.questions, is.format.duration_min, is.format.sections.length, is.scoring.correct], [80, 90, 1, 1]);
  assert.ok(Math.abs(is.scoring.incorrect + 1 / 3) < 1e-12); assert.deepEqual([is.scoring.pass.marks, is.scoring.pass.of], [40, 80]);
  assert.equal(A.provOf(is, "/format/options").official, false, "option count not stated: inferred");
  // INI-CET re-verified against the January 2027 Part A (p15): unchanged format and marking
  assert.equal(ini.version, "2027.1.0"); assert.ok(ini.sources["AIIMS-INICET-JAN2027-A"]); assert.equal(A.provOf(ini, "/format/sections").src, "AIIMS-INICET-JAN2027-A");
  // New profiles (2026-10-12 research): PLAB 1, AMC CAT MCQ, MCCQE Part I, USMLE Step 2 CK
  const plab = A.profile("plab-1");
  assert.equal(plab.status, "official");
  assert.deepEqual([plab.format.questions, plab.format.duration_min, plab.format.options], [180, 180, 5]);
  assert.equal(plab.format.sections.length, 1); assert.deepEqual([plab.scoring.correct, plab.scoring.incorrect], [1, 0]);
  assert.equal(plab.navigation.revisit_within_section, true); assert.equal(plab.blueprint.kind, "none");
  const amc = A.profile("amc-mcq");
  assert.equal(amc.status, "official");
  assert.deepEqual([amc.format.questions, amc.format.duration_min, amc.format.options], [150, 210, 5]);
  assert.equal(amc.navigation.revisit_within_section, false, "forward-only adaptive: no revisit");
  assert.equal(amc.navigation.mark_for_review, false);
  assert.equal(amc.blueprint.kind, "official_counts");
  assert.deepEqual([amc.blueprint.subjects["adult-health-medicine"], amc.blueprint.subjects["adult-health-surgery"], amc.blueprint.unmapped["pilot-items"]], [36, 24, 30]);
  const mc = A.profile("mccqe-1");
  assert.equal(mc.status, "official");
  assert.deepEqual([mc.format.questions, mc.format.duration_min, mc.format.parts], [230, 320, 2]);
  assert.deepEqual(mc.format.sections.map((s) => [s.questions, s.minutes]), [[115, 160], [115, 160]]);
  assert.equal(mc.navigation.return_to_closed_section, false); assert.equal(mc.blueprint.kind, "none");
  const ck = A.profile("usmle-step2-ck");
  assert.equal(ck.status, "provisional", "per-block counts and option counts vary");
  assert.equal(ck.format.block_max_items, 20); assert.equal(ck.format.sections.length, 16);
  assert.deepEqual([ck.format.questions, ck.format.duration_min], [318, 480]);
  assert.equal(ck.tab, "usmle");
  // UK profiles (2026-10-12 research): MRCP Part 1, MRCP Part 2 Written, MRCS Part A
  const m1 = A.profile("mrcp-part1");
  assert.equal(m1.status, "provisional", "within-paper navigation not stated on official pages");
  assert.deepEqual([m1.format.questions, m1.format.duration_min, m1.format.options], [200, 360, 5]);
  assert.deepEqual(m1.format.sections.map((s) => [s.questions, s.minutes]), [[100, 180], [100, 180]]);
  assert.deepEqual([m1.scoring.correct, m1.scoring.incorrect], [1, 0]);
  assert.equal(m1.tab, "mrcp"); assert.equal(m1.blueprint.kind, "none");
  const m2 = A.profile("mrcp-part2-written");
  assert.equal(m2.status, "provisional", "within-paper navigation not stated on official pages");
  assert.deepEqual([m2.format.questions, m2.format.duration_min, m2.format.options], [200, 360, 5]);
  assert.deepEqual(m2.format.sections.map((s) => [s.questions, s.minutes]), [[100, 180], [100, 180]]);
  assert.deepEqual([m2.scoring.correct, m2.scoring.incorrect], [1, 0]);
  assert.equal(m2.tab, "mrcp"); assert.equal(m2.blueprint.kind, "none");
  const ma = A.profile("mrcs-part-a");
  assert.equal(ma.status, "provisional", "within-paper navigation not stated in official documents");
  assert.deepEqual([ma.format.questions, ma.format.duration_min, ma.format.options], [300, 300, 5]);
  assert.deepEqual(ma.format.sections.map((s) => [s.questions, s.minutes]), [[180, 180], [120, 120]]);
  assert.deepEqual([ma.scoring.correct, ma.scoring.incorrect], [1, 0]);
  assert.equal(ma.navigation.break_between_parts, true); assert.equal(ma.navigation.early_section_submit, true);
  assert.equal(ma.tab, "mrcs"); assert.equal(ma.blueprint.kind, "none");
});

test("bank status: thirteen banked exams available", () => {
  for (const id of ["neet-pg", "ini-cet", "fmge", "neet-ss", "ini-ss", "usmle-step1", "usmle-step2-ck", "plab-1", "mrcs-part-a", "amc-mcq", "mccqe-1", "mrcp-part1", "mrcp-part2-written"]) assert.equal(A.bankStatus(A.profile(id)), "available", id);
  assert.equal(A.bankStatus(null), "available"); assert.equal(A.bankStatus({}), "available");
});

test("calibration: status and counts per profile, aggregate stats only", () => {
  const want = {
    "neet-pg": ["provisional", 5], "ini-cet": ["provisional", 4], "fmge": ["provisional", 3],
    "neet-ss": ["provisional", 2], "ini-ss": ["provisional", 2], "usmle-step1": ["calibrated", 119],
    "usmle-step2-ck": ["calibrated", 60], "plab-1": ["calibrated", 55], "amc-mcq": ["calibrated", 50], "mccqe-1": ["calibrated", 50],
    "mrcp-part1": ["provisional", 0], "mrcp-part2-written": ["provisional", 0], "mrcs-part-a": ["provisional", 0]
  };
  for (const id of A.profileIds()) {
    const c = A.profile(id).calibration;
    assert.deepEqual([c.status, c.items_studied], want[id], id);
    assert.ok(Array.isArray(c.sources) && c.sources.length > 0, id + " sources");
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/, id + " date");
    assert.ok(c.note && c.note.length < 300, id + " note");
    for (const k of Object.keys(c)) assert.ok(["status", "items_studied", "sources", "date", "stats", "note"].includes(k), id + " " + k);
    if (c.stats) for (const v of Object.values(c.stats)) assert.equal(typeof v, "number", id + " stats are numbers only");
  }
  assert.equal(A.profile("neet-pg").calibration.note, "calibrated against 5 official items, provisional; 1,899 memory-based recall items coded separately as pattern records");
  assert.deepEqual(A.profile("usmle-step1").calibration.stats, { mean_stem_words: 105.8, vignette_share: 1.0, image_share: 0.849 });
  for (const id of ["mrcp-part1", "mrcp-part2-written", "mrcs-part-a"]) assert.equal(A.profile(id).calibration.note, "no official samples studied", id);
  // calibration pattern files stay out of the repo: profiles carry aggregate stats, never item text
  const names = fs.readdirSync(new URL("prep/assess/profiles/", ROOT));
  assert.ok(names.every((f) => f.endsWith(".json")), "no .jsonl calibration files in the repo");
  for (const id of A.profileIds()) assert.doesNotMatch(JSON.stringify(A.profile(id).calibration), /cal-plab1|cal_id|item_ref/);
});
/* Plan scope (owner 2026-10-12): the Tests tab shows ONLY the selected plan's exam. The old contract listed every
 * coming exam under "More exam formats" with the "Format available, question bank coming." wall; cross-exam cards
 * are removed, and a selected coming exam gets one short clean state instead. Step 2 CK's bank has landed, so no
 * profile is coming now: the plan exams below all show their own tests, and the coming-state path has no live
 * instance (it returns with the next coming exam). */
test("Tests tab: only the plan exam; banked plans show their own tests", () => {
  const src = fs.readFileSync(new URL("prep-tests.js", ROOT), "utf8");
  const mkH = (exam, pl) => ({
    store: () => ({ t2h: [], t2d: {}, pl: pl || null }), exam: () => ({ id: exam }),
    ico: () => "", row: () => "", fmt: (n) => String(n), planToday: () => ({ due: 0, left: 0, weak: [] }), pure: {}
  });
  const G = { location: { search: "" }, localStorage: { getItem: () => null }, PREP_ASSESS: A };
  new Function("window", src)(G);
  const usmle = G.PREP_TESTS.testsHtml(mkH("usmle"));
  assert.doesNotMatch(usmle, /More exam formats/);
  assert.ok(usmle.includes('data-p="usmle-step1" data-k='), "Step 1 keeps its test buttons");
  assert.ok(!usmle.includes('data-p="usmle-step2-ck"'), "the unselected step is gone");
  for (const id of ["plab-1", "amc-mcq", "mccqe-1", "mrcp-part1", "mrcp-part2-written", "mrcs-part-a"]) assert.ok(!usmle.includes('data-p="' + id + '"'), id + " not listed");
  const ck = G.PREP_TESTS.testsHtml(mkH("usmle", { exam: "usmle-step2-ck" }));
  assert.ok(ck.includes('data-p="usmle-step2-ck"'), "the selected step shown");
  assert.ok(ck.includes('data-p="usmle-step2-ck" data-k='), "Step 2 CK keeps its test buttons when chosen");
  assert.ok(!ck.includes('data-p="usmle-step1"'), "the unselected step is gone");
  assert.ok(!ck.includes("More exam formats"), "no cross-exam section");
  const pg = G.PREP_TESTS.testsHtml(mkH("neet-pg"));
  assert.ok(!pg.includes("More exam formats") && !pg.includes('data-p="plab-1"'), "no cross-exam cards on NEET-PG either");
});

/* Newly banked exams (PLAB 1, MRCS Part A, AMC CAT MCQ, MCCQE Part I, MRCP x2: banks landed 2026-10-12):
 * a plan on one shows its own tests with test buttons, never a sibling exam or a "More exam formats" section.
 * Data-driven from the profile bank status: MRCP Part 1 and Part 2 Written stay apart although they share a tab. */
test("Tests tab: newly banked plan exams show only their own tests", () => {
  const src = fs.readFileSync(new URL("prep-tests.js", ROOT), "utf8");
  const mkH = (exam, pl) => ({
    store: () => ({ t2h: [], t2d: {}, pl: pl || null }), exam: () => ({ id: exam }),
    ico: () => "", row: () => "", fmt: (n) => String(n), planToday: () => ({ due: 0, left: 0, weak: [] }), pure: {}
  });
  const G = { location: { search: "" }, localStorage: { getItem: () => null }, PREP_ASSESS: A };
  new Function("window", src)(G);
  const ALL = ["neet-pg", "ini-cet", "neet-ss", "ini-ss", "usmle-step1", "usmle-step2-ck",
    "plab-1", "mrcs-part-a", "amc-mcq", "mccqe-1", "mrcp-part1", "mrcp-part2-written"];
  for (const [tab, id] of [["plab", "plab-1"], ["mrcs", "mrcs-part-a"], ["amc", "amc-mcq"],
      ["mccqe", "mccqe-1"], ["mrcp", "mrcp-part1"], ["mrcp", "mrcp-part2-written"]]) {
    assert.equal(A.bankStatus(A.profile(id)), "available", id + " banked");
    const html = G.PREP_TESTS.testsHtml(mkH(tab, { exam: id }));
    assert.ok(html.includes('data-p="' + id + '"'), id + " shown");
    assert.ok(html.includes('data-p="' + id + '" data-k='), id + " keeps its test buttons");
    assert.ok(!html.includes("Questions for this exam are being added."), id + " not a coming state");
    assert.ok(!html.includes("More exam formats"), id + " has no cross-exam section");
    for (const other of ALL) if (other !== id) assert.ok(!html.includes('data-p="' + other + '"'), other + " not listed on the " + id + " plan");
  }
});

/* Exam-owned pools (bank-step2ck): Step 2 CK draws only its tagged items through the Tests tab assembler;
 * every other exam drops pool-owned items, so the ck2 bank never leaks into other exams' tests. */
test("Tests tab pools: strict pool for Step 2 CK, foreign pools dropped elsewhere", () => {
  const src = fs.readFileSync(new URL("prep-tests.js", ROOT), "utf8");
  const mkH = (exam) => ({
    store: () => ({ t2h: [], t2d: {} }), exam: () => ({ id: exam }),
    ico: () => "", row: () => "", fmt: (n) => String(n), planToday: () => ({ due: 0, left: 0, weak: [] }), pure: P
  });
  const G = { location: { search: "" }, localStorage: { getItem: () => null }, PREP_ASSESS: A };
  new Function("window", src)(G);
  G.PREP_TESTS.testsHtml(mkH("neet-pg"));
  const items = [
    { id: "a", ex: ["usmle-step2-ck"] },
    { id: "b" },
    { id: "c", ex: ["usmle"] },
    { id: "d", ex: ["usmle-step2-ck"], flags: ["x"] },
  ];
  assert.deepEqual(G.PREP_TESTS.poolItems(items, A.profile("usmle-step2-ck")).map((it) => it.id), ["a"], "strict pool keeps only usable tagged items");
  assert.deepEqual(G.PREP_TESTS.poolItems(items, A.profile("neet-pg")).map((it) => it.id), ["b", "c"], "other exams drop pool-owned items, keep untagged and legacy tags");
});

test("client and server read the same profiles: MOCKS, SCHEMES, EXAM_PROFILES unchanged", async () => {
  // The literals as they were in prep.js, functions/_prep-arena.js and functions/_prep-core.js before the move.
  const OLD_MOCKS = {
    "neet-pg": [{ id: "neet-pg", label: "NEET-PG pattern", n: 200, min: 210, plus: 4, minus: 1 }, { id: "ini-cet", label: "INI-CET pattern", n: 200, min: 180, plus: 1, minus: 1 / 3 }],
    "neet-ss": [{ id: "neet-ss", label: "NEET-SS pattern", n: 150, min: 150, plus: 4, minus: 1 }],
    "usmle": [{ id: "usmle-block", label: "USMLE block", n: 40, min: 60, plus: 1, minus: 0 }],
    "fmge": [{ id: "fmge", label: "FMGE pattern", n: 300, min: 300, plus: 1, minus: 0, parts: 2, pass: 150 }]
  };
  assert.deepEqual(P.MOCKS, OLD_MOCKS);
  assert.equal(JSON.stringify(P.MOCKS), JSON.stringify(OLD_MOCKS), "same key order");
  const OLD_SCHEMES = { "neet-pg": { plus: 4, minus: 1 }, "ini-cet": { plus: 1, minus: 1 / 3 }, "neet-ss": { plus: 4, minus: 1 }, "usmle": { plus: 1, minus: 0 } };
  const AR = await import("../functions/_prep-arena.js");
  assert.deepEqual(AR.SCHEMES, OLD_SCHEMES);
  const OLD_EP = {
    "neet-pg": { id: "neet-pg", name: "NEET-PG", style: "high-yield facts, clinical application, common traps, rapid recall", stem: "short vignette or direct", cog: { recall: 0.4, application: 0.4, reasoning: 0.2 }, d: { 1: 0.3, 2: 0.5, 3: 0.2 } },
    "ini-cet": { id: "ini-cet", name: "INI-CET", style: "conceptual depth, clinical application, recent guideline points, image-free one-liners and short vignettes", stem: "short vignette or direct", cog: { recall: 0.3, application: 0.45, reasoning: 0.25 }, d: { 1: 0.2, 2: 0.5, 3: 0.3 } },
    "neet-ss": { id: "neet-ss", name: "NEET-SS", style: "superspecialty depth, management decisions, recent trials and guidelines, clinical vignettes", stem: "clinical vignette", cog: { recall: 0.25, application: 0.45, reasoning: 0.3 }, d: { 1: 0.15, 2: 0.5, 3: 0.35 } },
    "usmle": { id: "usmle", name: "USMLE", style: "clinical vignette, mechanism, diagnosis, next best step; 2 to 5 sentence stem with age, sex, setting and findings", stem: "vignette", cog: { recall: 0.15, application: 0.4, reasoning: 0.45 }, d: { 1: 0.2, 2: 0.5, 3: 0.3 } },
  };
  const CORE = await import("../functions/_prep-core.js");
  assert.deepEqual(CORE.EXAM_PROFILES, OLD_EP);
  // the three readers agree on marking for every legacy pattern
  for (const tab of Object.keys(P.MOCKS)) for (const m of P.MOCKS[tab]) {
    const id = m.id === "usmle-block" ? "usmle-step1" : m.id, prof = A.profile(id);
    assert.equal(prof.scoring.correct, m.plus, id); assert.equal(-prof.scoring.incorrect || 0, m.minus, id);
    const sid = m.id === "usmle-block" ? "usmle" : m.id;
    if (AR.SCHEMES[sid]) { assert.equal(AR.SCHEMES[sid].plus, m.plus); assert.equal(AR.SCHEMES[sid].minus, m.minus); }
  }
});

/* ---------- a synthetic bank ---------- */
function mkBank(spec, opts = {}) {
  const bank = [];
  for (const [s, mods] of Object.entries(spec)) mods.forEach((n, mi) => {
    const m = s + "-m" + mi, items = [];
    for (let i = 0; i < n; i++) items.push({ id: s + "." + mi + "." + i, q: "Question about " + s + " module " + mi + " number " + i + " with enough words", o: ["w", "x", "y", "z"], a: i % 4, d: 1 + (i % 3), _s: s, _m: m });
    bank.push({ s, m, items });
  });
  return bank;
}
const FM = A.profile("fmge"), PG = A.profile("neet-pg"), INI = A.profile("ini-cet");
const fullFmge = () => { const sp = {}; for (const [s, n] of Object.entries(FM.blueprint.subjects)) sp[s] = [n + 10, 10]; return sp; };

test("assemble: official FMGE quotas, radiotherapy shortfall shrinks the test and says why", () => {
  const r = A.assemble(FM, "grand", { seed: "s1" }, mkBank(fullFmge()));
  assert.equal(r.ok, true); assert.equal(r.requested, 300); assert.equal(r.count, 295); assert.equal(r.reduced, true);
  for (const [s, n] of Object.entries(FM.blueprint.subjects)) assert.equal(r.actual[s], n, s);
  assert.ok(r.deviations.some((d) => /Radiotherapy: 5 planned/.test(d)));
  assert.ok(/^Reduced to 295 of 300/.test(r.deviations[0]));
  assert.equal(r.sections.reduce((a, s) => a + s.n, 0), 295);
  assert.deepEqual(r.sections.map((s) => s.from), [0, 50, 99, 148, 197, 246]);
  // one subject short: its quota shrinks, nobody else fills it
  const sp = fullFmge(); sp.medicine = [20];
  const r2 = A.assemble(FM, "grand", { seed: "s1" }, mkBank(sp));
  assert.equal(r2.actual.medicine, 20); assert.equal(r2.actual.surgery, 32); assert.equal(r2.count, 282);
  assert.ok(r2.deviations.some((d) => /medicine: 33 planned by the official blueprint, 20 eligible/.test(d)));
});

test("assemble: eligibility, duplicates, sidecar, exclusions", () => {
  const bank = mkBank({ anatomy: [30], physiology: [30] });
  const it = bank[0].items;
  it[0].flags = ["disputed"]; it[1].q = it[2].q; bank[1].items.push(Object.assign({}, it[3]));   // flagged; same stem; same id twice
  const quality = A.readQuality({ v: 1, records: [{ item_id: it[4].id, status: "requires_review" }, { item_id: it[5].id, status: "approved", key: { value: 0, confidence: "disputed" } }, { item_id: it[6].id, status: "approved" }, { item_id: "x", status: "bogus" }] });
  assert.equal(Object.keys(quality).length, 3);
  const r = A.assemble(PG, "subject_mini", { seed: 7, count: 60, hidden: { [it[7].id]: 1 }, exclude: { [it[8].id]: 1 }, quality }, bank);
  const ids = r.items.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, "no duplicate id");
  const stems = r.items.map((x) => A.normStem(x.q)); assert.equal(new Set(stems).size, stems.length, "no duplicate stem");
  for (const bad of [0, 4, 5, 7, 8]) assert.ok(!ids.includes(it[bad].id), "excluded " + bad);
  assert.ok(ids.includes(it[6].id), "approved stays");
  assert.ok(r.deviations.some((d) => /duplicate/.test(d)));
  // decision 5: three-way agreement without a rubric blocker is eligible before approval; a rubric fail is not
  assert.equal(A.eligible(it[9], { quality: A.readQuality([{ item_id: it[9].id, status: "automated_checks_passed", key: { value: 0, confidence: "agreed_independent" }, rubric: { "OBJ-02": "pass", "STM-05": "flag" } }]) }), "");
  assert.equal(A.eligible(it[9], { quality: A.readQuality([{ item_id: it[9].id, status: "automated_checks_passed", rubric: { "OPT-03": "fail" } }]) }), "rubric-blocker");
  // a record whose content hash no longer matches is ignored (default eligibility)
  const q2 = A.readQuality([{ item_id: it[4].id, status: "rejected", content_hash: "old" }]);
  assert.equal(A.eligible(it[4], { quality: q2, hashOf: () => "new" }), "");
  assert.equal(A.eligible(it[4], { quality: q2, hashOf: () => "old" }), "status:rejected");
});

test("assemble: seeded determinism, refusal, daily 10 is exactly 10", () => {
  const bank = mkBank({ anatomy: [40, 40], pathology: [40], medicine: [50] });
  const a = A.assemble(PG, "grand", { seed: "x" }, bank), b = A.assemble(PG, "grand", { seed: "x" }, bank), c = A.assemble(PG, "grand", { seed: "y" }, bank);
  assert.deepEqual(a.items.map((i) => i.id), b.items.map((i) => i.id));
  assert.notDeepEqual(a.items.map((i) => i.id), c.items.map((i) => i.id));
  assert.equal(a.count, 170); assert.equal(a.reduced, true); assert.equal(a.ok, true, "170 of 180 is above the minimum");
  assert.deepEqual(a.sections.map((s) => s.n), [34, 34, 34, 34, 34]);
  assert.ok(a.sections.every((s) => s.sec === Math.round(42 * 60 * 34 / 36)), "pace kept");
  const small = A.assemble(PG, "grand", { seed: "x" }, mkBank({ anatomy: [30] }));
  assert.equal(small.ok, false); assert.match(small.refused, /needs at least 90/);
  const d1 = A.assemble(PG, "daily10", { seed: A.dailyKey("neet-pg", Date.UTC(2026, 9, 10, 3)) }, bank);
  const d2 = A.assemble(PG, "daily10", { seed: A.dailyKey("neet-pg", Date.UTC(2026, 9, 10, 17)) }, bank);
  assert.equal(d1.count, 10); assert.equal(d1.items.length, 10); assert.equal(d1.ok, true);
  assert.deepEqual(d1.items.map((i) => i.id), d2.items.map((i) => i.id), "same IST day, same 10");
  assert.equal(d1.duration_sec, 12 * 60, "NEET-PG: 10 x 70 s, about 12 min");
  assert.equal(A.blueprint(FM, "daily10").duration_sec, 600);
  const d3 = A.assemble(PG, "daily10", { seed: "z" }, mkBank({ anatomy: [9] }));
  assert.equal(d3.ok, false, "daily 10 never runs short");
  assert.equal(A.istDate(Date.UTC(2026, 9, 10, 18, 29)), "2026-10-10"); assert.equal(A.istDate(Date.UTC(2026, 9, 10, 18, 31)), "2026-10-11");
});

test("statement-combination (INI-CET multiple correct) items are recognised and counted", () => {
  const combo = { id: "c1", q: "Consider: 1. A is true 2. B is true 3. C is true 4. D is true. Which are correct?", o: ["1 and 2 only", "1, 2 and 3", "2 and 4", "All of the above"], a: 1 };
  const plain = { id: "p1", q: "Drug of choice for X?", o: ["A drug", "B drug", "C drug", "D drug"], a: 0 };
  assert.equal(A.isCombination(combo), true); assert.equal(A.isCombination(plain), false);
  assert.equal(A.itemStyle(combo), "statement_combination");
  const bank = mkBank({ anatomy: [60], medicine: [60] });
  bank[0].items[0] = Object.assign({}, combo, { _s: "anatomy", _m: "anatomy-m0" });
  const r = A.assemble(INI, "mini", { seed: 3 }, bank);
  assert.ok(r.deviations.some((d) => /Statement-combination .*no quota/.test(d)));
  // a known share is enforced as a recorded shortfall
  const withShare = JSON.parse(JSON.stringify(INI)); withShare.item_styles[0].share = 0.2;
  const r2 = A.assemble(withShare, "mini", { seed: 3 }, bank);
  assert.ok(r2.deviations.some((d) => /planned \(20%\)/.test(d)));
});

test("adaptive diagnostic: least practised subjects first, no prediction", () => {
  const bank = mkBank({ anatomy: [20], physiology: [20], pathology: [20], medicine: [20], surgery: [20] });
  const hist = { anatomy: { t: 50, ok: 45 }, physiology: { t: 50, ok: 10 }, pathology: { t: 0, ok: 0 }, medicine: { t: 2, ok: 1 }, surgery: { t: 40, ok: 30 } };
  const r = A.assemble(PG, "diagnostic", { seed: 1, count: 6, history: hist }, bank);
  assert.equal(r.count, 6);
  assert.deepEqual(Object.keys(r.actual).sort(), ["medicine", "pathology", "physiology"], "never-answered and the weakest first");
  assert.ok(!("predicted" in r) && !("percentile" in r));
});

test("scoring by each exam's profile", () => {
  const items = [0, 1, 2, 3, 0].map((a, i) => ({ id: "i" + i, a, _s: i < 3 ? "anatomy" : "medicine", _m: "m" + (i % 2), d: 2 }));
  const ans = [0, 2, -1, 3, 1];   // right, wrong, blank, right, wrong
  const pg = A.score(items, ans, PG.scoring, { sections: [{ id: "A", label: "A", from: 0, to: 3 }, { id: "B", label: "B", from: 3, to: 5 }] });
  assert.deepEqual([pg.raw, pg.max, pg.correct, pg.incorrect, pg.unanswered], [6, 20, 2, 2, 1]);
  assert.equal(pg.accuracy, 0.5);
  assert.deepEqual(pg.by_section.map((b) => [b.key, b.raw]), [["A", 3], ["B", 3]]);
  assert.equal(A.score(items, ans, FM.scoring).raw, 2, "FMGE: no negative marking");
  assert.equal(A.score(items, ans, INI.scoring).raw, 1.33, "INI-CET: +1, minus 1/3");
  // same as prep.js scoreMock for the legacy patterns
  for (const m of [].concat(...Object.values(P.MOCKS))) assert.equal(A.score(items, ans, { correct: m.plus, incorrect: -m.minus, unanswered: 0 }).raw, P.scoreMock(items, ans, m).marks);
  const rec = A.result({ attempt_id: "a1", test_type: "grand", started: 0, finished: 1000, items, ans, ms: [1000, 2000, 0, 3000, 4000], sections: [{ id: "A", label: "A", from: 0, to: 3 }, { id: "B", label: "B", from: 3, to: 5 }], asm: { planned: { anatomy: 3 }, actual: { anatomy: 3, medicine: 2 }, deviations: ["x"] } }, PG);
  for (const k of ["attempt_id", "exam", "profile_version", "test_type", "started_at", "items", "score"]) assert.ok(k in rec, k);
  assert.equal(rec.exam, "neet-pg"); assert.equal(rec.profile_version, "2026.1.0"); assert.equal(rec.score.avg_ms, 2500);
  assert.equal(rec.cohort, null);
  const forbidden = JSON.stringify(rec); for (const w of ["percentile", "predict", "probability", "readiness", "rank"]) assert.ok(!forbidden.includes(w), w);
  assert.deepEqual(rec.items.map((x) => x.section), ["A", "A", "A", "B", "B"]);
});

test("locked section clock: never gains time, cannot reopen, resumes with the gap charged", () => {
  const c = A.scNew([{ sec: 60 }, { sec: 60 }]);
  A.scStart(c, 0, 1000, 1e9);
  A.scCharge(c, 11000, 1e9 + 10000); assert.equal(A.scLeft(c), 50000);
  A.scCharge(c, 12000, 1e9 + 20000); assert.equal(A.scLeft(c), 40000, "suspended page: the wall clock counts");
  A.scCharge(c, 22000, 1e9 + 15000); assert.equal(A.scLeft(c), 30000, "wall clock back a little: the monotonic clock counts");
  A.scCharge(c, 25000, 1e9 + 18000); assert.equal(A.scLeft(c), 27000, "no double count after a small step back");
  // killed; reopened 20 s after the last save: the gap is charged
  const saved = JSON.parse(JSON.stringify(c));
  A.scResume(saved, saved.wall + 20000); assert.equal(A.scLeft(saved), 7000);
  // reopened after the section's time: it is over (submitted on resume)
  const late = JSON.parse(JSON.stringify(c)); assert.equal(A.scResume(late, late.wall + 3600e3), 0);
  // a device clock set back by more than 2 minutes ends the section
  const back = JSON.parse(JSON.stringify(c)); assert.equal(A.scResume(back, back.wall - 5 * 60e3), 0); assert.equal(back.why[0], "clock");
  // closing locks; a closed section cannot start again; the next starts uncharged
  A.scClose(c, 0, "submitted"); assert.equal(c.run, false);
  assert.equal(A.scStart(c, 0, 0, 0), false);
  assert.equal(A.scLeft(c, 1), 60000, "a section not yet started is never charged");
  A.scStart(c, 1, 0, 2e9); A.scCharge(c, 70000, 2e9 + 70000); assert.equal(A.scLeft(c), 0);
});

test("daily 10 completion is idempotent; session pack and unpack", () => {
  const map = {}, key = A.dailyKey("fmge", Date.UTC(2026, 9, 10, 6));
  assert.equal(key, "daily10:fmge:2026-10-10");
  const a = A.dailyComplete(map, key, { raw: 7 }); assert.equal(a.fresh, true);
  const b = A.dailyComplete(map, key, { raw: 10 }); assert.equal(b.fresh, false); assert.equal(map[key].raw, 7, "a retry never overwrites");
  map["daily10:fmge:2026-01-01"] = {}; A.dailyPrune(map, Date.UTC(2026, 9, 10), 60); assert.ok(!map["daily10:fmge:2026-01-01"]); assert.ok(map[key]);
  const items = [{ id: 1, _s: "anatomy", _m: "m1" }, { id: "b", _s: "anatomy", _m: "m2" }, { id: "c", _s: "x", _m: "y" }];
  const run = { t2: { exam: "neet-pg" }, title: "T", mode: "exam", i: 1, ans: [0, -1, 2], mark: { 1: true }, items, sc: A.scNew([{ sec: 10 }]), t0: 5, limit: 0, phase: "between" };
  const pk = JSON.parse(JSON.stringify(A.sessPack(run, 99)));
  assert.equal(pk.saved, 99); assert.deepEqual(pk.q, [["anatomy", "m1", "1"], ["anatomy", "m2", "b"], ["x", "y", "c"]]); assert.equal(pk.phase, "between");
  const u = A.sessUnpack(pk, { "anatomy|m1": [{ id: 1, q: "a" }], "anatomy|m2": [{ id: "b", q: "b" }] });
  assert.equal(u.items.length, 3); assert.equal(u.missing, 1); assert.equal(u.items[2]._gone, true);
});

test("cohort rank only from a minimum N", () => {
  assert.equal(A.RANK_MIN_N, 100);
  assert.equal(A.rankShown(99), false); assert.equal(A.rankShown(100), true); assert.equal(A.rankShown(undefined), false);
});

test("the bank route serves only the versioned quality sidecar paths", async () => {
  const B = await import("../functions/api/prep/bank/[[path]].js");
  assert.equal(B.bankPath({ path: ["quality", "index.json"] }), "quality/index.json");
  assert.equal(B.bankPath({ path: ["quality", "v1", "medicine.json"] }), "quality/v1/medicine.json");
  assert.equal(B.bankPath({ path: ["quality", "medicine.json"] }), null);
  assert.equal(B.bankPath({ path: ["quality", "v1", "..", "x.json"] }), null);
});

test("flag smd_prep_tests2 is on by default (owner 2026-10-11)", () => {
  const ls = {}, G = { location: { search: "" }, localStorage: { getItem: (k) => (k in ls ? ls[k] : null) }, PREP_ASSESS: A };
  const src = fs.readFileSync(new URL("prep-tests.js", ROOT), "utf8");
  new Function("window", src)(G);
  assert.equal(G.PREP_TESTS.on(), true);
  ls.smd_prep_tests2 = "0"; assert.equal(G.PREP_TESTS.on(), false); delete ls.smd_prep_tests2;
  ls.smd_prep_tests2 = "1"; assert.equal(G.PREP_TESTS.on(), true);
  G.location.search = "?tests2=0"; assert.equal(G.PREP_TESTS.on(), false);
  ls.smd_prep_tests2 = "0"; G.location.search = "?tests2=1"; assert.equal(G.PREP_TESTS.on(), true);
});

test("opt-in statistics endpoint: de-identified rows only, stub without a binding, aggregate upsert with one", async () => {
  const S = await import("../functions/api/prep/stats.js");
  assert.equal(S.clean({ v: 1, exam: "neet-pg", items: [] }).rows.length, 0);
  assert.equal(S.clean({ v: 2, exam: "neet-pg", items: [] }), null);
  assert.equal(S.clean({ v: 1, exam: "nope", items: [] }), null);
  const c = S.clean({ v: 1, exam: "fmge", uid: "me", items: [["a-1", 1, 30, 2], ["a-1", 0, 3, 1], ["b 2", 1, 3, 1], ["c-3", null, 5, -1], ["d-4", null, 5, 2], ["e-5", 0, 99999, 1]] });
  assert.deepEqual(c, { exam: "fmge", rows: [["a-1", 1, 30, 2], ["c-3", null, 5, -1]] });
  const req = (b) => ({ request: { json: async () => b }, env: {} });
  const r1 = await S.onRequestPost(req({ v: 1, exam: "fmge", items: [["a-1", 1, 30, 2]] }));
  assert.equal(r1.status, 202); assert.deepEqual(await r1.json(), { accepted: 1, stored: false });
  const calls = [];
  const db = { prepare: (sql) => ({ bind: (...a) => { calls.push([sql, a]); return a; } }), batch: async (l) => l };
  const r2 = await S.onRequestPost({ request: { json: async () => ({ v: 1, exam: "fmge", items: [["a-1", 1, 30, 2]] }) }, env: { PREP_STATS_DB: db } });
  assert.deepEqual(await r2.json(), { accepted: 1, stored: true });
  assert.match(calls[0][0], /ON CONFLICT\(item_id\) DO UPDATE SET n = n \+ 1/);
  assert.deepEqual(calls[0][1].slice(0, 9), ["a-1", "fmge", 1, 0, 30, 0, 0, 1, 0]);
  assert.equal((await S.onRequestPost(req("x"))).status, 400);
});

test("profiles carry the schema's required fields and enums (prep/assess/schemas/assessment-profile.schema.json)", () => {
  const S = JSON.parse(fs.readFileSync(new URL("prep/assess/schemas/assessment-profile.schema.json", ROOT), "utf8"));
  for (const id of A.profileIds()) {
    const p = A.profile(id);
    for (const k of S.required) assert.ok(k in p, id + " " + k);
    assert.equal(p.schema, S.properties.schema.const);
    assert.ok(S.properties.id.enum.includes(p.id)); assert.ok(S.properties.tab.enum.includes(p.tab)); assert.ok(S.properties.status.enum.includes(p.status));
    for (const k of S.properties.navigation.required) assert.equal(typeof p.navigation[k], "boolean", id + " " + k);
    for (const t of p.format.item_types) assert.ok(S.properties.format.properties.item_types.items.enum.includes(t));
  }
});

test("assemble: profile item_ex keeps MRCP Part 1 and Part 2 pools apart", () => {
  const P1 = A.profile("mrcp-part1"), P2 = A.profile("mrcp-part2-written");
  assert.equal(P1.item_ex, "mrcp-part1"); assert.equal(P2.item_ex, "mrcp-part2-written");
  const bank = [];
  for (const s of ["mrcp-cardiology", "mrcp-neurology"]) {
    const items = [];
    for (let i = 0; i < 60; i++) items.push({ id: s + ".1." + i, q: "Part one best-of-five question about " + s + " case number " + i + " with enough words", o: ["a1", "b1", "c1", "d1", "e1"], a: 0, ex: ["mrcp-part1"] });
    for (let i = 0; i < 60; i++) items.push({ id: s + ".2." + i, q: "Part two clinical vignette question about " + s + " case number " + i + " with enough words", o: ["a2", "b2", "c2", "d2", "e2"], a: 0, ex: ["mrcp-part2-written"] });
    bank.push({ s, m: s + "-m0", items });
  }
  const r1 = A.assemble(P1, "mini", { seed: "m1" }, bank);
  assert.equal(r1.ok, true); assert.equal(r1.items.length, 100);
  assert.ok(r1.items.every((it) => it.ex && it.ex.indexOf("mrcp-part1") >= 0), "Part 1 mini has Part 1 items only");
  const r2 = A.assemble(P2, "mini", { seed: "m1" }, bank);
  assert.equal(r2.ok, true); assert.equal(r2.items.length, 100);
  assert.ok(r2.items.every((it) => it.ex && it.ex.indexOf("mrcp-part2-written") >= 0), "Part 2 mini has Part 2 items only");
  const ids1 = r1.items.map((i) => i.id), ids2 = r2.items.map((i) => i.id);
  assert.equal(ids1.filter((id) => ids2.includes(id)).length, 0, "no shared item");
});

test("needsImage: a stem that reads a missing picture is caught, text-described findings and image-bearing items stay", () => {
  const no = (q) => A.needsImage({ q });
  for (const q of ["The radiograph of skull is suggestive of which of the following diagnosis ?", "ECG of a patient with snake bite is shown below. What is the abnormality seen?",
    "The given below instrument is used for:", "Identify the structure marked A", "What is this instrument used to measure?", "CXR of a patient is shown. What is the next investigation?"])
    assert.equal(no(q), true, q);
  for (const q of ["Bat wing appearance on chest X-ray is seen in which condition?", "Rugger jersey spine on X-ray is characteristic of:", "PR interval in ECG shows?",
    "DMPA is given:", "Which of the drugs given below is safe?", "Earliest X-ray sign of rickets is:", "Hair on end appearance on skull X-ray is seen in"])
    assert.equal(no(q), false, q);
  assert.equal(A.needsImage({ q: "The radiograph of skull is suggestive of which?", img: ["v90/img/fx-abc.webp"] }), false);
});
