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
