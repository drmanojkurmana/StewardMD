/* Android touch audit harness (pointercancel reproduction).
 * Headless Chrome + CDP touch emulation (393x852, mobile) + Input.dispatchTouchEvent.
 * For each gesture: install document counters for pointermove/pointercancel/touchmove,
 * dispatch touchStart, hold (optional), several touchMoves, touchEnd.
 * PASS = at least 5 pointermoves (or touchmoves for touch-event gestures) and 0 cancels.
 * A gesture broken on Android shows 1 move + 1 pointercancel.
 * USAGE: node test/run-android-touch.mjs   (BASE/CHROME env respected like run-abx-ui.mjs)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8991/").replace(/\/?$/, "/");
const PORT = 9387, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/android-touch-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8991"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
async function attach(url) {
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Page.enable", {}); await call("Runtime.enable", {});
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Emulation.setDeviceMetricsOverride", { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url });
  for (let i = 0; i < 60; i++) { await sleep(300); if (await ev(`return document.readyState;`) === "complete") break; }
  await ev(`["introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await sleep(900);
}
async function touch(type, points) { await call("Input.dispatchTouchEvent", { type, touchPoints: points.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id || 1 })) }); }
async function dragOnce(selExpr, dx, dy, opts) {
  opts = opts || {};
  const info = await ev(`var el=(${selExpr}); if(!el) return null; var r=el.getBoundingClientRect(); if(r.width<8||r.height<8) return null;
    window.__tc={p:0,c:0,t:0,tc:0,up:0};
    document.addEventListener("pointermove",function(){window.__tc.p++},true);
    document.addEventListener("pointercancel",function(){window.__tc.c++},true);
    document.addEventListener("pointerup",function(){window.__tc.up++},true);
    document.addEventListener("touchmove",function(){window.__tc.t++},true);
    document.addEventListener("touchcancel",function(){window.__tc.tc++},true);
    return {x:r.left+r.width/2, y:r.top+r.height/2, ta:getComputedStyle(el).touchAction, cls:String(el.className).slice(0,40)};`);
  if (!info || info.__err) return { skip: "element not reachable" };
  const steps = 10;
  await touch("touchStart", [{ x: info.x, y: info.y }]);
  if (opts.holdMs) { await sleep(opts.holdMs); await ev(`window.__tc={p:0,c:0,t:0,tc:0,up:0}; return 1;`); }
  for (let i = 1; i <= steps; i++) { await touch("touchMove", [{ x: info.x + (dx * i) / steps, y: info.y + (dy * i) / steps }]); await sleep(30); }
  await touch("touchEnd", []);
  await sleep(250);
  const tc = await ev(`return window.__tc;`);
  return { info, tc };
}
const rows = [];
async function scenario(name, reload, openExpr, selExpr, dx, dy, opts) {
  try {
    await attach(BASE);
    if (openExpr) await ev(openExpr);
    await sleep((opts && opts.openWait) || 1200);
    const r = await dragOnce(selExpr, dx, dy, opts || {});
    if (r.skip) { console.log(`SKIP  ${name}: ${r.skip}`); rows.push({ name, verdict: "SKIP", note: r.skip }); return; }
    const tc = r.tc || { p: 0, c: 0, t: 0 };
    const touchMode = opts && opts.touchMode;
    const moves = touchMode ? tc.t : tc.p, cancels = touchMode ? tc.tc : tc.c;
    const pass = moves >= 5 && cancels === 0;
    console.log(`${pass ? "PASS" : "FAIL"}  ${name}: touch-action=${r.info.ta} moves=${moves} cancels=${cancels} (p=${tc.p} c=${tc.c} t=${tc.t}) [${r.info.cls}]`);
    rows.push({ name, verdict: pass ? "PASS" : "FAIL", ta: r.info.ta, moves, cancels });
  } catch (e) { console.log(`SKIP  ${name}: harness error ${e.message}`); rows.push({ name, verdict: "SKIP", note: e.message }); }
}
const clickFirst = (sel) => `var e=document.querySelector("${sel}"); if(e) e.click(); return !!e;`;
const clickText = (re) => `var b=[...document.querySelectorAll("button,[role=button],a")].find(function(x){return ${re}.test(x.textContent||"")&&x.offsetParent!==null;}); if(b) b.click(); return !!b;`;
try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

  await scenario("BugCompass Start war swipe", true, clickText("/antibiogram/i"), `document.querySelector(".bc-swipe")`, 180, 0, { openWait: 2500 });
  await scenario("Drugs sheet grab (api.js)", true, `if(window.MEDDB&&MEDDB.openList) MEDDB.openList(); return 1;`, `document.querySelector("#dbGrab")`, 0, 160, {});
  await scenario("Home buddy swipe-left (.mkdoc)", true, null, `document.querySelector(".mkdoc")`, -160, 0, {});
  await scenario("Home tile long-press reorder", true, null, `document.querySelector(".rnav-tile:not(.addtool)")`, 60, 60, { holdMs: 800 });
  await scenario("Toast swipe down", true, `if(window.SMD_toast) SMD_toast("touch test"); return 1;`, `document.querySelector(".smd-toast,.toast,[class*=toast]")`, 0, 140, { openWait: 600 });
  await scenario("Atlas stage drag", true, `if(window.ATLAS&&ATLAS.open) ATLAS.open(); return 1;`, `document.querySelector(".atlas-stage")`, 90, 70, { openWait: 2000 });
  await scenario("Atlas3D canvas drag", true, `if(window.ATLAS3D&&ATLAS3D.open) ATLAS3D.open(); return 1;`, `document.querySelector("#a3dCanvas")`, 90, 60, { openWait: 2500 });
  await scenario("OncoTree graph pan/pinch", true, `if(window.SMD_ONCOTREE&&SMD_ONCOTREE.open) SMD_ONCOTREE.open(); return 1;`, `document.querySelector(".ot-graph-vp")`, 80, 80, { openWait: 2000 });
  await scenario("EndoLab canvas drag", true, `if(window.ENDOLAB&&ENDOLAB.open) ENDOLAB.open(); return 1;`, `document.querySelector(".edl-canvas")`, 60, 40, { openWait: 1800 });
  await scenario("CodeBlue ECG caliper drag", true, `if(window.CodeBlueECG&&CodeBlueECG.open) CodeBlueECG.open(); return 1;`, `document.querySelector(".cbecg-cal")`, 90, 0, { openWait: 2000 });
  await scenario("Ophthalmos image stage drag", true, `if(window.OPHTHALMOS&&OPHTHALMOS.open) OPHTHALMOS.open(); return 1;`, `document.querySelector(".oph-stage")`, 70, 50, { openWait: 2000 });
  await scenario("Ophthalmos retino stage drag", true, `if(window.OPHTHALMOS&&OPHTHALMOS.open) OPHTHALMOS.open(); return 1;`, `document.querySelector(".ret-stage")`, 70, 50, { openWait: 2000 });
  await scenario("Specialty stage drag", true, `if(window.SPECIALTY&&SPECIALTY.open) SPECIALTY.open(); return 1;`, `document.querySelector(".sp-stage")`, 70, 50, { openWait: 2000 });
  await scenario("Narke vent sheet grab drag", true, `if(window.NARKE_VENT_UI&&NARKE_VENT_UI.openLab) NARKE_VENT_UI.openLab(); return 1;`, `document.querySelector(".vl-grab")`, 0, 150, { openWait: 1500 });
  await scenario("Kardia chest touch surface", true, clickText("/kardia|echo/i"), `document.querySelector(".krd-chest")`, 60, 20, { openWait: 2500 });
  await scenario("Tokos stage drag", true, clickText("/tokos|obstetric/i"), `document.querySelector(".tok-stage")`, 60, 30, { openWait: 2500 });
  await scenario("Prep flash card swipe right", true, clickText("/prep/i"), `document.querySelector(".pk-card")`, 170, 0, { openWait: 2500 });
  await scenario("Prep flash card swipe up (Easy)", true, clickText("/prep/i"), `document.querySelector(".pk-card")`, 0, -170, { openWait: 2500 });

  console.log("\n=== SUMMARY ===");
  for (const r of rows) console.log(`${r.verdict.padEnd(4)} ${r.name}${r.ta ? ` ta=${r.ta} moves=${r.moves} cancels=${r.cancels}` : ""}${r.note ? " (" + r.note + ")" : ""}`);
  const fails = rows.filter(r => r.verdict === "FAIL").length;
  console.log(`\n${rows.filter(r => r.verdict === "PASS").length} PASS, ${fails} FAIL, ${rows.filter(r => r.verdict === "SKIP").length} SKIP`);
  process.exitCode = fails ? 1 : 0;
} catch (e) { console.error("HARNESS ERROR:", e.message); process.exitCode = 2; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); }
