/* Arena 1v1 battles draw from the QBank as the app shows it (owner 2026-12-16: "Use qbank questions in 1vs1 battle"):
 * a module is its bank file plus its overlay files (first id wins), the owner's corrections ride on top, and a question
 * that carries a picture stays out (the battle shows text only). Without the qbank option the draw is unchanged. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawItems, bankFrom, qbankCounts, ovSetsFor, withFix } from "../functions/_prep-arena.js";
import { applyQuestionFix } from "../functions/_prepfix.js";

const stem = (id) => "A 45-year-old presents with a question stem long enough for item " + id + " to be real";
const it = (id, a = 1, extra = {}) => ({ id, q: stem(id), o: ["w", "x", "y", "z"], a, exp: "Because " + id, ...extra });

/* An R2 stand-in over a plain object of key -> JSON. Records every key asked for. */
function r2Of(files) {
  const seen = [];
  return { seen, get: async (k) => { seen.push(k); return Object.prototype.hasOwnProperty.call(files, k) ? { text: async () => JSON.stringify(files[k]) } : null; } };
}
// One NEET-SS subject with three modules: bank only, bank + overlay, overlay only (no bank questions at all).
function ssFiles() {
  const B = "prep-bank/v5/ss-medical-oncology/";
  return {
    [B + "index.json"]: { id: "ss-medical-oncology", topics: [
      { id: "son-a", count: 3, file: "mcq/son-a.json" },
      { id: "son-b", count: 2, file: "mcq/son-b.json" },
      { id: "son-c", count: 0 },
    ] },
    [B + "mcq/son-a.json"]: { items: [it("a1"), it("a2"), it("a3", 2, { flags: ["disputed"] })] },
    [B + "mcq/son-b.json"]: { items: [it("b1"), it("b2")] },
    "prep-bank/overlay/maik1/ss-medical-oncology/son-b.json": { items: [it("b2", 3), it("b3"), it("b4", 0, { img: ["v5/img/x.webp"] })] },
    "prep-bank/overlay/medcov4/ss-medical-oncology/son-c.json": { items: [it("c1"), it("c2"), it("c3"), it("c4"), it("c5")] },
  };
}
const OVC = { maik1: { "ss-medical-oncology": { "son-b": 3 } }, medcov4: { "ss-medical-oncology": { "son-c": 5 } } };

test("the QBank draw reads the bank file and the overlay files, like the app's module", async () => {
  const r2 = r2Of(ssFiles());
  const got = await drawItems(bankFrom(r2), "neet-ss", 7, "battle-1", { qbank: true, ovc: OVC });
  const ids = got.map((x) => x.id).sort();
  assert.equal(got.length, 7, "seven questions: " + ids);
  assert.ok(ids.includes("c1") || ids.includes("c2") || ids.includes("c3"), "an overlay-only module counts");
  assert.ok(!ids.includes("a3"), "a disputed key never appears");
  assert.ok(!ids.includes("b4"), "a question with a picture stays out of a text-only battle");
  assert.equal(new Set(ids).size, 7, "no repeats");
  const b2 = got.find((x) => x.id === "b2");
  if (b2) assert.equal(b2.a, 1, "the bank file wins over an overlay copy of the same id (first id wins)");
  for (const x of got) {
    assert.ok(x.o.length === 4 && Number.isInteger(x.a) && x.a >= 0 && x.a < 4, "a valid key");
    assert.equal(x.s, "ss-medical-oncology");
    assert.equal(x.e && x.e.exp, "Because " + x.id, "the stored explanation rides along for the round result");
  }
  assert.ok(r2.seen.includes("prep-bank/overlay/medcov4/ss-medical-oncology/son-c.json"));
});

test("the same battle id gives the same questions (both players), another id may differ", async () => {
  const bank = bankFrom(r2Of(ssFiles()));
  const a = await drawItems(bank, "neet-ss", 5, "m1", { qbank: true, ovc: OVC });
  const b = await drawItems(bankFrom(r2Of(ssFiles())), "neet-ss", 5, "m1", { qbank: true, ovc: OVC });
  assert.deepEqual(a, b);
});

