/* test/research-timeline.test.mjs - ResearchMD thesis timeline planner.
 * The plan must be deterministic, grounded in the topic and intake, and use
 * only glossary terms that really exist. No AI and no invented numbers. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const timeline = require("../research-timeline.js");
const glossary = require("../research-glossary.js");
const root = new URL("../", import.meta.url);

function topic(overrides = {}) {
  return Object.assign({
    title: "Early oxygen in severe pneumonia",
    studyType: "Cohort study",
    monthsNeeded: 12,
    sampleSize: { needed: 246, capacity: 720, feasible: true },
  }, overrides);
}

test("a 24 month cohort gets ordered checkpoints and a month for every month", function () {
  const rec = timeline.build({
    projectId: "prj_1",
    months: 24,
    studyType: "Cohort study",
    topic: topic(),
    intake: { monthlyCases: 60, monthsLeft: 24 },
    startDate: "2026-11-29",
  });
  assert.equal(rec.months, 24);
  assert.equal(rec.plan.length, 24);
  assert.deepEqual(rec.checkpoints.map((c) => c.id),
    ["synopsis", "iec", "data", "analysis", "writing", "submission"]);
  assert.equal(rec.plan[0].label, "Nov 2026");
  assert.equal(rec.plan[23].label, "Oct 2028");
  assert.equal(rec.submissionDate, "2028-10-01");
  assert.ok(rec.checkpoints[0].month >= 1);
  for (let i = 1; i < rec.checkpoints.length; i++) {
    assert.ok(rec.checkpoints[i].month >= rec.checkpoints[i - 1].month);
  }
  assert.equal(rec.checkpoints[rec.checkpoints.length - 1].month, 24);
});

test("data collection months add up to the sample size the topic needs", function () {
  const rec = timeline.build({
    projectId: "prj_2",
    months: 24,
    studyType: "Cohort study",
    topic: topic(),
    intake: { monthlyCases: 60, monthsLeft: 24 },
    startDate: "2026-11-29",
  });
  const dataMonths = rec.plan.filter((m) => m.phases.some((p) => p.id === "data"));
  assert.ok(dataMonths.length > 0);
  let total = 0;
  for (const m of dataMonths) {
    const phase = m.phases.find((p) => p.id === "data");
    const match = /about (\d+) patient/.exec(phase.action);
    assert.ok(match, "every data month states a patient count: " + phase.action);
    total += Number(match[1]);
  }
  assert.equal(total, 246);
});

test("a trial adds CTRI and an observational study does not", function () {
  const base = { projectId: "prj_3", months: 18, topic: topic({ studyType: "Randomized Controlled Trial" }), intake: { monthlyCases: 40 }, startDate: "2026-11-29" };
  const trial = timeline.build(Object.assign({}, base, { studyType: "Randomized Controlled Trial" }));
  assert.ok(trial.checkpoints.some((c) => c.id === "ctri"));
  assert.equal(trial.trial, true);
  const obs = timeline.build(Object.assign({}, base, { studyType: "Observational Study" }));
  assert.ok(!obs.checkpoints.some((c) => c.id === "ctri"));
  assert.equal(obs.trial, false);
});

test("a 2 month ICMR-STS style project keeps every checkpoint inside 2 months", function () {
  const rec = timeline.build({
    projectId: "prj_4",
    months: 2,
    studyType: "Observational Study",
    topic: topic({ monthsNeeded: 2, sampleSize: { needed: 40, capacity: 40, feasible: true } }),
    intake: { monthlyCases: 20, monthsLeft: 2 },
    startDate: "2026-11-29",
  });
  assert.equal(rec.plan.length, 2);
  for (const cp of rec.checkpoints) {
    assert.ok(cp.startMonth >= 1 && cp.startMonth <= 2, cp.id + " starts in month " + cp.startMonth);
    assert.ok(cp.month >= 1 && cp.month <= 2, cp.id + " ends in month " + cp.month);
  }
  assert.equal(rec.checkpoints[rec.checkpoints.length - 1].month, 2);
});

test("progress counts done checkpoints and names the next one", function () {
  const rec = timeline.build({
    projectId: "prj_5",
    months: 12,
    studyType: "Cohort study",
    topic: topic(),
    intake: { monthlyCases: 60 },
    startDate: "2026-11-29",
  });
  rec.done.synopsis = true;
  rec.done.iec = true;
  const pr = timeline.progress(rec);
  assert.equal(pr.done, 2);
  assert.equal(pr.total, 6);
  assert.equal(pr.pct, 33);
  assert.equal(pr.next.id, "data");
  assert.ok(pr.currentMonth >= 1 && pr.currentMonth <= 12);
});

test("an infeasible sample size is carried through to the plan warning", function () {
  const rec = timeline.build({
    projectId: "prj_6",
    months: 2,
    studyType: "Observational Study",
    topic: topic({ sampleSize: { needed: 380, capacity: 40, feasible: false } }),
    intake: { monthlyCases: 20, monthsLeft: 2 },
    startDate: "2026-11-29",
  });
  assert.equal(rec.feasible, false);
  assert.equal(rec.needed, 380);
  assert.equal(rec.capacity, 20);
  const dataMonth = rec.plan.find((m) => m.phases.some((p) => p.id === "data"));
  const data = dataMonth.phases.find((p) => p.id === "data");
  assert.match(data.action, /more than the 20 a month you reported/);
});

test("every glossary term used in the timeline exists in research-glossary.js", function () {
  const known = new Set(glossary.map((t) => String(t.term).toLowerCase()));
  const recs = [
    timeline.build({ projectId: "a", months: 24, studyType: "Cohort study", topic: topic(), intake: {}, startDate: "2026-11-29" }),
    timeline.build({ projectId: "b", months: 6, studyType: "Randomized Controlled Trial", topic: topic(), intake: {}, startDate: "2026-11-29" }),
  ];
  for (const rec of recs) {
    for (const cp of rec.checkpoints) {
      for (const term of cp.terms) {
        assert.ok(known.has(String(term).toLowerCase()), "missing glossary term: " + term);
      }
    }
  }
});

test("timeline source stays ES5 with no em or en dashes", function () {
  const files = ["research-timeline.js", "research-screen-timeline.js"];
  for (const rel of files) {
    const raw = fs.readFileSync(new URL(rel, root), "utf8");
    assert.ok(raw.indexOf("\u2014") === -1, "no em-dash in " + rel);
    assert.ok(raw.indexOf("\u2013") === -1, "no en-dash in " + rel);
    const src = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
    assert.ok(src.indexOf("=>") === -1, "no arrow functions in " + rel);
    assert.ok(!/\b(let|const)\s/.test(src), "no let/const declarations in " + rel);
    assert.ok(src.indexOf("`") === -1, "no template strings in " + rel);
  }
});
