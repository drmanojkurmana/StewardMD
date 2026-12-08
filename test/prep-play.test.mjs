/* PrepNucleus play (prep-play.js) pure helpers, owner 2026-10-30.
 * What must hold: the spot of the day is the same for everyone on a day, with the right diagnosis and three others;
 * voice answers parse letters, ordinals and option words and ignore noise; freezes are earned with 50 extra answers,
 * capped at 2, and cover only a gap right before today when the streak stood before it; specialty-core streak() treats
 * a frozen day as a link without counting it; boss picks hard questions first; Wrapped counts only the store.
 * node --test test/prep-play.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../prep-play.js");
const CORE = require("../specialty-core.js");

const POOL = [];
for (let i = 0; i < 12; i++) POOL.push({ img: "i" + i + ".webp", dx: "Dx " + (i % 6), deck: i < 6 ? "OCT" : "Fundus", set: "eye" });

test("spot: one pick a day, the same for everyone, four distinct options with the answer among them", () => {
  const a = P.spotPick(POOL, "2026-10-30"), b = P.spotPick(POOL, "2026-10-30");
  assert.deepEqual(a, b);
  assert.equal(a.o.length, 4);
  assert.equal(new Set(a.o).size, 4);
  assert.equal(a.o[a.a], a.item.dx);
  const days = new Set(); for (let d = 1; d <= 28; d++) days.add(P.spotPick(POOL, "2026-11-" + String(d).padStart(2, "0")).item.img);
  assert.ok(days.size > 4, "the image changes across days");
  assert.equal(P.spotPick([], "x"), null);
  assert.equal(P.istDay(Date.parse("2026-10-30T19:00:00Z")), "2026-10-31", "IST rolls over at 18:30 UTC");
});

test("voice: letters, words, ordinals, option text, commands; noise gives null", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  for (const [t, k] of [["B", 1], ["option c", 2], ["answer is dee", 3], ["the second", 1], ["I think it's Metformin", 1], ["acarbose please", 3], ["ay", 0]]) assert.deepEqual(P.parseVoice(t, o), { k }, t);
  assert.deepEqual(P.parseVoice("skip this one", o), { cmd: "skip" });
  assert.deepEqual(P.parseVoice("please repeat", o), { cmd: "repeat" });
  assert.deepEqual(P.parseVoice("stop", o), { cmd: "stop" });
  assert.equal(P.parseVoice("hmm let me think about the kidney", o), null);
  assert.equal(P.parseVoice("", o), null);
  assert.equal(P.parseVoice("e", o), null, "E is not an option of four");
});

test("voice: risky letter words count only as the whole utterance or after a strong cue", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  // Whole utterances (risky homophones included).
  for (const [t, k] of [["eight", 0], ["hey", 0], ["aye", 0], ["bee", 1], ["bea", 1], ["pee", 1], ["p", 1], ["see", 2], ["sea", 2], ["she", 2], ["cee", 2], ["si", 2], ["dee", 3], ["the", 3], ["t", 3], ["tee", 3], ["to", 1], ["too", 1], ["for", 3], ["be", 1]])
    assert.deepEqual(P.parseVoice(t, o), { k }, t);
  // After a strong cue.
  for (const [t, k] of [["option see", 2], ["answer is the", 3], ["letter a", 0], ["choice for", 3]])
    assert.deepEqual(P.parseVoice(t, o), { k }, t);
  // Never mid-sentence: these are ordinary English, not answers.
  for (const t of ["it is a beta blocker", "a beta blocker", "to the kidney", "for the kidney", "i think she", "i think eight", "the kidney is a thing", "see the patient first"])
    assert.equal(P.parseVoice(t, o), null, t);
  // "for metformin" names the option itself, never D.
  assert.deepEqual(P.parseVoice("for metformin", o), { k: 1 });
  assert.deepEqual(P.parseVoice("to metformin", o), { k: 1 });
});

test("voice: natural phrases, joined forms, repeats, numbers", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  for (const [t, k] of [["I'll go with B", 1], ["I think C", 2], ["my answer would be D", 3], ["definitely A", 0], ["B please", 1], ["it's option C", 2],
    ["option number two", 1], ["A A", 0], ["B B", 1], ["optionb", 1], ["option-b", 1], ["b.", 1], ["(b)", 1], ["a)", 0], ["B?", 1],
    ["two", 1], ["the fifth", 4], ["3", 2], ["go with bee", 1], ["say dee", 3]])
    assert.deepEqual(P.parseVoice(t, o.concat("Sitagliptin").slice(0, t === "the fifth" ? 5 : 4)), { k }, t);
});

test("voice: ambiguity, corrections, commands inside options, fuzzy option words", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  assert.equal(P.parseVoice("A or B", o), null);
  assert.equal(P.parseVoice("not A", o), null);
  assert.equal(P.parseVoice("not metformin", o), null);
  assert.deepEqual(P.parseVoice("B no wait C", o), { k: 2 });
  assert.equal(P.parseVoice("B no wait", o), null);
  // An option containing a command word is an answer, not a command.
  assert.deepEqual(P.parseVoice("stop codon", ["Stop codon", "Metformin", "Glibenclamide", "Acarbose"]), { k: 0 });
  assert.deepEqual(P.parseVoice("next", o), { cmd: "skip" });
  assert.deepEqual(P.parseVoice("again", o), { cmd: "repeat" });
  // Recogniser splits and near-misses on long drug names.
  assert.deepEqual(P.parseVoice("met forming", o), { k: 1 });
  assert.deepEqual(P.parseVoice("glibinclamide", o), { k: 2 });
  // A tie between option texts is no answer.
  assert.equal(P.parseVoice("metformin acarbose", o), null);
  // Alternatives: a letter match anywhere in rank order beats the first alternative.
  assert.equal(P.pickAlternative(["zzz words", "see", "bee"], o), "see");
  assert.equal(P.pickAlternative(["hmm", "option d"], o), "option d");
  assert.equal(P.pickAlternative(["hmm", "more words"], o), "hmm");
  assert.equal(P.pickAlternative([], o), "");
});

test("voice: exact words beat fuzzy near-names; not-options, skipped cue letters, risky cue words", () => {
  const O = ["Hypokalemia", "Hyperkalemia", "Metformin", "Not indicated"];
  const B = ["Beta blocker", "Calcium channel blocker", "Liver", "Insulin therapy"];
  // Exact matching wins first: hypo/hyper (and ileum/ilium) are within fuzzy distance of each other.
  assert.deepEqual(P.parseVoice("hyperkalemia", O), { k: 1 });
  assert.deepEqual(P.parseVoice("hypokalemia", O), { k: 0 });
  assert.deepEqual(P.parseVoice("ileum", ["Ileum", "Ilium", "Liver", "Kidney"]), { k: 0 });
  assert.deepEqual(P.parseVoice("ilium", ["Ileum", "Ilium", "Liver", "Kidney"]), { k: 1 });
  // An option whose own words contain "not" wins when matched exactly; other negations still give null.
  assert.deepEqual(P.parseVoice("not indicated", O), { k: 3 });
  assert.equal(P.parseVoice("not metformin", O), null);
  // Skipping after a cue ran out of words: the last skipped word is the candidate.
  assert.deepEqual(P.parseVoice("option be", B), { k: 1 });
  assert.deepEqual(P.parseVoice("answer be", B), { k: 1 });
  assert.deepEqual(P.parseVoice("answer is be", B), { k: 1 });
  // A risky word after a cue followed by more words is not a letter; the option's own words decide.
  assert.deepEqual(P.parseVoice("answer is the liver", B), { k: 2 });
  assert.deepEqual(P.parseVoice("the answer is to give insulin therapy", B), { k: 3 });
  assert.deepEqual(P.parseVoice("the answer is a beta blocker", B), { k: 0 }, "from the option words, not the article");
  assert.deepEqual(P.parseVoice("option a is correct", B), { k: 0 }, "a closing phrase keeps the risky letter");
});

test("voice: stale alternatives never answer; a partial commits only from its top-ranked text", () => {
  const B = ["Beta blocker", "Calcium channel blocker", "Liver", "Insulin therapy"];
  // The wrong-answer bug: this final text alone is no answer. Only bolting on a stale partial alternative
  // ("a") made pickAlternative return "a" and record A; finals now use only their own event's alternatives.
  assert.equal(P.parseVoice("a kidney problem I think", B), null);
  assert.equal(P.pickAlternative(["a kidney problem I think"], B), "a kidney problem I think");
  // A partial's lower-ranked alternative must not commit: the top text "a beta" never settles into A,
  // even though the lower alternative "a" on its own would.
  let v = P.partialVote(null, "a beta", B, 0);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "a beta", B, 10000);
  assert.deepEqual(v, { seen: null, commit: null });
});

test("voice: settle timing: bare letters fast, everything else that parses slow, whole-text compare", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  const B = ["Beta blocker", "Calcium channel blocker", "Liver", "Insulin therapy"];
  // A risky word as the whole utterance settles slowly, not at PARTIAL_MS.
  let v = P.partialVote(null, "the", o, 0);
  v = P.partialVote(v.seen, "the", o, P.PARTIAL_MS);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "the", o, P.SETTLE_MS);
  assert.deepEqual(v.commit, { k: 3 });
  // A phrase and option words settle at SETTLE_MS; a whole-utterance command commits at PARTIAL_MS.
  for (const [t, opts, want] of [["I'll go with B", o, { k: 1 }], ["metformin", o, { k: 1 }]]) {
    v = P.partialVote(null, t, opts, 0);
    v = P.partialVote(v.seen, t, opts, P.SETTLE_MS - 1);
    assert.equal(v.commit, null, t);
    v = P.partialVote(v.seen, t, opts, P.SETTLE_MS);
    assert.deepEqual(v.commit, want, t);
  }
  v = P.partialVote(null, "skip", o, 0);
  v = P.partialVote(v.seen, "skip", o, P.PARTIAL_MS - 1);
  assert.equal(v.commit, null, "skip waits for the fast settle");
  v = P.partialVote(v.seen, "skip", o, P.PARTIAL_MS);
  assert.deepEqual(v.commit, { cmd: "skip" }, "a whole-utterance command commits at PARTIAL_MS");
  // A change restarts the clock even when the parsed letter stays the same: "a" then "a beta blocker".
  v = P.partialVote(null, "a", B, 0);
  v = P.partialVote(v.seen, "a beta blocker", B, 400);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "a beta blocker", B, 400 + P.SETTLE_MS - 1);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "a beta blocker", B, 400 + P.SETTLE_MS);
  assert.deepEqual(v.commit, { k: 0 });
  // A transcript that stops parsing clears the vote; one that never parses keeps waiting.
  v = P.partialVote(null, "b", o, 0);
  v = P.partialVote(v.seen, "hmm let me think", o, 100);
  assert.deepEqual(v, { seen: null, commit: null });
  assert.deepEqual(P.partialVote(null, "hmm", o, 0), { seen: null, commit: null });
});

test("voice: the prompt follows the real option count; partials commit only a held standalone letter", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  assert.equal(P.choicePrompt(4), "say A, B, C or D");
  assert.equal(P.choicePrompt(5), "say A, B, C, D or E");
  assert.equal(P.choicePrompt(2), "say A or B");
  // "a beta blocker" must never lock in A from its first word.
  let v = P.partialVote(null, "a", o, 0);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "a beta blocker", o, 600);
  assert.deepEqual(v, { seen: null, commit: null });
  // A standalone B commits only after it has stayed unchanged for PARTIAL_MS.
  v = P.partialVote(null, "b", o, 1000);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "b", o, 1000 + P.PARTIAL_MS - 1);
  assert.equal(v.commit, null);
  v = P.partialVote(v.seen, "b", o, 1000 + P.PARTIAL_MS);
  assert.deepEqual(v.commit, { k: 1 });
  // A changed letter restarts the hold.
  v = P.partialVote({ k: 1, at: 0 }, "c", o, 1000);
  assert.equal(v.commit, null);
  assert.deepEqual(v.seen, { k: 2, text: "c", at: 1000, ms: P.PARTIAL_MS });
  assert.equal(P.standaloneLetter("i think b", o), null, "a phrase is not a standalone partial");
  assert.equal(P.standaloneLetter("option b", o), 1);
});

test("voice: reading the option: a unique word, numbers, single letters, Greek, wrappers, ties", () => {
  const BB = ["Beta blocker", "Calcium channel blocker", "Liver", "Insulin therapy"];
  // A word found in only one option is enough; a shared word picks nothing.
  assert.deepEqual(P.parseVoice("beta", BB), { k: 0 });
  assert.deepEqual(P.parseVoice("calcium", BB), { k: 1 });
  assert.deepEqual(P.parseVoice("channel", BB), { k: 1 });
  assert.equal(P.parseVoice("blocker", BB), null);
  // Numbers count, as digits or words, on both sides.
  const DOSE = ["5 mg", "10 mg", "25%"];
  for (const [t, k] of [["five mg", 0], ["five", 0], ["10", 1], ["ten", 1], ["twenty five", 2], ["25 percent", 2]]) assert.deepEqual(P.parseVoice(t, DOSE), { k }, t);
  assert.equal(P.parseVoice("mg", DOSE), null, "a shared unit alone picks nothing");
  // Single letters an option needs, and a spelled-out acronym.
  const VIT = ["Vitamin A", "Vitamin B", "Vitamin C", "Vitamin D"];
  assert.deepEqual(P.parseVoice("vitamin D", VIT), { k: 3 });
  assert.deepEqual(P.parseVoice("vitamin b", VIT), { k: 1 });
  assert.equal(P.parseVoice("vitamin", VIT), null);
  assert.deepEqual(P.parseVoice("a c e inhibitor", ["ACE inhibitor", "Beta blocker", "Calcium channel blocker", "Liver"]), { k: 0 });
  // Greek and hyphens normalise on both sides.
  const GR = ["\u03b2 blocker", "\u03b1 blocker", "Liver", "Kidney"];
  assert.deepEqual(P.parseVoice("beta blocker", GR), { k: 0 });
  assert.deepEqual(P.parseVoice("alpha blocker", GR), { k: 1 });
  assert.deepEqual(P.parseVoice("\u03b2 blocker", GR), { k: 0 });
  assert.deepEqual(P.parseVoice("beta-blocker", BB), { k: 0 });
  // Wrappers do not stop a match; identical or fully tied options give null; fuzzy needs one clear winner.
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  assert.deepEqual(P.parseVoice("I think beta", BB), { k: 0 });
  assert.deepEqual(P.parseVoice("metformin is the answer", o), { k: 1 });
  assert.deepEqual(P.parseVoice("metformin please", o), { k: 1 });
  assert.equal(P.parseVoice("metformin", ["Metformin", "Metformin", "Liver", "Kidney"]), null, "identical options");
  assert.equal(P.parseVoice("liver kidney", ["Liver", "Kidney", "Metformin", "Acarbose"]), null, "a full tie");
  assert.deepEqual(P.parseVoice("metformn", o), { k: 1 }, "a fuzzy match with one clear winner");
});

test("voice: spoken letter forms: A for apple, bare example words, NATO", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"], o5 = o.concat("Sitagliptin");
  for (const [t, opts, k] of [["A for apple", o, 0], ["B for ball", o, 1], ["C for cat", o, 2], ["D for dog", o, 3], ["E for elephant", o5, 4],
    ["apple", o, 0], ["ball", o, 1], ["cat", o, 2], ["dog", o, 3], ["elephant", o5, 4],
    ["alpha", o, 0], ["bravo", o, 1], ["charlie", o, 2], ["delta", o, 3], ["echo", o5, 4]])
    assert.deepEqual(P.parseVoice(t, opts), { k }, t);
  assert.deepEqual(P.parseVoice("A for apple", o), { k: 0 }, "never D from the for homophone");
  // An option containing the word wins over the bare letter form.
  assert.deepEqual(P.parseVoice("cat", ["Metformin", "Cat scratch disease", "Glibenclamide", "Acarbose"]), { k: 1 });
  assert.deepEqual(P.parseVoice("alpha", ["Metformin", "Alpha blocker", "Glibenclamide", "Acarbose"]), { k: 1 });
  assert.equal(P.parseVoice("I like apple", o), null, "a bare example word counts only as the whole utterance");
});

test("voice: common commands in natural phrasing; containing sentences never fire", () => {
  const o = ["Insulin glargine", "Metformin", "Glibenclamide", "Acarbose"];
  for (const t of ["repeat", "repeat that", "repeat the question", "repeat please", "say again", "say that again", "read again", "read it again", "again", "one more time", "once more", "come again", "pardon", "sorry what", "can you repeat", "could you repeat that", "what was the question", "REPEAT Please"])
    assert.deepEqual(P.parseVoice(t, o), { cmd: "repeat" }, t);
  for (const t of ["skip", "skip this", "skip it", "skip question", "skip this one", "next", "next question", "next one", "pass", "move on", "go next", "I don't know", "don't know", "no idea", "please skip this one"])
    assert.deepEqual(P.parseVoice(t, o), { cmd: "skip" }, t);
  for (const t of ["stop", "stop voice", "stop voice mode", "stop listening", "stop reading", "voice off", "exit voice", "quit", "end voice mode"])
    assert.deepEqual(P.parseVoice(t, o), { cmd: "stop" }, t);
  for (const t of ["slower", "go slower", "slow down", "read slower"]) assert.deepEqual(P.parseVoice(t, o), { cmd: "slower" }, t);
  for (const t of ["faster", "go faster", "speed up", "read faster"]) assert.deepEqual(P.parseVoice(t, o), { cmd: "faster" }, t);
  for (const t of ["the next step is surgery", "stop the drug", "next patient please", "pass the salt", "repeat the dose slowly"])
    assert.equal(P.parseVoice(t, o), null, t);
  assert.deepEqual(P.parseVoice("I don't know but maybe metformin", o), { k: 1 }, "the option's words win, no skip fires");
});

test("voice: option-B wording, heard text and the slow-rate watchdog", () => {
  assert.equal(P.listenText(4), "Listening\u2026 say option A to D, or read it");
  assert.equal(P.listenText(5), "Listening\u2026 say option A to E, or read it");
  assert.equal(P.missSay(4), "Sorry, say option A to D, or read the option.");
  assert.equal(P.missHeard("bee", 4), "Heard \u201Cbee\u201D. Say option A to D, or read it");
  assert.equal(P.missHeard("", 4), "Nothing heard. Say option A to D, or read it");
  assert.ok(P.sayWatchdogMs("hello world", 0.75) > P.sayWatchdogMs("hello world", 1), "a slow rate gets a longer watchdog");
});

test("voice: Phonon vs system choice, watchdog and option chunk joining", () => {
  assert.equal(P.voiceChoice(null), "system");
  assert.equal(P.voiceChoice({ available: false, state: "ready", usable: true }), "system");
  assert.equal(P.voiceChoice({ available: true, state: "error", usable: true }), "system");
  assert.equal(P.voiceChoice({ available: true, state: "ready", usable: false }), "system", "too slow: system from the first word");
  assert.equal(P.voiceChoice({ available: true, state: "ready", usable: true }), "phonon");
  assert.equal(P.voiceChoice({ available: true, state: "downloading", usable: false }), "wait");
  assert.equal(P.voiceChoice({ available: true, state: "none", usable: false }), "wait");
  assert.ok(P.sayWatchdogMs("short") < P.sayWatchdogMs("a much longer sentence that takes a while to read aloud"));
  assert.ok(P.sayWatchdogMs("x".repeat(5000)) <= 60000, "watchdog is capped");
  assert.deepEqual(P.joinOptionChunks(["Stem.", "Option B.", "Metformin."]), ["Stem.", "Option B. Metformin."]);
  assert.deepEqual(P.joinOptionChunks(["Option A. Insulin."]), ["Option A. Insulin."]);
});

test("freezes: earned with 50 beyond the goal once a day, at most 2", () => {
  const s = { days: { 100: 79 }, goal: 30 };
  assert.equal(P.earnFreeze(s, 100, 30), false);
  s.days[100] = 80;
  assert.equal(P.earnFreeze(s, 100, 30), true);
  assert.equal(P.earnFreeze(s, 100, 30), false, "once a day");
  s.days[101] = 200; P.earnFreeze(s, 101, 30);
  s.days[102] = 200;
  assert.equal(P.earnFreeze(s, 102, 30), false, "bank full at 2");
  assert.equal(s.frz.bank, 2);
});

test("freezes: cover a gap before today only when the streak stood before it and the bank is enough", () => {
  const s = { days: { 95: 5, 96: 5, 97: 5 }, frz: { bank: 2, used: [] } };
  // today 100: 98 and 99 missed, 97 studied -> both covered
  assert.equal(P.applyFreezes(s, 100), 2);
  assert.deepEqual(s.frz.used, [99, 98]);
  assert.equal(s.frz.bank, 0);
  assert.equal(CORE.streak(s, 100), 3, "frozen days link without counting");
  s.days[100] = 4;
  assert.equal(CORE.streak(s, 100), 4);
  // a gap longer than the bank: nothing used
  const t = { days: { 90: 1 }, frz: { bank: 1, used: [] } };
  assert.equal(P.applyFreezes(t, 100), 0);
  assert.equal(t.frz.bank, 1);
  // no streak before the gap (a new student): nothing used
  const u = { days: {}, frz: { bank: 2, used: [] } };
  assert.equal(P.applyFreezes(u, 100), 0);
  // studied yesterday: nothing to cover
  const v = { days: { 99: 3 }, frz: { bank: 1, used: [] } };
  assert.equal(P.applyFreezes(v, 100), 0);
  assert.equal(CORE.streak({ days: { 99: 1, 98: 1 } }, 100), 2, "streak() unchanged without freezes");
});

test("boss: hard questions first, then medium, 20 at most; lives count wrong answers", () => {
  const items = [];
  for (let i = 0; i < 30; i++) items.push({ id: "q" + i, d: i < 8 ? 3 : i < 25 ? 2 : 1, vh: i === 3 });
  const b = P.bossPick(items, "seed");
  assert.equal(b.length, P.BOSS_N);
  assert.ok(b.slice(0, 8).every((x) => x.d === 3), "the 8 hard ones lead");
  assert.ok(b.every((x) => x.d >= 2), "no easy ones");
  const r = { items: [{ a: 0 }, { a: 1 }, { a: 2 }, { a: 3 }], ans: [0, 0, 0, -1] };
  assert.equal(P.livesLeft(r), P.BOSS_LIVES - 2);
});

test("wrapped: the month's counts, best run, top subject, persona, extras", () => {
  const dayNum = (ms) => CORE.dayNum(ms, new Date(ms).getTimezoneOffset());
  const d0 = dayNum(new Date(2026, 9, 1, 12).getTime());
  const s = { days: { [d0]: 10, [d0 + 1]: 20, [d0 + 2]: 5, [d0 + 5]: 7, [d0 - 1]: 99 }, wm: { "2026-10": { anatomy: 30, physiology: 12 } },
    mod: { m1: { t: 40, ok: 30 }, m2: { t: 25, ok: 24 }, m3: { t: 5, ok: 5 } }, hr: Object.assign(new Array(24).fill(0), { 23: 30, 1: 10, 9: 5 }),
    boss: { anatomy: { won: new Date(2026, 9, 12).getTime() } }, spoth: { "2026-10-03": 1, "2026-10-04": 0, "2026-09-30": 1 }, fxm: { "2026-10": 75 } };
  const subj = { m1: "anatomy", m2: "physiology", m3: "biochemistry" };
  const w = P.wrapped(s, "2026-10", dayNum, (m) => subj[m]);
  assert.equal(w.n, 42); assert.equal(w.active, 4); assert.equal(w.days, 31); assert.equal(w.best, 3);
  assert.equal(w.top, "anatomy"); assert.equal(w.topN, 30);
  assert.equal(w.strong, "physiology", "best accuracy with 20 or more answers"); assert.equal(w.strongPct, 96);
  assert.equal(w.persona.name, "Night owl"); assert.equal(w.persona.peak, 23);
  assert.equal(w.bosses, 1); assert.equal(w.spot, 1); assert.equal(w.focus, 75);
  assert.equal(P.persona([1, 2]), null, "under 20 answers: no persona");
});

test("firstSentence keeps one sentence, capped", () => {
  assert.equal(P.firstSentence("Axillary nerve. It winds round the neck."), "Axillary nerve.");
  assert.equal(P.firstSentence("no full stop here"), "no full stop here");
  assert.equal(P.firstSentence("x".repeat(400), 50).length, 50);
});

test("feed rhythm: a pearl after every third question, only from questions already passed; an image after every fifth", () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: "q" + i, kp: i === 1 || i === 7 || i === 9 ? "pearl " + i : undefined, _s: "anatomy" }));
  const seen = {};
  const cards = P.feedCards(items, [{ img: "x", dx: "d" }], seen);
  assert.deepEqual(cards.map((c) => c.kind === "q" ? c.it.id : c.kind).join(","), "q0,q1,q2,pearl,q3,q4,img,q5,q6,q7,q8,pearl,q9,img");
  assert.deepEqual(cards.filter((c) => c.kind === "pearl").map((c) => c.text), ["pearl 1", "pearl 7"], "q9's pearl waits: its question is the last card");
  assert.deepEqual(Object.keys(seen).sort(), ["q1", "q7"]);
  assert.equal(P.feedCards(items.slice(0, 7), [], seen).filter((c) => c.kind !== "q").length, 0, "seen pearls and no images: questions only");
});

test("live voice: only the programmed words, near spellings included (owner 2026-12-07)", () => {
  const pick = (t, n = 4) => P.livePick(t, n);
  for (const [t, k] of [["Option B.", 1], ["option two", 1], ["Option C!", 2], ["auction D", 3], ["Opsion 1", 0], ["B.", 1], ["3", 2], ["Option for.", 3], ["option 4", 3]]) assert.deepEqual(pick(t), { k }, t);
  for (const [t, cmd] of [["Next.", "next"], ["next question", "next"], ["Necks.", "next"], ["Skip.", "skip"], ["Repeat.", "repeat"], ["reapeat", "repeat"], ["Again.", "repeat"], ["Stop.", "stop"], ["stopp", "stop"], ["Slower.", "slower"], ["faster", "faster"]]) assert.deepEqual(pick(t), { cmd }, t);
  for (const t of ["Thank you.", "you", "", "to", "for", "The next step in management is surgery", "I think we should stop the drug now", "Option E."]) assert.equal(pick(t), null, t);
  assert.equal(pick("Option D.", 3), null, "no option D on a three-option question");
});

test("live voice: the reader's own words are echo, a different answer is not", () => {
  assert.equal(P.echoOf("Option A. Metformin.", "Option A. Metformin."), true);
  assert.equal(P.echoOf("option c", "Option A. Metformin."), false);
  assert.equal(P.saidOption("Option B. Gliclazide.", 1), true);
  assert.equal(P.saidOption("Option B. Gliclazide.", 2), false);
});

// One-time voice setup (owner 2026-12-08): practice words are matched, odd hearings are learned per user, silence-talk never.
test("voice setup: matches, learns this user's way of saying a word, and uses it later", () => {
  const [yes, optA, optC, next] = P.SETUP_PH;
  assert.equal(P.setupMatch(yes, "Yeah, I can."), true);
  assert.equal(P.setupMatch(optA, "Option A."), true);
  assert.equal(P.setupMatch(optC, "Option A."), false);
  assert.equal(P.setupMatch(next, "Next."), true);
  const al = {};
  assert.equal(P.setupLearn(al, optC, "Often sea."), true, "an odd hearing of option C is learned");
  assert.equal(al["often sea"], "k2");
  assert.deepEqual(P.aliasPick(al, "often sea", 4), { k: 2 });
  assert.equal(P.aliasPick(al, "often sea", 2), null, "a learned letter past the options is no answer");
  assert.equal(P.setupLearn(al, optA, "Thank you."), false, "Whisper's silence-talk is never learned");
  assert.equal(P.setupLearn(al, optA, "Option B."), false, "a word that already means something else is never learned");
  assert.equal(P.setupLearn(al, optA, "one two three four five"), false, "long sentences are not learned");
  assert.equal(P.setupLearn(al, optA, "Often sea."), false, "heard the same for two words: not trusted");
  assert.equal(al["often sea"], undefined);
  assert.equal(P.setupLearn(al, next, "Nexed up."), true);
  assert.deepEqual(P.aliasPick(al, "nexed up", 4), { cmd: "next" });
});

test("live conversation: natural phrases map to explain, back and reveal; filler is not talk", () => {
  assert.equal(P.talkCmd("Why is that?"), "explain");
  assert.equal(P.talkCmd("Okay, tell me more"), "explain");
  assert.equal(P.talkCmd("Go back."), "back");
  assert.equal(P.talkCmd("Um, I don't know."), "reveal");
  assert.equal(P.talkCmd("What's the answer?"), "reveal");
  assert.equal(P.talkCmd("why does the nerve do that"), null);   // a longer question is not the bare command
  assert.equal(P.contentN("um okay"), 0);
  assert.equal(P.contentN("hang on a second"), 4);
});

test("textPick: an option's own words beat its number (\"3%\" is Approximately 3%, not option 3)", () => {

  const o = ["Approximately 8%", "Approximately 3%", "Approximately 15%", "Approximately 1%"];
  assert.deepEqual(P.textPick("3%", o), { k: 1 });
  assert.deepEqual(P.textPick("3 percent", o), { k: 1 });
  assert.equal(P.textPick("3", o), null);            // a bare number stays option 3
  assert.equal(P.textPick("option 3", o), null);
  assert.equal(P.textPick("approximately", o), null); // fits all four
  assert.deepEqual(P.textPick("it's hypertension", ["Asthma", "Hypertension", "Gout", "Anaemia"]), { k: 1 });
  assert.equal(P.textPick("next", ["Next step is CT", "Wait", "Biopsy", "MRI"]), null);
});
