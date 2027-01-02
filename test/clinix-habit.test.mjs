// CliniX daily habit (clinix-habit.js): the plan queue, the pace line, spaced review, and what a finished
// lesson / station / case does to today's ticks. Also: PrepNucleus's streak counts CliniX days (specialty-core.js).
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
const flags = { smd_clinix: true, smd_clinix_habit: true, smd_clinix_bridge: true };
globalThis.SMD_CLINIX_FLAGS = { DEFS: { smd_clinix: {}, smd_clinix_habit: {}, smd_clinix_bridge: {} }, bool: (k) => !!flags[k] };
globalThis.CLINIX = { isOn: () => flags.smd_clinix };
globalThis.setTimeout = ((st) => (fn, ms) => (ms >= 1000 ? 0 : st(fn, ms)))(globalThis.setTimeout);
await import("../clinix-bridge.js");
await import("../clinix-habit.js");
const H = globalThis.SMD_CLINIX_HABIT, P = H._pure, S = globalThis.SMD_STUDY;
const core = (await import("../specialty-core.js")).default;

const catalog = {
  systems: [
    { id: "respiratory", module: { id: "resp-exam", title: "Examination of the Respiratory System", estMinutes: 90 }, diseases: [
      { id: "copd", title: "COPD", estMinutes: 45 }, { id: "pneumonia", title: "Pneumonia", estMinutes: 30 }] },
    { id: "cardio", pro: true, module: { id: "cvs-exam", title: "Cardiovascular Examination", estMinutes: 60 }, diseases: [
      { id: "mitral-stenosis", title: "Mitral Stenosis", estMinutes: 40 }] }
  ]
};
const ctx = { catalog, locked: () => false, P: () => null, ic: () => "", esc: (s) => String(s) };

test("the plan queue is the chosen systems in catalog order, examination chapter first, locked systems left out", () => {
  assert.deepEqual(P.buildQueue(catalog, ["cardio", "respiratory"]), ["resp-exam", "copd", "pneumonia", "cvs-exam", "mitral-stenosis"]);
  assert.deepEqual(P.buildQueue(catalog, ["respiratory", "cardio"], (s) => !!s.pro), ["resp-exam", "copd", "pneumonia"]);
  assert.deepEqual(P.buildQueue(catalog, []), []);
});

test("projection: the day's minutes fill topics in order, learnt topics skipped", () => {
  const mins = (id) => P.topicEntry(catalog, id).minutes;
  const q = P.buildQueue(catalog, ["respiratory", "cardio"]);
  assert.deepEqual(P.project(q, {}, mins, 60, 100).map((x) => x.day), [100, 101, 102, 102, 103]);
  assert.deepEqual(P.project(q, { "resp-exam": 99 }, mins, 60, 100).map((x) => x.id), ["copd", "pneumonia", "cvs-exam", "mitral-stenosis"]);
});

test("pace is plain arithmetic: minutes a day to finish a week before the exam, rounded up to 5", () => {
  assert.deepEqual(P.pace(600, 100, null, 30), { daysLeft: null, need: null, onTrack: null, finishDay: 119 });
  const p = P.pace(600, 100, 127, 30); // 27 days left, 20 study days, 30 min a day needed
  assert.equal(p.daysLeft, 27); assert.equal(p.need, 30); assert.equal(p.onTrack, true);
  assert.equal(P.pace(600, 100, 117, 30).need, 60);
  assert.equal(P.pace(600, 100, 117, 30).onTrack, false);
  assert.equal(P.pace(0, 100, 117, 30).need, 0);
  assert.equal(P.pace(600, 100, 103, 30).need, 600, "exam inside a week: at least one study day, no divide by zero");
});

test("spaced review: 1, 3, 7, 14, 30 days, then done; most overdue first", () => {
  const rev = { a: [0, 101], b: [1, 99], c: [0, 105], d: [5, 90] };
  assert.deepEqual(P.dueReviews(rev, 101), ["b", "a"]);
  P.advance(rev, "a", 101); assert.deepEqual(rev.a, [1, 104]);
  P.advance(rev, "a", 104); assert.deepEqual(rev.a, [2, 111]);
  P.advance(rev, "a", 111); P.advance(rev, "a", 125); assert.deepEqual(rev.a, [4, 155]);
  P.advance(rev, "a", 155); assert.deepEqual(rev.a, [5, 155]);
  assert.equal(P.dueReviews(rev, 999).indexOf("a"), -1, "finished reviews never come back");
});

test("a fresh day: Learn, Practise and MCQs for the first topic; a lesson ticks Learn and starts the streak", () => {
  H._reset(); H.wipe(); S.wipe();
  const its = H.items(ctx);
  assert.deepEqual(its.map((x) => x.k), ["learn", "practise", "mcq"]);
  assert.equal(its[0].id, "resp-exam");
  assert.ok(its.every((x) => !x.done));
  assert.equal(S.streak(), 0);
  H.note("lesson", "resp-exam");
  assert.equal(H.items(ctx)[0].done, true);
  assert.equal(H.items(ctx)[1].done, false);
  assert.equal(S.streak(), 1);
  assert.ok(!H.store().learnt["resp-exam"], "a lesson alone does not mark the topic learnt");
});

