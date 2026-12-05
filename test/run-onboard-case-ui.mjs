/* Onboarding v2 story: the particle opener (onboard-story.js track "ob2") and the playable case (onboard-case.js),
 * in headless Chromium on test/fixtures/onboard-v2-story.html, entering the real six-step flow afterwards.
 * What must hold: the opener asks the role and Step 1 opens with it chosen; the case computes qSOFA from the taps;
 * the pick reveals real pooled susceptibility for all four options with isolate counts; dragging creatinine moves
 * CrCl and the band live and the dose comes only from the verified (non-draft) table; students get no dose line;
 * the note types the user's own choices; every beat says "Example patient"; Skip on the opener skips the case;
 * reduced motion shows the note at once; at 320 px and at 200% text nothing overflows and every button is 44 px.
 * USAGE: node test/run-onboard-case-ui.mjs   (SHOTS=<dir> for screenshots) */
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
const BASE = "http://localhost:" + port + "/test/fixtures/onboard-v2-story.html";
for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(150); } }

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const browser = await chromium.launch();
async function page(o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: 844 }, deviceScaleFactor: o.shots ? 2 : 1, reducedMotion: o.reduced ? "reduce" : "no-preference" });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(BASE);
  if (o.setup) await p.evaluate(o.setup);
  if (o.fontScale) await p.addStyleTag({ content: "html{font-size:" + (16 * o.fontScale) + "px}" });
  await p.evaluate(() => { window.__done = null; window.SMD_OB2.run().then((r) => { window.__done = r; }); });
  p.errs = errs;
  return p;
}
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "case-" + n + ".png") }); };
const caseText = (p) => p.evaluate(() => (document.getElementById("smdCase") || {}).innerText || "");
const ev = (p) => p.evaluate(() => window.__EV.map((e) => e[0]));
async function layout(p, sel, label) {
  const r = await p.evaluate((sel) => {
    const root = document.querySelector(sel), W = innerWidth, over = [], small = [];
    if (!root) return { over: ["missing " + sel], small: [] };
    root.querySelectorAll("*").forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.right > W + 1) over.push(e.className || e.tagName); });
    root.querySelectorAll("button").forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.height < 43.5) small.push((e.textContent || "").trim().slice(0, 30)); });
    return { over: over.slice(0, 4), small: small.slice(0, 4) };
  }, sel);
  ok(!r.over.length, label + ": no sideways overflow " + r.over.join("|"));
  ok(!r.small.length, label + ": every button at least 44 px " + r.small.join("|"));
}

// Through the opener: wait for the role question, answer, then take the case.
async function opener(p, role, o) {
  o = o || {};
  await p.waitForSelector("#smdStory");
  ok(await p.evaluate(() => document.getElementById("smdStory").classList.contains("ss-ob2")), "opener runs on the ob2 track");
  for (let i = 0; i < 6 && !(await p.$("#smdStory .ss-opt")); i++) { await p.keyboard.press("ArrowRight"); await sleep(450); }
  await p.waitForSelector('#smdStory .ss-opt[data-v="' + role + '"]');
  if (o.shots) { await sleep(900); await shot(p, "0-opener-role"); }
  const opts = await p.$$eval("#smdStory .ss-opt", (b) => b.map((x) => x.textContent));
  ok(opts.length === 5 && opts.includes("PG resident") && opts.includes("MBBS student"), "opener offers the five roles");
  await p.click('#smdStory .ss-opt[data-v="' + role + '"]');
  await p.waitForSelector("#smdStory .ss-cta");
  await sleep(700);
  ok((await p.evaluate(() => document.getElementById("smdStory").innerText)).includes("An example patient, not a real one."), "opener says it is an example before the case");
  if (o.shots) await shot(p, "0-opener-cta");
  await p.click("#smdStory .ss-cta");
  await p.waitForSelector("#smdCase .k-h");
  await sleep(400);
}

