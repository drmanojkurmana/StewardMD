/* test/onboard-v2.test.mjs - first-run onboarding v2 (vault/plans/Onboarding-Conversion-v2.md).
 * Client pure helpers (onboard-v2.js), server helpers (functions/_onboard_v2.js), analytics dimensions,
 * and the paywall's onboarding options (pro-paywall.js), in one file.
 * npm test, or: node --test test/onboard-v2.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const OB = require("../onboard-v2.js");
const SV = await import("../functions/_onboard_v2.js");
const AN = await import("../functions/_analytics.js");
const SRC = readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");

/* ---------------- copy rules ---------------- */
test("no em-dash or en-dash anywhere in the flow's source", () => {
  assert.equal(/[—–]/.test(SRC), false);
});
test("no hype words, no trial wording for free features, no web wording", () => {
  const ui = SRC.toLowerCase();
  for (const w of ["revolutionary", "supercharge", "free trial", "web app", "web version", "hard refresh", "you'll lose", "only today", "hurry"]) assert.equal(ui.includes(w), false, w);
});
test("no rupee figure is rendered by the flow itself (every price comes from the paywall payload)", () => {
  assert.equal(/₹\s*\d|Rs\.?\s*\d/.test(SRC), false);
});
test("every job x obstacle answer is a single sentence without a number", () => {
  for (const [k, v] of Object.entries(OB.ANSWER)) {
    assert.equal(/\d/.test(v.replace("PGMER-2023", "")), false, k);
    assert.ok(v.length < 200, k);
  }
});

/* ---------------- calibration ---------------- */
test("each role gets its own job list; students are never offered dosing (role gate locks it)", () => {
  assert.equal(OB.JOBS_BY_ROLE.student.includes("dose"), false);
  assert.equal(OB.JOBS_BY_ROLE.student.includes("docs"), false);
  assert.equal(OB.JOBS_BY_ROLE.intern.includes("docs"), false);
  assert.equal(OB.JOBS_BY_ROLE.intern.includes("opd"), false);
  for (const r of OB.ROLES) assert.ok(OB.JOBS_BY_ROLE[r.id].includes("other"));
});
test("residents prepare for super-speciality exams, students for NEET-PG", () => {
  assert.match(OB.jobLabel("exam", "resident"), /NEET-SS/);
  assert.match(OB.jobLabel("exam", "student"), /NEET-PG/);
});
test("answerLine falls back from job.pain to job to the generic line", () => {
  assert.equal(OB.answerLine("abx", "check"), OB.ANSWER["abx.check"]);
  assert.equal(OB.answerLine("read", "slow"), OB.ANSWER.read);
  assert.equal(OB.answerLine("abx", "other"), OB.ANSWER.other);
});
test("feature budget: exactly three named features per job, benefit lines at most three", () => {
  for (const [job, b] of Object.entries(OB.BUDGET)) {
    assert.equal(b.length, 3, job);
    assert.ok(OB.benefitLines(job).length <= 3, job);
    assert.deepEqual(OB.proFeatures(job), b.filter((x) => x[1] === "P").map((x) => x[0]));
  }
});

/* ---------------- paywall preselection (owner 2026-12-04: arm B only) ---------------- */
test("role preselects the matching tier and its card set", () => {
  assert.deepEqual(OB.paywallFor("student"), { preselect: "student", cards: ["student", "pro"] });
  assert.deepEqual(OB.paywallFor("intern"), { preselect: "student", cards: ["student", "pro"] });
  assert.equal(OB.paywallFor("resident").preselect, "pro");
  assert.equal(OB.paywallFor("consultant").preselect, "physician");
  assert.equal(OB.paywallFor("clinic").preselect, "physician");
  for (const r of ["student", "intern", "resident", "consultant", "clinic"]) assert.ok(OB.paywallFor(r).cards.includes(OB.paywallFor(r).preselect));
});

