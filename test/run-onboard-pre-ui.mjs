/* Headless: onboarding before sign-in (owner, 2026-12-04).
 *   1. Fresh install, after the brand intro: the story plays with "Sign in" top right.
 *   2. "Sign in" closes it at once and hands over to the disclaimer / sign-in; it does not come back on relaunch.
 *   3. Full path: story skipped -> example case -> the 3 questions -> Continue -> sign-in; answers saved on the phone.
 *   4. After sign-in the signed-in onboarding starts at Step 2 with those answers.
 *   5. Signing out brings it back for the next person.
 *   6. A signed-in phone never sees it.
 * Run: node test/serve.mjs . 8962 & node test/run-onboard-pre-ui.mjs */
import { createRequire } from "node:module";
const require = createRequire("/usr/lib/node_modules/");
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8962/index.html";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
async function open(seed, path = "") {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); for (const k in s) localStorage.setItem(k, s[k]); } }, seed || {});
  const p = await ctx.newPage(); p._errs = []; p.on("pageerror", (e) => p._errs.push(String(e).slice(0, 160)));
  await p.goto(BASE + path); return p;
}
const skipIntro = async (p) => { await p.waitForTimeout(1500); await p.evaluate(() => { const s = document.getElementById("introPosterSkip"); if (s) s.click(); }); };
const has = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!(e && e.isConnected && getComputedStyle(e).display !== "none"); }, sel);
const waitFor = async (p, sel, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await has(p, sel)) return true; await p.waitForTimeout(150); } return false; };

// 1 + 2
{
  const p = await open({});
  ok(!(await has(p, "#smdOb2Pre")), "not shown during the brand intro");
  await skipIntro(p);
  ok(await waitFor(p, "#smdStory"), "story plays after the brand intro");
  ok(await has(p, "#smdOb2Pre button"), "Sign in shown on the story screen");
  const pos = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); return { right: innerWidth - r.right, top: r.top, h: r.height, z: getComputedStyle(document.getElementById("smdOb2Pre")).zIndex }; });
  ok(pos.right < 30 && pos.top < 40 && pos.h >= 41, "Sign in is top right, 44 CSS px tall (root zoom .95) " + JSON.stringify(pos));
  const hit = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.closest && !!e.closest("#smdOb2Pre"); });
  ok(hit, "Sign in is tappable above the story");
  await p.click("#smdOb2Pre button");
  await p.waitForTimeout(900);
  ok(!(await has(p, "#smdStory")) && !(await has(p, "#ob2Root")) && !(await has(p, "#smdOb2Pre")), "Sign in closes the onboarding at once");
  const ls = await p.evaluate(() => ({ done: localStorage.getItem("smd_ob2_pre_done"), ret: localStorage.getItem("smd_ob2_returning") }));
  ok(ls.done === "1" && ls.ret === "1", "marked done + returning " + JSON.stringify(ls));
  const disc = await p.evaluate(() => { const c = document.getElementById("splashAckCheckbox"); if (!c) return null; const r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && !!e; });
  ok(disc === true, "hands over to the disclaimer before sign-in (checkbox on screen)");
  await p.evaluate(() => sessionStorage.setItem("__seeded", "1"));
  await p.reload(); await skipIntro(p); await p.waitForTimeout(2500);
  ok(!(await has(p, "#smdStory")) && !(await has(p, "#smdOb2Pre")), "does not come back on relaunch");
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 3 + 4 + 5
{
  const p = await open({});
  await skipIntro(p);
  ok(await waitFor(p, "#smdStory"), "story up (full path)");
  // Example case with Sign in on top (normally reached by finishing the story; driven directly here).
  const caseP = p.evaluate(() => { window.__caseDone = 0; return window.SMD_CASE.play({}).then(() => { window.__caseDone = 1; }); });
  ok(await waitFor(p, "#smdCase"), "example case screen up");
  const caseHit = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && e.closest("#smdOb2Pre")); });
  ok(caseHit, "Sign in shown and tappable on the case screen");
  await p.evaluate(() => window.SMD_CASE.abort()); await caseP;
  await p.evaluate(() => window.SMD_STORY.abort());   // the story's own Skip: goes straight to the questions
  ok(await waitFor(p, "#ob2Root .ob2-chip"), "the 3 questions follow the case");
  ok(await has(p, "#smdOb2Pre button"), "Sign in shown on the questions screen");
  ok(!(await has(p, '#ob2Root [data-a="skipall"]')), "no Skip setup before sign-in");
  const overlap = await p.evaluate(() => { const a = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const h = document.querySelector("#ob2Root .ob2-prog").getBoundingClientRect(); return a.bottom > h.top; });
  ok(!overlap, "Sign in does not cover the progress bar");
  const pick = async (a) => { await p.click(`#ob2Root [data-a="${a}"]`); await p.waitForTimeout(200); };
  await p.click('#ob2Root [data-a="role"][data-v="resident"]'); await p.waitForTimeout(200);
  await pick("job"); await pick("pain");
  await p.evaluate(() => { const sp = window.SMD_PROFILE_SETUP; });
  // specialty is optional for Continue in step 1 (Continue needs role, job, pain)
  await p.click('#ob2Root [data-a="next"]'); await p.waitForTimeout(800);
  ok(!(await has(p, "#ob2Root")) && !(await has(p, "#smdOb2Pre")), "Continue ends the pre-sign-in onboarding");
  const pre = await p.evaluate(() => JSON.parse(localStorage.getItem("smd_ob2_pre") || "null"));
  ok(pre && pre.role === "resident" && pre.job && pre.pain, "answers saved on the phone " + JSON.stringify(pre));
  ok((await p.evaluate(() => localStorage.getItem("smd_ob2_returning"))) === null, "not marked returning");
  // 4: signed in -> v2 starts at step 2 with the saved answers
  await p.evaluate(() => { window.SMD_AUTH = { currentUser: { uid: "u_test", getIdToken: () => Promise.resolve("x") } }; window.SMD_OB2.run(); });
  await p.waitForTimeout(800);
  const st = await p.evaluate(() => { const pr = document.querySelector("#ob2Root .ob2-prog"); return { now: pr && pr.getAttribute("aria-valuenow"), chips: document.querySelectorAll('#ob2Root [data-a="role"]').length, story: !!document.getElementById("smdStory") }; });
  ok(st.now === "2" && st.chips === 0 && !st.story, "signed-in onboarding starts at Step 2, no story again " + JSON.stringify(st));
  // 5: sign-out event clears the pre flags
  await p.evaluate(() => { localStorage.setItem("smd_ob2_returning", "1"); window.dispatchEvent(new Event("smd:signout")); });
  const after = await p.evaluate(() => [localStorage.getItem("smd_ob2_pre_done"), localStorage.getItem("smd_ob2_pre"), localStorage.getItem("smd_ob2_returning")]);
  ok(after.every((x) => x === null), "signing out resets it for the next person");
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 6
{
  const p = await open({ smd_consent: "1", stewardmd_account: JSON.stringify({ type: "google", name: "A", email: "a@x.in" }) });
  await p.waitForTimeout(5000);
  ok(!(await has(p, "#smdStory")) && !(await has(p, "#smdOb2Pre")), "signed-in phone: no pre-sign-in onboarding");
  await p.context().close();
}
await b.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
