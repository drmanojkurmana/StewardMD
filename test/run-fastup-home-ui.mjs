/* FASTUP home.js tile-icon check in the real app (headless Chrome): with smd_fastup on, a burst of
 * transitionend/animationend events costs one foreground check (getComputedStyle + elementFromPoint) instead of
 * one per frame, and the Home icons still pause under the MaiK sheet and resume after it, as with the flag off.
 * USAGE: node test/run-fastup-home-ui.mjs   (CHROME=/path/to/chrome)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const PORT = Number(process.env.PORT || 9073), CDP = Number(process.env.CDP_PORT || 9473);
const server = spawn("node", [repo + "test/serve.mjs", repo, String(PORT)], { stdio: "ignore" });
const flags = ["--headless=new", `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/fastup-home-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"];
if (process.getuid && process.getuid() === 0) flags.push("--no-sandbox");
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", flags, { stdio: "ignore" });
let ws, sid, id = 0, failures = 0; const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => { const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; };
const ok = (pass, label) => { console.log(`${pass ? "PASS" : "FAIL"} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 30000) => { for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; };
const CLEAR = `['introPoster','splash','accountGate','introOverlay','smdBootSplash','disclaimerModal'].forEach(k=>document.getElementById(k)?.remove())`;
async function open(qs) {
  await call("Page.navigate", { url: `http://localhost:${PORT}/${qs}` });
  await sleep(500);
  await until("document.readyState === 'complete' && !!window.SMD_FASTUP && !!document.getElementById('homeV2')");
  await sleep(2500);
  await ev(CLEAR);
  await sleep(300);
}
// 40 animationend events over ~40 frames; count elementFromPoint calls (one per foreground check)
const STORM = `(async()=>{let n=0;const f=document.elementFromPoint;document.elementFromPoint=function(){n++;return f.apply(this,arguments)};
  for(let i=0;i<40;i++){document.body.dispatchEvent(new AnimationEvent('animationend',{bubbles:true}));await new Promise(r=>requestAnimationFrame(()=>r()));}
  await new Promise(r=>setTimeout(r,400));document.elementFromPoint=f;return n})()`;
const STILL = `document.getElementById('homeV2').classList.contains('hv-still')`;
const PAUSE = `(async()=>{document.body.classList.add('maik-open');document.body.dispatchEvent(new TransitionEvent('transitionend',{bubbles:true}));
  await new Promise(r=>setTimeout(r,500));const a=document.getElementById('homeV2').classList.contains('hv-still');
  document.body.classList.remove('maik-open');document.body.dispatchEvent(new TransitionEvent('transitionend',{bubbles:true}));
  await new Promise(r=>setTimeout(r,500));return JSON.stringify([a,document.getElementById('homeV2').classList.contains('hv-still')])})()`;

try {
  let v; for (let i = 0; i < 80; i++) { try { v = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(250); } }
  ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const t = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: t.result.targetId, flatten: true })).result.sessionId;
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const res = {};
  for (const [name, qs] of [["off", "?fastup=0"], ["on", "?fastup=1"]]) {
    await open(qs);
    const still0 = await ev(STILL);
    const storm = await ev(STORM);
    const pause = JSON.parse(await ev(PAUSE));
    res[name] = { still0, storm, pause };
    console.log(`  ${name}:`, JSON.stringify(res[name]));
  }
  const a = res.off, b = res.on;
  ok(a.still0 === b.still0, `icon pause state after boot is the same off and on (${a.still0})`);
  ok(a.pause[0] === true && b.pause[0] === true, "MaiK sheet open: icons pause (off and on)");
  ok(a.pause[1] === false && b.pause[1] === false, "MaiK sheet closed: icons animate again (off and on)");
  ok(a.storm >= 10, `flag off: 40 animation ends cost x${a.storm} foreground checks`);
  ok(b.storm <= 2, `flag on: the burst costs x${b.storm} (one after it settles)`);
} catch (e) { console.log("ERROR", e.message); failures++; }
finally { console.log(failures ? `${failures} FAILURE(S)` : "ALL PASS"); try { ws && ws.close(); } catch {} chrome.kill(); server.kill(); process.exit(failures ? 1 : 0); }
