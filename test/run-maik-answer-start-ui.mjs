/* The start of an answer stays on screen while it is written, and it is never folded (owner 2026-12-16), in the real app in headless Chrome.
 * USAGE: node test/run-maik-answer-start-ui.mjs   Screenshots: $CLAUDE_JOB_DIR/tmp maik-start-*.png */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8997/").replace(/\/?$/, "/");
const OUT = (process.env.CLAUDE_JOB_DIR ? process.env.CLAUDE_JOB_DIR + "/tmp" : "/tmp");
const PORT = 9417, userDir = OUT + "/maik-start-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8997"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu"], { stdio: "ignore", detached: true });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const shot = async (name) => { const r = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/maik-start-${name}.png`, Buffer.from(r.result.data, "base64")); };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };


try {
  let ver, tries = 0; while (tries++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_AI && window.SMD_MaiK)`) === true) { ready = true; break; } }
  ok(ready, "the app and MaiK load");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); try{localStorage.setItem("smd_druglink_ask","0")}catch(e){} return 1;`);
  await ev(`SMD_askMaik(""); return 1;`); await sleep(1200);
  const LONG = "Scrub typhus is a rickettsial infection.\n\n" + ["Clinical features", "Diagnosis", "Treatment", "Red flags"].map((h) => "## " + h + "\n" + Array.from({ length: 8 }, (_, i) => "- **Point " + (i + 1) + "** of " + h + ", with enough words in this line to wrap on a phone screen").join("\n")).join("\n\n");
  await ev(`window.__long=${JSON.stringify(LONG)}; SMD_AI.explainGrounded=function(){return Promise.resolve({text:__long,engine:"cloud"})};
    SMD_AI.explainGroundedStream=function(p,o,d){return new Promise(function(res){var n=0,t=setInterval(function(){n+=60;d(__long.slice(0,n));if(n>=__long.length){clearInterval(t);res({text:__long,engine:"cloud"})}},60)})}; return 1;`);
  const ask = (q) => ev(`document.getElementById("maikQ").value=${JSON.stringify(q)}; document.getElementById("maikSend").click(); return 1;`);
  const at = async () => JSON.parse(await ev(`var b=document.getElementById("maikBody"),y=[].slice.call(b.querySelectorAll(".maik-b.you")).pop(),a=[].slice.call(b.querySelectorAll(".maik-b.ai")).pop(),r=b.getBoundingClientRect();
    return JSON.stringify({you:y?Math.round(y.getBoundingClientRect().top-r.top):null,end:Math.round(b.scrollHeight-b.scrollTop-b.clientHeight),st:Math.round(b.scrollTop),len:a?a.textContent.length:0,live:!!b.querySelector(".maik-streaming"),done:!!(a&&a.querySelector(".maik-fb"))})`));
  const until = async (f) => { let s; for (let i = 0; i < 120; i++) { s = await at(); if (f(s)) return s; await sleep(100); } return s; };
  await ask("Explain scrub typhus in a tertiary hospital");
  let s = await until((x) => x.live && x.len > 200); ok(s.live && !s.done, "text shows while the answer is still being written " + JSON.stringify(s));
  s = await until((x) => x.live && x.len > 1500); ok(s.you >= -2 && s.you < 60 && s.end > 100, "while it streams the question and the start of the answer stay on screen " + JSON.stringify(s));
  await shot("streaming");
  s = await until((x) => x.done); await sleep(500); s = await at(); ok(s.you >= -2 && s.you < 60 && s.end > 200, "finished: still at the start, the rest is below " + JSON.stringify(s));
  ok(await ev(`return !document.querySelector("#maikBody .maik-more, #maikBody .maik-collapsed");`) === true, "no Show more button, the answer is open in full");
  await shot("finished");
  await ask("Explain leptospirosis in a tertiary hospital"); s = await until((x) => x.live && x.len > 1300); ok(s.you >= -2 && s.you < 60, "a second question moves to the top too " + JSON.stringify(s));
  await ev(`var b=document.getElementById("maikBody"); b.dispatchEvent(new Event("touchmove")); b.scrollTop+=300; return 1;`); await sleep(100); const moved = (await at()).st; await until((x) => x.done); await sleep(500); s = await at();
  ok(Math.abs(s.st - moved) < 3, "scrolling down while it writes is never undone " + moved + " -> " + s.st);
  await ev(`var b=document.getElementById("maikBody"); b.insertAdjacentHTML("beforeend",'<div class="maik-b ai"><div class="maik-collapsed" id="t_old" style="max-height:260px;overflow:hidden"><div style="height:600px"></div></div><button class="maik-more">Show more</button></div>'); return 1;`);
  ok(await ev(`return document.getElementById("t_old").offsetHeight>=600 && getComputedStyle(document.querySelector("#maikBody .maik-more")).display==="none";`) === true, "an old saved conversation opens in full as well");
} catch (e) { ok(false, "harness: " + (e && e.message)); }
try { process.kill(-chrome.pid); } catch {} if (serveProc) serveProc.kill();
console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit(fails ? 1 : 0);
