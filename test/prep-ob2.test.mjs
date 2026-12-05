// prep-ob2.js: PrepNucleus first open v2. Routing (stream -> specialty -> exam -> target), the last question's subject,
// the winnable-question filter, and the copy rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const O = require("../prep-ob2.js");
const SS = require("../prep-ss-groups.js").groups;
const SRC = fs.readFileSync(new URL("../prep-ob2.js", import.meta.url), "utf8");
const PLAN = require("../prep-plan.js");

test("MBBS and interns get MBBS-level exams and lean-towards specialties; PGs get super-specialty exams and degrees", () => {
  const ug = { stream: "intern" }, pg = { stream: "pg" };
  assert.deepEqual(O.examsFor(ug).map((e) => e.id), ["neet-pg", "ini-cet", "fmge", "intl"]);
  assert.deepEqual(O.examsFor(pg).map((e) => e.id), ["neet-ss", "ini-ss", "intl", "upd"]);
  assert.ok(O.specsFor(ug).some((s) => s.id === "explore"), "Still exploring is offered before PG");
  assert.ok(!O.specsFor(pg).some((s) => s.id === "explore" || s.id === "ophthalmology"), "PGs pick a degree with a NEET-SS group");
  assert.ok(O.specsFor(pg).some((s) => s.id === "respiratory"));
});

test("every PG specialty maps to a real NEET-SS group", () => {
  const ids = SS.map((g) => g.id);
  O.specsFor({ stream: "pg" }).forEach((s) => assert.ok(ids.includes(s.group), s.id + " -> " + s.group));
});

test("every exam the flow can produce is a real plan exam", () => {
  const ok = new Set(["neet-pg", "ini-cet", "neet-ss", "ini-ss", "usmle-step1", "usmle-step2-ck", "fmge", "plab-1", "amc-mcq", "mccqe-1", "mrcp-part1", "mrcp-part2-written", "mrcs-part-a"]);
  for (const st of ["mbbs", "pg"]) for (const g of O.examsFor({ stream: st })) {
    if (g.id === "intl") for (const p of O.intlFor({ stream: st })) assert.ok(ok.has(O.examId({ stream: st, group: "intl", intl: p[0] })), p[0]);
    else assert.ok(ok.has(O.examId({ stream: st, group: g.id })), g.id);
  }
  assert.equal(O.examId({ group: "upd" }), "neet-ss", "staying current studies the NEET-SS group");
  assert.equal(O.examId({ group: "intl" }), null, "international waits for the exam chip");
});

test("the last question follows the specialty and grade, never oncology for everyone", () => {
  const q = (c) => O.questionSubjects(c, SS);
  assert.equal(q({ stream: "mbbs", spec: "paediatrics", group: "neet-pg" })[0], "paediatrics");
  assert.equal(q({ stream: "intern", spec: "obg", group: "ini-cet" })[0], "obstetrics-gynaecology");
  assert.equal(q({ stream: "mbbs", spec: "explore", group: "fmge" })[0], "medicine");
  assert.equal(q({ stream: "pg", spec: "medicine", group: "neet-ss", target: "ss-cardiology" })[0], "ss-cardiology");
  assert.equal(q({ stream: "pg", spec: "medicine", group: "neet-ss" })[0], "ss-general-medicine");
  assert.equal(q({ stream: "pg", spec: "surgery", group: "ini-ss", target: "ss-urology" })[0], "ss-urology");
  assert.equal(q({ stream: "pg", spec: "paediatrics", group: "neet-ss" })[0], "ss-paediatric-cardiology");
  assert.equal(q({ stream: "pg", spec: "medicine", group: "intl", intl: "mrcp-part1" })[0], "medicine");
  assert.equal(q({ stream: "pg", spec: "surgery", group: "intl", intl: "mrcs-part-a" })[0], "surgery");
  const firsts = new Set();
  for (const st of ["mbbs", "pg"]) for (const sp of O.specsFor({ stream: st })) for (const g of O.examsFor({ stream: st })) {
    const c = { stream: st, spec: sp.id, group: g.id, intl: g.id === "intl" ? O.intlFor({ stream: st })[0][0] : null };
    const f = q(c)[0]; assert.ok(f, JSON.stringify(c)); firsts.add(f);
  }
  assert.ok(!firsts.has("ss-medical-oncology"), "no route opens on medical oncology by default");
  assert.ok(firsts.size >= 15, "the first question spreads across subjects: " + firsts.size);
});

