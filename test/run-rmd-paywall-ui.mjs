/* ResearchMD plans sheet (2026-12-28), driven in a REAL headless Chrome.
 * Opens research-paywall.js on test/fixtures/rmd-paywall.html: answers the three onboarding questions,
 * checks the goal-date headline, the chart line draw, the count-up, plan switching, the per-paper
 * prices, the everyday line, the honest fine print and the buy call; then the free-preview sheet and
 * the reduced-motion still frame. Screenshots go to OUT_DIR.
 * USAGE: node test/run-rmd-paywall-ui.mjs   (BASE / CHROME_BIN overridable) */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8977/").replace(/\/?$/, "/");
const PAGE = BASE + "test/fixtures/rmd-paywall.html";
const PORT = 9399;
const OUT = process.env.OUT_DIR || "/tmp/rmd-paywall-ui";
const userDir = (process.env.TMPDIR || "/tmp") + "/rmd-paywall-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8977"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
mkdirSync(OUT, { recursive: true });
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=390,844"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "__ERR:"+String(x&&x.message||x)}})()`, returnByValue: true, awaitPromise: true });
  return r.result && r.result.result ? r.result.result.value : null;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const text = () => ev(`var p=document.getElementById("rmdPay"); return p ? p.innerText : null;`);
const tap = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "__ERR:no target"; b.click(); return 1;`);
async function shot(name) {
  const r = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  const f = join(OUT, name + ".png"); writeFileSync(f, Buffer.from(r.result.data, "base64")); console.log("     screenshot " + f);
}
async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const j = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      ws = new WebSocket(j.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      return true;
    } catch { await sleep(300); }
  }
  return false;
}
async function load() {
  await call("Page.navigate", { url: PAGE });
  for (let i = 0; i < 40; i++) { await sleep(150); if (await ev(`return !!window.SMD_RMD_PAYWALL`) === true) return true; }
  return false;
}

try {
  if (!await connect()) throw new Error("could not attach to Chrome");
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  ok(await load(), "research-paywall.js loaded");
  await ev(`localStorage.clear(); return 1;`);

  // First open: onboarding questions.
  await ev(`SMD_RMD_PAYWALL.onBlock({ reason: "no_plan", kind: "study", error: { message: "Writing papers needs a ResearchMD plan." } }); return 1;`);
  await sleep(700);
  ok(/Let’s plan your next paper/.test(String(await text())), "first open asks the three questions");
  ok(await ev(`return document.querySelectorAll('#rmdPay .rp-pill').length`) === 13, "13 answer pills");
  await shot("01-onboarding");
  await tap(`[data-q="stage"][data-v="pg2"]`); await tap(`[data-q="deadline"][data-v="6"]`); await tap(`[data-q="past"][data-v="1"]`);
  ok(await ev(`return document.querySelector('[data-q="deadline"][data-v="6"]').getAttribute("aria-checked")`) === "true", "a tapped answer is selected");
  await tap(`[data-act="goal"]`);
  await sleep(1500);
  const t = String(await text());
  const m6 = await ev(`var d=new Date();d.setDate(1);d.setMonth(d.getMonth()+6);return ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getMonth()]+" "+d.getFullYear();`);
  ok(t.includes("Your paper, ready to submit by " + m6), "goal-date headline: " + m6);
  ok(/Writing papers needs a ResearchMD plan/.test(t), "server message shown");
  ok(!/publish(ed)? by|guarantee/i.test(t), "never promises publication");
  ok(JSON.parse(await ev(`return localStorage.getItem("smd_rmd_goal")`)).deadline === "6", "answers saved on the phone");
  ok(await ev(`return document.querySelector('[aria-checked="true"][data-plan]').getAttribute("data-plan")`) === "publisher", "a study preselects Publisher");
  ok(/Best value/.test(t) && /₹176 a study · ₹88 a case report/.test(t), "Publisher per-paper price and Best value");
  ok(/₹499 a study · ₹250 a case report/.test(t), "Researcher per-paper price");
  ok(/₹200 a case report · short papers only/.test(t), "Starter per-paper price");
  ok(/Statisticians often charge ₹3,000 to ₹10,000/.test(t), "thesis anchor");
  ok(await ev(`return document.querySelector('[data-count="by"]').textContent`) === "30", "Publisher by-date count: 5 a month x 6 = 30");
  ok(await ev(`return document.querySelector('[data-count="today"]').textContent`) === "1", "today count from the answer");
  ok(await ev(`return getComputedStyle(document.querySelector('#rmdPay .rp-plan')).strokeDashoffset`) === "0px", "chart line has drawn");
  ok(/Start my first paper · ₹879 a month/.test(t), "CTA names the price");
  ok(/₹29 a day\. Less than a cold drink\./.test(t), "everyday line from SMD_PRO.everydayFor");
  ok(/does not renew on its own/.test(t) && !/remind/i.test(t), "honest fine print, no reminder promise");
  ok(!/—/.test(t), "no em-dash");
  const fits = await ev(`var s=document.querySelector('#rmdPay .rp-sheet');return s.scrollWidth<=s.clientWidth+1`);
  ok(fits === true, "no horizontal overflow at 390 px");
  await shot("02-plans-publisher");

  await tap(`[data-plan="researcher"]`); await sleep(1200);
  ok(await ev(`return document.querySelector('[data-count="by"]').textContent`) === "6", "switching to Researcher recounts to 6");
  ok(/Start my first paper · ₹499 a month/.test(String(await text())), "CTA follows the plan");
  await tap(`[data-act="buy"]`);
  ok(await ev(`return JSON.stringify(window.__bought)`) === '{"rmdPlan":"researcher"}', "buy sends { rmdPlan }");
  await tap(`[data-plan="thesis"]`); await sleep(300);
  ok(/Paid once\. It does not renew\./.test(String(await text())), "thesis pass fine print");
  await tap(`[data-act="close"]`); await sleep(600);
  ok(await ev(`return !document.getElementById("rmdPay")`) === true, "Not now closes the sheet");

  // Free preview.
  await ev(`SMD_RMD_PAYWALL.onPreview({ preview: true, draft: { title: "Serum vitamin D and 28-day mortality in septic shock", sections: { introduction: "Septic shock remains a leading cause of death in Indian ICUs, and low vitamin D is common in critically ill adults." } }, previewStats: { words: 2140, shownWords: 140, sections: 7, references: 24 } }); return 1;`);
  await sleep(1400);
  const pt = String(await text());
  ok(/Serum vitamin D and 28-day mortality/.test(pt) && /2,000 more words · 7 sections · 24 references written and waiting/.test(pt), "preview card with counts");
  await shot("03-free-preview");

  // Dark mode + reduced motion.
  await ev(`SMD_RMD_PAYWALL.close(); document.body.classList.add("dark"); return 1;`); await sleep(500);
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`SMD_RMD_PAYWALL.open({ kind: "short" }); return 1;`); await sleep(500);
  ok(await ev(`return document.querySelector('[data-count="by"]').textContent`) === "12", "reduced motion: final number at once (Starter 2 x 6)");
  ok(await ev(`return getComputedStyle(document.querySelector('#rmdPay .rp-sheet')).transitionProperty`) === "opacity", "reduced motion: sheet does not slide");
  await shot("04-dark-reduced-motion");

  console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN");
  process.exitCode = fails ? 1 : 0;
  ws.close();
} catch (e) { console.error("HARNESS ERROR:", e.message); process.exitCode = 2; }
finally { chrome.kill("SIGKILL"); if (serveProc) serveProc.kill("SIGKILL"); }
