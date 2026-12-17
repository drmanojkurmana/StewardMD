// CliniX <-> PrepNucleus bridge (clinix-bridge.js): the topic map, the shared streak, the reminders, the hand-off.
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
const calls = [];
globalThis.CLINIX = {
  isOn: () => true,
  away: (on) => calls.push(["away", on]),
  close: () => calls.push(["close"]),
  openTopic: (id, o) => { calls.push(["openTopic", id, o]); return true; }
};
await import("../clinix-bridge.js");
const S = globalThis.SMD_STUDY, B = globalThis.SMD_CX_BRIDGE;

const manifest = JSON.parse(readFileSync(new URL("../clinix/manifest.json", import.meta.url)));
const tax = JSON.parse(readFileSync(new URL("../prep/taxonomy.json", import.meta.url)));
const mods = new Set();
for (const br of tax.branches) for (const s of br.subjects) for (const sec of s.sections) for (const m of sec.modules) mods.add(s.id + "|" + m.id);
const topics = new Map();
for (const s of manifest.systems) for (const d of [...(s.module ? [s.module] : []), ...(s.diseases || [])]) topics.set(d.id, { title: d.title, system: s.id, minutes: d.estMinutes });

test("every CliniX topic is mapped, and every mapping names a real PrepNucleus module", () => {
  assert.equal(Object.keys(B.TOPICS).length, topics.size);
  for (const [id, t] of topics) {
    const e = B.TOPICS[id];
    assert.ok(e, "unmapped CliniX topic " + id);
    assert.equal(e[0], t.title, "title drifted from the manifest: " + id);
    assert.equal(e[1], t.system, id);
    assert.ok(e[3].length >= 1, id + " has no module");
    for (const k of e[3]) assert.ok(mods.has(k), id + " -> " + k + " is not in prep/taxonomy.json");
  }
});

test("a PrepNucleus module leads back to the CliniX topic that lists it first", () => {
  assert.equal(B.forModule("medicine", "med-cirrhosis"), "chronic-liver-disease");
  assert.equal(B.forModule("medicine", "med-copd"), "copd");
  assert.equal(B.forModule("surgery", "sur-venous"), "varicose-veins");
  assert.equal(B.forModule("medicine", "med-cad-stable"), "ischaemic-heart-disease");
  assert.equal(B.forModule("medicine", "no-such-module"), null);
});

test("the shared streak: a day in either module counts, a freeze day links without counting", () => {
  const f = S._streakOf;
  assert.equal(f([{ 10: 1 }, { 9: 5, 8: 3 }], [], 10), 3);
  assert.equal(f([{}, { 9: 5, 8: 3 }], [], 10), 2, "today not studied yet: yesterday's streak still stands");
  assert.equal(f([{ 10: 1 }, { 8: 3 }], [9], 10), 2, "freeze day 9 links 10 and 8");
  assert.equal(f([{ 10: 1 }, { 8: 3 }], [], 10), 1);
  assert.equal(f([{}, {}], [], 10), 0);
});

test("CliniX days and mirrored PrepNucleus days share one streak and one week", () => {
  const t = S.today();
  S.prepSaved({ days: { [t - 1]: 12, [t - 2]: 4, [t - 900]: 1 }, frz: { used: [] } });
  assert.equal(S.count("prep", t - 1), 12);
  assert.equal(S.count("prep", t - 900), 0, "days older than the window are dropped");
  assert.equal(S.streak(), 2);
  S.mark("clinix");
  assert.equal(S.count("clinix"), 1);
  assert.equal(S.streak(), 3);
  assert.equal(S.studied(), true);
  const w = S.week();
  assert.equal(w.length, 7);
  assert.deepEqual(w.slice(-3).map((d) => d.on), [true, true, true]);
  // PrepNucleus counts CliniX days through store.xdays (specialty-core.js streak()).
  assert.equal(B.xdays()[t], 1);
});

