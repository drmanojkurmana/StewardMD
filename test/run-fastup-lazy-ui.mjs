/* FASTUP 1.2 in the real app (headless Chrome, phone size): ResearchMD loads on first open.
 *   flag off: every ResearchMD script is on the page at boot (the old behaviour);
 *   flag on (?fastuplazy=1): none at boot, the Home tile still shows the ResearchMD mark, tapping it opens
 *   ResearchMD (71 scripts, in order), a second open adds nothing, and the stub surface is gone.
 * USAGE: node test/run-fastup-lazy-ui.mjs   (CHROME=/path/to/chrome)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const PORT = Number(process.env.PORT || 9071), CDP = Number(process.env.CDP_PORT || 9471);
const server = spawn("node", [repo + "test/serve.mjs", repo, String(PORT)], { stdio: "ignore" });
const flags = ["--headless=new", `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/fastup-lazy-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"];
if (process.getuid && process.getuid() === 0) flags.push("--no-sandbox");
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", flags, { stdio: "ignore" });
let ws, sid, id = 0, failures = 0; const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => { const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; };
const ok = (pass, label) => { console.log(`${pass ? "PASS" : "FAIL"} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 30000) => { for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; };
const RS = `document.querySelectorAll('script[src^="/research"]').length`;
const CLEAR = `['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove())`;

async function open(qs) {
  await call("Page.navigate", { url: `http://localhost:${PORT}/${qs}` });
  await sleep(500);
  await until("document.readyState === 'complete' && !!window.SMD_LAZY && !!window.SMD_RMD_MARK");
  await sleep(800);
  await ev(CLEAR);
}

try {
  let v; for (let i = 0; i < 80; i++) { try { v = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(250); } }
  ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const t = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: t.result.targetId, flatten: true })).result.sessionId;
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  // ---- flag off: the old page
  await open("?fastuplazy=0");
  const offN = await ev(RS);
  ok(offN >= 60, `flag off: ResearchMD scripts on the page at boot (${offN})`);
  ok(await ev("!window.SMD_RESEARCH.__lazy && typeof SMD_RESEARCH.on === 'function'"), "flag off: the real SMD_RESEARCH, no stub");

  // ---- flag on
  await open("?fastuplazy=1");
  ok((await ev(RS)) === 0, "flag on: no ResearchMD script at boot");
  ok(await ev("!!SMD_RESEARCH.__lazy && typeof SMD_RESEARCH.open === 'function'"), "flag on: stub stands in for SMD_RESEARCH.open");
  ok(await ev(`SMD_RMD_MARK.svg(24,'t').indexOf('viewBox="0 0 470 589"') > 0`), "flag on: the ResearchMD mark is available for the Home tile");
  const tile = await ev(`(()=>{const b=document.querySelector('[data-act="research"]');if(!b)return 'none';b.click();return 'clicked'})()`);
  if (tile !== "clicked") await ev("SMD_RESEARCH.open()");
  ok(await until(`(()=>{const r=document.getElementById('researchMD');return !!r && !r.hasAttribute('hidden')})()`, 30000), `ResearchMD opens on first use (${tile === "clicked" ? "Home tile" : "open()"})`);
  const onN = await ev(RS);
  ok(onN === offN, `all ResearchMD scripts loaded on open (${onN} of ${offN})`);
  ok(await ev("!SMD_RESEARCH.__lazy && !!window.SMD_RESEARCH_ENGINE && typeof SMD_RESEARCH.on === 'function'"), "the real module replaced the stub");
  const order = await ev(`[...document.querySelectorAll('script[src^="/research"]')].map(s=>s.getAttribute('src').split('?')[0]).join(',')`);
  ok(/\/research\.js$/.test(order), "research.js was added last");
  const log = await ev("JSON.stringify(window.SMD_LAZY_LOG||[])");
  console.log("  load:", log);
  await ev("SMD_RESEARCH.close && SMD_RESEARCH.close()");
  await sleep(400);
  await ev("SMD_RESEARCH.open()");
  await sleep(600);
  ok((await ev(RS)) === onN, "a second open loads nothing more");
} catch (e) { console.log("ERROR", e.message); failures++; }
finally { console.log(failures ? `${failures} FAILURE(S)` : "ALL PASS"); try { ws && ws.close(); } catch {} chrome.kill(); server.kill(); process.exit(failures ? 1 : 0); }
