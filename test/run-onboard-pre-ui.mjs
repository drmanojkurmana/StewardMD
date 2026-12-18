/* Headless: onboarding before sign-in (owner, 2026-12-04).
 *   1. Fresh install, after the brand intro: "Who are you?" with "Sign in" top right.
 *   2. "Sign in" closes it at once and hands over to the disclaimer / sign-in; it comes back on the next open until someone is signed in.
 *   3. Persona path (owner 2026-12-04): role + specialty -> the persona story -> its demo -> the ranked toolkit ->
 *      Pro for their tools -> Continue free -> sign-in; role and specialty saved on the phone.
 *   4. After sign-in the signed-in onboarding starts at Step 1 with the role set and no story again.
 *   7. smd_ob2_persona = "0" brings back the shared story (the old flow).
 *   5. Signing out brings it back for the next person.
 *   6. A signed-in phone never sees it.
 *   0. Owner 2026-12-16: the welcome screen (welcome-hero.js) comes first: headline, Skip top right, the capsule and
 *      not before sign-in any more: it shows once after sign-up (SMD_OB2.welcomeAfter); Get started carries on, Skip goes Home.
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
// The dust ghost (onboard-flow.js) is a frozen copy of a leaving screen for about a second: it is not the screen.
const has = (p, sel) => p.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => !x.closest(".smd-dust-ghost")); return !!(e && e.isConnected && getComputedStyle(e).display !== "none"); }, sel);
// The welcome screen (welcome-hero.js) no longer opens this flow (owner, 2026-12-18: "Use this after sign up is done",
// "Not at start"); it shows once after sign-up instead. Kept as a no-op so the sections below read as before.
const passWelcome = async () => {};
const tapField = (p) => p.mouse.click(p.viewportSize().width / 2, p.viewportSize().height * 0.55);
const waitFor = async (p, sel, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await has(p, sel)) return true; await p.waitForTimeout(150); } return false; };

// 0: no welcome before sign-in; it waits for after sign-up
{
  const p = await open({});
  await skipIntro(p);
  ok(await waitFor(p, "#ob2Root .obp-role") && !(await has(p, ".wh-root")), "before sign-in: straight to Who are you?, no welcome");
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 0b: after sign-up (onboarding.js asks SMD_OB2.welcomeAfter first): once per account, Get started carries on, Skip goes Home
{
  const p = await open({});
  await skipIntro(p);
  await p.evaluate(() => { window.SMD_AUTH = window.SMD_AUTH || {}; window.SMD_AUTH.currentUser = { uid: "t-new-1" }; window.__next = []; });
  const shown = await p.evaluate(() => window.SMD_OB2.welcomeAfter((s) => window.__next.push(s)));
  ok(shown === true && (await waitFor(p, "#smdWhPost .wh-root")), "welcome up after sign-up");
  const w = await p.evaluate(() => {
    const q = (s) => document.querySelector("#smdWhPost " + s), r = (s) => q(s) && q(s).getBoundingClientRect();
    const sk = r(".wh-skip"), nx = r(".wh-next"), t = q(".wh-title");
    return { title: t && t.textContent, skipRight: innerWidth - sk.right, skipTop: sk.top, skipH: sk.height, nextRight: innerWidth - nx.right, nextBottom: innerHeight - nx.bottom,
      nextH: nx.height, nextLeft: nx.left, nextText: q(".wh-next").textContent, letters: document.querySelectorAll("#smdWhPost .wh-ch").length,
      ring: getComputedStyle(q(".wh-ring")).animationName, cap: !!(q(".wh-gl") || q(".wh-drop svg")) };
  });
  ok(w.title === "Welcome toStewardMD!", "headline " + w.title);
  ok(w.skipRight < 30 && w.skipTop < 70 && w.skipH >= 44, "Skip top right, 44 px tall " + JSON.stringify(w));
  ok(w.nextRight < 40 && w.nextLeft < 40 && w.nextBottom < 80 && w.nextH >= 44 && w.nextText === "Get started", "wide Get started button at the bottom " + JSON.stringify(w));
  ok(w.letters > 15 && w.ring === "whSpin" && w.cap, "ring built and turning, capsule drawn");
  await p.screenshot({ path: "/tmp/welcome-after-signup.png" });
  await p.click("#smdWhPost .wh-next"); await p.waitForTimeout(700);
  ok(!(await has(p, "#smdWhPost")) && (await p.evaluate(() => window.__next.join(","))) === "false", "Get started closes it and carries on");
  ok((await p.evaluate(() => window.SMD_OB2.welcomeAfter(() => {}))) === false, "only once per account");
  await p.evaluate(() => { window.SMD_AUTH.currentUser = { uid: "t-new-2" }; window.__next = []; });
  ok(await p.evaluate(() => window.SMD_OB2.welcomeAfter((s) => window.__next.push(s))), "a new account sees it");
  await p.click("#smdWhPost .wh-skip"); await p.waitForTimeout(300);
  ok(!(await has(p, "#smdWhPost")) && (await p.evaluate(() => window.__next.join(","))) === "true", "Skip closes it and goes Home");
  await p.evaluate(() => { window.SMD_AUTH.currentUser = { uid: "t-known" }; localStorage.setItem("smd_ob2_returning", "1"); });
  ok((await p.evaluate(() => window.SMD_OB2.welcomeAfter(() => {}))) === false, "not after Sign in with a known account");
  await p.evaluate(() => { localStorage.removeItem("smd_ob2_returning"); localStorage.setItem("smd_welcome_hero", "0"); window.SMD_AUTH.currentUser = { uid: "t-new-3" }; });
  ok((await p.evaluate(() => window.SMD_OB2.welcomeAfter(() => {}))) === false, "flag off: never shown");
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 1 + 2
{
  const p = await open({});
  ok(!(await has(p, "#smdOb2Pre")), "not shown during the brand intro");
  await skipIntro(p); await passWelcome(p);
  ok(await waitFor(p, "#ob2Root .obp-role"), "who-are-you screen after the brand intro");
  ok(await has(p, "#smdOb2Pre button"), "Sign in shown on the who screen");
  const pos = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); return { right: innerWidth - r.right, top: r.top, h: r.height, z: getComputedStyle(document.getElementById("smdOb2Pre")).zIndex }; });
  ok(pos.right < 30 && pos.top < 40 && pos.h >= 41, "Sign in is top right, 44 CSS px tall (root zoom .95) " + JSON.stringify(pos));
  const hit = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.closest && !!e.closest("#smdOb2Pre"); });
  ok(hit, "Sign in is tappable above the who screen");
  await p.click("#smdOb2Pre button");
  await p.waitForTimeout(900);
  ok(!(await has(p, "#smdStory")) && !(await has(p, "#ob2Root")) && !(await has(p, "#smdOb2Pre")), "Sign in closes the onboarding at once");
  const ls = await p.evaluate(() => ({ done: sessionStorage.getItem("smd_ob2_pre_done"), ret: localStorage.getItem("smd_ob2_returning") }));
  ok(ls.done === "1" && ls.ret === "1", "marked done + returning " + JSON.stringify(ls));
  const disc = await p.evaluate(() => { const c = document.getElementById("splashAckCheckbox"); if (!c) return null; const r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && !!e; });
  ok(disc === true, "hands over to the disclaimer before sign-in (checkbox on screen)");
  await p.evaluate(() => sessionStorage.setItem("__seeded", "1"));
  await p.reload(); await skipIntro(p); await p.waitForTimeout(2500);
  ok(!(await has(p, "#smdStory")) && !(await has(p, "#smdOb2Pre")), "does not restart within the same run");
  ok((await p.evaluate(() => localStorage.getItem("smd_ob2_pre_done"))) === null, "nothing lasting marks it done before sign-in");
  // Owner 2026-12-05: until someone is signed in, a new app run (fresh sessionStorage) shows it again.
  await p.evaluate(() => sessionStorage.removeItem("smd_ob2_pre_done"));
  await p.reload(); await skipIntro(p); await p.waitForTimeout(2500);
  ok((await has(p, "#smdOb2Pre")) || (await has(p, "#ob2Root .wh-root")), "comes back on the next open while not signed in");
  await p.evaluate(() => { localStorage.setItem("stewardmd_account", JSON.stringify({ type: "google", email: "a@x.in", name: "A" })); sessionStorage.removeItem("smd_ob2_pre_done"); });
  await p.reload(); await skipIntro(p); await p.waitForTimeout(2500);
  ok(!(await has(p, "#smdOb2Pre")) && !(await has(p, "#smdStory")), "never shown once signed in");
  await p.evaluate(() => { localStorage.removeItem("stewardmd_account"); sessionStorage.setItem("smd_ob2_pre_done", "1"); });
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 3 + 4 + 5
{
  const p = await open({});
  await skipIntro(p); await passWelcome(p);
  ok(await waitFor(p, "#ob2Root .obp-role"), "who screen up (full path)");
  ok(!(await has(p, '#ob2Root [data-a="skipall"]')), "no Skip setup before sign-in");
  const overlap = await p.evaluate(() => { const a = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const h = document.querySelector("#ob2Root .ob2-prog").getBoundingClientRect(); return a.bottom > h.top; });
  ok(!overlap, "Sign in does not cover the progress bar");
  ok(await p.evaluate(() => document.querySelector('#ob2Root [data-a="who"]').disabled), "Continue waits for the role");
  await p.click('#ob2Root [data-a="prole"][data-v="resident"]'); await p.waitForTimeout(250);
  ok(await has(p, '#ob2Root [data-a="pspec"]'), "a PG resident is asked the specialty");
  ok(await p.evaluate(() => document.querySelector('#ob2Root [data-a="who"]').disabled), "Continue waits for the specialty");
  await p.click('#ob2Root [data-a="pspec"][data-v="General Surgery"]'); await p.waitForTimeout(200);
  await p.click('#ob2Root [data-a="who"]');
  ok(await waitFor(p, "#smdStory.ss-s_generalsurgery_resident"), "the general surgery resident story plays");
  ok(await has(p, "#smdOb2Pre button"), "Sign in shown on the story");
  // Through the story to its call to action.
  const lines0 = await p.evaluate(() => document.querySelector("#smdStory .ss-text").textContent);
  await p.waitForTimeout(4500);
  ok(await p.evaluate((t) => document.querySelector("#smdStory .ss-text").textContent === t, lines0), "no auto timer: the scene waits");
  ok(!(await has(p, "#smdStory .ss-next")) && !(await has(p, "#smdStory .ss-pair")), "no Next button and no Skip / Sign up pair (owner 2026-12-05)");
  ok(/Tap anywhere/.test(await p.evaluate(() => document.querySelector("#smdStory .ss-hint").textContent)), "the hint says tap anywhere");
  await tapField(p); await p.waitForTimeout(400);
  ok(await p.evaluate((t) => document.querySelector("#smdStory .ss-text").textContent !== t, lines0), "a tap anywhere moves to the next scene");
  for (let i = 0; i < 8 && !(await has(p, "#smdStory .ss-cta")); i++) { await tapField(p); await p.waitForTimeout(450); }
  ok(await waitFor(p, "#smdStory .ss-cta"), "story ends on its call to action");
  await p.waitForTimeout(900); await p.click("#smdStory .ss-cta");
  ok(await waitFor(p, '#smdDemo[data-demo="surgeon"]'), "the surgeon demo follows the story");
  const demoHit = await p.evaluate(() => { const r = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && e.closest("#smdOb2Pre")); });
  ok(demoHit, "Sign in shown and tappable on the demo");
  const dOverlap = await p.evaluate(() => { const a = document.querySelector("#smdOb2Pre button").getBoundingClientRect(); const h = document.querySelector("#smdDemo .k-bars").getBoundingClientRect(); return a.bottom > h.top; });
  ok(!dOverlap, "Sign in does not cover the demo's progress");
  // Play it: time-out, prophylaxis, the note.
  for (let i = 0; i < 4; i++) { await p.click(`#smdDemo [data-d="to"][data-v="${i}"]`); await p.waitForTimeout(120); }
  await p.click('#smdDemo [data-d="next"]'); await p.waitForTimeout(500);
  await p.click('#smdDemo [data-d="pick"][data-v="one"]'); await p.waitForTimeout(300);
  ok(await has(p, "#smdDemo .d-opt.right"), "the right prophylaxis turns teal");
  await p.click('#smdDemo [data-d="next"]'); await p.waitForTimeout(500);
  await p.click('#smdDemo [data-d="mic"]');
  ok(await waitFor(p, "#smdDemo .d-doc", 12000), "MaiK structures the spoken note");
  await p.click('#smdDemo [data-d="next"]'); await p.waitForTimeout(500);
  await p.click('#smdDemo [data-d="done"]');
  ok(await waitFor(p, "#ob2Root .obp-hero"), "the toolkit follows the demo");
  const hero = await p.evaluate(() => document.querySelector("#ob2Root .obp-hero b").textContent);
  ok(/SURG/i.test(hero), "a surgeon's first tool is SURGx: " + hero);
  // Every tool row has its own story; Sign in is the pill at the top right, nothing under the toolkit.
  const rows = await p.evaluate(() => [...document.querySelectorAll('#ob2Root [data-a="ptool"]')].map((b) => [b.dataset.v, !!b.querySelector(".obp-play")]));
  ok(rows.length >= 5 && rows.every((r) => r[1]), "every toolkit row has a Story button " + JSON.stringify(rows));
  ok(!(await has(p, '#ob2Root .ob2-pair')), "no Skip / Sign up pair under the toolkit");
  ok(await has(p, "#smdOb2Pre button"), "the Sign in pill shows on the toolkit");
  const glass = await p.evaluate(() => getComputedStyle(document.querySelector("#smdOb2Pre button")).backdropFilter || getComputedStyle(document.querySelector("#smdOb2Pre button")).webkitBackdropFilter);
  ok(/blur/.test(glass) && /saturate/.test(glass), "the Sign in pill is liquid glass: " + glass);
  await p.click('#ob2Root [data-a="ptool"][data-v="pglog"]');
  ok(await waitFor(p, "#smdStory.ss-f_pglog"), "tapping eLogbook plays its own story");
  ok(!(await has(p, "#smdStory .ss-pair")) && await has(p, "#smdOb2Pre button"), "the tool story: Sign in at the top right, no pair under it");
  for (let i = 0; i < 6 && !(await has(p, "#smdStory .ss-cta")); i++) { await tapField(p); await p.waitForTimeout(450); }
  ok(/toolkit/i.test(await p.evaluate(() => document.querySelector("#smdStory .ss-cta").textContent)), "the tool story goes back to the toolkit");
  await p.waitForTimeout(900); await p.click("#smdStory .ss-cta");
  // Owner 2026-12-05: every tool story is followed by a playable example of the tool.
  ok(await waitFor(p, '#smdDemo[data-demo="t_pglog"]'), "the eLogbook example follows its story");
  await p.click('#smdDemo [data-d="pr"][data-v="cvc"]'); await p.click('#smdDemo [data-d="ro"][data-v="s"]'); await p.click('#smdDemo [data-d="pgsave"]');
  await p.waitForTimeout(300); await p.click('#smdDemo [data-d="next"]'); await p.waitForTimeout(500); await p.click('#smdDemo [data-d="done"]'); await p.waitForTimeout(900);
  ok(await waitFor(p, "#ob2Root .obp-hero") && await p.evaluate(() => getComputedStyle(document.getElementById("ob2Root")).display !== "none"), "back on the toolkit after the example");
  await p.click('#ob2Root [data-a="tk"]'); await p.waitForTimeout(400);
  ok(await waitFor(p, "#ob2Root .obp-pro"), "Pro for their tools follows the toolkit");
  const pro = await p.evaluate(() => document.querySelector("#ob2Root .obp-pro").textContent);
  ok(/Scribe/.test(pro) && /eLogbook/.test(pro), "Pro lines fit a surgical resident: " + pro.slice(0, 120));
  await p.click('#ob2Root [data-a="profree"]'); await p.waitForTimeout(800);
  ok(!(await has(p, "#ob2Root")) && !(await has(p, "#smdOb2Pre")), "Continue free ends the pre-sign-in onboarding");
  const pre = await p.evaluate(() => JSON.parse(localStorage.getItem("smd_ob2_pre") || "null"));
  ok(pre && pre.role === "resident" && pre.speciality === "General Surgery", "role and specialty saved on the phone " + JSON.stringify(pre));
  ok((await p.evaluate(() => localStorage.getItem("smd_ob2_returning"))) === null, "not marked returning");
  // 4: signed in -> v2 starts at step 1 with the role set, no story or role screen again
  await p.evaluate(() => { window.SMD_AUTH = { currentUser: { uid: "u_test", getIdToken: () => Promise.resolve("x") } }; window.SMD_OB2.run(); });
  await p.waitForTimeout(800);
  const st = await p.evaluate(() => ({ role: !!document.querySelector('#ob2Root [data-a="role"][data-v="resident"][aria-pressed="true"]'), who: !!document.querySelector("#ob2Root .obp-role"), story: !!document.getElementById("smdStory"), job: document.querySelectorAll('#ob2Root [data-a="job"]').length }));
  ok(st.role && !st.who && !st.story && st.job > 0, "signed-in onboarding asks the job next, role kept " + JSON.stringify(st));
  // 5: sign-out event clears the pre flags
  await p.evaluate(() => { localStorage.setItem("smd_ob2_returning", "1"); window.dispatchEvent(new Event("smd:signout")); });
  const after = await p.evaluate(() => [localStorage.getItem("smd_ob2_pre_done"), localStorage.getItem("smd_ob2_pre"), localStorage.getItem("smd_ob2_returning")]);
  ok(after.every((x) => x === null), "signing out resets it for the next person");
  ok(p._errs.length === 0, "no page errors " + p._errs.join(" | "));
  await p.context().close();
}
// 7: the flag off brings back the shared story
{
  const p = await open({ smd_ob2_persona: "0" });
  await skipIntro(p); await passWelcome(p);
  ok(await waitFor(p, "#smdStory.ss-ob2"), "flag off: the shared story plays");
  ok(!(await has(p, "#ob2Root .obp-role")), "flag off: no who screen");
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