test("without the qbank option the draw is the bank files alone, as before (daily sprints)", async () => {
  const got = await drawItems(bankFrom(r2Of(ssFiles())), "neet-ss", 7, "battle-1");
  assert.ok(got.length <= 4, "only the bank's four usable questions: " + got.map((x) => x.id));
  assert.ok(got.every((x) => /^[ab]/.test(x.id)));
});

test("the owner's corrections apply: a changed key is the battle's key, a fix that adds a picture drops the question", async () => {
  const fixes = async (mid) => (mid === "son-c" ? { q: { c1: { a: 3, ts: 9 }, c2: { img: ["v90/img/fx-1.webp"] } } } : null);
  let got = [];
  for (let i = 0; i < 12 && !got.some((x) => x.id === "c1"); i++) got = await drawItems(bankFrom(r2Of(ssFiles())), "neet-ss", 7, "fx" + i, { qbank: true, ovc: OVC, fixes });
  const c1 = got.find((x) => x.id === "c1");
  assert.ok(c1, "c1 drawn in one of the seeds");
  assert.equal(c1.a, 3, "the corrected key");
  assert.ok(!c1.e.x && !c1.e.r, "a changed key drops the per-option reasoning, as in the app");
  assert.ok(!got.some((x) => x.id === "c2"));
  // a fixes source that throws never stops a draw
  const ok = await drawItems(bankFrom(r2Of(ssFiles())), "neet-ss", 7, "x", { qbank: true, ovc: OVC, fixes: async () => { throw new Error("down"); } });
  assert.equal(ok.length, 7);
});

test("withFix follows applyQuestionFix and never changes the cached item", () => {
  const cases = [{ a: 2 }, { q: "New stem text here" }, { o: ["p", "q", "r", "s"], a: 0 }, { exp: "New why", kp: "Pearl" }, { img: ["v90/img/fx-a.webp"], imgPlace: "exp", ts: 4 }];
  for (const fx of cases) {
    const base = it("z1", 1, { r: ["1", "2", "3", "4"], x: { key: "k" } });
    const frozen = JSON.stringify(base);
    const mine = withFix(base, fx), theirs = applyQuestionFix(JSON.parse(frozen), fx);
    for (const k of ["q", "o", "a", "exp", "kp", "img", "imgPlace", "r", "x", "_fx"]) assert.deepEqual(mine[k], theirs[k], k + " for " + JSON.stringify(fx));
    assert.equal(JSON.stringify(base), frozen, "the original is untouched");
  }
});

test("qbankCounts: a MaiK manifest set replaces the file's copy; ovSetsFor lists the sets a module reads", () => {
  const base = { maik1: { s: { m: 2 } }, medcov4: { s: { m: 1, n: 4 } } };
  const merged = qbankCounts(base, { maik1: { s: { m: 5 } }, maik9: { s: { n: 2 } } });
  assert.deepEqual(merged.maik1, { s: { m: 5 } });
  assert.deepEqual(ovSetsFor(merged, "s", "m"), [["maik1", 5], ["medcov4", 1]]);
  assert.deepEqual(ovSetsFor(merged, "s", "n"), [["maik9", 2], ["medcov4", 4]]);
  assert.deepEqual(ovSetsFor(merged, "s", "none"), []);
  assert.deepEqual(qbankCounts(null, undefined), {});
});

test("bankFrom: overlay files by their R2 key, unsafe names refused; the MaiK manifest counts through its pointer", async () => {
  const files = {
    "prep-bank/overlay/maik1/ss-x/m-1.json": { items: [it("o1")] },
    "prep-bank/overlay/maik/index.json": { manifest: "manifest-0123abcd.json" },
    "prep-bank/overlay/maik/manifest-0123abcd.json": { sets: {}, counts: { maik3: { "ss-x": { "m-1": 4 } } } },
  };
  const r2 = r2Of(files), bank = bankFrom(r2);
  assert.equal((await bank.overlay("maik1", "ss-x", "m-1")).items[0].id, "o1");
  assert.equal(await bank.overlay("../v5", "ss-x", "m-1"), null);
  assert.equal(await bank.overlay("maik1", "ss-x", "../../secret"), null);
  assert.ok(!r2.seen.some((k) => k.includes("..")));
  assert.deepEqual(await bank.maikCounts(), { maik3: { "ss-x": { "m-1": 4 } } });
});
