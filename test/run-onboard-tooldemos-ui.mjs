/* Headless: every tool example (onboard-demos.js "t_<tool>", owner 2026-12-05 "every storyboard should have a wow
 * example") plays to the end; sliders update the figures in place without ending the drag; the toolkit orders the
 * tools with examples by wow factor and labels them "Try it". SHOTS=<dir> saves a screenshot of every screen.
 * Run: node test/serve.mjs . 8963 & node test/run-onboard-tooldemos-ui.mjs */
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
const txt = (sel) => p.evaluate((s) => (document.querySelector(s) || {}).textContent || "", sel);
const disabled = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return !e || e.disabled; }, sel);
const slide = async (id, v) => p.evaluate(([id, v]) => { const i = document.getElementById(id); i.value = String(v); i.dispatchEvent(new Event("input", { bubbles: true })); return i === document.getElementById(id); }, [id, v]);
const start = async (id) => {
  await p.evaluate((d) => { window.__dr = null; window.SMD_DEMOS.play(d, {}).then((r) => { window.__dr = r; }); }, id);
  await p.waitForTimeout(500);
};
const finish = async (id) => {
  ok(await has("#smdDemo .k-end"), id + ": ends on what you just used");
  await shot(id + "-end");
  await tap('#smdDemo [data-d="done"]'); await p.waitForTimeout(500);
  ok(await p.evaluate((id) => window.__dr && window.__dr.done && window.__dr.demo === id, id), id + ": resolves done");
};

const ids = await p.evaluate(() => window.SMD_DEMOS.tools);
ok(Array.isArray(ids) && ids.length === 11, "11 tool examples registered " + JSON.stringify(ids));

// Scan Meds
await start("t_interactions"); await shot("interactions-1");
ok(await disabled('#smdDemo [data-d="next"]'), "interactions: waits for every strip");
for (const v of ["w", "m", "a"]) await tap(`#smdDemo [data-d="scan"][data-v="${v}"]`);
ok(/WARFARIN 5 mg/.test(await txt("#smdDemo .d-list")) && /METRONIDAZOLE/.test(await txt("#smdDemo .d-list")), "interactions: brands read as generics");
await shot("interactions-2"); await next();
ok(/Major/.test(await txt("#smdDemo .d-pair.bad")) && /Warfarin \+ Metronidazole/.test(await txt("#smdDemo .d-pair.bad")), "interactions: the warfarin and metronidazole pair is flagged");
await shot("interactions-3"); await next(); await finish("t_interactions");

// Code Blue
await start("t_codeblue"); await shot("codeblue-1");
await tap('#smdDemo [data-d="cbgo"]'); await p.waitForTimeout(1300);
ok(/^0\d:0[1-9]$/.test((await txt("#dCbClock")).trim()), "codeblue: the clock runs " + (await txt("#dCbClock")));
ok(await disabled('#smdDemo [data-d="next"]'), "codeblue: the record waits for the first adrenaline");
await tap('#smdDemo [data-d="adr"]'); await tap('#smdDemo [data-d="rc"]'); await p.waitForTimeout(700);
ok(/Next adrenaline window opens in 0[23]:/.test(await txt("#dCbNext")), "codeblue: counts down to the next dose " + (await txt("#dCbNext")));
ok((await p.evaluate(() => document.querySelectorAll("#smdDemo .d-log > div").length)) === 2, "codeblue: both events logged");
await shot("codeblue-2"); await next();
ok(/Adrenaline 1 mg IV/.test(await txt("#smdDemo .d-doc")), "codeblue: the record holds the dose");
await p.waitForTimeout(1600); await shot("codeblue-3"); await next();
ok(await p.evaluate(() => { const v = document.querySelector("#smdDemo .d-vid video"); return !!v && v.muted && v.hasAttribute("playsinline") && /watch-cpr\.mp4$/.test(v.getAttribute("src")); }), "codeblue: the Apple Watch film plays inline, muted");
ok(await p.evaluate(async () => (await fetch("assets/codeblue/watch-cpr.mp4", { method: "HEAD" })).ok), "codeblue: the film is served");
await p.waitForTimeout(1200); await shot("codeblue-4"); await next(); await finish("t_codeblue");

// Dictate
await start("t_dictate"); await shot("dictate-1");
await tap('#smdDemo [data-d="wrmic"]'); await p.waitForTimeout(4200);
ok(/ASSESSMENT/.test(await txt("#smdDemo .d-doc")), "dictate: the spoken note comes back structured");
await shot("dictate-2"); await next(); await finish("t_dictate");

// Electrolytes
await start("t_electrolytes"); await shot("electrolytes-1");
ok(await slide("dNa", 125), "electrolytes: the slider survives an input event (no re-render under the finger)");
ok(/7 mmol\/L/.test(await txt("#smdDemo .d-res")) && /Within the limit/.test(await txt("#smdDemo .d-res")), "electrolytes: a rise of 7 is within the limit");
await slide("dNa", 128);
ok(/At the upper limit/.test(await txt("#smdDemo .d-res")), "electrolytes: 10 is the upper limit");
await slide("dNa", 131);
ok(/Too fast/.test(await txt("#smdDemo .d-res")), "electrolytes: 13 is too fast");
ok(/131 mmol\/L/.test(await txt("#smdDemo .k-sl label")), "electrolytes: the label follows the slider");
await shot("electrolytes-2"); await next(); await finish("t_electrolytes");

