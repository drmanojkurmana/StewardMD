/* Rust Cox kernel in a real headless Chromium (owner 2026-12-13: stats in Rust where faster and the same).
 * Serves the repo root, opens a bare page that loads the app's own research-stats-rust.js + research-stats.js and starts
 * the app's stats worker (research-stats-worker.js), then checks in the browser engine (not Node):
 *   - the embedded WebAssembly compiles and cox() runs through it on the main thread,
 *   - the result equals cox() on the JS loop (engine "js") field for field,
 *   - the worker answers a Cox fit with the same result, and the flag "0" path still works.
 *   node test/run-research-stats-rust-ui.mjs   (CHROME=/path/to/chrome to override)
 */
import http from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { tmpdir } from "node:os";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PORT = 9163, DEBUG = 9563;
const CHROME = process.env.CHROME || ["/opt/pw-browsers/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
if (!CHROME) { console.log("SKIP: no Chrome (set CHROME=)"); process.exit(0); }
const TYPES = { ".html": "text/html", ".js": "application/javascript" };
const PAGE = `<!doctype html><meta charset="utf-8"><title>rs</title>
<script src="/research-stats-rust.js"></script><script src="/research-stats.js"></script>`;

const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/__rs.html") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(PAGE); }
  const f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try { const b = await readFile(f); res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); res.end(b); }
  catch (e) { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(PORT, r));

const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${DEBUG}`,
  `--user-data-dir=${join(tmpdir(), "smd-rs-" + process.pid)}`, ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "about:blank"], { stdio: "ignore" });
let ws, seq = 0;
const pending = new Map();
function send(method, params) { return new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result.result.value;
}
let fail = 0;
const ok = (name, c, extra) => { console.log((c ? "  ok  " : "  FAIL ") + name + (c || !extra ? "" : " :: " + extra)); if (!c) fail++; };
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find((t) => t.type === "page"); } catch (e) {}
    if (!target) await sleep(200);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
  await send("Runtime.enable", {});
  await send("Page.enable", {});
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/__rs.html` });
  for (let i = 0; i < 50; i++) { if (await evaluate("!!(window.SMD_RESEARCH_STATS && window.SMD_RESEARCH_STATS_RUST)").catch(() => false)) break; await sleep(100); }

  const r = await evaluate(`(async function () {
    var R = window.SMD_RESEARCH_STATS_RUST, S = window.SMD_RESEARCH_STATS;
    var ready = await R.whenReady(5000);
    var seed = 7, rnd = function () { return (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; };
    var rows = [], i;
    for (i = 0; i < 3000; i++) { var a = rnd() * 2 - 1, b = rnd() < 0.5 ? 1 : 0, g = ["x", "y", "z"][Math.floor(rnd() * 3)];
      rows.push({ t: Math.round(-Math.log(rnd() + 1e-9) * 200 / Math.exp(0.5 * a + 0.3 * b)) + 1, e: rnd() < 0.7 ? 1 : 0, a: a, b: b, g: g }); }
    var spec = { time: "t", event: "e", predictors: [{ name: "a", type: "numeric" }, { name: "b", type: "numeric" }, { name: "g", type: "categorical" }], ties: "efron", maxIter: 100 };
    var t0 = performance.now(), viaRust = S.cox(rows, spec), tRust = performance.now() - t0, engine = S._coxEngine();
    t0 = performance.now(); var viaJs = S.cox(rows, Object.assign({}, spec, { engine: "js" })); var tJs = performance.now() - t0;
    var w = new Worker("/research-stats-worker.js?v=test");
    var fromWorker = await new Promise(function (res) { w.onmessage = function (e) { res(e.data); }; w.postMessage({ id: 1, fn: "cox", args: [rows, spec] }); });
    w.terminate();
    // Same fields, same iterations and flags; numbers equal to 1e-10 relative (exp/ln can differ in the last bit
    // between the browser's JS engine and the WebAssembly maths).
    function diff(a, b) {
      if (typeof a === "number" && typeof b === "number") return a === b ? 0 : Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
      if (a && b && typeof a === "object") { var m = 0, k, ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
        if (ka.join() !== kb.join()) return Infinity; for (k in a) m = Math.max(m, diff(a[k], b[k])); return m; }
      return a === b ? 0 : Infinity;
    }
    var dMain = diff(viaRust, viaJs), dWorker = fromWorker.ok ? diff(fromWorker.result, viaJs) : Infinity;
    return { ready: ready, error: R.error(), engine: engine, dMain: dMain, dWorker: dWorker,
             same: dMain <= 1e-10 && viaRust.iterations === viaJs.iterations && viaRust.converged === viaJs.converged,
             worker: dWorker <= 1e-10,
             converged: viaRust.converged, terms: viaRust.coefficients.length, tRust: tRust, tJs: tJs };
  })()`);
  ok("embedded WebAssembly compiles in Chromium", r.ready === true, String(r.error));
  ok("cox() ran through Rust on the main thread", r.engine === "rust", r.engine);
  ok("Rust result equals the JS loop result (largest relative difference " + r.dMain + ")", r.same);
  ok("the stats worker answers with the same result (largest relative difference " + r.dWorker + ")", r.worker);
  ok("the model converged with 4 terms", r.converged === true && r.terms === 4);
  console.log(`  timing (3000 rows, 4 terms): rust ${r.tRust.toFixed(1)} ms, js ${r.tJs.toFixed(1)} ms`);
} catch (e) {
  ok("harness", false, e && e.stack);
} finally {
  try { ws && ws.close(); } catch (e) {}
  chrome.kill("SIGKILL"); server.close();
}
console.log(fail ? `research-stats-rust UI: ${fail} failed` : "research-stats-rust UI: all passed");
process.exit(fail ? 1 : 0);