test("reminders: off sends nothing; on schedules the week with that day's topic and the clinix route", () => {
  const plan = B.reminders._plan, now = new Date(2026, 11, 16, 8, 0, 0).getTime(), t0 = S.dayNum(now, new Date(now).getTimezoneOffset());
  assert.deepEqual(plan({ rem: { on: 0, t: "19:00" } }, 0, false, now), []);
  const list = plan({ rem: { on: 1, t: "19:00", eve: 0 }, txt: [[t0, "Pleural effusion", 0], [t0 + 1, "Pneumonia", 0]] }, 0, false, now);
  assert.equal(list.length, 7);
  assert.equal(list[0].schedule.at.getHours(), 19);
  assert.match(list[0].body, /Pleural effusion/);
  assert.match(list[1].body, /Pneumonia/);
  for (const n of list) { assert.equal(n.extra.route, "clinix"); assert.ok(!/[—–]/.test(n.body + n.title), "no dashes in app text"); }
  const late = plan({ rem: { on: 1, t: "07:00" }, txt: [] }, 0, false, now);
  assert.equal(late.length, 6, "today's 7 am has passed");
  const done = plan({ rem: { on: 1, t: "19:00" }, txt: [[t0, "Pneumonia", 1]] }, 0, false, now);
  assert.equal(done.length, 6, "no reminder for a day whose plan is already done");
});

test("the evening streak reminder only on a day not yet studied, with a streak to keep", () => {
  const plan = B.reminders._plan, now = new Date(2026, 11, 16, 12, 0, 0).getTime(), h = { rem: { on: 1, t: "19:00", eve: 1 }, txt: [] };
  const eve = (l) => l.filter((n) => n.title === "Your study streak");
  assert.equal(eve(plan(h, 4, false, now)).length, 1);
  assert.match(eve(plan(h, 4, false, now))[0].body, /4 day streak/);
  assert.equal(eve(plan(h, 4, true, now)).length, 0, "already studied today");
  assert.equal(eve(plan(h, 0, false, now)).length, 0, "no streak to keep");
  assert.equal(eve(plan(h, 4, false, new Date(2026, 11, 16, 22, 0, 0).getTime())).length, 0, "after 9 pm");
});

test("the PrepNucleus answer row names the CliniX topic, and goes when the bridge flag is off", () => {
  const h = B.prepRowHtml({ _s: "medicine", _m: "med-copd" });
  assert.match(h, /data-act="cxb-topic"/);
  assert.match(h, /data-cx="copd"/);
  assert.match(h, /COPD in CliniX/);
  assert.equal(B.prepRowHtml({ _s: "medicine", _m: "nope" }), "");
  mem.smd_clinix_bridge = "0";
  assert.equal(B.prepRowHtml({ _s: "medicine", _m: "med-copd" }), "");
  assert.equal(B.prepHomeRow(() => "row"), "");
  delete mem.smd_clinix_bridge;
});

test("the PrepNucleus home row names today's CliniX topic when there is one", () => {
  const row = (a, i, t, s) => [a, t, s].join("|");
  assert.match(B.prepHomeRow(row), /^cxb-open\|CliniX\|/);
  mem.smd_clinix_habit_v1 = JSON.stringify({ v: 1, nx: "pleural-effusion" });
  assert.match(B.prepHomeRow(row), /CliniX today: Pleural Effusion|CliniX today: Pleural effusion/);
  delete mem.smd_clinix_habit_v1;
});

test("hand-off: CliniX steps aside for PrepNucleus, or goes back down to an open PrepNucleus", () => {
  calls.length = 0;
  const opened = [];
  globalThis.document = { getElementById: () => null, body: {} };
  const realSI = globalThis.setInterval, realCI = globalThis.clearInterval;
  globalThis.setInterval = () => 0; globalThis.clearInterval = () => {};
  globalThis.PREP = { open: (o) => opened.push(o), isOpen: () => false };
  assert.equal(B.openPrep("copd"), true);
  assert.deepEqual(opened[0], { subject: "medicine", module: "med-copd" });
  assert.deepEqual(calls[0], ["away", true]);
  calls.length = 0;
  const went = [];
  globalThis.PREP = { open: () => assert.fail("must not reopen"), isOpen: () => true, goModule: (s, m) => went.push([s, m]) };
  assert.equal(B.openPrep("pneumonia"), true);
  assert.deepEqual(went[0], ["medicine", "med-pneumonia"]);
  assert.deepEqual(calls, [["close"]]);
  assert.equal(B.openPrep("not-a-topic"), false);
  assert.equal(B.act("cxb-topic", { getAttribute: () => "copd" }), true);
  assert.deepEqual(calls.at(-1), ["openTopic", "copd", { closeOnBack: true }]);
  globalThis.setInterval = realSI; globalThis.clearInterval = realCI;
  delete globalThis.PREP; delete globalThis.document;
});
