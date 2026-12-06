/* FASTUP touch (smd_fastup_touch): swipe-back.js and sidebar-redesign.js no longer keep a document- or window-wide
 * NON-PASSIVE touchmove listener (iOS WebKit then waits on JS before every scroll in the app). With the flag on there
 * is none at rest; one is attached for a left-edge touch only and removed when it ends; a mid-screen touch attaches
 * none; and a left-edge swipe still completes and acts as with the flag off. Real Input.dispatchTouchEvent.
 * USAGE: node test/run-fastup-touch-ui.mjs   (CHROME=/path/to/chrome; serves the repo itself)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8903/").replace(/\/?$/, "/");
const PORT = 9395, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/fastup-touch-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8903"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=390,844"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const pt = (x, y = 400) => [{ x, y, radiusX: 6, radiusY: 6, force: 1 }];
// non-passive touchmove listeners on window + document
async function blocking() {
  let n = 0;
  for (const expr of ["window", "document"]) {
    const o = await call("Runtime.evaluate", { expression: expr });
    const l = await call("DOMDebugger.getEventListeners", { objectId: o.result.result.objectId });
    const f = (l.result.listeners || []).filter((x) => x.type === "touchmove" && !x.passive);
    n += f.length; if (process.env.DEBUG) f.forEach((x) => console.log("    ", expr, x.scriptId, x.lineNumber, x.useCapture));
  }
  return n;
}
async function measure(qs) {
  sessionId = undefined;   // Target.* on the browser session
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // Arm the gesture layer: it only enables on native / installed PWA.
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `
    (function(){ var mm = window.matchMedia.bind(window);
      window.matchMedia = function(q){ if (/display-mode:\\s*standalone/.test(q)) return { matches:true, media:q, addListener:function(){}, removeListener:function(){}, addEventListener:function(){}, removeEventListener:function(){} }; return mm(q); }; })();` });
  await call("Page.navigate", { url: BASE + "?" + qs });
  let ready = false;
  for (let i = 0; i < 80; i++) { await sleep(400); if (await ev(`return !!(window.SMD_SWIPE_BACK && window.SMD_SWIPE_BACK.openMenuAtHome && window.SB && SB.open)`) === true) { ready = true; break; } }
  if (!ready) throw new Error("swipe-back + SB not loaded");
  ok(await ev(`return window.SMD_SWIPE_BACK.enabled === true;`) === true, "gesture layer armed (native / installed PWA)");
  // Get to the home screen: drop the boot splash / gates, then show home (its own entry path needs
  // a signed-in account, which a headless harness has no way to provide).
  await ev(`["smdBootSplash","introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();});
    var h=document.getElementById("homeV2"); if(h) h.classList.add("on"); try{SB.close();}catch(e){} return 1;`);
  await sleep(400);

  await call("Page.resetNavigationHistory");   // nothing to go back to: the swipe at home means the menu
  const r = { rest: await blocking() };
  await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(200) });
  r.mid = await blocking();
  await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(100);
  await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(8) });
  r.edge = await blocking();
  for (const x of [24, 60, 110, 165, 220]) { await call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x) }); await sleep(24); }
  await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(420);
  r.after = await blocking();
  r.menu = await ev(`return !!document.querySelector('#sbDrawer.open')`);
  // what the completed swipe did: opened the menu, or stepped back (headless home has stray back controls, so it is
  // usually "back"); either way it must be the same with the flag on
  r.acted = r.menu ? "menu" : (await ev(`return Date.now() - SMD_SWIPE_BACK.lastBackAt() < 1500`)) ? "back" : "nothing";
  console.log("  " + qs, JSON.stringify(r));
  await call("Target.closeTarget", { targetId });
  return r;
}
try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const A = await measure("fastuptouch=0"), B = await measure("fastuptouch=1");
  ok(A.rest >= 1, `flag off: ${A.rest} non-passive touchmove listener(s) on window/document at rest (the old behaviour)`);
  ok(B.rest === 0, `flag on: none at rest (${B.rest})`);
  ok(B.mid === 0, `flag on: a mid-screen touch attaches none (${B.mid})`);
  ok(B.edge >= 1, `flag on: a left-edge touch attaches one for that touch (${B.edge})`);
  ok(B.after === 0, `flag on: removed when the touch ends (${B.after})`);
  ok(A.acted !== "nothing" && A.acted === B.acted, `the left-edge swipe completes and acts the same off and on (${A.acted} / ${B.acted})`);
} catch (e) { console.log("ERROR " + e.message); fails++; }
finally { console.log(fails ? fails + " FAILED" : "ALL PASS"); try { ws && ws.close(); } catch {} try { chrome.kill(); } catch {} try { serveProc && serveProc.kill(); } catch {} process.exit(fails ? 1 : 0); }