test("a station marks the topic learnt and books its first review; today's focus stays on it", () => {
  const r = H.note("station", "resp-exam");
  assert.equal(r.learnt, true);
  const s = H.store(), t = S.today();
  assert.equal(s.learnt["resp-exam"], t);
  assert.deepEqual(s.rev["resp-exam"], [0, t + 1]);
  const its = H.items(ctx);
  assert.equal(its[0].id, "resp-exam", "the ticks hold for the rest of the day");
  assert.ok(its[0].done && its[1].done);
});

test("the next day moves to the next topic and asks for the review", () => {
  const s = H.store(), t = S.today();
  s.learnt["resp-exam"] = t - 1; s.rev["resp-exam"] = [0, t]; s.log = {};
  const its = H.items(ctx);
  assert.equal(its[0].id, "copd");
  const rv = its.find((x) => x.k === "review");
  assert.equal(rv.id, "resp-exam");
  assert.match(rv.sub, /yesterday/);
  const r = H.note("viva", "resp-exam");
  assert.equal(r.reviewed, true);
  assert.deepEqual(H.store().rev["resp-exam"], [1, t + 3]);
  assert.equal(H.items(ctx).find((x) => x.k === "review").done, true);
});

test("the MCQ tick reads today's PrepNucleus answers; the bridge flag off drops it", () => {
  const t = S.today();
  S.prepSaved({ days: { [t]: 10 }, frz: { used: [] } });
  assert.equal(H.items(ctx).find((x) => x.k === "mcq").done, true);
  flags.smd_clinix_bridge = false;
  assert.equal(H.items(ctx).find((x) => x.k === "mcq"), undefined);
  flags.smd_clinix_bridge = true;
});

test("habit flag off: no Today card, and finishing things changes nothing", () => {
  flags.smd_clinix_habit = false;
  assert.equal(H.todayHtml(ctx), "");
  assert.equal(H.note("lesson", "copd"), null);
  flags.smd_clinix_habit = true;
});

test("PrepNucleus's streak (specialty-core) counts a CliniX day through store.xdays", () => {
  const store = { days: { 98: 4 }, frz: { used: [] } };
  assert.equal(core.streak(store, 100), 0);
  store.xdays = { 99: 1, 100: 2 };
  assert.equal(core.streak(store, 100), 3);
});

test("the new flags exist and default on; no dashes in the new app text", async () => {
  const src = readFileSync(new URL("../clinix-flags.js", import.meta.url), "utf8");
  assert.match(src, /smd_clinix_habit/);
  assert.match(src, /smd_clinix_bridge/);
  for (const f of ["clinix-habit.js", "clinix-bridge.js", "clinix-habit.css"]) {
    assert.ok(!/[—–]/.test(readFileSync(new URL("../" + f, import.meta.url), "utf8")), f + " has an em or en dash");
  }
});

test("the Today card and the topic's Keep going section render (string level: this box has no browser)", () => {
  H._reset(); H.wipe(); S.wipe();
  const rctx = { ...ctx, row: (a, i, t, s) => `<button data-act="${a}">${t}|${s}</button>` };
  let h = H.todayHtml(rctx);
  assert.match(h, /aria-label="Today in CliniX"/);
  assert.match(h, /Start a streak today/);
  assert.doesNotMatch(h, /class="cx-sec cxh-today"/, "the Today card must not take .cx-sec padding (PrepNucleus look drops its bottom padding)");
  assert.match(h, /0 of 3 done/);
  assert.match(h, /data-act="cx-h-learn" data-id="resp-exam"/);
  assert.match(h, /data-act="cx-h-mcq"/);
  assert.match(h, /Make your study plan/);
  assert.equal((h.match(/class="cxh-wd/g) || []).length, 7, "seven day dots");
  H.note("lesson", "resp-exam");
  h = H.todayHtml(rctx);
  assert.match(h, /<b>1<\/b> day streak/);
  assert.match(h, /1 of 3 done/);
  // A saved plan with an exam date shows honest pace arithmetic, never a countdown scare.
  const s = H.store(), t = S.today();
  s.plan = { goal: "mbbs", exam: t + 3, mins: 15, sys: ["respiratory"], q: ["resp-exam", "copd", "pneumonia"], at: t };
  h = H.todayHtml(rctx);
  assert.match(h, /Your plan: 0 of 3 topics learnt/);
  assert.match(h, /To finish a week before the exam, about \d+ minutes a day/);
  s.plan.exam = null;
  assert.match(H.todayHtml(rctx), /15 minutes a day: about .+ to finish/);
  const d = H.diseaseHtml("copd", rctx);
  assert.match(d, /Keep going/);
  assert.match(d, /data-act="cx-h-mcq">Practise MCQs in PrepNucleus\|Questions on COPD/);
  assert.match(d, /Mark as learnt/);
  for (const x of [h, d]) assert.ok(!/[—–]/.test(x));
});
