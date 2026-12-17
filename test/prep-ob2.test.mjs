// prep-ob2.js: PrepNucleus first open v2, the owner's mobile prototype. Routing (stream -> specialty -> group -> SS
// target), the first question's subject (specialty and grade, not oncology for all), the plan it saves, and the copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const O = require("../prep-ob2.js");
const SS = require("../prep-ss-groups.js").groups;
const SRC = fs.readFileSync(new URL("../prep-ob2.js", import.meta.url), "utf8");
const PLAN = require("../prep-plan.js");
const REAL = new Set(["neet-pg", "ini-cet", "neet-ss", "ini-ss", "usmle-step1", "usmle-step2-ck"]);

test("the prototype's streams, specialties, groups, pains, minutes and times", () => {
  assert.deepEqual(O.STREAMS.map((s) => s.v), ["MBBS Student", "Intern", "PG Resident", "Post-PG / Practising"]);
  assert.equal(O.SPECS.length, 13);
  assert.ok(O.specsFor({ stream: "mbbs" }).some((s) => s.id === "explore"), "Still exploring before PG");
  assert.ok(!O.specsFor({ stream: "pg" }).some((s) => s.id === "explore"));
  assert.deepEqual(O.PG_GROUPS.map((g) => g.v), ["NEET SS", "INI-SS", "Both: NEET SS + INI-SS", "DrNB / FNB", "Just staying updated"]);
  assert.deepEqual(O.UG_GROUPS.map((g) => g.v), ["NEET PG", "INI-CET", "Both: NEET PG + INI-CET", "International"]);
  assert.deepEqual(O.MINS, [5, 10, 20]);
  assert.equal(O.TIMES.length, 4);
  assert.equal(O.N, 10);
  assert.deepEqual(O.WHY.map((w) => w[1]).slice(0, 5), ["Nucleus360", "IQoach", "Focus timer that locks apps", "Boss battles", "We remind you"]);
});

test("the SS target is asked (and required) only for a PG on an SS group", () => {
  const c = { stream: "pg", spec: "medicine", group: "neet-ss" };
  assert.equal(O.showTarget(c), true);
  assert.equal(O.canNext(2, c), false);
  c.target = "Cardiology"; assert.equal(O.canNext(2, c), true);
  assert.equal(O.showTarget({ stream: "pg", spec: "medicine", group: "drnb" }), false);
  assert.equal(O.showTarget({ stream: "intern", spec: "medicine", group: "neet-pg" }), false);
  assert.deepEqual(O.ssTargets("obg"), ["Gynaecologic Oncology", "Reproductive Medicine", "Fetal Medicine"]);
});

test("every group and target resolves to a real plan exam and bank subject", () => {
  for (const st of ["mbbs", "intern", "pg", "post"]) for (const g of O.groupsFor({ stream: st })) assert.ok(REAL.has(O.examId({ stream: st, group: g.id })), st + " " + g.id);
  assert.equal(O.examId({ stream: "intern", group: "intl" }), "usmle-step2-ck");
  assert.equal(O.examId({ stream: "mbbs", group: "intl" }), "usmle-step1");
  assert.equal(O.examId({ stream: "pg" }), "neet-ss", "skipped group: PG studies NEET-SS");
  assert.equal(O.examId({}), "neet-pg", "skipped everything: NEET-PG");
  const ids = new Set(SS.flatMap((g) => g.subjects));
  for (const [name, id] of Object.entries(O.TARGET_ID)) if (id) assert.ok(ids.has(id), name + " -> " + id);
  const gids = new Set(SS.map((g) => g.id));
  O.SPECS.forEach((s) => { if (s.group) assert.ok(gids.has(s.group), s.id + " -> " + s.group); });
});

test("the first question follows the specialty and grade, never oncology for everyone", () => {
  const q = (c) => O.questionSubjects(c, SS);
  assert.equal(q({ stream: "mbbs", spec: "paediatrics", group: "neet-pg" })[0], "paediatrics");
  assert.equal(q({ stream: "intern", spec: "obg", group: "ini-cet" })[0], "obstetrics-gynaecology");
  assert.equal(q({ stream: "mbbs", spec: "explore", group: "neet-pg" })[0], "medicine");
  assert.equal(q({ stream: "pg", spec: "medicine", group: "neet-ss", target: "Cardiology" })[0], "ss-cardiology");
  assert.equal(q({ stream: "pg", spec: "medicine", group: "drnb" })[0], "ss-general-medicine");
  assert.equal(q({ stream: "pg", spec: "surgery", group: "ini-ss", target: "Urology" })[0], "ss-urology");
  assert.equal(q({ stream: "pg", spec: "obg", group: "neet-ss", target: "Fetal Medicine" })[0], "ss-gynaecological-oncology", "no Fetal Medicine subject: the O&G group");
  const firsts = new Set();
  for (const st of ["mbbs", "pg"]) for (const sp of O.specsFor({ stream: st })) for (const g of O.groupsFor({ stream: st })) {
    const f = q({ stream: st, spec: sp.id, group: g.id })[0]; assert.ok(f); firsts.add(f);
  }
  assert.ok(!firsts.has("ss-medical-oncology"), "no route opens on medical oncology unless it is the target");
  assert.ok(firsts.size >= 12, "spread: " + firsts.size);
});

