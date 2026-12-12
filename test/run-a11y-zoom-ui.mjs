/* Accessibility audit P1 (08-platform): pinch-zoom allowed, 44px targets, labelled switches.
 * Headless scan at 390px: Home, Display & Accessibility sheet (Settings), and one module (Documents).
 * Reports counts of sub-44px visible targets and unlabelled controls, before/after via STRICT env.
 * USAGE: node test/run-a11y-zoom-ui.mjs          (report mode: prints counts, fails only on viewport/gesture/switch semantics)
 *        STRICT=1 node test/run-a11y-zoom-ui.mjs (also fails on any sub-44 or unlabelled in scanned screens)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8941/").replace(/\/?$/, "/");
const PORT = 9391, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/a11y-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const STRICT = process.env.STRICT === "1";
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8941"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(CHROME.includes("headless-shell") ? [] : ["--headless=new"]), "--no-sandbox", "--disable-dev-shm-usage", "--disable-setuid-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--hide-scrollbars"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (c) passes++; else fails++; };
const until = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr) === true) return true; await sleep(150); } return false; };

const SCAN = `
function effSize(el, r, z) {
  var w = r.width / z, h = r.height / z;
  try {
    var p = getComputedStyle(el, "::before");
    if (p.content !== "none" && p.content !== "normal" && p.content !== "") {
      var num = function (v) { var n = parseFloat(v); return (p[v] && !isNaN(n) && /px$/.test(String(p[v]).trim())) ? n : null; };
      var L = num("left"), R = num("right"), T = num("top"), B = num("bottom");
      if (L !== null && R !== null) w = w - L - R;
      if (T !== null && B !== null) h = h - T - B;
    }
  } catch (e) {}
  return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
}
function accName(el) {
  var al = el.getAttribute("aria-label"); if (al && al.trim()) return al.trim();
  var lb = el.getAttribute("aria-labelledby");
  if (lb) { var t = lb.split(/\\s+/).map(function (id) { var n = document.getElementById(id); return n ? n.textContent.trim() : ""; }).join(" "); if (t.trim()) return t.trim(); }
  if (el.labels && el.labels.length && el.labels[0].textContent.trim()) return el.labels[0].textContent.trim();
  var tx = (el.innerText || el.textContent || "").trim(); if (tx) return tx.slice(0, 60);
  if (el.value && (el.type === "button" || el.type === "submit")) return el.value;
  return "";
}
function scanRoot(root) {
  var z = parseFloat(document.documentElement.style.zoom) || 1;
  var els = Array.prototype.slice.call(root.querySelectorAll('button,a[href],input,select,textarea,[role="button"],[role="switch"],summary'));
  var under = [], noName = [], ranges = [], inputs = [];
  els.forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    if (el.closest("[hidden]")) return;
    if (r.bottom < -50 || r.right < -50 || r.left > innerWidth + 50) return;
    var tag = el.tagName.toLowerCase() + (el.getAttribute("type") ? "[" + el.getAttribute("type") + "]" : "");
    var desc = tag + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "");
    var sz = effSize(el, r, z);
    var name = accName(el);
    var rec = { sel: desc, w: sz.w, h: sz.h, name: name.slice(0, 40) };
    if (el.tagName === "INPUT" && el.getAttribute("type") === "range") { ranges.push(rec); }
    else if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA") { inputs.push(rec); if (sz.w < 43.5 || sz.h < 43.5) under.push(rec); }
    else if (sz.w < 43.5 || sz.h < 43.5) under.push(rec);
    if (!name) noName.push(rec);
  });
  return { total: els.length, under44: under, unlabelled: noName, ranges: ranges, inputs: inputs };
}
return JSON.stringify(scanRoot(document.body));
`;
// scanRoot is called inside page with SCAN body; wrap: SCAN defines fns then we call with arg.
const runScan = async (rootExpr) => {
  const code = SCAN.replace("return JSON.stringify(scanRoot(document.body));", `return JSON.stringify(scanRoot(${rootExpr}));`);
  const raw = await ev(code);
  try { return JSON.parse(raw); } catch { return { err: raw }; }
};
function report(label, s) {
  if (!s || s.err) { console.log(`SCAN ${label}: ERROR ${s && s.err}`); return s; }
  console.log(`SCAN ${label}: visible=${s.total} under44=${s.under44.length} unlabelled=${s.unlabelled.length} ranges=${s.ranges.length}`);
  s.under44.slice(0, 25).forEach((r) => console.log(`  under44 ${r.sel} ${r.w}x${r.h} name=${JSON.stringify(r.name)}`));
  s.unlabelled.slice(0, 25).forEach((r) => console.log(`  unlabelled ${r.sel} ${r.w}x${r.h}`));
  return s;
}

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Page.navigate", { url: BASE });
  if (!(await until(`typeof window.SMD_openDisplay==="function" && !!document.querySelector("#rnavToolsGrid .rnav-tile")`, 30000))) throw new Error("app/home not loaded");
  await sleep(600);

  // (a) viewport meta allows pinch zoom but keeps device width + cover
  const vp = await ev(`var m=document.querySelector('meta[name="viewport"]'); return m ? m.getAttribute("content") : "";`);
  console.log("viewport:", vp);
  ok(/width=device-width/.test(vp) && /viewport-fit=cover/.test(vp), "viewport keeps width=device-width and viewport-fit=cover");
  ok(!/user-scalable/.test(vp) && !/maximum-scale/.test(vp), "viewport has no user-scalable / maximum-scale lock");
  // (b) iOS gesture events are not cancelled at document level
  ok(await ev(`var e=new Event("gesturestart",{cancelable:true}); document.dispatchEvent(e); return !e.defaultPrevented;`) === true, "gesturestart is not preventDefaulted (pinch zoom allowed on iOS)");
  ok(await ev(`var e=new Event("gesturechange",{cancelable:true}); document.dispatchEvent(e); return !e.defaultPrevented;`) === true, "gesturechange is not preventDefaulted");

  // (c) Home scan
  const home = report("Home", await runScan("document.body"));
  if (STRICT && home && !home.err) ok(home.under44.length === 0 && home.unlabelled.length === 0, "Home scan clean");

  // (d) Display & Accessibility sheet: every .hv-tg switch labelled with role/state
  await ev(`window.SMD_openDisplay(); return 1;`); await sleep(500);
  ok(await until(`!!document.querySelector("#hvSheet .hv-tg")`, 8000), "Display sheet opened with switches");
  const sw = await ev(`return JSON.stringify(Array.prototype.slice.call(document.querySelectorAll("#hvSheet .hv-tg")).map(function(b){return {id:b.id, role:b.getAttribute("role"), checked:b.getAttribute("aria-checked"), label:b.getAttribute("aria-label")};}));`);
  console.log("switches:", sw);
  const swList = JSON.parse(sw || "[]");
  ok(swList.length > 0 && swList.every((b) => b.role === "switch" && (b.checked === "true" || b.checked === "false") && !!b.label), "every Display switch has role=switch, aria-checked and aria-label");
  const sheet = report("DisplaySheet", await runScan(`document.querySelector("#hvSheet") || document.body`));
  if (STRICT && sheet && !sheet.err) ok(sheet.under44.length === 0 && sheet.unlabelled.length === 0, "Display sheet scan clean");

  // (e) one module: Documents tile
  await ev(`try{document.getElementById("hvScrim").click()}catch(e){} return 1;`); await sleep(400);
  await ev(`var t=document.querySelector('#rnavToolsGrid .rnav-tile[data-act="docs"]'); if(t){t.scrollIntoView({block:"center"}); t.click();} return !!t;`); await sleep(1200);
  const mod = report("Module(docs)", await runScan("document.body"));
  if (STRICT && mod && !mod.err) ok(mod.under44.length === 0 && mod.unlabelled.length === 0, "Module scan clean");
  // canvas gesture surfaces keep touch-action handling (pinch zoom at page level must not break them)
  const ta = await ev(`return JSON.stringify(Array.prototype.slice.call(document.querySelectorAll("canvas")).slice(0,5).map(function(c){return getComputedStyle(c).touchAction;}));`);
  console.log("canvas touch-action (module):", ta);

  console.log(fails === 0 ? "\nALL GREEN" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }

