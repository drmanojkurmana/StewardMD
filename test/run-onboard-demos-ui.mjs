/* Headless: every persona demo (onboard-demos.js) plays to the end, right and wrong answers both work, and the
 * toolkit and Pro screens render for each family. SHOTS=<dir> saves a screenshot of every screen.
 * Run: node test/serve.mjs . 8963 & node test/run-onboard-demos-ui.mjs */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire("/usr/lib/node_modules/");
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8963/index.html";
const SHOTS = process.env.SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
// Signed in, onboarding done: the page stays quiet so the demos are driven directly.
await ctx.addInitScript(() => {
  localStorage.setItem("smd_consent", "1"); localStorage.setItem("smd_ob2_pre_done", "keep");
  localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",name:"Tester",email:"qa@example.test"}));
});
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
await p.goto(BASE); await p.waitForTimeout(3500);
let n = 0;
const shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-${name}.png` }); };
const tap = async (sel) => { await p.click(sel); await p.waitForTimeout(260); };
const next = async () => { await tap('#smdDemo [data-d="next"]'); await p.waitForTimeout(250); };
const has = (sel) => p.evaluate((s) => !!document.querySelector(s), sel);
const start = async (id) => {
  await p.evaluate((d) => { window.__dr = null; window.__ev = []; window.SMD_DEMOS.play(d, { track: (e, x) => window.__ev.push([e, x]) }).then((r) => { window.__dr = r; }); }, id);
  await p.waitForTimeout(500);
};
const finish = async (id) => {
  ok(await has("#smdDemo .k-end"), id + ": ends on what you just used");
  await shot(id + "-end");
  await tap('#smdDemo [data-d="done"]'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ r: window.__dr, gone: ![...document.querySelectorAll("#smdDemo")].some((x) => !x.closest(".smd-dust-ghost")), ev: window.__ev.map((x) => x[0]) }));
  ok(r.r && r.r.done && r.r.demo === id && r.gone, id + ": resolves done and closes");
  ok(r.ev[0] === "ob2_demo_view" && r.ev[r.ev.length - 1] === "ob2_demo_done", id + ": tracks view and done " + r.ev.join(","));
};

// intern: spot, act (never the antibiotic), hand over
await start("intern"); await shot("intern-1");
await tap('#smdDemo [data-d="pick"][data-v="2"]');
ok(await has('#smdDemo .d-num.bad'), "intern: qSOFA signs light up");
await shot("intern-1-done"); await next();
for (const v of ["cx", "abx"]) await tap(`#smdDemo [data-d="it"][data-v="${v}"]`);
await tap('#smdDemo [data-d="itc"]');
ok(await has('#smdDemo .d-row.wrong[data-v="abx"]') && await has('#smdDemo .d-row.miss[data-v="line"]'), "intern: starting an antibiotic yourself is marked wrong, missed steps shown");
await shot("intern-2"); await next();
await tap('#smdDemo [data-d="sb"][data-v="1"]');
ok(!(await p.evaluate(() => (window.SMD_DEMOS._s().d.sb || []).length)), "intern: out-of-order SBAR is refused");
for (let i = 0; i < 4; i++) await tap(`#smdDemo [data-d="sb"][data-v="${i}"]`);
await shot("intern-3"); await next(); await finish("intern");

// surgeon
await start("surgeon"); await shot("surgeon-1");
ok(await p.evaluate(() => document.querySelector('#smdDemo [data-d="next"]').disabled), "surgeon: next waits for the time-out");
for (let i = 0; i < 4; i++) await tap(`#smdDemo [data-d="to"][data-v="${i}"]`);
await shot("surgeon-1-done"); await next();
await tap('#smdDemo [data-d="pick"][data-v="post"]');
ok(await has('#smdDemo .d-opt.wrong[data-v="post"]') && await has('#smdDemo .d-opt.right[data-v="one"]'), "surgeon: a 5-day course is wrong; one dose before incision is right");
await shot("surgeon-2"); await next();
await tap('#smdDemo [data-d="mic"]'); await p.waitForTimeout(1500); await shot("surgeon-3-listening");
await p.waitForSelector("#smdDemo .d-doc", { timeout: 12000 }); await p.waitForTimeout(1800); await shot("surgeon-3-note");
await next(); await finish("surgeon");

// eye
await start("eye"); await shot("eye-1");
ok(await p.evaluate(() => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth === 1009); i.onerror = () => r(false); i.src = "/ophthalmos/learn/media/photos/dr-fundus-signs.webp"; })), "eye: the real fundus photo loads");
for (const v of ["red", "nv"]) await tap(`#smdDemo [data-d="eye"][data-v="${v}"]`);
await tap('#smdDemo [data-d="eyecheck"]');
ok(await has('#smdDemo .d-chip.miss[data-v="ex"]') && await has('#smdDemo .d-chip.extra[data-v="nv"]'), "eye: missed and extra findings marked");
await shot("eye-1-graded"); await next();
await tap('#smdDemo [data-d="pick"][data-v="mod"]'); await shot("eye-2"); await next(); await finish("eye");