/* ---------------- free week and verification ---------------- */
test("weekState reads the server, never assumes a week", () => {
  assert.equal(OB.weekState({ pendingReview: true, pro: true, trial: true, until: 1 }), "pending");
  assert.equal(OB.weekState({ pro: true, trial: true, until: 1765300000000, source: "phone-verified-week" }), "in");
  assert.equal(OB.weekState({ pro: false, reason: "trial-used" }), "used");
  assert.equal(OB.weekState({ pro: false, reason: "verified-week-expired" }), "out");
  assert.equal(OB.weekState({ pro: false, reason: "unverified" }), "unverified");
  assert.equal(OB.weekState({ pro: true, trial: false, source: "subscription" }), "paid");
  assert.equal(OB.weekState({}), "none");
});
test("the week end is shown in IST as a date, not a countdown", () => {
  const t = Date.UTC(2026, 11, 9, 18, 10);   // 9 Dec 18:10 UTC = 23:40 IST
  assert.equal(OB.fmtIST(t, true), "Wed 9 Dec at 11:40 pm");
  assert.equal(OB.fmtIST(t, false), "Wed 9 Dec");
  assert.equal(OB.shortDate(t), "9 Dec");
  assert.equal(OB.fmtIST(0, true), "");
  assert.equal(/hours? left|minutes? left|ends in/i.test(SRC), false);
});

/* ---------------- live sample ---------------- */
const src = (id, state, region, year) => ({ id, state, region, year });
const row = (s, set, n, pct, act, extra) => Object.assign({ src: s, spec: "urine", set, org: "ecoli", n, derived: false,
  cells: { nitrofurantoin: { s: pct, act: act || "keep", nt: n } } }, extra || {});
test("sample pools by isolates, one row per source, prefers the 'all' setting", () => {
  const A = src("A", "Telangana", "south", 2023), B = src("B", "Telangana", "south", 2024);
  const rows = [row(A, "all", 1000, 80), row(A, "icu", 300, 50), row(B, "opd", 200, 90), row(B, "ward", 240, 85)];
  const s = OB.sampleFor(rows, "Telangana");
  assert.equal(s.scope, "state"); assert.equal(s.label, "Telangana");
  assert.equal(s.n, 1240); assert.equal(s.sources, 2);
  assert.equal(s.pct, Math.round((80 * 1000 + 85 * 240) / 1240));
  assert.equal(s.from, 2023); assert.equal(s.to, 2024);
});
test("suppressed, hidden, derived and other-organism rows never count; below 30 isolates nothing shows", () => {
  const A = src("A", "Kerala", "south", 2022);
  assert.equal(OB.poolRows([row(A, "all", 500, 70, "suppress")]), null);
  assert.equal(OB.poolRows([row(A, "all", 500, 70, "hide")]), null);
  assert.equal(OB.poolRows([row(A, "all", 500, 70, "keep", { derived: true })]), null);
  assert.equal(OB.poolRows([row(A, "all", 500, 70, "keep", { org: "kpneumoniae" })]), null);
  assert.equal(OB.poolRows([row(A, "all", 29, 70)]), null);
  assert.ok(OB.poolRows([row(A, "all", 30, 70)]));
});
test("falls back state -> region -> India and names the scope it used", () => {
  const K = src("K", "Kerala", "south", 2022), D = src("D", "Delhi", "north", 2024);
  const rows = [row(K, "all", 400, 75), row(D, "all", 900, 60)];
  const g = OB.sampleFor(rows, "Tamil Nadu");
  assert.equal(g.scope, "region"); assert.match(g.label, /South India, pooled/);
  const i = OB.sampleFor([row(D, "all", 900, 60)], "Gujarat");
  assert.equal(i.scope, "india"); assert.match(i.label, /All-India/);
  assert.equal(OB.sampleFor([], "Delhi").scope, "none");
});
test("every state and UT maps to a region", () => {
  assert.equal(OB.STATES.length, 36);
  for (const s of OB.STATES) assert.ok(["north", "south", "east", "west"].includes(OB.STATE_REGION[s]), s);
});
test("Indian digit grouping and exam month helpers", () => {
  assert.equal(OB.fmtN(1240), "1,240"); assert.equal(OB.fmtN(230114), "2,30,114"); assert.equal(OB.fmtN(12), "12");
  const now = Date.UTC(2026, 11, 3);
  const m = OB.monthOptions(now); assert.equal(m.length, 24); assert.deepEqual(m[0], ["2026-12", "Dec 2026"]); assert.deepEqual(m[1], ["2027-01", "Jan 2027"]);
  assert.equal(OB.daysTo("2027-01", now), 29); assert.equal(OB.daysTo("2026-11", now), null); assert.equal(OB.daysTo("undecided", now), null);
  assert.equal(OB.durBucket(45000), "lt60"); assert.equal(OB.durBucket(80000), "60to90"); assert.equal(OB.durBucket(120000), "90to180"); assert.equal(OB.durBucket(400000), "gt180");
});
test("the flow's purge disclosure matches the server rule (7 days, warned day 5)", () => {
  assert.match(SRC, /removed after 7 days\. We email you on day 5 first\./);
});