// Insulin
await start("t_insulin");
await slide("dW", 70);
ok(/7 units\/hour/.test(await txt("#smdDemo .d-res")) && /7 mL\/hour/.test(await txt("#smdDemo .d-res")), "insulin: 0.1 units/kg/hour at 70 kg");
await shot("insulin-1"); await next();
await tap('#smdDemo [data-d="pick"][data-v="stop"]');
ok(await has('#smdDemo .d-opt.right[data-v="glu"]') && await has('#smdDemo .d-opt.wrong[data-v="stop"]'), "insulin: stopping the insulin is wrong, glucose is right");
await shot("insulin-2"); await next(); await finish("t_insulin");

// Dose calculator
await start("t_dosecalc");
ok(await disabled('#smdDemo [data-d="next"]'), "dosecalc: waits for the weight");
await slide("dVw", 80);
ok(!(await has("#smdDemo .smd-skel-host")), "dosecalc: no result line is mistaken for a loading placeholder (skeletons.js)");
ok(/2000 mg/.test(await txt("#smdDemo .d-res")) && /3\.5 hours/.test(await txt("#smdDemo .d-res")), "dosecalc: 25 mg/kg at 80 kg is 2000 mg over 3.5 hours (10 mg/min or less)");
await slide("dVw", 140);
ok(/3000 mg/.test(await txt("#smdDemo .d-res")), "dosecalc: capped at 3 g");
ok(!(await disabled('#smdDemo [data-d="next"]')), "dosecalc: the button turns on in place");
await shot("dosecalc-1"); await next(); await finish("t_dosecalc");

// Calculators
await start("t_calculators");
for (const v of ["u", "b", "a"]) await tap(`#smdDemo [data-d="cu"][data-v="${v}"]`);
await tap('#smdDemo [data-d="cugo"]');
ok(/3 of 5/.test(await txt("#smdDemo .d-res")) && /You scored it right/.test(await txt("#smdDemo .d-res")), "calculators: CURB-65 3, scored right");
await shot("calculators-1"); await next(); await finish("t_calculators");

// Drugs
await start("t_drugmenu");
for (const v of ["dolo", "pan", "aug", "eco"]) await tap(`#smdDemo [data-d="br"][data-v="${v}"]`);
ok(/CLAVULANIC ACID 125 mg/.test(await txt("#smdDemo .d-list")), "drugmenu: Augmentin 625 reads as amoxicillin with clavulanic acid");
await shot("drugmenu-1"); await next(); await finish("t_drugmenu");

// eLOGBook
await start("t_pglog");
ok(await disabled('#smdDemo [data-d="pgsave"]'), "pglog: save waits for procedure and role");
await tap('#smdDemo [data-d="pr"][data-v="cvc"]'); await tap('#smdDemo [data-d="ro"][data-v="s"]'); await tap('#smdDemo [data-d="pgsave"]');
ok(await has("#smdDemo .d-toast"), "pglog: saved and sent for sign-off");
await shot("pglog-1"); await next(); await finish("t_pglog");

// Search ICD
await start("t_icdsearch");
for (const v of ["t2", "ht", "cap"]) await tap(`#smdDemo [data-d="icd"][data-v="${v}"]`);
ok(/E11/.test(await txt("#smdDemo .d-list")) && /I10/.test(await txt("#smdDemo .d-list")) && /J18\.9/.test(await txt("#smdDemo .d-list")), "icdsearch: E11, I10, J18.9");
await shot("icdsearch-1"); await next(); await finish("t_icdsearch");

// FollowCare
await start("t_followcare");
await tap('#smdDemo [data-d="fu"][data-v="14"]'); await tap('#smdDemo [data-d="send"]');
ok(await has("#smdDemo .d-sms") && await has("#smdDemo .d-toast"), "followcare: reminder preview and confirmation");
await shot("followcare-1"); await next(); await finish("t_followcare");

// Toolkit: tools with an example first, by wow factor, labelled "Try it".
const order = await p.evaluate(() => {
  const P = window.SMD_PERSONA, list = [{ act: "followcare" }, { act: "askai" }, { act: "interactions" }, { act: "antibiogram" }, { act: "dosecalc" }];
  return P.wowOrder(list).map((t) => t.act);
});
ok(JSON.stringify(order) === JSON.stringify(["antibiogram", "interactions", "dosecalc", "followcare", "askai"]), "toolkit: ordered by wow factor " + order.join(","));
ok(await p.evaluate(() => window.SMD_PERSONA.hasExample("codeblue") && !window.SMD_PERSONA.hasExample("askai")), "toolkit: knows which tools have an example");
ok(await p.evaluate(() => { const P = window.SMD_PERSONA; return [["student", ""], ["resident", "Ophthalmology"], ["consultant", "Dermatology, Venereology & Leprosy"], ["clinic", ""], ["mo", ""]].every(([r, s]) => P.toolsFor(r, s).indexOf("codeblue") > -1 && P.toolsFor(r, s).indexOf("codeblue") < 7); }), "toolkit: Code Blue is in every toolkit, within the seven shown");

ok(errs.length === 0, "no page errors " + errs.join(" | "));
await b.close();
console.log(fails ? fails + " FAILED" : "ALL PASS");
process.exit(fails ? 1 : 0);
