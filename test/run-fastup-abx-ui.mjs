/* FASTUP abx-redesign.js in the real app (headless Chrome): with smd_fastup on, the classic antibiotic screen is
 * still enhanced (system picker boxes, Simple|Advanced segment), a picker button added anywhere is enhanced, and
 * DOM changes outside the classic screen no longer re-run the enhancer (which forces style and layout).
 * USAGE: node test/run-fastup-abx-ui.mjs   (CHROME=/path/to/chrome)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const PORT = Number(process.env.PORT || 9072), CDP = Number(process.env.CDP_PORT || 9472);
const server = spawn("node", [repo + "test/serve.mjs", repo, String(PORT)], { stdio: "ignore" });
const flags = ["--headless=new", `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/fastup-abx-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"];
if (process.getuid && process.getuid() === 0) flags.push("--no-sandbox");
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", flags, { stdio: "ignore" });
let ws, sid, id = 0, failures = 0; const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => { const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; };
const ok = (pass, label) => { console.log(`${pass ? "PASS" : "FAIL"} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 30000) => { for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; };
const CLEAR = `['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove())`;

async function open(qs) {
  await call("Page.navigate", { url: `http://localhost:${PORT}/${qs}` });
  await sleep(500);
  await until("document.readyState === 'complete' && !!window.SMD_FASTUP");
  await sleep(2500);                                   // abx-redesign re-runs at 300, 900 and 2000 ms
  await ev(CLEAR);
}
// counts getComputedStyle calls made by abx-redesign's runAll (classicMode) after 30 unrelated nodes are added
const STORM = `(async()=>{let n=0;const g=getComputedStyle;window.getComputedStyle=function(){n++;return g.apply(this,arguments)};
  for(let i=0;i<30;i++){const d=document.createElement('div');d.className='fu-storm';document.body.appendChild(d);await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));}
  await new Promise(r=>setTimeout(r,200));window.getComputedStyle=g;document.querySelectorAll('.fu-storm').forEach(e=>e.remove());return n})()`;
const ENH = `(()=>{const b=[...document.querySelectorAll('.system-picker-btn')];return JSON.stringify({btns:b.length,boxed:b.filter(x=>x.getAttribute('data-abx-box')==='1').length,seg:!!document.querySelector('#modeSwitchRow .abx-modeseg'),mark:(document.getElementById('modeSwitchBtn')||document.getElementById('modeSwitchRow')||{getAttribute(){return null}}).getAttribute('data-abx-seg')})})()`;
const ADD = (host) => `(async()=>{const h=${host};const b=document.createElement('div');b.className='system-picker-btn fu-probe';b.innerHTML='<span class="system-picker-icon">x</span><span>Respiratory</span>';h.appendChild(b);
  await new Promise(r=>setTimeout(r,400));const ok=b.getAttribute('data-abx-box')==='1'&&!!b.querySelector('.abx-sys-cap');b.remove();return ok})()`;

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
    const e = JSON.parse(await ev(ENH));
    const storm = await ev(STORM);
    const inShell = await ev(ADD("document.getElementById('simpleInputArea')||document.querySelector('.shell')"));
    const outside = await ev(ADD("document.body"));
    res[name] = { ...e, storm, inShell, outside };
    console.log(`  ${name}:`, JSON.stringify(res[name]));
  }
  const a = res.off, b = res.on;
  ok(b.btns === a.btns && b.boxed === a.boxed, `system picker boxes enhanced the same (${b.boxed}/${b.btns} vs ${a.boxed}/${a.btns})`);
  ok(b.seg === a.seg && b.mark === a.mark, "Simple|Advanced segment and toggle mark the same");
  ok(a.inShell && b.inShell, "a picker button added in the classic screen is enhanced (off and on)");
  ok(a.outside && b.outside, "a picker button added outside the classic screen is enhanced (off and on)");
  ok(a.storm > 0, `flag off: 30 unrelated DOM changes re-ran the enhancer (getComputedStyle x${a.storm})`);
  ok(b.storm < a.storm, `flag on: unrelated DOM changes no longer re-run it (getComputedStyle x${b.storm} vs x${a.storm})`);
} catch (e) { console.log("ERROR", e.message); failures++; }
finally { console.log(failures ? `${failures} FAILURE(S)` : "ALL PASS"); try { ws && ws.close(); } catch {} chrome.kill(); server.kill(); process.exit(failures ? 1 : 0); }
