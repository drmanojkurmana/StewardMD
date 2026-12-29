/* Onboarding v2 (onboard-v2.js + pro-paywall.js) in headless Chromium, on test/fixtures/onboard-v2.html.
 * What must hold: each role walks all six steps; the answer card appears only after three answers; the workspace
 * shows a real figure with n, sources and years and falls back with its scope named; the save carries no patient
 * field; the purge disclosure shows for unverified accounts; push asks through a soft sheet first and never twice;
 * Step 4 is skipped without proof; an unverified or pending account never reaches a price; the paywall opens on the
 * role's tier with "Continue with free"; at 375 px and at 200% text nothing overflows sideways and every button is
 * at least 44 px; light and dark both render.
 * USAGE: node test/run-onboard-v2-ui.mjs   (SHOTS=<dir> for screenshots) */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const port = await freePort();
const srv = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(port)], { stdio: "ignore" });
const BASE = "http://localhost:" + port + "/test/fixtures/onboard-v2.html";
for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(150); } }

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const browser = await chromium.launch();

async function page(opts) {
  const ctx = await browser.newContext({ viewport: { width: opts.width || 375, height: 812 }, colorScheme: opts.dark ? "dark" : "light" });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(BASE);
  if (opts.setup) await p.evaluate(opts.setup);
  if (opts.fontScale) await p.addStyleTag({ content: "html{font-size:" + (16 * opts.fontScale) + "px}" });
  await p.evaluate(() => { window.__done = null; window.SMD_OB2.run().then((r) => { window.__done = r; }); });
  await p.waitForSelector("#ob2Root .ob2-h");
  p.errs = errs;
  return p;
}
const txt = (p) => p.evaluate(() => (document.getElementById("ob2Root") || {}).innerText || "");
const tap = async (p, sel) => { await p.click(sel); await sleep(60); };
const chipV = (a, v) => `#ob2Root [data-a="${a}"][data-v="${v}"]`;
async function layout(p, label) {
  const r = await p.evaluate(() => {
    const root = document.getElementById("ob2Root"), W = innerWidth, over = [], small = [];
    root.querySelectorAll("*").forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.right > W + 1) over.push(e.className || e.tagName); });
    root.querySelectorAll("button,select").forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.height < 43.5) small.push((e.textContent || "").trim().slice(0, 30)); });
    return { over: over.slice(0, 4), small: small.slice(0, 4) };
  });
  ok(!r.over.length, label + ": no sideways overflow " + r.over.join("|"));
  ok(!r.small.length, label + ": every button at least 44 px " + r.small.join("|"));
}
async function shot(p, name) { if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "ob2-" + name + ".png") }); }

async function step1(p, role, job, pain, spec) {
  ok(!(await txt(p)).includes("What is making that hard"), role + ": obstacle question waits for the job");
  ok(await p.isDisabled('#ob2Root [data-a="next"]'), role + ": Continue disabled until three answers");
  await tap(p, chipV("role", role));
  if (spec) { await tap(p, '#ob2Root [data-a="spec"]'); await tap(p, `.ob2-sheet [data-p="${spec}"]`); }
  await tap(p, chipV("job", job));
  await tap(p, chipV("pain", pain));
  ok(await p.isVisible("#ob2ans"), role + ": answer card shows after the third answer");
  await layout(p, role + " step 1");
  await tap(p, '#ob2Root [data-a="next"]');
}
async function step2(p, role, state) {
  await p.waitForFunction(() => /Your workspace/.test(document.getElementById("ob2Root").innerText));
  await tap(p, '#ob2Root [data-a="state"]'); await tap(p, `.ob2-sheet [data-p="${state}"]`);
  await p.waitForFunction(() => /susceptible|ready under Tools/.test(document.getElementById("ob2Root").innerText));
  await layout(p, role + " step 2");
}