/* ---------------- server: arm, eligibility, profile patch ---------------- */
function kv() { const m = new Map(); return { m, get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); } }; }
const START = Date.UTC(2026, 11, 5);
const ENV = { ONBOARD_V2_SPLIT: "50", ONBOARD_V2_START: String(START), ONBOARD_V2_SALT: "t" };
const NEW = { phoneVerified: true, trialStart: START + 1000 };
test("on by default: split defaults to 100, start to the switch-on day; \"0\" is the kill switch; clamped", () => {
  assert.equal(SV.splitOf({}), 100); assert.equal(SV.splitOf({ ONBOARD_V2_SPLIT: "" }), 100);
  assert.equal(SV.splitOf({ ONBOARD_V2_SPLIT: "0" }), 0);
  assert.equal(SV.splitOf({ ONBOARD_V2_SPLIT: "150" }), 100); assert.equal(SV.splitOf({ ONBOARD_V2_SPLIT: "-3" }), 0);
  assert.equal(SV.startOf({}), SV.DEFAULT_START);
  assert.equal(new Date(SV.DEFAULT_START).toISOString().slice(0, 10), "2026-12-04");
  assert.equal(SV.ineligible({}, { phoneVerified: true, trialStart: SV.DEFAULT_START - 1 }), "existing-account", "accounts from before the switch-on never see it");
  assert.equal(SV.ineligible({}, { phoneVerified: true, trialStart: SV.DEFAULT_START + 1 }), "");
});
test("eligibility: phone-verified new accounts only; never owners, testers, existing accounts or before start", () => {
  assert.equal(SV.ineligible({ ONBOARD_V2_START: "0" }, NEW), "not-started");
  assert.equal(SV.ineligible(ENV, NEW), "");
  assert.equal(SV.ineligible(ENV, NEW, { owner: true }), "owner");
  assert.equal(SV.ineligible(ENV, Object.assign({}, NEW, { tier: "ultimate" })), "tester");
  assert.equal(SV.ineligible(ENV, { trialStart: START + 1 }), "phone-unverified");
  assert.equal(SV.ineligible(ENV, { phoneVerified: true, trialStart: START - 1 }), "existing-account");
});
test("arm is deterministic per uid and roughly follows the split", async () => {
  assert.equal(await SV.assignArm(ENV, "u1"), await SV.assignArm(ENV, "u1"));
  let b = 0; for (let i = 0; i < 2000; i++) if ((await SV.assignArm(ENV, "uid" + i)) === "b") b++;
  assert.ok(b > 900 && b < 1100, "b=" + b);
  assert.equal(await SV.assignArm({ ONBOARD_V2_SPLIT: "0" }, "u1"), "a");
});
test("enrol writes a sticky record once; a changed split never re-rolls it", async () => {
  const s = kv();
  const r1 = await SV.enrol(ENV, s, "abc", NEW);
  assert.ok(r1.arm === "a" || r1.arm === "b"); assert.ok(r1.enrolledAt);
  const r2 = await SV.enrol(Object.assign({}, ENV, { ONBOARD_V2_SPLIT: r1.arm === "b" ? "0" : "100" }), s, "abc", NEW);
  assert.equal(r2.arm, r1.arm);
  assert.deepEqual(await SV.enrol(ENV, kv(), "x", { phoneVerified: false, trialStart: START + 1 }), { arm: "none", reason: "phone-unverified" });
  await SV.markDone(s, "abc", 123); assert.equal(JSON.parse(s.m.get("ob2:abc")).doneAt, 123);
});
test("profilePatch keeps enumerations only and maps roles onto the profile vocabulary", () => {
  const p = SV.profilePatch({ role: "consultant", speciality: "Internal Medicine<script>", state: "Telangana", practice: ["govt", "evil", "govt", "icu"],
    job: "abx", pain: "check", exam: "neetpg", examMonth: "2027-08", done: true, patientName: "X", diagnosis: "Y" }, 5);
  assert.equal(p.role, "doctor"); assert.equal(p.ob2Role, "consultant");
  assert.equal(p.speciality, "Internal Medicinescript"); assert.equal(p.state, "Telangana");
  assert.equal(p.ob2Practice, "govt,icu"); assert.equal(p.ob2Job, "abx"); assert.equal(p.ob2Pain, "check");
  assert.equal(p.ob2Exam, "neetpg"); assert.equal(p.ob2ExamMonth, "2027-08"); assert.equal(p.ob2DoneAt, 5);
  assert.equal("patientName" in p, false); assert.equal("diagnosis" in p, false);
  assert.deepEqual(SV.profilePatch({ role: "admin", job: "hack" }), {});
  assert.equal(SV.profilePatch({ examMonth: "2027-13" }).ob2ExamMonth, undefined);
});

