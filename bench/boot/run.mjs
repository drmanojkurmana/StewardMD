/* FASTUP bench: app startup, idle cost and KB readiness in headless Chrome at phone size (vault/plans/FASTUP.md).
 *
 *   node bench/boot/run.mjs [--cpu 4] [--runs 2] [--qs "?fastupkb=1"] [--root www] [--json]
 *   CHROME=/path/to/chrome  (default: macOS Google Chrome)
 *
 * --cpu slows the CPU (4 stands in for a mid-range phone). Outside hosts are not served (test/serve.mjs proxies
 * only /api/). A harness number, NOT a phone number: measure the phone too (iOS: test/ios-webkit-cdp.mjs).
 * Reports per run: DOMContentLoaded, load, KB ready, long tasks (all / after DCL), worst task, heap, JS bytes,
 * DOM nodes, and over 10 s of idle: active intervals, rAF per second, CPU task time, MutationObservers. */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const CPU = Number(arg("cpu", 4)), RUNS = Number(arg("runs", 2)), QS = arg("qs", ""), JSON_OUT = process.argv.includes("--json");
const ROOT = arg("root", "") ? repo + arg("root", "").replace(/\/?$/, "/") : repo;   // --root www: the built bundle (KB chunks live only there)
const PORT = Number(process.env.PORT || 9061), CDP = Number(process.env.CDP_PORT || 9461);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// Runs in the page before any app script.
const PROBE = `(() => {
  window.__b = { lt: [], iv: new Map(), raf: 0, mo: 0, kbAt: 0 };
  try { performance.setResourceTimingBufferSize(10000); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => __b.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  const si = setInterval, ci = clearInterval;
  window.setInterval = function (f, ms) { const id = si.apply(this, arguments); __b.iv.set(id, ms); return id; };
  window.clearInterval = function (id) { __b.iv.delete(id); return ci.apply(this, arguments); };
  const r0 = requestAnimationFrame; window.requestAnimationFrame = function (f) { __b.raf++; return r0.call(this, f); };
  const MO = MutationObserver; window.MutationObserver = function (cb) { __b.mo++; return new MO(cb); }; window.MutationObserver.prototype = MO.prototype;
  const t = si(() => { const E = window.KB_ENRICHMENT; if (E && E.byId && Object.keys(E.byId).length > 5000) { __b.kbAt = performance.now(); ci(t); } }, 25);
})();`;

const server = spawn("node", [repo + "test/serve.mjs", ROOT, String(PORT)], { stdio: "ignore" });
const flags = ["--headless=new", "--enable-precise-memory-info", `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/fastup-bench-${process.pid}`, "--no-first-run", "--mute-audio", "--disable-gpu"];
if (process.getuid && process.getuid() === 0) flags.push("--no-sandbox");
const chrome = spawn(CHROME, flags, { stdio: "ignore" });

let ws, id = 0; const pending = new Map();
const call = (method, params = {}, sessionId) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

async function oneRun() {
  // a fresh browser context per run: no cache, no localStorage carried over
  const ctx = (await call("Target.createBrowserContext")).result.browserContextId;
  const tgt = (await call("Target.createTarget", { url: "about:blank", browserContextId: ctx })).result.targetId;
  const sid = (await call("Target.attachToTarget", { targetId: tgt, flatten: true })).result.sessionId;
  const ev = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true }, sid)).result?.result?.value;
  await call("Page.enable", {}, sid); await call("Performance.enable", {}, sid);
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, sid);
  await call("Emulation.setCPUThrottlingRate", { rate: CPU }, sid);
  await call("Page.addScriptToEvaluateOnNewDocument", { source: PROBE }, sid);
  await call("Page.navigate", { url: `http://localhost:${PORT}/index.html${QS}` }, sid);
  for (let i = 0; i < 1200; i++) { if (await ev("document.readyState === 'complete' && !!(window.__b && __b.kbAt)")) break; await sleep(100); }
  await sleep(3000);
  const metrics = async () => { const m = (await call("Performance.getMetrics", {}, sid)).result.metrics; const o = {}; m.forEach((x) => (o[x.name] = x.value)); return o; };
  const boot = await ev(`(() => { const n = performance.getEntriesByType('navigation')[0], dcl = n.domContentLoadedEventEnd, lt = __b.lt, after = lt.filter(x => x[0] >= dcl);
    const js = performance.getEntriesByType('resource').filter(x => /\\.js(\\?|$)/.test(x.name));
    return { dcl: Math.round(dcl), load: Math.round(n.loadEventEnd), kbReady: Math.round(__b.kbAt), longTasks: lt.length, blockedMs: Math.round(lt.reduce((a, x) => a + x[1], 0)),
      worstMs: Math.round(Math.max(0, ...lt.map(x => x[1]))), afterDclBlockedMs: Math.round(after.reduce((a, x) => a + x[1], 0)), afterDclWorstMs: Math.round(Math.max(0, ...after.map(x => x[1]))),
      heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), jsFiles: js.length, jsMB: +(js.reduce((a, x) => a + x.decodedBodySize, 0) / 1048576).toFixed(1),
      domNodes: document.getElementsByTagName('*').length, observers: __b.mo }; })()`);
  await call("HeapProfiler.collectGarbage", {}, sid); boot.heapGcMB = await ev("Math.round(performance.memory.usedJSHeapSize / 1048576)");
  const a = await metrics(); const raf0 = await ev("__b.raf");
  await sleep(10000);
  const z = await metrics(); const raf1 = await ev("__b.raf");
  const idle = await ev("(() => { const p = [...__b.iv.values()]; return { intervals: p.length, intervalsUnder5s: p.filter(x => (x || 0) < 5000).length }; })()");
  idle.rafPerSec = (raf1 - raf0) / 10; idle.idleTaskMsPer10s = Math.round((z.TaskDuration - a.TaskDuration) * 1000);
  await call("Target.disposeBrowserContext", { browserContextId: ctx });
  return { ...boot, ...idle };
}

let code = 0;
try {
  let v; for (let i = 0; i < 80; i++) { try { v = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(250); } }
  if (!v) throw new Error("Chrome did not start (set CHROME=)");
  ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const out = [];
  for (let r = 0; r < RUNS; r++) out.push(await oneRun());
  if (JSON_OUT) console.log(JSON.stringify({ cpu: CPU, qs: QS, runs: out }));
  else { console.log(`FASTUP bench  cpu x${CPU}  qs "${QS}"`); console.table(out); }
} catch (e) { console.error("ERROR", e.message); code = 1; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); server.kill(); process.exit(code); }
