// Real-browser test: smd_maik_diag Labs flag renders one muted diagnostic line under finished
// on-device answers in home.js, and adds zero DOM nodes when off.
//   node test/run-maik-diag-ui.mjs      (CHROME=/path/to/chrome to override the browser)
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));
const PORT = 9089, CDP = 9489;
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, ""));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(fp)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "maik-diag-ui-"))}`,
  "--no-first-run", "--disable-gpu"
], { stdio: "ignore" });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result && r.result.result ? r.result.result.value : null;
};
const ok = (pass, label) => { console.log((pass ? "PASS " : "FAIL ") + label); if (!pass) failures++; };
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/` });
  ok(await until("!!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_LOCAL && window.SMD_MAIK_MODELS && window.SMD_MAIK_ENGINE)", 30000), "app and MaiK local stack loaded");

  await ev(`(() => {
    ['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove());
    localStorage.clear();
    localStorage.setItem('stewardmd.maikEngine', 'local');
    localStorage.setItem('stewardmd.maikPack', 'maik-clinical-compact');
    localStorage.setItem('smd_maik_mlx', '1');
    localStorage.setItem('smd_maik_rag_linked', '0');

    const M = window.SMD_MAIK_MODELS;
    const pk = M.PACKS['maik-clinical-compact'];
    localStorage.setItem('smd_maik_pack_maik-clinical-compact', '1');
    localStorage.setItem('smd_maik_packsha_maik-clinical-compact', pk.files[0].sha256);
    for (const sid of M.mlxIdsOf('maik-clinical-compact')) {
      const f = M.mlxFiles('maik-clinical-compact').find(x => sid.endsWith(':' + x.file));
      localStorage.setItem('smd_maik_pack_' + sid, '1');
      localStorage.setItem('smd_maik_packsha_' + sid, f.sha256);
    }

    let listener = null, loaded = false, memIdx = 0;
    const mems = [5.1e9, 5.0e9, 4.3e9];
    const mk = (isMlx) => ({
      available: async () => ({ available: true, loaded, debugBuild: true, availableMemory: mems[Math.min(memIdx++, mems.length - 1)], memoryIsHardLimit: true }),
      load: async () => { await new Promise(r => setTimeout(r, 50)); loaded = true; return { loaded: true }; },
      generate: async () => {
        await new Promise(r => setTimeout(r, 80));
        if (listener) listener({ text: 'Aspirin 300 mg ', count: 1 });
        await new Promise(r => setTimeout(r, 120));
        if (listener) listener({ text: 'is first-line.', count: 10 });
        return { text: 'Aspirin 300 mg is first-line.', ms: 200 };
      },
      cancel: async () => ({}),
      release: async () => { loaded = false; return { released: true }; },
      addListener: (n, cb) => { if (n === 'llamaToken') listener = cb; return { remove: () => { if (listener === cb) listener = null; } }; },
      modelPath: async () => ({ path: '/docs/maik-models/x', bytes: 100, partial: false, freeBytes: 50e9 })
    });
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { Llama: mk(false), Mlx: mk(true), Filesystem: {} } };
    window.SMD_askMaik('');
  })();1`);

  ok(await until("!!document.querySelector('#maikSheet #maikQ')", 10000), "MaiK sheet open");
  await sleep(300);

  // 1. Flag OFF: ask question -> answer finishes with NO .maik-diag element and lastDiag() === null
  await ev(`(() => {
    const q = document.querySelector('#maikQ');
    q.value = 'zeta unusual off diag check';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#maikSend').click();
  })();1`);
  ok(await until("document.querySelectorAll('#maikBody .maik-b.ai .maik-fb').length === 1", 15000), "flag off: first on-device answer finished");
  const offState = await ev(`(() => ({
    domCount: document.querySelectorAll('.maik-diag').length,
    lastDiag: window.SMD_MAIK_LOCAL.lastDiag()
  }))()`);
  ok(offState.domCount === 0 && offState.lastDiag === null, "flag off: 0 .maik-diag nodes and lastDiag() is null");

  // 2. Flag ON: ask question -> ONE muted .maik-diag line appears under finished answer
  await ev(`(() => {
    localStorage.setItem('smd_maik_diag', '1');
    const q = document.querySelector('#maikQ');
    q.value = 'zeta unusual on diag check';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#maikSend').click();
  })();1`);
  ok(await until("document.querySelectorAll('#maikBody .maik-b.ai .maik-diag').length === 1", 15000), "flag on: .maik-diag line rendered under finished answer");

  const onState = await ev(`(() => {
    const el = document.querySelector('#maikBody .maik-b.ai .maik-diag');
    const cs = el ? getComputedStyle(el) : null;
    const bub = el ? el.closest('.maik-b.ai') : null;
    return {
      text: el ? el.textContent : '',
      fontSize: cs ? parseFloat(cs.fontSize) : 0,
      hasDiagInCopy: bub ? bub.querySelector('.maik-fb') !== null : false
    };
  })()`);
  ok(/Engine mlx \| maik-clinical-compact \|/.test(onState.text), "diag line has engine and pack: " + onState.text);
  ok(/prefill \d+\.\d s \| first word \d+\.\d s \| \d+\.\d tok\/s \| 11 tokens \| memory \d+\.\d to \d+\.\d GB free/.test(onState.text), "diag line has timings, tok/s, tokens, memory");
  ok(!/NaN|undefined|null/.test(onState.text), "diag line has no NaN/undefined/null");
  ok(onState.fontSize > 0 && onState.fontSize <= 12, "diag line is small muted text (" + onState.fontSize + "px)");
} catch (e) {
  console.log("FAIL", e.message);
  failures++;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  server.close();
}
console.log(failures ? failures + " failed" : "all passed");
process.exit(failures ? 1 : 0);
