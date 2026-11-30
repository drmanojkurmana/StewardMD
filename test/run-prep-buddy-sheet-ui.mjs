/* Study buddy sheet (Menu > Study buddy): 13 looks are taller than a phone. The sheet must fit the screen with its
 * header, close and Done showing, and a finger swipe up must scroll the list, not close the sheet (owner 2026-11-30).
 * USAGE: node test/run-prep-buddy-sheet-ui.mjs   (CHROME=<path>; SHOTS=<dir>)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const LOADER_V = (await import("node:fs")).readFileSync(new URL("../prep-loader.js", import.meta.url), "utf8").match(/var V = "([^"]+)"/)[1];
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-home-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium";
const FIX = "/test/fixtures/prep/";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8995"])[1];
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
const evA = async (e) => { const r = await call("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(120); } return false; };
const reqs = []; let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const text = (sel) => ev(`var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g," ").trim() : "";`);
let W = 390, LIGHT = false;
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await sleep(300);
  const r = await shotCall({ format: "png" });
  if (r.result) fs.writeFileSync(join(process.env.SHOTS, "home-" + W + "-" + (LIGHT ? "light-" : "dark-") + name + ".png"), Buffer.from(r.result.data, "base64"));
};
const overflow = () => ev(`var o=[]; document.querySelectorAll("#smdPrep *").forEach(function(e){ var r=e.getBoundingClientRect(); if(r.width && r.right>innerWidth+1 && !e.closest(".pn-filters,.pn-tabs,.pn-zoom-sc,.pn-strip,.pn-mgx-strip")) o.push(e.className||e.tagName); }); return o.slice(0,5).join("|");`);

async function theme(light) { LIGHT = light; await ev(light ? `document.body.classList.remove("dark"); return 1;` : `document.body.classList.add("dark"); return 1;`); await sleep(120); }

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
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_SETUP=false; window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false;` });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await ev(`try{localStorage.setItem("smd_prep","1"); localStorage.setItem("smd_prep_focus","0");}catch(e){} return 1;`);
  for (const [w, h] of [[390, 844], [1024, 768], [768, 1024]]) {
    W = w;
    await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await call("Page.navigate", { url: BASE + "?prep=1" }); await until(`return !!(window.PREP && window.PREP_MASCOT_PACK);`, 30000); await ev(clean);
    await ev(`PREP.open(); return 1;`); await sleep(1200);
    console.log(w, h, await ev(`var root=document.querySelector("#smdPrep .pn-root")||document.querySelector("#smdPrep"); return String(PREP_MASCOT_PACK.openPicker(root,{}));`));
    await sleep(900);
    console.log(await ev(`var s=document.querySelector(".pmp-wrap .pn-sheet"), b=s.getBoundingClientRect(), cs=getComputedStyle(s); var sc=[]; for(var n=s;n;n=n.parentElement){var c=getComputedStyle(n); if(/auto|scroll/.test(c.overflowY)) sc.push((n.className||n.tagName)+":"+n.scrollHeight+"/"+n.clientHeight);} return JSON.stringify({top:b.top,bottom:b.bottom,h:b.height,sh:s.scrollHeight,ch:s.clientHeight,ov:cs.overflowY,mh:cs.maxHeight,vh:innerHeight,scrollers:sc,n:document.querySelectorAll('.pmp-opt').length});`));
    await shot("buddy-sheet");
    const fit = await ev(`var s=document.querySelector(".pmp-wrap .pn-sheet").getBoundingClientRect(), x=document.querySelector(".pmp-wrap [data-pmp=close].pn-ib").getBoundingClientRect(), d=document.querySelector(".pmp-wrap .pn-sheet-act").getBoundingClientRect(); return s.top>=0 && x.top>=0 && d.bottom<=innerHeight+1;`);
    ok(fit, w + ": sheet, close and Done all on screen");
    // A finger swipe up on the list scrolls it; the sheet stays open.
    const p = JSON.parse(await ev(`var r=document.querySelector(".pmp-wrap .pn-sheet-b").getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height*0.7,dy:r.height*0.5});`));
    const tp = (type, y) => call("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: p.x, y }] });
    await tp("touchStart", p.y); for (let i = 1; i <= 10; i++) { await tp("touchMove", p.y - p.dy * i / 10); await sleep(16); } await tp("touchEnd"); await sleep(700);
    const after = await ev(`var b=document.querySelector(".pmp-wrap .pn-sheet-b"); return JSON.stringify({open:!!document.querySelector(".pmp-wrap"), st:b?b.scrollTop:-1, sh:b?b.scrollHeight:0, ch:b?b.clientHeight:0});`);
    const a = JSON.parse(after); ok(a.open && a.st > 0, w + ": swipe up scrolls the list and keeps the sheet open " + after);
  }
} finally { try { chrome.kill(); } catch {} if (serveProc) serveProc.kill(); process.exitCode = fails ? 1 : 0; }