/* ---------- 1. resident: the whole case, then Step 1 with the role chosen ---------- */
{
  const p = await page({ shots: !!process.env.SHOTS });
  await opener(p, "resident", { shots: !!process.env.SHOTS });
  let t = await caseText(p);
  ok(t.includes("Example patient, not a real person"), "beat 1 labelled as an example");
  ok(await p.isDisabled('#smdCase [data-k="grade"]'), "Check waits for a tap");
  await shot(p, "1-call");
  await p.click('#smdCase [data-k="sign"][data-v="rr"]'); await p.click('#smdCase [data-k="sign"][data-v="temp"]');
  ok((await p.getAttribute('#smdCase [data-v="rr"]', "aria-pressed")) === "true", "a tapped sign is pressed");
  await p.click('#smdCase [data-k="grade"]'); await sleep(250);
  t = await caseText(p);
  ok(/\b2\b/.test(await p.textContent("#smdCase .k-score b")), "qSOFA computed as 2");
  ok(t.includes("Missed: blood pressure"), "a missed criterion is named");
  ok(await p.evaluate(() => !!document.querySelector('#smdCase [data-v="sbp"].miss') && !!document.querySelector('#smdCase [data-v="temp"].extra')), "miss and extra are marked");
  await shot(p, "1-call-graded");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector('#smdCase [data-k="drug"]'); await sleep(300);
  ok(!(await p.evaluate(() => document.querySelector("#smdCase .k-opts").classList.contains("shown"))), "percentages hidden before the pick");
  await shot(p, "2-pick");
  await p.click('#smdCase [data-k="drug"][data-v="piptaz"]'); await sleep(1300);
  t = await caseText(p);
  ok(t.includes("Your pick"), "the pick is marked");
  // Telangana rows are not chosen (no prefill), so All-India pooled: weighted by isolates.
  ok(/All-India, pooled|South India|Telangana/.test(t), "the scope is named");
  const pcts = await p.$$eval("#smdCase .k-opt .pct", (e) => e.map((x) => x.textContent));
  ok(pcts.every((x) => /^\d+%$/.test(x)), "all four options show a real percentage: " + pcts.join(","));
  ok(/isolates/.test(t), "isolate counts shown");
  ok(t.includes("Local data, not a verdict."), "no verdict on the pick");
  await shot(p, "2-pick-revealed");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kScr"); await sleep(300);
  ok((await p.textContent("#kCc")).startsWith("24"), "CrCl 24 at creatinine 2.1");
  ok((await p.textContent("#kBand")) === "Severe impairment", "band severe");
  ok((await caseText(p)).includes("2.25 g IV every 6 hours"), "verified dose for the picked drug at CrCl 24");
  await shot(p, "3-dose");
  await p.evaluate(() => { const i = document.getElementById("kScr"); i.value = "1.0"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  ok((await p.textContent("#kCc")).startsWith("51"), "CrCl moves live to 51 at creatinine 1.0");
  ok((await p.textContent("#kBand")) === "Moderate impairment", "band moves live");
  ok((await caseText(p)).includes("no renal adjustment"), "dose line follows the band");
  await p.evaluate(() => { const i = document.getElementById("kScr"); i.value = "2.1"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kNote");
  ok(await p.isDisabled("#kNoteNext"), "Sign waits for the note to finish");
  await p.waitForFunction(() => !document.getElementById("kNoteNext").disabled, null, { timeout: 15000 });
  const note = await p.textContent("#kNoteT");
  ok(note.includes("Piperacillin-Tazobactam started") && note.includes("qSOFA 2") && note.includes("CrCl 24") && note.includes("2.25 g IV every 6 hours"), "note carries the user's choices");
  await shot(p, "4-note");
  await p.click("#kNoteNext"); await p.waitForSelector('#smdCase [data-k="done"]'); await sleep(500);
  await shot(p, "5-end");
  await p.click('#smdCase [data-k="done"]');
  await p.waitForSelector("#ob2Root .ob2-h"); await sleep(400);
  ok(!(await p.$("#smdCase")), "case closed");
  ok((await p.getAttribute('#ob2Root [data-a="role"][data-v="resident"]', "aria-pressed")) === "true", "Step 1 opens with the role from the opener");
  ok(!!(await p.$('#ob2Root [data-a="job"]')), "Step 1 goes straight to the job question");
  await shot(p, "6-step1");
  const e = await ev(p);
  for (const n of ["ob2_story_view", "ob2_story_done", "ob2_case_view", "ob2_case_pick", "ob2_case_qsofa", "ob2_case_done", "ob2_s1_role"]) ok(e.includes(n), "event " + n);
  ok(p.errs.length === 0, "no page errors " + p.errs.join(" | "));
  await p.context().close();
}

/* ---------- 2. student: no dose line, viva framing, draft doses never shown ---------- */
{
  const p = await page();
  await opener(p, "student");
  await p.click('#smdCase [data-k="sign"][data-v="rr"]'); await p.click('#smdCase [data-k="sign"][data-v="sbp"]');
  await p.click('#smdCase [data-k="grade"]'); await sleep(250);
  ok((await caseText(p)).includes("Exactly right."), "both criteria: exactly right");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector('#smdCase [data-k="drug"]');
  await p.click('#smdCase [data-k="drug"][data-v="meropenem"]'); await sleep(400);
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kScr");
  const t = await caseText(p);
  ok(t.includes("Her kidneys") && t.includes("Dose tools open once you are registered"), "student variant: no dose, says why");
  ok(!t.includes("DRAFT"), "a draft dose is never shown");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kNote");
  ok((await caseText(p)).includes("ready for the viva"), "student note framed for the viva");
  await p.waitForFunction(() => !document.getElementById("kNoteNext").disabled, null, { timeout: 15000 });
  ok(!(await p.textContent("#kNoteT")).includes("started"), "student note does not say started");
  ok(p.errs.length === 0, "no page errors " + p.errs.join(" | "));
  await p.context().close();
}

/* ---------- 3. Skip on the opener skips the case ---------- */
{
  const p = await page();
  await p.waitForSelector("#smdStory .ss-skip.on", { timeout: 6000 });
  await p.click("#smdStory .ss-skip");
  await p.waitForSelector("#ob2Root .ob2-h"); await sleep(300);
  ok(!(await p.$("#smdCase")), "no case after skipping the opener");
  ok((await ev(p)).includes("ob2_story_skip"), "story skip tracked");
  await p.context().close();
}

/* ---------- 4. Leaving the case mid-way (Escape; no Skip button since owner 2026-12-05) lands on Step 1 ---------- */
{
  const p = await page();
  await opener(p, "consultant");
  ok(!(await p.$('#smdCase [data-k="skip"]')), "no Skip case button");
  await p.keyboard.press("Escape");
  await p.waitForSelector("#ob2Root .ob2-h"); await sleep(300);
  ok((await p.getAttribute('#ob2Root [data-a="role"][data-v="consultant"]', "aria-pressed")) === "true", "role kept after skipping the case");
  ok((await ev(p)).includes("ob2_case_skip"), "case skip tracked");
  await p.context().close();
}

/* ---------- 5. reduced motion: the note is there at once ---------- */
{
  const p = await page({ reduced: true });
  await opener(p, "resident");
  await p.click('#smdCase [data-k="sign"][data-v="rr"]'); await p.click('#smdCase [data-k="grade"]');
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector('#smdCase [data-k="drug"]');
  await p.click('#smdCase [data-k="drug"][data-v="ceftriaxone"]');
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kScr");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kNote");
  ok(!(await p.isDisabled("#kNoteNext")) && (await p.textContent("#kNoteT")).includes("Ceftriaxone"), "reduced motion: note complete at once");
  await p.context().close();
}

/* ---------- 6. 320 px and 200% text ---------- */
for (const o of [{ width: 320 }, { width: 390, fontScale: 2 }]) {
  const lab = o.fontScale ? "200% text" : "320 px";
  const p = await page(o);
  await opener(p, "resident");
  await layout(p, "#smdCase", lab + " call");
  await p.click('#smdCase [data-k="sign"][data-v="rr"]'); await p.click('#smdCase [data-k="grade"]'); await sleep(200);
  await layout(p, "#smdCase", lab + " call graded");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector('#smdCase [data-k="drug"]');
  await p.click('#smdCase [data-k="drug"][data-v="piptaz"]'); await sleep(300);
  await layout(p, "#smdCase", lab + " pick");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kScr");
  await layout(p, "#smdCase", lab + " dose");
  await p.click('#smdCase [data-k="next"]'); await p.waitForSelector("#kNote");
  await layout(p, "#smdCase", lab + " note");
  await p.context().close();
}

await browser.close(); srv.kill();
console.log(fails ? fails + " FAILED" : "ALL PASS");
process.exit(fails ? 1 : 0);