test("the plan line is oncology only for an oncology target", () => {
  assert.match(O.planContent({ stream: "pg", spec: "medicine", target: "Medical Oncology" }), /NSCLC/);
  assert.doesNotMatch(O.planContent({ stream: "pg", spec: "medicine", target: "Cardiology" }), /NSCLC|Thymoma/);
  assert.match(O.planContent({ stream: "pg", spec: "medicine", target: "Cardiology" }), /Cardiology/);
  assert.match(O.planContent({ stream: "mbbs", spec: "paediatrics" }), /Paediatrics-weighted/);
  assert.match(O.planContent({ stream: "pg", spec: "surgery", target: "Urology" }), /^Surgical oncology/);
  assert.equal(O.planTitle({ stream: "pg", group: "both-ss" }), "Both");
  assert.equal(O.planTitle({ stream: "mbbs", group: "intl" }), "International");
  assert.equal(O.routeLabel({ stream: "pg", spec: "medicine", group: "neet-ss", target: "Cardiology" }), "PG Resident · General Medicine · NEET SS · Cardiology");
});

test("planOf saves exam, group or subject, minutes and reminder that prep-plan keeps", () => {
  const p = O.planOf({ stream: "pg", spec: "medicine", group: "neet-ss", target: "Cardiology", mins: 5, time: O.TIMES[2][1] }, SS);
  assert.equal(p.exam, "neet-ss"); assert.equal(p.group, SS.find((g) => g.subjects.includes("ss-cardiology")).id);
  assert.equal(p.min, 5); assert.equal(p.rem, "21:00");
  assert.equal(O.planOf({ stream: "pg", spec: "surgery", group: "ini-ss", target: "Urology", mins: 10 }, SS).subject, "ss-urology");
  assert.equal(O.planOf({ stream: "mbbs", mins: 20 }, SS).rem, null);
  assert.ok(/OB_MINUTES = \[5, 10, 20\]/.test(fs.readFileSync(new URL("../prep-plan.js", import.meta.url), "utf8")), "prep-plan keeps 5/10/20");
  assert.ok(PLAN.EXAM_CHOICES.some((e) => e.id === "ini-ss"));
});

test("a winnable first question: four options, no figure, no PYQ, stable for a seed", () => {
  const items = [
    { id: "b", q: "Shown in the image below?", o: ["1", "2", "3", "4"], a: 0, d: 1 },
    { id: "c", q: "Drug of choice?", o: ["1", "2", "3", "4"], a: 1, d: 1 },
    { id: "d", q: "Hard one", o: ["1", "2", "3", "4"], a: 2, d: 3 },
    { id: "e", q: "Old paper", o: ["1", "2", "3", "4"], a: 2, d: 1, _py: 2019 },
    { id: "f", q: "Three", o: ["1", "2", "3"], a: 0 }
  ];
  assert.equal(O.pickQuestion(items, 7).id, "c");
  assert.equal(O.pickQuestion([items[3]], 1), null);
});

test("needs: first open only", () => {
  assert.equal(O.needs(null), true);
  assert.equal(O.needs({}), true);
  assert.equal(O.needs({ pl: { ob2: 1 } }), false);
  assert.equal(O.needs({ mod: { "medicine/x": { t: 3 } } }), false);
});

test("copy: the prototype's lines, no em-dash in app text", () => {
  for (const s of ["Your seat,<br><em>in 10 min a day.</em>", "First: who are you?", "Most popular", "18% already done", "StewardMD AI", "Day 1 streak started",
    "Start Day 1: I'm in", "Restart: try another stream", "Skip", "Not another<br><em>MCQ bank.</em>", "See my plan", "What trips you up", "Lock my ", "Try my first question", "See my Day 1", "NEET PG · NEET SS · USMLE · PLAB · MRCP"]) assert.ok(SRC.includes(s), s);
  // owner 2026-12-17: no made-up review: the first page has no named reviewer, stars or reviewer avatars
  assert.ok(!/Ananya|★|class="avatars"/.test(SRC), "no fake review");
  const code = SRC.split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");
  assert.ok(!/—/.test(code), "no em-dash");
});

test("every why row has a line icon that the app's icon set has (no empty tile on iPad)", () => {
  const HOME = fs.readFileSync(new URL("../home.js", import.meta.url), "utf8");
  const block = HOME.slice(HOME.indexOf("var ICON = {"), HOME.indexOf("window.ICONS ="));
  for (const w of O.WHY) {
    assert.ok(typeof w[3] === "string" && w[3], w[1] + " has an icon name");
    assert.ok(new RegExp("[{,\\s]\"?" + w[3] + "\"?\\s*:").test(block), w[1] + " -> " + w[3] + " is in home.js ICON");
  }
});
