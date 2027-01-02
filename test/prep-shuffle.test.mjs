/* PrepNucleus option shuffle (prep-shuffle.js): per-attempt option permutation with the correct
 * index and every position-keyed field remapped, position-dependent options pinned, ordinal sets
 * untouched, and explanation letter references rewritten. The distribution test runs over the real
 * bank corpus in test/prep-expfmt-corpus.json (312 items, 148 of them keyed A as stored).
 *
 * node --test --experimental-test-module-mocks test/prep-shuffle.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(import.meta.url);
const S = req(join(ROOT, "prep-shuffle.js"));
const CORPUS = JSON.parse(fs.readFileSync(join(ROOT, "test/prep-expfmt-corpus.json"), "utf8")).items;

const item = (o, a, extra) => Object.assign({ id: "q1", q: "Stem?", o: o.slice(), a: a }, extra || {});
const LET = "ABCD";

test("correct text follows the remapped index and the stored item is untouched", () => {
  const it = item(["alpha", "beta", "gamma", "delta"], 0);
  const c = S.shuffleItem(it, "attempt1");
  assert.notEqual(c, it);
  assert.equal(c.o[c.a], "alpha");
  assert.deepEqual(it.o, ["alpha", "beta", "gamma", "delta"]);
  assert.equal(it.a, 0);
  assert.deepEqual(c.o.slice().sort(), ["alpha", "beta", "delta", "gamma"]);
  assert.equal(S.unmapIndex(c, c.a), 0);
  assert.deepEqual(c._o0, it.o);
  assert.equal(c._a0, 0);
});

test("stable per attempt and question, reshuffled on a new attempt", () => {
  const it = item(["alpha", "beta", "gamma", "delta"], 2);
  const a = S.shuffleItem(it, "att1"), b = S.shuffleItem(item(it.o, 2), "att1");
  assert.deepEqual(a.o, b.o);
  assert.equal(a.a, b.a);
  let moved = 0;
  for (let n = 0; n < 20; n++) if (S.shuffleItem(it, "att" + n).a !== 2) moved++;
  assert.ok(moved >= 8, "new attempts move the key: " + moved + "/20");
});

test("distribution over the real corpus: the A share falls from stored to near a quarter", () => {
  const stored = CORPUS.filter((c) => c.a === 0).length;
  assert.ok(stored / CORPUS.length > 0.4, "corpus really is A-heavy as stored: " + stored);
  const counts = [0, 0, 0, 0];
  let movable = 0;
  for (const c of CORPUS) {
    const s = S.shuffleItem({ id: c.id, q: c.q, o: c.o.slice(), a: c.a }, "dist");
    if (s === c || S.isOrdinalSet(c.o)) continue;
    counts[s.a]++;
    movable++;
  }
  const share = counts[0] / movable;
  assert.ok(share > 0.15 && share < 0.35, "A share after shuffle near 25%: " + share.toFixed(3) + " of " + movable);
  for (let k = 1; k < 4; k++) assert.ok(counts[k] / movable > 0.15, "position " + LET[k] + " share " + counts[k]);
});

test("all/none style options stay last, in their original relative order", () => {
  const it = item(["alpha", "beta", "gamma", "All of the above"], 3);
  for (let n = 0; n < 10; n++) {
    assert.equal(S.shuffleItem(it, "s" + n).o[3], "All of the above");
  }
  const two = item(["alpha", "None of the above", "gamma", "All of the above"], 0);
  const c = S.shuffleItem(two, "s1");
  assert.deepEqual(c.o.slice(2), ["None of the above", "All of the above"]);
  assert.ok(S.isPinnedText("All of these"));
  assert.ok(S.isPinnedText("none of the above."));
  assert.ok(S.isPinnedText("Both A and C"));
  assert.ok(!S.isPinnedText("All patients with fever"));
});

test("ordinal option sets keep their order", () => {
  for (const o of [["1", "2", "3", "4"], ["10 mg", "20 mg", "30 mg", "40 mg"], ["I", "II", "III", "IV"], ["one", "two", "three", "four"]]) {
    const it = item(o, 1);
    assert.equal(S.shuffleItem(it, "sx"), it, JSON.stringify(o));
  }
  const doses = item(["5 mg", "12 mg", "40 mg", "100 mg"], 2);
  assert.equal(S.shuffleItem(doses, "sx"), doses);
});

test("letter-combination options keep the whole question fixed", () => {
  const it = item(["A and B only", "C only", "B and C only", "All of the above"], 0);
  assert.equal(S.shuffleItem(it, "sx"), it);
});

test("per-option reasons and letter-keyed fields follow their option", () => {
  const it = item(["alpha", "beta", "gamma", "delta"], 1, {
    r: ["why alpha", "why beta", "why gamma", "why delta"],
    x: { key: "beta key", others: { A: "no alpha", C: "no gamma", d: "no delta" } },
  });
  const c = S.shuffleItem(it, "s7");
  assert.equal(c.r[c.a], "why beta");
  assert.equal(c.o[c.a], "beta");
  for (let k = 0; k < 4; k++) {
    if (k === c.a) continue;
    const txt = c.o[k].replace("alpha", "alpha");
    assert.equal(c.r[k], "why " + txt, "reason follows " + txt);
  }
  const keyOf = (txt) => LET[c.o.indexOf(txt)];
  assert.equal(c.x.others[keyOf("alpha")], "no alpha");
  assert.equal(c.x.others[keyOf("gamma")], "no gamma");
  assert.equal(c.x.others[keyOf("delta").toLowerCase()] || c.x.others[keyOf("delta")], "no delta");
  assert.equal(it.x.others.A, "no alpha", "stored x untouched");
});

test("explanation letter references are rewritten, bare letters are not", () => {
  const perm = [2, 0, 3, 1]; // shown A holds stored C, shown B holds stored A, and so on
  const out = S.remapExp("Ans. (A) alpha. Option B is wrong. Options A and C fall. Vitamin A and hepatitis B stay. (D) too.", perm);
  assert.equal(out, "Ans. (B) alpha. Option D is wrong. Options B and A fall. Vitamin A and hepatitis B stay. (C) too.");
  const it = item(["alpha", "beta", "gamma", "delta"], 0, { exp: "ANSWTER: (A) alpha REF: book" });
  const c = S.shuffleItem(it, "s3");
  assert.ok(c.exp.includes("(" + LET[c.a] + ") alpha"), c.exp);
  assert.ok(it.exp.includes("(A) alpha"), "stored exp untouched");
});

test("idempotent, and broken or gone items pass through", () => {
  const it = item(["alpha", "beta", "gamma", "delta"], 0);
  const once = S.shuffleItem(it, "s9");
  assert.equal(S.shuffleItem(once, "other-seed"), once);
  const gone = { id: "g", q: "?", o: ["-", "-", "-", "-"], a: -9, _gone: true };
  assert.equal(S.shuffleItem(gone, "s9"), gone);
  assert.equal(S.shuffleItem(null, "s9"), null);
  assert.equal(S.shuffleItem(item(["only"], 0), "s9").o.length, 1);
});

test("flag: default on, smd_prep_shuffle=0 or ?shuffle=0 turns it off", () => {
  const ls = { v: null, getItem(k) { return k === "smd_prep_shuffle" ? this.v : null; } };
  globalThis.localStorage = ls;
  globalThis.location = { search: "" };
  assert.equal(S.enabled(), true);
  ls.v = "0";
  assert.equal(S.enabled(), false);
  ls.v = null;
  globalThis.location = { search: "?shuffle=0" };
  assert.equal(S.enabled(), false);
  globalThis.location = { search: "?shuffle=1" };
  ls.v = "0";
  assert.equal(S.enabled(), true);
  delete globalThis.localStorage;
  delete globalThis.location;
});

test("phase 2: mapIndex is the inverse of unmapIndex (saved answers and server keys)", () => {
  const c = S.shuffleItem(item(["alpha", "beta", "gamma", "delta"], 1), "att1");
  for (let stored = 0; stored < 4; stored++) assert.equal(S.unmapIndex(c, S.mapIndex(c, stored)), stored);
  for (let shown = 0; shown < 4; shown++) assert.equal(S.mapIndex(c, S.unmapIndex(c, shown)), shown);
  const plain = item(["alpha", "beta", "gamma", "delta"], 1);
  assert.equal(S.mapIndex(plain, 2), 2);
  assert.equal(S.mapIndex(c, -1), -1);
});

test("phase 2: Arena event answers unmap to stored order, the returned key maps back to shown", () => {
  const AR = req(join(ROOT, "prep-arena.js"));
  const c = S.shuffleItem(item(["alpha", "beta", "gamma", "delta"], 1), "ev1");
  const shownPick = c.o.indexOf("alpha"); // stored 0
  assert.deepEqual(AR.answersOf([c], [shownPick]), { q1: 0 });
  assert.deepEqual(AR.answersOf([c], [-1]), {});
  assert.equal(AR.shownOf(c._shuf, c._a0), c.a, "server key (stored) lands on the shown key seat");
  assert.equal(AR.storedOf(c._shuf, c.a), c._a0);
});

test("phase 2: a battle round permutes at the paint, picks send stored, the log stays stored", () => {
  const AR = req(join(ROOT, "prep-arena.js"));
  globalThis.PREP_SHUFFLE = S;
  try {
    const t0 = 1000000, o = ["alpha", "beta", "gamma", "delta"];
    const open = () => {
      let b = AR.battleStep(AR.battleNew(), { t: "match", id: "m1", opp: { name: "R", rating: 1200 }, n: 7, secs: 20 }, t0);
      return AR.battleStep(b, { t: "q", i: 0, q: "Stem?", o: o, deadline: t0 + 15000 }, t0);
    };
    const b = open();
    assert.ok(Array.isArray(b.perm) && b.perm.length === 4);
    assert.deepEqual(b.perm.slice().sort((x, y) => x - y), [0, 1, 2, 3]);
    assert.deepEqual(b.o, o, "state keeps stored order");
    const shownO = b.perm.map((si) => b.o[si]);
    assert.equal(shownO[AR.shownOf(b.perm, 2)], "gamma", "stored key 2 shows gamma at its shown seat");
    for (let shown = 0; shown < 4; shown++) assert.equal(AR.storedOf(b.perm, shown), b.perm[shown]);
    assert.deepEqual(open().perm, b.perm, "a resent question (reconnect) keeps the same order");
    const r = AR.battleStep(b, { t: "r", i: 0, a: 2, you: { k: 0, pts: 0 }, opp: { k: 2, pts: 20 }, score: [0, 20] }, t0 + 1000);
    assert.deepEqual(r.log[0].o, o);
    assert.equal(r.log[0].a, 2);
    assert.equal(r.log[0].k, 0);
  } finally { delete globalThis.PREP_SHUFFLE; }
});

test("phase 2: Tests 2 records send the stored chosen index, not the shown one", () => {
  const A = req(join(ROOT, "prep-assess.js"));
  const c = S.shuffleItem(item(["alpha", "beta", "gamma", "delta"], 0, { _s: "s1", _m: "m1" }), "att1");
  const shownBeta = c.o.indexOf("beta"); // stored 1, wrong pick
  const rec = A.result({ attempt_id: "a1", test_type: "daily10", started: Date.now(), finished: Date.now(), items: [c], ans: [shownBeta], mark: {}, ms: [100] }, A.profile("neet-pg"), {});
  assert.equal(rec.items[0].chosen, 1);
  assert.equal(rec.items[0].correct, false);
  const right = A.result({ attempt_id: "a1", test_type: "daily10", started: Date.now(), finished: Date.now(), items: [c], ans: [c.a], mark: {}, ms: [100] }, A.profile("neet-pg"), {});
  assert.equal(right.items[0].chosen, 0);
  assert.equal(right.items[0].correct, true);
});

test("phase 2: a saved practice set keeps answers in stored order (psPack unmaps shown picks)", () => {
  const P = req(join(ROOT, "prep.js"));
  const c = S.shuffleItem(item(["alpha", "beta", "gamma", "delta"], 0, { _s: "s1", _m: "m1" }), "att1");
  const shownBeta = c.o.indexOf("beta");
  const e = P.psPack([c], [shownBeta], null, { title: "T", kind: "custom", mode: "study" }, 1000);
  assert.equal(e.a[0], 1, "stored pick kept, so openSet can map it into its fresh order");
  assert.equal(e.ok, 0);
  const e2 = P.psPack([c], [c.a], null, { title: "T", kind: "custom", mode: "study" }, 1000);
  assert.equal(e2.a[0], 0);
  assert.equal(e2.ok, 1);
});

const kxq = (o, a, extra) => Object.assign({ stem: "What is the rhythm?", options: o.slice(), correctIndex: a, explanation: "Ans. (A) alpha. Option B is wrong." }, extra || {});

test("phase 3: KardiQ X questions shuffle through the shared bank rules, stored question untouched", () => {
  const q = kxq(["alpha", "beta", "gamma", "delta"], 0, { category: "rhythm", lessonId: "l1", stemImg: "x.png" });
  const c = S.shuffleQuizQuestion(q, "kx-session1");
  assert.notEqual(c, q);
  assert.equal(c.options[c.correctIndex], "alpha", "correct text follows correctIndex");
  assert.deepEqual(q.options, ["alpha", "beta", "gamma", "delta"]);
  assert.equal(q.correctIndex, 0);
  assert.equal(c.category, "rhythm");
  assert.equal(c.lessonId, "l1");
  assert.equal(c.stemImg, "x.png");
  assert.equal(c.stem, q.stem);
  // explanation letter references follow the moved options (alpha was A, beta was B)
  assert.ok(c.explanation.includes("(A)") === false || c.explanation.includes("(" + LET[c.correctIndex] + ") alpha"), c.explanation);
  assert.ok(c.explanation.includes("Option " + LET[c.options.indexOf("beta")] + " is wrong"), c.explanation);
  assert.ok(q.explanation.includes("(A) alpha"), "stored explanation untouched");
});

test("phase 3: KardiQ X shuffle is stable per session seed and reshuffles on a new session", () => {
  const q = kxq(["alpha", "beta", "gamma", "delta"], 2);
  const a = S.shuffleQuizQuestion(q, "kx1"), b = S.shuffleQuizQuestion(kxq(q.options, 2), "kx1");
  assert.deepEqual(a.options, b.options);
  assert.equal(a.correctIndex, b.correctIndex);
  let moved = 0;
  for (let n = 0; n < 20; n++) if (S.shuffleQuizQuestion(q, "kx" + n).correctIndex !== 2) moved++;
  assert.ok(moved >= 8, "new sessions move the key: " + moved + "/20");
  const list = S.shuffleQuizQuestions([q, kxq(["w", "x", "y", "z"], 1)], "kx1");
  assert.equal(list.length, 2);
  assert.equal(list[1].options[list[1].correctIndex], "x");
});

test("phase 3: KardiQ X pinned options stay last, ordinal sets and broken questions pass through", () => {
  const pinned = kxq(["alpha", "beta", "gamma", "All of the above"], 3);
  for (let n = 0; n < 10; n++) assert.equal(S.shuffleQuizQuestion(pinned, "s" + n).options[3], "All of the above");
  const ordinal = kxq(["1", "2", "3", "4"], 1);
  assert.equal(S.shuffleQuizQuestion(ordinal, "s1"), ordinal);
  assert.equal(S.shuffleQuizQuestion(null, "s1"), null);
  const broken = kxq(["alpha", "beta"], 9);
  assert.equal(S.shuffleQuizQuestion(broken, "s1"), broken);
});

test("phase 3: the KardiQ X quiz screen shuffles at its one resolve seam and index.html loads prep-shuffle first", () => {
  const screens = fs.readFileSync(join(ROOT, "kardiox-screens.js"), "utf8");
  assert.ok(screens.includes("shuffleQuizQuestions"), "render10 shuffles resolved questions");
  assert.ok(screens.includes("state.questions = shufList(res.questions)"), "every resolve path (lesson, daily, practice, analysis) goes through the seam");
  const html = fs.readFileSync(join(ROOT, "index.html"), "utf8");
  const shufAt = html.indexOf("/prep-shuffle.js?v=prep265");
  const kxAt = html.indexOf("/kardiox-screens.js?v=");
  assert.ok(shufAt > 0 && kxAt > shufAt, "prep-shuffle.js loads before kardiox-screens.js in index.html");
});