test("INI-SS needs a course; NEET-SS target is optional; targets leave out Biostatistics and the general subject", () => {
  const c = { stream: "pg", spec: "medicine", group: "ini-ss" };
  assert.equal(O.canNext(3, c, SS), false);
  c.target = "ss-cardiology"; assert.equal(O.canNext(3, c, SS), true);
  assert.equal(O.canNext(3, { stream: "pg", spec: "medicine", group: "neet-ss" }, SS), true);
  const t = O.targetsFor({ stream: "pg", spec: "medicine" }, SS);
  assert.ok(t.includes("ss-cardiology") && !t.includes("ss-biostatistics") && !t.includes("ss-general-medicine"));
  assert.equal(new Set(t).size, t.length, "no duplicates");
  assert.equal(O.canNext(4, { pain: [] }), false);
});

test("planOf hands prep-plan.js a valid plan", () => {
  assert.deepEqual(O.planOf({ stream: "pg", spec: "surgery", group: "neet-ss", min: 15, rem: "21:00" }), { exam: "neet-ss", date: null, min: 15, rem: "21:00", group: "surgical" });
  assert.deepEqual(O.planOf({ stream: "pg", spec: "medicine", group: "ini-ss", target: "ss-nephrology", min: 30, rem: null }), { exam: "ini-ss", date: null, min: 30, rem: null, subject: "ss-nephrology" });
  O.MINS.forEach((m) => assert.ok([15, 30, 60, 90, 120].includes(m), "minutes the planner knows"));
  assert.equal(typeof PLAN.planDay, "function");
});

test("pickQuestion: four options, no figure, easier first, stable per seed", () => {
  const mk = (id, extra) => Object.assign({ id, q: "Stem " + id, o: ["a", "b", "c", "d"], a: 1 }, extra);
  const items = [mk("x1", { d: 4 }), mk("x2", { img: ["p.png"] }), mk("x3", { o: ["a", "b"] }), mk("x4", { q: "As shown in the image below" }), mk("x5", { d: 2 }), mk("x6", { d: 1 })];
  const seen = new Set(); for (let s = 0; s < 20; s++) seen.add(O.pickQuestion(items, s).id);
  assert.deepEqual([...seen].sort(), ["x5", "x6"]);
  assert.equal(O.pickQuestion(items, 7).id, O.pickQuestion(items, 7).id);
  assert.equal(O.pickQuestion([mk("h", { d: 4 })], 0).id, "h", "falls back to harder ones");
  assert.equal(O.pickQuestion([], 0), null);
});

test("needs(): first open only; an earlier answer or a finished v2 flow skips it", () => {
  assert.equal(O.needs(null), true);
  assert.equal(O.needs({ pl: { ob: 1, exam: "neet-pg" }, mod: {} }), true, "the old plan alone still gets the new first open");
  assert.equal(O.needs({ pl: { ob: 1 }, mod: { m1: { t: 3, ok: 2 } } }), false, "someone who already answered is not sent back");
  assert.equal(O.needs({ pl: { ob2: 1 } }), false);
});

test("copy: no em-dash, no fake testimonials or counts, the pains map to real features", () => {
  assert.doesNotMatch(SRC, /—/);
  assert.doesNotMatch(SRC, /★|streak of \d|Dr [A-Z][a-z]+ [A-Z]|Most popular|18%/);
  O.PAINS.forEach((p) => assert.ok(p.fix && p.fix.length > 20, p.id));
  assert.match(SRC, /logo-ob-light-240\.webp/);
  assert.ok(fs.existsSync(new URL("../prep/art/logo-ob-light-240.webp", import.meta.url)));
  assert.ok(fs.existsSync(new URL("../prep/art/logo-ob-dark-240.webp", import.meta.url)));
});

test("the loader ships prep-ob2.js and its CSS; prep-plan.js forwards p-o2- actions", () => {
  const L = fs.readFileSync(new URL("../prep-loader.js", import.meta.url), "utf8");
  const P = fs.readFileSync(new URL("../prep-plan.js", import.meta.url), "utf8");
  assert.match(L, /"prep-ob2\.js"/); assert.match(L, /"prep-ob2\.css"/);
  assert.match(P, /p-o2-/); assert.match(P, /applyPlan: apply/);
});
