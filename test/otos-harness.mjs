/* Shared headless Chrome harness for the Otós and Neûron UI tests (host picks which; Otós by default): serves this checkout, opens the real app at a given size and
   exposes ev / until / shot. PORT and CHROME_PORT keep parallel sessions apart. */
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const OTOS = { id: "smdOtos", G: "OTOS", key: "smd_otos_prefs", files: /\/otos|specialty-/ };
export async function start(name, ports, H = OTOS) {
  const PORT = +(process.env.PORT || ports[0]), CP = +(process.env.CHROME_PORT || ports[1]), BASE = `http://localhost:${PORT}/`;
  const dir = (process.env.CLAUDE_JOB_DIR ? process.env.CLAUDE_JOB_DIR + "/tmp" : process.env.TMPDIR || "/tmp") + "/" + name + "-chrome-" + CP;
  rmSync(dir, { recursive: true, force: true });
  const serve = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(PORT)], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await sleep(150); } }
  const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), `--remote-debugging-port=${CP}`, `--user-data-dir=${dir}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
  let ver; for (let i = 0; i < 300 && !ver; i++) { try { ver = await (await fetch(`http://localhost:${CP}/json/version`)).json(); } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start");
  const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  let id = 1, sessionId; const pend = new Map(), errors = [], reqs = [];
  const call = (method, params) => { const i = id++; return new Promise((r) => { pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); }); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails, t = (d.exception && d.exception.description) || d.text; if (H.files.test(JSON.stringify(d))) errors.push(t); }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") { const t = m.params.args.map((a) => a.value || a.description || "").join(" "); if (/THREE|otos|shader/i.test(t)) errors.push(t.slice(0, 600)); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable"); await call("Network.enable"); await call("Page.enable");
  const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(async function(){try{${e}}catch(x){return "ERR:"+String(x&&x.stack||x)}})()`, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const until = async (e, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(e) === true) return true; await sleep(120); } return false; };
  const size = (w, h, s = 2) => call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: s, mobile: w < 900 });
  const media = (reduce) => call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
  const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
  const shot = async (n) => { if (!shots) return; const r = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(shots, n + ".png"), Buffer.from(r.result.data, "base64")); };
  let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; return !!c; };
  // Opens the app, then Otós, past the first-run question and on the Labs tab.
  const app = async (q = "") => {
    await call("Page.navigate", { url: BASE + q }); await until(`return !!(window.${H.G} && window.SMD_showHome);`, 40000);
    await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); SMD_showHome(); return 1;`);
  };
  const theme = (dark) => ev(`document.body.classList.toggle("dark", ${!!dark}); document.body.classList.toggle("v3-dark", ${!!dark}); return 1;`);
  const labs = async () => {
    await ev(`localStorage.setItem("${H.key}", JSON.stringify(Object.assign({v:1,lang:"en",level:"mbbs"}, JSON.parse(localStorage.getItem("${H.key}")||"{}"), {tab:"clinic"}))); ${H.G}.open(); return 1;`);
    return until(`return !!document.querySelector("#${H.id} .ol-lab");`, 25000);
  };
  const tap = (sel) => ev(`var e=document.querySelector(${JSON.stringify("#" + H.id + " " + sel)}); if(!e) return "none"; e.click(); return true;`);
  const text = () => ev(`return document.getElementById("${H.id}").innerText;`);
  const wide = () => ev(`var r=document.getElementById("${H.id}"), w=r.getBoundingClientRect().right, bad=[]; r.querySelectorAll(".sp-scroll *").forEach(function(e){ if(e.closest(".ol-seg,.nl-film,.ov-row")||e.closest("svg")) return; var b=e.getBoundingClientRect(); if(b.width && b.right>w+1.5) bad.push((e.className&&e.className.baseVal==null?e.className:e.tagName)+" "+Math.round(b.right)); }); return bad.slice(0,4).join("; ");`);
  const end = async () => { try { ws.close(); } catch {} chrome.kill(); serve.kill(); await sleep(200); console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN"); process.exit(fails ? 1 : 0); };
  return { call, ev, until, size, media, shot, ok, app, theme, labs, tap, text, wide, end, sleep, errors, reqs, BASE };
}