// anaesthesia
await start("anaes"); await shot("anaes-0");
await tap('#smdDemo [data-d="pick"][data-v="eph"]');
ok(await has('#smdDemo .d-opt.right[data-v="phe"]'), "anaes: phenylephrine first for spinal hypotension");
await shot("anaes-0-answer"); await next(); await p.waitForTimeout(1000); await shot("anaes-1");
ok((await p.evaluate(() => document.getElementById("dPbw").textContent)) === "70.6", "anaes: PBW counts up to 70.6");
await tap('#smdDemo [data-d="pick"][data-v="420"]'); await shot("anaes-1-answer"); await next();
ok(await p.evaluate(() => document.querySelector('#smdDemo [data-d="next"]').disabled), "anaes: 700 mL is outside the safe zone");
await shot("anaes-2-unsafe");
await p.evaluate(() => { const i = document.getElementById("dVt"); i.value = "420"; i.dispatchEvent(new Event("input", { bubbles: true })); });
await p.waitForTimeout(300);
const an = await p.evaluate(() => ({ dis: document.querySelector('#smdDemo [data-d="next"]').disabled, nums: document.getElementById("dNums").textContent }));
ok(!an.dis && /24/.test(an.nums) && /14/.test(an.nums), "anaes: 420 mL gives plateau 24, driving 14 " + an.nums);
await shot("anaes-2-safe"); await next(); await finish("anaes");

// obstetrics
await start("obg"); await p.waitForTimeout(2800); await shot("obg-1");
await tap('#smdDemo [data-d="pick"][data-v="ok"]'); await next();
await tap('#smdDemo [data-d="pick"][data-v="late"]'); await p.waitForTimeout(2600); await shot("obg-2"); await next();
await tap('#smdDemo [data-d="pick"][data-v="s"]');
ok(await has('#smdDemo .d-opt.right[data-v="p"]'), "obg: pathological is the answer");
await shot("obg-3"); await next();
await tap('#smdDemo [data-d="pick"][data-v="wait"]');
ok(await has('#smdDemo .d-opt.right[data-v="oxy"]'), "obg: PPH, oxytocin and tranexamic acid first");
await shot("obg-4"); await next(); await finish("obg");

// paediatrics
await start("paeds"); await p.waitForTimeout(1100);
ok((await p.evaluate(() => document.getElementById("dMg").textContent)) === "210", "paeds: 14 kg x 15 = 210 mg");
await shot("paeds-1"); await next();
await tap('#smdDemo [data-d="pick"][data-v="8.75"]');
ok(await has('#smdDemo .d-opt.right[data-v="4.2"]'), "paeds: 4.2 mL is the volume");
await p.waitForTimeout(900); await shot("paeds-2"); await next();
await tap('#smdDemo [data-d="pick"][data-v="q6"]'); await shot("paeds-3"); await next(); await finish("paeds");

// student
await start("student"); await shot("student-1");
await tap('#smdDemo [data-d="pick"][data-v="a"]'); await shot("student-1-answer"); await next();
await tap('#smdDemo [data-d="jvp"][data-v="2"]');
ok(!(await has('#smdDemo [data-d="jvp"][aria-pressed="true"]')), "student: an out-of-order step is refused");
for (const v of [0, 1, 2, 3]) await tap(`#smdDemo [data-d="jvp"][data-v="${v}"]`);
ok(!(await p.evaluate(() => document.querySelector('#smdDemo [data-d="next"]').disabled)), "student: all four in order");
await shot("student-2"); await next(); await finish("student");

// clinic
await start("clinic"); await shot("clinic-1");
await tap('#smdDemo [data-d="call"]'); await p.waitForTimeout(500); await shot("clinic-1-called"); await next();
await tap('#smdDemo [data-d="rx"][data-v="tel"]'); await tap('#smdDemo [data-d="rx"][data-v="met"]'); await shot("clinic-2"); await next();
await tap('#smdDemo [data-d="fu"][data-v="14"]'); await tap('#smdDemo [data-d="send"]');
ok(await has("#smdDemo .d-sms") && await has("#smdDemo .d-toast"), "clinic: reminder preview and confirmation");
await shot("clinic-3"); await next(); await finish("clinic");

// skip, and unknown ids
// Owner 2026-12-05: no Skip button in the top row (a "<" chevron on later beats only); Escape still leaves.
await start("eye");
ok(!(await p.$('#smdDemo [data-d="skip"]')) && !(await p.$('#smdDemo .k-chev')), "no Skip, and no chevron on the first beat");
await p.keyboard.press("Escape"); await p.waitForTimeout(500);
ok(await p.evaluate(() => window.__dr && window.__dr.skipped && ![...document.querySelectorAll("#smdDemo")].some((x) => !x.closest(".smd-dust-ghost"))), "Escape closes a demo");
ok(await p.evaluate(() => window.SMD_DEMOS.play("nope").then((r) => r.unknown)), "an unknown demo resolves at once");