/* ---------------- server: social proof ---------------- */
const T = (o) => Object.assign({ id: "t", consentId: "c1", approvedAt: "2026-11-20", quote: "I check the antibiogram before the empiric order.", initials: "Dr S.K.", designation: "PG resident, General Medicine", city: "Warangal", state: "Telangana", role: "resident", speciality: "Internal Medicine", practice: "govt" }, o);
test("testimonials need consent, approval and no withdrawal; never cross student and doctor", () => {
  assert.equal(SV.matchTestimonials([T({ consentId: "" })], { role: "resident" }).length, 0);
  assert.equal(SV.matchTestimonials([T({ approvedAt: null })], { role: "resident" }).length, 0);
  assert.equal(SV.matchTestimonials([T({ withdrawn: true })], { role: "resident" }).length, 0);
  assert.equal(SV.matchTestimonials([T()], { role: "student" }).length, 0);
  assert.equal(SV.matchTestimonials([T({ role: "student" })], { role: "resident" }).length, 0);
});
test("testimonial match order: role+specialty+setting first, then looser, at most two", () => {
  const list = [T({ id: "role-only", speciality: "Surgery", practice: "private" }), T({ id: "exact" }), T({ id: "exact2" }), T({ id: "exact3" })];
  const m = SV.matchTestimonials(list, { role: "resident", speciality: "Internal Medicine", practice: "govt" });
  assert.deepEqual(m.map((x) => x.id), ["exact", "exact2"]);
  const loose = SV.matchTestimonials([T({ id: "r", speciality: "Surgery", practice: "private" })], { role: "resident", speciality: "Internal Medicine", practice: "govt" });
  assert.deepEqual(loose.map((x) => x.id), ["r"]);
  assert.equal("consentId" in m[0], false, "consent ids never leave the server");
});
test("state counts are floored at 50 and rounded down to 10", () => {
  assert.equal(SV.flooredCount(49), 0); assert.equal(SV.flooredCount(50), 50); assert.equal(SV.flooredCount(317), 310);
  const sc = { asOf: "2026-12-01", states: { "Andhra Pradesh": { doctor: 317, student: 12 } } };
  assert.deepEqual(SV.stateStat(sc, "Andhra Pradesh", "consultant"), { count: 310, state: "Andhra Pradesh", audience: "doctor", asOf: "2026-12-01" });
  assert.equal(SV.stateStat(sc, "Andhra Pradesh", "student"), null);
  assert.equal(SV.stateStat(sc, "Goa", "consultant"), null);
});

