/* PrepNucleus first open v2 (prep-ob2.js) in the REAL app (headless Chrome over CDP), against the fixture bank in test/fixtures/prep.
 * What must hold (the owner's mobile prototype): screen 1 is the hook (PrepNucleus logo, mascot, quote) and who are you;
 * then specialty, group (+ SS target), pains, minutes 5/10/20, plan (18%), a real bank question from the chosen subject
 * (Cardiology for a Medicine PG on NEET SS, not oncology), habit time, finish (Start Day 1 lands on home); Skip moves on;
 * it is never shown again; a subject with no file says so; smd_prep_ob2=0 brings back the old onboarding.
 *
 * USAGE: node test/run-prep-ob2-ui.mjs   (SHOTS=<dir> saves screenshots, PN_LIGHT=1 light theme; CHROME=, PORT=, CHROME_PORT=)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-ob2-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium";
const FIX = "/test/fixtures/prep/";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8997"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [];
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
// Screenshots land on the final frame: finite animations (entrances, ring draw) are finished first; loops keep running.
const shotCall = async (p) => { await ev(`document.getAnimations().forEach(function (a) { try { var t = a.effect && a.effect.getTiming(); if (t && t.iterations !== Infinity) a.finish(); } catch (e) {} }); return 1;`); return call("Page.captureScreenshot", p); };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(150); } return false; };
const reqs = []; let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const text = (sel) => ev(`var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g," ").trim() : "";`);
const store = (expr) => ev(`var s=JSON.parse(localStorage.getItem("smd_prep_v1")||"{}"); return ${expr};`);
const shot = async (name) => { if (!process.env.SHOTS) return; await sleep(350); const r = await shotCall({ format: "png" }); if (r.result) fs.writeFileSync(join(process.env.SHOTS, "ob2-" + (process.env.PN_LIGHT ? "light-" : "") + name + ".png"), Buffer.from(r.result.data, "base64")); };
// An ISO date n days from today, local time.
const isoIn = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
// The fixture has no lessons: the lesson index is stubbed with one fixture module, so the plan can offer it.
const STUB_LESSONS = `if(window.PREP_LESSONS){PREP_LESSONS.index=function(){return Promise.resolve({v:1,modules:{"ana-brachial-plexus":{title:"Brachial plexus",minutes:5,steps:5}}});};} return 1;`;

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_QGEN=false; window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; try{localStorage.setItem("smd_prep_tests2","0"); localStorage.setItem("smd_ob_flow","0"); }catch(e){}` });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await ev(`try{localStorage.setItem("smd_prep","1"); localStorage.removeItem("smd_prep_v1"); localStorage.removeItem("smd_prep_arena");}catch(e){} indexedDB.deleteDatabase("prep-bank"); return 1;`);
  await call("Page.navigate", { url: BASE + "?prep=1" }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean);
  await ev(process.env.PN_LIGHT ? `if (!document.getElementById("pnNoTr")) { var t = document.createElement("style"); t.id = "pnNoTr"; t.textContent = "*{transition:none!important}"; document.head.appendChild(t); } document.body.classList.remove("dark"); return 1;` : `document.body.classList.add("dark"); return 1;`);


  const step = async (n) => until(`return !!document.querySelector("#smdPrep .o2-s${n}");`, 5000);
  const next = () => click("#smdPrep [data-act=p-o2-next]");
  const disabled = () => ev(`var b=document.querySelector("#smdPrep [data-act=p-o2-next]"); return !!(b && b.disabled);`);

  // ---- 1 / 9: the hook and who are you, on one screen (the mobile prototype)
  await ev(`PREP.open(); return 1;`);
  ok(await step(0), "the first plain open shows the v2 first screen");
  ok(await ev(`var i=document.querySelector("#smdPrep .app-lockup img"); return !!i && /logo-ob-/.test(i.src);`) === true, "it carries the PrepNucleus logo");
  ok(/PrepNucleus/.test(await text("#smdPrep .app-lockup b")) && /NEET PG · NEET SS · USMLE · PLAB · MRCP/.test(await text("#smdPrep .app-lockup span")), "PrepNucleus and the exam line");
  ok(!/StewardMD/.test(await text("#smdPrep .o2-app")), "no StewardMD branding");
  ok(await text("#smdPrep .stepcount") === "1 / 10", "1 / 10");
  ok(await ev(`return !!document.querySelector("#smdPrep .mascot") && !!document.querySelector("#smdPrep .social .stars");`) === true, "mascot and the quote");
  ok(await ev(`return document.querySelectorAll("#smdPrep [data-act=p-o2-stream]").length;`) === 4, "four streams on screen 1");
  ok(await ev(`return !document.getElementById("smdStory");`) === true, "the intro storyboard does not play over it");
  ok(await disabled() === true, "Continue waits for a stream");
  await shot("1-hook");
  await click('#smdPrep [data-act=p-o2-stream][data-v=pg]');
  ok(/You're in the PG Resident stream/.test(await text("#smdPrep .micro")), "the stream reads back");
  await shot("1-hook-picked");
  await next();

  // ---- 2 specialty
  ok(await step(1), "screen 2: specialty");
  ok(/PG specialty/.test(await text("#smdPrep h2")), "a PG is asked for the PG specialty");
  ok(await ev(`return !document.querySelector('#smdPrep [data-act=p-o2-spec][data-v=explore]');`) === true, "no Still exploring for a PG");
  await click('#smdPrep [data-act=p-o2-spec][data-v=medicine]');
  await shot("2-spec");
  await next();

  // ---- 3 group + SS target
  ok(await step(2), "screen 3: group");
  ok(await ev(`return document.querySelectorAll("#smdPrep [data-act=p-o2-group]").length;`) === 5, "five PG groups");
  await click('#smdPrep [data-act=p-o2-group][data-v=neet-ss]');
  ok(await disabled() === true, "an SS group waits for the SS target");
  await click('#smdPrep [data-act=p-o2-target][data-v="Cardiology"]');
  ok(await disabled() === false, "a target enables Continue");
  ok(/PG Resident · General Medicine · NEET SS · Cardiology/.test(await text("#smdPrep .micro")), "the route reads back: " + await text("#smdPrep .micro"));
  await shot("3-group");
  await next();

  // ---- 4 pains
  ok(await step(3), "screen 4: what trips you up");
  await click('#smdPrep [data-act=p-o2-pain][data-v="No time between duties"]');
  ok(/Your Week 1 will start with no time between duties/.test(await text("#smdPrep .note")), "Heard line");
  await shot("4-pain");
  await next();

  // ---- 5 minutes
  ok(await step(4), "screen 5: minutes");
  ok(await ev(`return Array.from(document.querySelectorAll("#smdPrep [data-act=p-o2-min]")).map(function(b){return b.getAttribute("data-v")}).join(",");`) === "5,10,20", "5, 10, 20");
  ok(await ev(`return !!document.querySelector('#smdPrep [data-act=p-o2-min][data-v="10"].sel .tag');`) === true, "10 pre-picked, Most popular");
  await click('#smdPrep [data-act=p-o2-min][data-v="20"]');
  ok(/Lock my 20-minute goal/.test(await text("#smdPrep [data-act=p-o2-next]")), "the button names the goal");
  await shot("5-min");
  await next();

  // ---- 6 why PrepNucleus
  ok(await step(5), "screen 6: why PrepNucleus");
  ok(await ev(`return document.querySelectorAll("#smdPrep .o2-why li").length;`) === 13, "thirteen features");
  for (const f of ["Nucleus360", "IQoach", "Focus timer that locks apps", "Boss battles", "We remind you"]) ok((await text("#smdPrep .o2-why")).includes(f), f);
  await shot("6-why");
  ok(/See my plan/.test(await text("#smdPrep [data-act=p-o2-next]")), "See my plan");
  await next();

  // ---- 7 plan
  ok(await step(6), "screen 7: the plan");
  ok(/NEET SS plan/.test(await text("#smdPrep h2")), "plan title names the group");
  ok(/18% already done/.test(await text("#smdPrep .plan")) && !/NSCLC/.test(await text("#smdPrep .plan")), "18%, and no oncology line for Cardiology");
  await shot("7-plan");
  await next();

  // ---- 7 question from the chosen subject
  ok(await step(7), "screen 8: the first question");
  ok(await store(`s.pl.ob2===1 && s.pl.exam==="neet-ss" && s.pl.min===20 && s.pl.target==="Cardiology" && s.exam==="neet-ss"`) === true, "the plan is saved before the question: " + await store(`JSON.stringify(s.pl)`));
  ok(await until(`return document.querySelectorAll("#smdPrep .qopt").length===4;`, 10000), "a four-option bank question loads");
  ok(/ss-cardiology/.test(await ev(`var o=PREP_OB2._o(); return o&&o.q&&o.q.it ? o.q.it._s : "";`)), "it comes from Cardiology");
  await shot("8-question");
  const right = await ev(`var o=PREP_OB2._o(); return o&&o.q&&o.q.it ? o.q.it.a : -1;`);
  await click(`#smdPrep [data-act=p-o2-ans][data-v="${right}"]`);
  ok(await until(`return !!document.querySelector("#smdPrep .explain.show") && !!document.querySelector("#smdPrep .qopt.correct") && !!document.querySelector("#smdPrep .streak");`, 3000), "Correct, the explanation and the streak");
  ok(await store(`Object.keys(s.mod||{}).some(function(k){return s.mod[k].t>0})`) === true, "the answer is recorded in the store");
  await shot("8-answered");
  await next();

  // ---- 8 habit time
  ok(await step(8), "screen 9: habit time");
  ok(/When will your\s*20 minutes happen/.test(await text("#smdPrep h2")), "names the goal");
  ok(await disabled() === true, "waits for a time");
  await click('#smdPrep [data-act=p-o2-time]:nth-child(3)');
  await shot("9-time");
  await next();

  // ---- 9 finish
  ok(await step(9), "screen 10: finish");
  ok(/See you 9 PM/.test(await text("#smdPrep .streak")), "Day 1 names the time");
  ok(await ev(`var s=document.querySelector("#smdPrep .skip"); return !!s && getComputedStyle(s).visibility==="hidden";`) === true, "no Skip on the last screen");
  await shot("10-finish");
  await click("#smdPrep [data-act=p-o2-start]");
  ok(await until(`return !!document.querySelector("#smdPrep .confetti.show i");`, 2000) || await ev(`return matchMedia("(prefers-reduced-motion: reduce)").matches;`) === true, "confetti");
  ok(await store(`s.pl.rem==="21:00"`) === true, "the reminder is saved");
  ok(await until(`return !!document.querySelector("#smdPrep .pl-hero");`, 8000), "Start Day 1 lands on home");
  await ev(`PREP.close&&PREP.close(); return 1;`); await sleep(400);
  await ev(`PREP.open(); return 1;`);
  ok(await until(`return !!document.querySelector("#smdPrep .pl-hero");`, 8000) && await ev(`return !document.querySelector("#smdPrep .o2-app");`) === true, "never shown again");

  // ---- MBBS, a subject with no file on the phone; Skip
  const fresh = async (extra) => { await ev(`localStorage.removeItem("smd_prep_v1"); ${extra || ""} return 1;`); await call("Page.navigate", { url: BASE + "?prep=1" }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean); await ev(`PREP.open(); return 1;`); await until(`return !document.querySelector(".smd-ld-cover");`, 8000); };
  await fresh();
  ok(await step(0), "a fresh store opens on screen 1 again");
  await click('#smdPrep [data-act=p-o2-stream][data-v=mbbs]'); await next();
  ok(/leaning towards/.test(await text("#smdPrep h2")) && await ev(`return !!document.querySelector('#smdPrep [data-act=p-o2-spec][data-v=explore]');`) === true, "MBBS: leaning towards, with Still exploring");
  await click('#smdPrep [data-act=p-o2-spec][data-v=paediatrics]'); await next();
  ok(await ev(`return document.querySelectorAll("#smdPrep [data-act=p-o2-group]").length;`) === 4, "four MBBS groups");
  await click("#smdPrep [data-act=p-o2-skip]");
  ok(await step(3), "Skip moves on without a group");
  await click("#smdPrep [data-act=p-o2-skip]"); await click("#smdPrep [data-act=p-o2-skip]"); await click("#smdPrep [data-act=p-o2-skip]"); await click("#smdPrep [data-act=p-o2-skip]");
  ok(await until(`return /needs a connection/.test(document.querySelector("#smdPrep .o2-app").textContent);`, 10000), "no Paediatrics file on this phone: says so, no stand-in from another subject");
  ok(await store(`s.pl.exam==="neet-pg" && s.pl.spec==="paediatrics" && s.pl.stream==="mbbs"`) === true, "the MBBS plan is saved: " + await store(`JSON.stringify(s.pl)`));
  await shot("8-offline");
  await click("#smdPrep [data-act=p-o2-back]");
  ok(await step(6), "Back returns to the plan");

  // ---- flag off: the old onboarding
  await fresh(`localStorage.setItem("smd_prep_ob2","0");`);
  ok(await until(`return /Which exam/.test((document.querySelector("#smdPrep .pl-q")||{}).textContent||"") && !document.querySelector("#smdPrep .o2-app");`, 8000), "smd_prep_ob2=0 brings back the old plan onboarding");
  await ev(`localStorage.removeItem("smd_prep_ob2"); return 1;`);

  ok(errors.length === 0, "no uncaught PrepNucleus error " + errors.join(" | "));
} catch (e) { console.log("FAIL harness: " + (e && e.stack || e)); fails++; }
finally { try { chrome.kill("SIGKILL"); } catch {} try { serveProc && serveProc.kill(); } catch {} }
console.log(fails ? fails + " FAILED" : "ALL PASS");
process.exit(fails ? 1 : 0);