// The who, toolkit and Pro screens for each family (signed-in run, driven to each step).
const fams = [["student", ""], ["intern", ""], ["resident", "Ophthalmology"], ["resident", "Anaesthesiology"], ["consultant", "Obstetrics & Gynaecology"],
  ["resident", "Paediatrics"], ["consultant", "Internal Medicine"], ["resident", "Emergency Medicine"], ["clinic", "Dermatology, Venereology & Leprosy"], ["resident", "Orthopaedics"], ["consultant", "Radiodiagnosis"], ["mo", ""]];
await p.evaluate(() => { window.SMD_AUTH = { currentUser: { uid: "u_demo", getIdToken: () => Promise.resolve("x") } }; });
for (const [role, spec] of fams) {
  await p.evaluate(([r, s]) => {
    localStorage.removeItem("smd_ob2_done:u_demo"); localStorage.removeItem("smd_ob2_state:u_demo");
    localStorage.setItem("smd_ob2_state:u_demo", JSON.stringify({ v: 1, step: 11, role: r, speciality: s || null, practice: [], examMonth: "undecided", startedAt: Date.now() }));
    window.SMD_OB2.run();
  }, [role, spec]);
  await p.waitForTimeout(1400);
  const t = await p.evaluate(() => ({ hero: (document.querySelector("#ob2Root .obp-hero b") || {}).textContent, n: document.querySelectorAll("#ob2Root .obp-it").length, over: (document.querySelector("#ob2Root .ob2-over") || {}).textContent }));
  ok(t.hero && t.n >= 4, `${role} ${spec || ""}: toolkit ${t.over} -> ${t.hero} + ${t.n}`);
  await shot(`toolkit-${role}-${(spec || role).split(" ")[0].toLowerCase()}`);
  await p.evaluate(() => { document.getElementById("ob2Root").remove(); });
  await p.evaluate(() => { try { window.SMD_OB2._reset && window.SMD_OB2._reset(); } catch (e) {} });
  break;   // one signed-in render here; the rest go through the pre flow below
}
await ctx.close();

// Pre flow per family: who -> (story/demo aborted) -> toolkit -> Pro.
for (const [role, spec] of fams) {
  const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const q = await c2.newPage(); q.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  await q.goto(BASE); await q.waitForTimeout(1500);
  await q.evaluate(() => { const s = document.getElementById("introPosterSkip"); if (s) s.click(); });
  await q.waitForSelector("#ob2Root .obp-role", { timeout: 10000 });
  await q.click(`#ob2Root [data-a="prole"][data-v="${role}"]`); await q.waitForTimeout(250);
  if (spec) {
    const chip = await q.$(`#ob2Root [data-a="pspec"][data-v="${spec}"]`);
    if (chip) await chip.click(); else await q.evaluate((s) => { const P = window.SMD_OB2; document.querySelector('#ob2Root [data-a="pspecmore"]').click(); }, spec);
    if (!chip) { await q.waitForSelector(".ob2-sheet input"); await q.fill(".ob2-sheet input", spec.slice(0, 6)); await q.waitForTimeout(200); await q.click(`.ob2-sheet [data-p="${spec}"]`); }
    await q.waitForTimeout(250);
  }
  if (SHOTS && role === "resident" && spec === "Ophthalmology") await q.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-who.png` });
  await q.click('#ob2Root [data-a="who"]'); await q.waitForTimeout(1600);
  const story = await q.evaluate(() => (document.getElementById("smdStory") || {}).className || "");
  if (SHOTS && /p_eye|p_obg|p_anaes/.test(story)) { await q.waitForTimeout(1800); await q.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-story-${story.split(" ")[0]}.png` }); }
  await q.evaluate(() => window.SMD_STORY.abort());
  await q.waitForSelector("#ob2Root .obp-hero", { timeout: 8000 }); await q.waitForTimeout(1200);
  const t = await q.evaluate(() => ({ hero: document.querySelector("#ob2Root .obp-hero b").textContent, list: [...document.querySelectorAll("#ob2Root .obp-it b")].map((x) => x.textContent) }));
  ok(t.list.length >= 4, `${role} ${spec}: ${t.hero} > ${t.list.join(", ")} (${story})`);
  await q.screenshot({ path: SHOTS ? `${SHOTS}/${String(++n).padStart(2, "0")}-toolkit-${role}-${(spec || role).split(/[ ,]/)[0].toLowerCase()}.png` : "/dev/null" }).catch(() => {});
  await q.click('#ob2Root [data-a="tk"]'); await q.waitForTimeout(900);
  ok(await q.evaluate(() => document.querySelectorAll("#ob2Root .obp-pro li").length === 3), `${role} ${spec}: three Pro lines`);
  if (SHOTS && (role === "student" || spec === "Ophthalmology" || role === "clinic")) await q.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-pro-${role}.png` });
  await c2.close();
}
ok(errs.length === 0, "no page errors " + errs.join(" | "));
await b.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