/* ---------------- analytics dimensions ---------------- */
test("dimension keys come only from the closed vocabulary", () => {
  assert.deepEqual(SV.dimKeys("ob2_s1_role", { role: "resident", arm: "b" }), ["ob2_s1_role|arm=b", "ob2_s1_role|role=resident"]);
  assert.deepEqual(SV.dimKeys("ob2_s1_role", { role: "Dr Ravi", uid: "abc", arm: "z" }), []);
});
test("recordEvents counts the event and its dimensions in one write and drops anything unknown", async () => {
  const s = kv(), NOW = Date.UTC(2026, 11, 6);
  await AN.recordEvents(s, ["ob2_s1_role", "ob2_s1_role|role=resident", "evil_event", "ob2_s1_role|role=Dr Ravi"], NOW);
  const a = await AN.getAnalytics(s, 1, NOW);
  assert.equal(a.totals.ob2_s1_role, 1); assert.equal(a.totals["ob2_s1_role|role=resident"], 1);
  assert.equal(a.totals.evil_event, undefined); assert.equal(a.totals["ob2_s1_role|role=Dr Ravi"], undefined);
  assert.equal(a.grandTotal, 1);
});
test("every event the flow sends is allow-listed", () => {
  const sent = new Set([...SRC.matchAll(/track\("([a-z0-9_]+)",/g)].map((m) => m[1]));
  sent.add("ob2_s" + "1_view"); // built dynamically: "ob2_s" + n + "_view"
  for (const n of [1, 2, 3, 4]) sent.add("ob2_s" + n + "_view");
  const PW = readFileSync(new URL("../pro-paywall.js", import.meta.url), "utf8");
  for (const m of PW.matchAll(/obTrack\("([a-z0-9_]+)"/g)) sent.add(m[1]);
  for (const e of sent) assert.equal(AN.isAllowedEvent(e), true, e);
});

test("home pin: every job's tool is a real Home tool, and the pin respects eligibility and role locks", () => {
  const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  for (const [job, act] of Object.entries(OB.PIN_FOR_JOB)) assert.ok(home.includes('act: "' + act + '"'), job + " -> " + act + " is a Home tool");
  assert.equal(OB.PIN_FOR_JOB.other, undefined, "Something else pins nothing");
  assert.match(home, /window\.SMD_HOME_PIN = function \(act\) \{\s*var t = homeToolByAct\(act\); if \(!t \|\| !homeToolEligible\(t\) \|\| roleLocked\(t\.act\)\) return false;/);
  const src = readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");
  assert.match(src, /if \(!skipped\) pinHome\(\);/, "skipping setup pins nothing");
});

test("allowance lines: real numbers from the server matrix, Indian grouping, nothing when absent", () => {
  const al = { free: { month: 5000, needs: "phone" }, pro: { month: 300000, day: 20000 }, physician: { month: 300000, day: 20000 } };
  const l = OB.allowLines(al, "pro");
  assert.equal(l.free, "5,000 MaiK Tokens a month, with your mobile verified");
  assert.equal(l.pro, "3,00,000 MaiK Tokens a month, up to 20,000 a day");
  assert.equal(OB.allowLines(null, "pro"), null);
  assert.equal(OB.allowLines({ free: { month: 0 }, pro: { month: 300000 } }, "pro").free, "No cloud MaiK Tokens");
});

test("allowanceMatrix is built from the enforcing functions and follows env", async () => {
  const B = await import("../functions/_aibudget.js");
  const m = B.allowanceMatrix({}, 20000);
  assert.equal(m.free.month, B.roleAllowance({}, false, null, true));
  assert.equal(m.pro.month, B.roleAllowance({}, true, "doctor", true));
  assert.equal(m.pro.day, 20000);
  assert.equal(B.allowanceMatrix({ BUDGET_FREE_TOKENS: "8000" }, 20000).free.month, 8000);
  assert.equal(B.allowanceMatrix({ AI_BUDGET_ON: "0" }, 0).free.month, 30000, "legacy flat caps when the budget is off");
});

test("specialty updates: specialty maps to a real push workspace, and the alert row states the weekly cap", () => {
  const sum = readFileSync(new URL("../functions/_summarize.js", import.meta.url), "utf8");
  const ws = JSON.parse(sum.match(/const WORKSPACES = (\[[^\]]+\])/)[1]);
  for (const k of Object.keys(OB.WS_NAME)) assert.ok(ws.includes(k), k + " is a server workspace");
  assert.equal(OB.specWorkspace("Otorhinolaryngology (ENT)"), "ent");
  assert.equal(OB.specWorkspace("Obstetrics & Gynaecology"), "obstetrics_gynaecology");
  assert.equal(OB.specWorkspace("Neonatology"), "paediatrics");
  assert.equal(OB.specWorkspace("Orthopaedics"), "surgery");
  assert.equal(OB.specWorkspace("Cardiology"), "internal_medicine");
  assert.equal(OB.specWorkspace(null), "internal_medicine");
  const src = readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");
  assert.match(src, /at most 3 a week/);
  const q = readFileSync(new URL("../functions/_updates_pushq.js", import.meta.url), "utf8");
  assert.match(q, /Math\.max\(1, Math\.min\(3, n\)\)/, "the server cap can never exceed the 3 the screen promises");
});

test("no imaging-AI names or claims in onboarding plan copy", () => {
  const IMG_RE = /\b(ThoreX|KardiQ\s*X|SknX|FundX|imaging\s+AI|imaging\s+reads?)\b/i;
  for (const [job, items] of Object.entries(OB.BUDGET)) {
    for (const [label] of items) assert.ok(!IMG_RE.test(label), job + ": " + label);
    for (const line of OB.benefitLines(job)) assert.ok(!IMG_RE.test(line), job + " benefit: " + line);
  }
  assert.ok(!IMG_RE.test(OB.JOB_LABEL.read || ""));
  assert.ok(!IMG_RE.test(OB.ANSWER.read || ""));
  assert.notEqual(OB.PIN_FOR_JOB.read, "thorex");
  const P = require("../onboard-persona.js");
  for (const [fam, lines] of Object.entries(P.PRO)) {
    for (const line of lines) assert.ok(!IMG_RE.test(line), "persona PRO " + fam + ": " + line);
  }
});
