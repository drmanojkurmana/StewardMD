/* ResearchMD plans (owner 2026-12-28): paper credits, identity lock, fingerprint, free preview, fixed AI
 * allowance, and the money path (a research plan must never grant Pro or a tier). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { selectAmount, fulfilPurchase, planKeyFromProductId, plans } from "../functions/api/billing/[[path]].js";
import { purchasePatch } from "../functions/_entitlements.js";
import {
  researchPlanTable, rmdPurchasePatch, rmdSources, creditsLeft, paperKind, pickSource,
  lockOf, lockDiff, fingerprint, sameDocument, previewCut, paperGate, ensurePlanGrant, plansView,
} from "../functions/_research_plans.js";

function fakeKv() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? m.get(k) : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } };
}
const DAY = 86400000;
const NOW = Date.parse("2026-12-28T10:00:00+05:30");
const env = (kv) => ({ RMD_PLANS_ON: "1", MAIK_KV: kv });
const entDeps = (rec) => ({ getEntitlement: async () => rec });

test("prices: Starter 399, Researcher 499, Publisher 879, Thesis pass 2,999 once for 12 months", () => {
  const t = researchPlanTable();
  assert.deepEqual([t.starter.amount, t.researcher.amount, t.publisher.amount, t.thesis.amount], [39900, 49900, 87900, 299900]);
  assert.equal(t.thesis.months, 12);
  assert.deepEqual(plans({}).research.publisher, t.publisher, "billing serves the same table");
  const sel = selectAmount({}, { rmdPlan: "researcher" });
  assert.equal(sel.key, "rmd:researcher"); assert.equal(sel.amount, 49900); assert.equal(sel.months, 1);
});

test("store ids map to research keys, never to a tier", () => {
  assert.equal(planKeyFromProductId("in.stewardmd.rmd.publisher"), "rmd:publisher");
  assert.equal(planKeyFromProductId("in.stewardmd.rmd.thesis"), "rmd:thesis");
  assert.equal(planKeyFromProductId("in.stewardmd.pro.monthly"), "pro:monthly");
});

test("money path: a research purchase records the plan and grants NO Pro", async () => {
  let proGranted = false, recorded = null;
  const deps = { grantPro: async () => { proGranted = true; return {}; },
    recordTierPurchase: async (_e, _u, key, opts) => { recorded = { key, opts }; return purchasePatch({}, key, opts, NOW); } };
  const sel = selectAmount({}, { rmdPlan: "starter" });
  const f = await fulfilPurchase({}, "u1", sel.key, sel.months, "razorpay", deps);
  assert.equal(f.ok, true); assert.equal(f.research, "starter");
  assert.equal(proGranted, false, "no month of Resident Pro");
  assert.equal(recorded.key, "rmd:starter");
  assert.equal(f.rmdPlan, "starter"); assert.ok(f.rmdPlanExp > NOW);
  assert.equal(f.tier, undefined, "no tier");
});

test("purchase patch: monthly extends the same plan; thesis pass lasts 12 months", () => {
  const p1 = rmdPurchasePatch({}, "rmd:researcher", {}, NOW);
  assert.equal(p1.rmdPlanExp, NOW + 30 * DAY); assert.equal(p1.rmdPlanStart, NOW);
  const p2 = rmdPurchasePatch(p1, "rmd:researcher", {}, NOW + 10 * DAY);
  assert.equal(p2.rmdPlanExp, NOW + 60 * DAY); assert.equal(p2.rmdPlanStart, NOW, "renewal keeps the period clock");
  const th = rmdPurchasePatch({}, "rmd:thesis", {}, NOW);
  assert.equal(th.rmdThesisExp, NOW + 360 * DAY);
  assert.equal(rmdPurchasePatch({}, "pro:monthly", {}, NOW), null);
});

test("who holds ResearchMD: Resident Pro and Clinician Pro included, Clinician not", () => {
  const live = NOW + 10 * DAY;
  assert.equal(rmdSources({ tier: "pro", tierExp: live }, NOW)[0].thesis, 1);
  assert.equal(rmdSources({ tier: "physicianpro", tierExp: live }, NOW)[0].credits, 6);
  assert.deepEqual(rmdSources({ tier: "physician", tierExp: live }, NOW), []);
  assert.deepEqual(rmdSources({ tier: "pro", tierExp: NOW - 1 }, NOW), [], "expired tier");
  assert.equal(rmdSources({}, NOW, true)[0].plan, "pro", "legacy Pro with no tier counts as Resident Pro");
});

test("paper kinds: short = 1 credit, study = 2, thesis unit", () => {
  assert.equal(paperKind("Case Report", "manuscript_draft"), "short");
  assert.equal(paperKind("Case series", "manuscript_draft"), "short");
  assert.equal(paperKind("Randomized Controlled Trial", "manuscript_draft"), "study");
  assert.equal(paperKind("sr", "manuscript_draft"), "study");
  assert.equal(paperKind("thesis", "manuscript_draft"), "thesis");
  assert.equal(paperKind("Cohort study", "thesis_to_paper"), "thesis");
});

test("Starter covers short papers only; credits carry one month, capped at 2x", () => {
  const rec = rmdPurchasePatch(rmdPurchasePatch({}, "rmd:starter", {}, NOW), "rmd:starter", {}, NOW); // renewed: 2 months
  const [src] = rmdSources(rec, NOW);
  assert.equal(pickSource([src], {}, "study"), null, "no RCT on Starter");
  assert.equal(pickSource([src], {}, "short"), src);
  const [m2] = rmdSources(rec, NOW + 31 * DAY);
  const st = { used: {}, seen: { [src.period]: 1 } };
  assert.equal(creditsLeft(m2, st), 4, "2 + 2 carried");
  st.used[src.period] = 1;
  assert.equal(creditsLeft(m2, st), 3);
  assert.equal(creditsLeft(m2, { used: {}, seen: {} }), 2, "no carry from a month not held");
});

test("identity lock: edits are free, design/question/data changes are a new paper", () => {
  const a = lockOf("Cohort study", "Vitamin D levels and sepsis mortality in ICU adults", []);
  assert.equal(lockDiff(a, lockOf("Cohort study", "Vitamin D levels and sepsis mortality in adult ICU", [])), null);
  assert.equal(lockDiff(lockOf("Case Report", "", []), lockOf("Case Report", "", [])), null, "blank question both times");
  assert.equal(lockDiff(lockOf("Case Report", "", []), lockOf("Case Report", "Rare presentation of Kikuchi disease", [])), null, "question written after the first draft");
  assert.equal(lockDiff(a, lockOf("Randomized Controlled Trial", "Vitamin D levels and sepsis mortality in ICU adults", [])), "design");
  assert.equal(lockDiff(a, lockOf("Cohort study", "Metformin and diabetic foot ulcer healing time", [])), "question");
  const b = lockOf("Cohort study", "Vitamin D levels and sepsis mortality in ICU adults", ["ds1"]);
  assert.equal(lockDiff(a, b), null, "adding the first dataset is the same paper");
  assert.equal(lockDiff(b, lockOf("Cohort study", "Vitamin D levels and sepsis mortality in ICU adults", ["ds2"])), "data");
});

test("fingerprint: a revision matches, a different paper does not", () => {
  const v1 = "Serum vitamin D and 28-day mortality in septic shock: a prospective cohort. 212 patients, mean age 54.3, deficiency in 61.8%, HR 1.84 (95% CI 1.21-2.79), p=0.004, APACHE 18.2, SOFA 7.4";
  const v2 = v1.replace("prospective cohort", "prospective cohort study from India") + " Revised after review.";
  const other = "Topical phenytoin for diabetic foot ulcers: a randomised trial. 80 patients, healing 72.5% vs 45.0%, p=0.01, ulcer area 4.6 cm, 12 weeks";
  assert.equal(sameDocument(fingerprint(v1), fingerprint(v2)), true);
  assert.equal(sameDocument(fingerprint(v1), fingerprint(other)), false);
});

test("preview: only the first words leave the server, plus counts", () => {
  const draft = { title: "Vitamin D in septic shock", sections: { introduction: "word ".repeat(300).trim(), methods: "secret methods text ".repeat(50), discussion: "hidden [1] [2,3]" } };
  const { draft: cut, stats } = previewCut(draft, 20);
  const shown = JSON.stringify(cut);
  assert.ok(!/secret methods/.test(shown), "methods never sent");
  assert.ok(!/hidden/.test(shown));
  assert.ok(stats.words > 400); assert.equal(stats.shownWords, 20); assert.ok(stats.references >= 2);
});

const proj = (type, q) => ({ id: "p1", owner_uid: "u1", study_type: type, research_question: q });

test("gate: no plan -> one free preview, then the paywall", async () => {
  const kv = fakeKv(); const e = env(kv);
  const g1 = await paperGate(e, "u1", { projectId: "p1", project: proj("Case Report", "rare"), task: "case_report_draft", datasetIds: [], deps: entDeps({}) });
  assert.equal(g1.preview, true); await g1.commit();
  const g2 = await paperGate(e, "u1", { projectId: "p2", project: proj("Case Report", "other"), task: "case_report_draft", datasetIds: [], deps: entDeps({}) });
  assert.equal(g2.block.code, "paper_credit_needed"); assert.equal(g2.block.reason, "no_plan");
  const g3 = await paperGate(e, "u9", { projectId: "p3", project: proj("thesis", "x"), task: "thesis_to_paper", docText: "x", deps: entDeps({}) });
  assert.ok(g3.block, "no free thesis preview");
});

test("gate: credit spent once at the first draft; re-drafting the same paper is free; a changed question costs again", async () => {
  const kv = fakeKv(); const e = env(kv);
  const rec = rmdPurchasePatch({}, "rmd:researcher", {}, NOW);
  const deps = entDeps(rec);
  const q = "Vitamin D levels and sepsis mortality in ICU adults";
  const a = await paperGate(e, "u1", { projectId: "p1", project: proj("Cohort study", q), task: "manuscript_draft", datasetIds: [], deps, now: NOW });
  assert.equal(a.newPaper, true); await a.commit();
  const b = await paperGate(e, "u1", { projectId: "p1", project: proj("Cohort study", q), task: "manuscript_expand", datasetIds: ["ds1"], deps, now: NOW + DAY });
  assert.equal(b.run, true); assert.ok(!b.newPaper, "same paper, no credit"); await b.commit();
  const c = await paperGate(e, "u1", { projectId: "p1", project: proj("Cohort study", "Metformin and foot ulcer healing"), task: "manuscript_draft", datasetIds: ["ds1"], deps, now: NOW + DAY });
  assert.equal(c.block.reason, "changed_question", "Researcher's 2 credits were one study");
  const view = await plansView(e, "u1", null, { deps });
  assert.equal(view.holding[0].creditsLeft, 0);
  assert.equal(view.papers.length, 1);
});

test("gate: the same thesis uploaded into a new project is the same paper", async () => {
  const kv = fakeKv(); const e = env(kv);
  const rec = rmdPurchasePatch({}, "rmd:thesis", {}, NOW);
  const doc = "Serum vitamin D and 28-day mortality in septic shock: a prospective cohort. 212 patients, mean age 54.3, deficiency in 61.8%, HR 1.84 (95% CI 1.21-2.79), p=0.004, APACHE 18.2, SOFA 7.4";
  const a = await paperGate(e, "u1", { projectId: "p1", project: proj("Thesis to Journal Article", ""), task: "thesis_to_paper", docText: doc, deps: entDeps(rec), now: NOW });
  assert.equal(a.newPaper, true); await a.commit();
  const b = await paperGate(e, "u1", { projectId: "p2", project: proj("Thesis to Journal Article", ""), task: "thesis_to_paper", docText: doc + " revised", deps: entDeps(rec), now: NOW });
  assert.equal(b.run, true); assert.ok(!b.newPaper);
  // The thesis screen drafts section by section, each call carrying only that section's pages: still one paper.
  const c = await paperGate(e, "u1", { projectId: "p1", project: proj("Thesis to Journal Article", ""), task: "thesis_to_paper", docText: "Discussion. Our mortality of 34.9% matches earlier Indian cohorts of 410 and 1,102 adults", deps: entDeps(rec), now: NOW });
  assert.equal(c.run, true); assert.ok(!c.newPaper, "a later section is not a new thesis");
});

test("fixed AI: each plan period adds its allowance to the wallet exactly once", async () => {
  const kv = fakeKv(); const e = env(kv);
  const adds = [];
  const rec = rmdPurchasePatch(rmdPurchasePatch({}, "rmd:publisher", {}, NOW), "rmd:publisher", {}, NOW);
  const deps = { getEntitlement: async () => rec, addTokens: async (_kv, key, mt) => { adds.push([key, mt]); } };
  await ensurePlanGrant(e, "u1", "em:doc@x.in", { deps, now: NOW });
  await ensurePlanGrant(e, "u1", "em:doc@x.in", { deps, now: NOW, force: true });
  assert.deepEqual(adds, [["em:doc@x.in", 600000]]);
  await ensurePlanGrant(e, "u1", "em:doc@x.in", { deps, now: NOW + 31 * DAY, force: true });
  assert.equal(adds.length, 2, "next month adds again");
  const off = await ensurePlanGrant({ MAIK_KV: kv }, "u1", "em:doc@x.in", { deps, now: NOW, force: true });
  assert.equal(off.granted, 0, "flag off: nothing");
});