try {
  /* ---- 1. PG resident, Telangana, verified, in the free week: all six steps to the Pro paywall ---- */
  let p = await page({ setup: () => { window.__STATUS = { pro: true, trial: true, until: Date.UTC(2026, 11, 9, 18, 10), source: "verified-free-week", verified: true, phoneVerified: true };
    window.__PROOF = { kind: "testimonial", items: [{ id: "t1", quote: "PLACEHOLDER quote", initials: "Dr P.H.", designation: "PG resident, General Medicine", city: "Warangal", state: "Telangana", sharedOn: "2026-11" }] }; } });
  ok((await txt(p)).includes("For registered doctors and medical students only."), "clinician-only line on step 1");
  await step1(p, "resident", "notes", "paper", "Internal Medicine");
  await step2(p, "resident", "Telangana");
  let t = await txt(p);
  ok(/E\. coli in urine, Telangana/.test(t) && /Nitrofurantoin: 81% susceptible/.test(t) && /1,240 isolates, 2 references, 2023 to 2024/.test(t), "real state figure with n, sources and years");
  ok(/South India, pooled/.test(t), "default antibiogram is the region scope the store lists");
  await shot(p, "resident-step2");
  await tap(p, '#ob2Root [data-a="next"]');
  await p.waitForFunction(() => /Lock in your workspace/.test(document.getElementById("ob2Root").innerText));
  const save = await p.evaluate(() => window.__SAVES[0]);
  ok(save && save.role === "resident" && save.state === "Telangana" && save.job === "notes", "workspace saved to the account");
  ok(save && Object.keys(save).every((k) => ["role", "speciality", "practice", "state", "job", "pain", "exam", "examMonth", "done"].includes(k)), "save carries only setup fields, no patient field");
  ok(await p.evaluate(() => localStorage.getItem("smd_abg_default_scope")) === "region:south", "antibiogram default set to the region");
  t = await txt(p);
  ok(/Registration verified/.test(t) && !/removed after 7 days/.test(t), "verified: no purge disclosure");
  await tap(p, '#ob2Root [data-a="alerts"]');
  ok(await p.isVisible(".ob2-sheet"), "soft pre-permission sheet before the OS prompt");
  ok(!(await p.evaluate(() => window.__pushAsked)), "OS prompt not fired before Allow");
  await tap(p, '.ob2-sheet [data-s="allow"]'); await sleep(100);
  ok(await p.evaluate(() => window.__pushAsked === 1), "Allow fires the OS prompt once");
  ok(await p.evaluate(() => { const x = JSON.parse(localStorage.getItem("smd_notif_prefs") || "null"); return !!x && x.workspaces.length === 1 && x.workspaces[0] === "internal_medicine"; }), "Allow subscribes this phone to the specialty's updates");
  ok(/at most 3 a week/.test(await txt(p)), "alerts card states the weekly cap");
  ok(/Alerts on\./.test(await txt(p)) && !(await p.$('#ob2Root [data-a="alerts"]')), "no re-ask button after the answer");
  await layout(p, "resident step 3");
  await tap(p, '#ob2Root [data-a="next"]');
  t = await txt(p);
  ok(/Doctors like you/.test(t) && /Registration verified/.test(t) && /Shared with permission/.test(t), "step 4 testimonial with verification and consent lines");
  await tap(p, '#ob2Root [data-a="next"]');
  t = await txt(p);
  ok(/Your workspace is saved/.test(t) && /Free, always/.test(t) && /Pro adds/.test(t), "step 5 two columns");
  ok(/5,000 MaiK Tokens a month, with your mobile verified/.test(t) && /3,00,000 MaiK Tokens a month, up to 20,000 a day/.test(t), "step 5 shows the real allowance numbers from the plans API");
  ok(/Your free Pro week ends on Wed 9 Dec at 11:40 pm/.test(t), "week end from the server, in IST, as a date");
  ok(/Continue with free/.test(t), "step 5 Continue with free");
  ok(!/₹/.test(t), "no price before the paywall");
  await layout(p, "resident step 5"); await shot(p, "resident-step5");
  await tap(p, '#ob2Root [data-a="plans"]');
  await p.waitForSelector("#proPay");
  await sleep(200);
  let pw = await p.evaluate(() => document.getElementById("proPay").innerText);
  ok(/Subscribe to Pro · ₹4,999\/year/.test(pw), "resident paywall preselects Pro, annual");
  ok(/Keep Pro after 9 Dec/.test(pw), "in the week: Keep Pro after <date>");
  ok(/Continue with free/.test(pw) && /Cancel anytime/.test(pw), "paywall has Continue with free and Cancel anytime");
  ok(/MaiK Scribe drafts your discharge summaries/.test(pw), "benefit line tied to the job");
  ok(!/Thank you/.test(pw), "the free week is not thanked as a payment");
  await shot(p, "resident-paywall");
  await p.click('[data-pp="obfree"]'); await sleep(150);
  ok(await p.evaluate(() => window.__done && window.__done.done === true && !document.getElementById("ob2Root")), "Continue with free ends the flow");
  ok(await p.evaluate(() => window.__SAVES.some((s) => s.done === true)), "done recorded on the account");
  const evs = await p.evaluate(() => window.__EV.map((e) => e[0]));
  for (const e of ["ob2_s1_view", "ob2_s1_role", "ob2_s1_done", "ob2_s2_view", "ob2_s2_saved", "ob2_s3_view", "ob2_s3_push_result", "ob2_s4_view", "ob2_s5_view", "ob2_s5_plans", "ob2_s6_view", "ob2_s6_free", "ob2_done"]) ok(evs.includes(e), "event " + e);
  ok(!p.errs.length, "no page errors " + p.errs.join(" | "));
  await p.context().close();

  /* ---- 1b. State count proof: step 4 says exactly what the daily job counts, and when ---- */
  p = await page({ setup: () => { window.__PROOF = { kind: "stat", count: 120, state: "Kerala", audience: "doctor", asOf: "2026-12-04" }; } });
  await step1(p, "consultant", "abx", "check", "Internal Medicine");
  await step2(p, "consultant", "Kerala");
  await tap(p, '#ob2Root [data-a="next"]');
  await p.waitForFunction(() => /Alerts/.test(document.getElementById("ob2Root").innerText));
  await tap(p, '#ob2Root [data-a="next"]');
  t = await txt(p);
  ok(/More than 120/.test(t) && /doctors registered with the Kerala council have verified their registration on StewardMD/.test(t), "step 4 stat names what is counted");
  ok(/Counted on 4 Dec 2026/.test(t) && !/last 30 days|opened StewardMD/.test(t), "step 4 stat dated, no activity claim");
  await layout(p, "stat step 4");
  await p.context().close();

  /* ---- 2. Consultant, unverified, no proof: purge disclosure, step 4 skipped, verify route, never a price ---- */
  p = await page({ dark: true, setup: () => { document.body.classList.add("dark"); window.__STATUS = { pro: false, reason: "unverified", phoneVerified: true }; } });
  await step1(p, "consultant", "abx", "check", "Internal Medicine");
  await step2(p, "consultant", "Gujarat");
  t = await txt(p);
  ok(/We do not have a Gujarat antibiogram yet\. Showing All-India, pooled\./.test(t), "no state data: falls back and says so");
  await shot(p, "consultant-dark-step2");
  await tap(p, '#ob2Root [data-a="next"]');
  await p.waitForFunction(() => /Lock in your workspace/.test(document.getElementById("ob2Root").innerText));
  t = await txt(p);
  ok(/This is not a payment/.test(t), "verify card says it is not a payment");
  ok(/removed after 7 days\. We email you on day 5 first\./.test(t), "purge disclosure for an unverified account");
  await tap(p, '#ob2Root [data-a="alerts"]'); await tap(p, '.ob2-sheet [data-s="no"]');
  ok(!(await p.evaluate(() => window.__pushAsked)) && /Alerts off/.test(await txt(p)), "Not now: no OS prompt, no re-ask");
  await tap(p, '#ob2Root [data-a="later"]');
  t = await txt(p);
  ok(/Verify to unlock Pro features/.test(t) && !/Doctors like you|good company/.test(t), "step 4 skipped without proof; unverified gets the verify step");
  const segs = await p.evaluate(() => document.querySelectorAll(".ob2-prog i").length);
  ok(segs === 4, "progress shows only the steps that will show (" + segs + ")");
  await tap(p, '#ob2Root [data-a="s5verify"]'); await sleep(100);
  ok(await p.evaluate(() => window.__noticeShown === "onboarding" && !document.getElementById("proPay")), "unverified goes to the explainer, never the paywall");
  await p.context().close();

  /* ---- 3. Review pending: no price, no plan names ---- */
  p = await page({ setup: () => { window.__STATUS = { pro: true, trial: true, until: Date.now() + 5 * 864e5, pendingReview: true, phoneVerified: true }; } });
  await step1(p, "clinic", "opd", "slow", "Other");
  await step2(p, "clinic", "Kerala");
  await tap(p, '#ob2Root [data-a="next"]'); await p.waitForFunction(() => /Lock in/.test(document.getElementById("ob2Root").innerText));
  ok(/We are checking your registration/.test(await txt(p)), "pending card");
  await tap(p, '#ob2Root [data-a="next"]');
  t = await txt(p);
  ok(/We are checking your registration/.test(t) && !/₹|Physician|Pro adds/.test(t), "pending: no price and no plan names");
  await tap(p, '#ob2Root [data-a="finish"]'); await sleep(100);
  ok(await p.evaluate(() => !document.getElementById("proPay")), "pending never opens the paywall");
  await p.context().close();

  /* ---- 4. Student, verified trainee, 200% text: Trainee preselected ---- */
  p = await page({ fontScale: 2, setup: () => { window.__STATUS = { pro: false, reason: "verified-week-expired", traineeVerified: true, phoneVerified: true }; } });
  ok(!(await p.$(chipV("job", "dose"))), "student: dosing job hidden before role");
  await step1(p, "student", "exam", "examclose");
  ok(!(await p.$(chipV("job", "dose"))), "student is never offered dosing");
  await step2(p, "student 200%", "Delhi");
  await tap(p, chipV("exam", "neetpg"));
  await p.selectOption("#ob2month", { index: 9 });
  await sleep(80);
  ok(/days to go, 30 minutes a day/.test(await txt(p)), "exam plan sized to the chosen month");
  await shot(p, "student-200-step2");
  await tap(p, '#ob2Root [data-a="next"]'); await p.waitForFunction(() => /Lock in/.test(document.getElementById("ob2Root").innerText));
  ok(/Your daily study reminder/.test(await txt(p)), "study reminder listed for exam users");
  const prep = await p.evaluate(() => JSON.parse(localStorage.getItem("smd_prep_v1") || "null"));
  ok(prep && prep.v === 1 && prep.pl && prep.pl.exam === "neet-pg" && prep.pl.ob === 1, "exam answers handed to PrepNucleus so it does not ask again");
  await tap(p, '#ob2Root [data-a="next"]');
  ok(/PrepNucleus Pro adds/.test(await txt(p)) && !/₹/.test(await txt(p)), "Prep Pro enforced by default: free vs PrepNucleus Pro, no price on this screen");
  await layout(p, "student 200% step 5");
  await p.context().close();

  /* ---- 4b. Prep kill switch (smd_prep_pro_enforce = "0"): plan only, nothing sold ---- */
  p = await page({ setup: () => { localStorage.setItem("smd_prep_pro_enforce", "0"); window.__STATUS = { pro: false, reason: "verified-week-expired", traineeVerified: true, phoneVerified: true }; } });
  await step1(p, "student", "exam", "examclose");
  await step2(p, "student kill switch", "Delhi");
  await tap(p, chipV("exam", "neetpg"));
  await tap(p, '#ob2Root [data-a="next"]'); await p.waitForFunction(() => /Lock in/.test(document.getElementById("ob2Root").innerText));
  await tap(p, '#ob2Root [data-a="next"]');
  ok(/Your plan is saved/.test(await txt(p)) && !/₹/.test(await txt(p)), "Prep Pro switched off: plan only, nothing sold");
  await p.context().close();

  /* ---- 5. Intern, verified, Prep not the job: Trainee paywall ---- */
  p = await page({ setup: () => { window.__STATUS = { pro: false, reason: "verified-week-expired", verified: true, phoneVerified: true }; } });
  await step1(p, "intern", "dose", "check");
  await step2(p, "intern", "Uttar Pradesh");
  await tap(p, '#ob2Root [data-a="next"]'); await p.waitForFunction(() => /Lock in/.test(document.getElementById("ob2Root").innerText));
  await tap(p, '#ob2Root [data-a="next"]'); await tap(p, '#ob2Root [data-a="plans"]');
  await p.waitForSelector("#proPay"); await sleep(200);
  pw = await p.evaluate(() => document.getElementById("proPay").innerText);
  ok(/Subscribe to Trainee · ₹1,999\/year/.test(pw) && /Choose your plan/.test(pw), "intern paywall preselects Trainee");
  ok(!/Physician Pro/.test(pw) && /See all plans/.test(pw), "intern sees Trainee and Pro, with See all plans");
  await shot(p, "intern-paywall");
  await p.context().close();

  /* ---- 6. Skip setup and resume ---- */
  p = await page({});
  await tap(p, '#ob2Root [data-a="skipall"]');
  ok(/Nothing is lost/.test(await p.evaluate(() => document.querySelector(".ob2-sheet").innerText)), "skip confirm is neutral");
  await tap(p, '.ob2-sheet [data-s="skip"]'); await sleep(100);
  ok(await p.evaluate(() => window.__done && window.__done.skipped === true), "skip ends the flow");
  await p.context().close();
} catch (e) { console.log("FAIL exception " + (e && e.stack || e)); fails++; }
await browser.close(); srv.kill();
console.log(fails ? fails + " FAILED" : "ALL PASS");
process.exit(fails ? 1 : 0);
