/* Accessibility audit P1 (08-platform): zoom LOCKED (owner rule 2026-12-13), 44px targets, labelled switches.
 * Headless scan at 390px: Home, Sidebar, Settings, Display & Accessibility sheet, and one module (Documents).
 * Reports counts of sub-44px visible targets and unlabelled controls.
 * USAGE: node test/run-a11y-zoom-ui.mjs          (report mode: prints counts, fails only on viewport/gesture/switch semantics)
 *        STRICT=1 node test/run-a11y-zoom-ui.mjs (also fails on any sub-44 or unlabelled in scanned screens)
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8941/").replace(/\/?$/, "/");
const PORT = Number(process.env.CDP_PORT || 9391);
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/a11y-chrome-" + process.pid;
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
const until = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`return (${expr})`) === true) return true; await sleep(150); } return false; };

const SCAN = `
function isHiddenByAnc(el) {
  var p = el;
  while (p && p !== document.documentElement) {
    var cs = getComputedStyle(p);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0 || cs.pointerEvents === "none") return true;
    if (p.hasAttribute && (p.hasAttribute("hidden") || p.getAttribute("aria-hidden") === "true" || p.hasAttribute("inert"))) return true;
    p = p.parentElement;
  }
  return false;
}
function totalZoom(el) {
  var z = 1, p = el;
  while (p && p.nodeType === 1) {
    var cz = parseFloat(getComputedStyle(p).zoom);
    if (cz && !isNaN(cz)) z *= cz;
    p = p.parentElement;
  }
  return z;
}
function effSize(el, r) {
  var z = totalZoom(el);
  var w = r.width / z, h = r.height / z;
  var bestW = w, bestH = h;
  ["::before", "::after"].forEach(function (ps) {
    try {
      var p = getComputedStyle(el, ps);
      if (p.content !== "none" && p.content !== "normal" && p.content !== "" && p.position === "absolute") {
        var num = function (prop) { var raw = String(p[prop] || "").trim(); var n = parseFloat(raw); return (!isNaN(n) && /px$/.test(raw)) ? n : null; };
        var L = num("left"), R = num("right"), T = num("top"), B = num("bottom");
        var pw = w, ph = h;
        if (L !== null && R !== null) pw = w - L - R;
        if (T !== null && B !== null) ph = h - T - B;
        if (pw > bestW) bestW = pw;
        if (ph > bestH) bestH = ph;
      }
    } catch (e) {}
  });
  return { w: Math.round(bestW * 10) / 10, h: Math.round(bestH * 10) / 10 };
}
function accName(el) {
  var al = el.getAttribute("aria-label"); if (al && al.trim()) return al.trim();
  var lb = el.getAttribute("aria-labelledby");
  if (lb) { var t = lb.split(/\\s+/).map(function (id) { var n = document.getElementById(id); return n ? n.textContent.trim() : ""; }).join(" "); if (t.trim()) return t.trim(); }
  if (el.labels && el.labels.length && el.labels[0].textContent.trim()) return el.labels[0].textContent.trim();
  var tx = (el.innerText || el.textContent || "").trim(); if (tx) return tx.slice(0, 60);
  if (el.value && (el.type === "button" || el.type === "submit")) return el.value;
  var ti = el.getAttribute("title"); if (ti && ti.trim()) return ti.trim();
  return "";
}
function scanRoot(root) {
  if (!root) return { err: "root missing" };
  var els = Array.prototype.slice.call(root.querySelectorAll('button,a[href],input,select,textarea,[role="button"],[role="switch"],summary'));
  var vis = 0, under = [], noName = [], ranges = [], inputs = [];
  els.forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (r.right <= 0 || r.left >= innerWidth || r.bottom <= 0) return;
    if (isHiddenByAnc(el)) return;
    vis++;
    var tag = el.tagName.toLowerCase() + (el.getAttribute("type") ? "[" + el.getAttribute("type") + "]" : "");
    var desc = tag + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "");
    var sz = effSize(el, r);
    var name = accName(el);
    var rec = { sel: desc, w: sz.w, h: sz.h, name: name.slice(0, 40) };
    if (el.tagName === "INPUT" && el.getAttribute("type") === "range") { ranges.push(rec); }
    else if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA") { inputs.push(rec); if (sz.w < 43.5 || sz.h < 43.5) under.push(rec); }
    else if (sz.w < 43.5 || sz.h < 43.5) under.push(rec);
    if (!name) noName.push(rec);
  });
  return { total: vis, under44: under, unlabelled: noName, ranges: ranges, inputs: inputs };
}
return JSON.stringify(scanRoot(document.body));
`;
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
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("stewardmd_guest_used","1");}catch(e){}` });
  await call("Page.navigate", { url: BASE });
  if (!(await until(`typeof window.SMD_openDisplay==="function" && typeof window.SMD_openSettings==="function" && !!document.querySelector("#rnavToolsGrid .rnav-tile")`, 30000))) throw new Error("app/home not loaded");
  await sleep(600);

  // (a) viewport meta LOCKS zoom (owner rule 2026-12-13) and keeps device width + cover
  const vp = await ev(`var m=document.querySelector('meta[name="viewport"]'); return m ? m.getAttribute("content") : "";`);
  console.log("viewport:", vp);
  ok(/width=device-width/.test(vp) && /viewport-fit=cover/.test(vp), "viewport keeps width=device-width and viewport-fit=cover");
  ok(/user-scalable=no/.test(vp) && /maximum-scale=1/.test(vp), "viewport locks zoom (user-scalable=no, maximum-scale=1)");
  // (b) iOS pinch gesture events are cancelled at document level
  ok(await ev(`var e=new Event("gesturestart",{cancelable:true}); document.dispatchEvent(e); return e.defaultPrevented;`) === true, "gesturestart is preventDefaulted (iOS pinch blocked)");
  ok(await ev(`var e=new Event("gesturechange",{cancelable:true}); document.dispatchEvent(e); return e.defaultPrevented;`) === true, "gesturechange is preventDefaulted");

  // (c) Home scan
  const home = report("Home", await runScan("document.body"));
  if (STRICT && home && !home.err) ok(home.under44.length === 0 && home.unlabelled.length === 0, "Home scan clean");

  // (d) Sidebar drawer scan
  await ev(`if(window.SB && SB.open) SB.open(); return 1;`); await sleep(450);
  const sb = report("Sidebar", await runScan(`document.querySelector("#sbDrawer")`));
  if (STRICT && sb && !sb.err) ok(sb.under44.length === 0 && sb.unlabelled.length === 0, "Sidebar scan clean");
  await ev(`if(window.SB && SB.close) SB.close(); return 1;`); await sleep(400);

  // (e) Settings page scan + switch semantics
  await ev(`window.SMD_openSettings(); return 1;`);
  ok(await until(`!!document.querySelector("#sbrSettings .sbr-sw")`, 8000), "Settings opened with switches");
  await sleep(400);
  const sbrSw = await ev(`return JSON.stringify(Array.prototype.slice.call(document.querySelectorAll("#sbrSettings .sbr-sw")).map(function(b){return {role:b.getAttribute("role"), checked:b.getAttribute("aria-checked"), label:b.getAttribute("aria-label")};}));`);
  const sbrSwList = JSON.parse(sbrSw || "[]");
  ok(sbrSwList.length > 0 && sbrSwList.every((b) => b.role === "switch" && (b.checked === "true" || b.checked === "false") && !!b.label), `every Settings switch (${sbrSwList.length}) has role=switch, aria-checked and aria-label`);
  const settings = report("Settings", await runScan(`document.querySelector("#sbrSettings")`));
  if (STRICT && settings && !settings.err) ok(settings.under44.length === 0 && settings.unlabelled.length === 0, "Settings scan clean");
  await ev(`var b=document.querySelector("#sbrSettings .sbr-set-back"); if(b) b.click(); return 1;`); await sleep(400);

  // (f) Display & Accessibility sheet: every .hv-tg switch labelled with role/state
  await ev(`window.SMD_openDisplay(); return 1;`);
  ok(await until(`!!document.querySelector("#hvSheet .hv-tg")`, 8000), "Display sheet opened with switches");
  await sleep(500);
  const sw = await ev(`return JSON.stringify(Array.prototype.slice.call(document.querySelectorAll("#hvSheet .hv-tg")).map(function(b){return {id:b.id, role:b.getAttribute("role"), checked:b.getAttribute("aria-checked"), label:b.getAttribute("aria-label")};}));`);
  console.log("switches:", sw);
  const swList = JSON.parse(sw || "[]");
  ok(swList.length > 0 && swList.every((b) => b.role === "switch" && (b.checked === "true" || b.checked === "false") && !!b.label), "every Display switch has role=switch, aria-checked and aria-label");
  const sheet = report("DisplaySheet", await runScan(`document.querySelector("#hvSheet")`));
  if (STRICT && sheet && !sheet.err) ok(sheet.under44.length === 0 && sheet.unlabelled.length === 0, "Display sheet scan clean");
  await ev(`document.querySelectorAll("#hvSheet details").forEach(function(d){d.open=true;}); return 1;`); await sleep(150);
  const sheetOpen = report("DisplaySheet(expanded)", await runScan(`document.querySelector("#hvSheet")`));
  if (STRICT && sheetOpen && !sheetOpen.err) ok(sheetOpen.under44.length === 0 && sheetOpen.unlabelled.length === 0, "Display sheet (expanded) scan clean");

  // (f2) Experimental page scan (shares .sbr-sw, .sbr-xa-btn)
  await ev(`try{document.getElementById("hvScrim").click()}catch(e){} return 1;`); await sleep(500);
  await ev(`if(window.SMD_openExperimental) SMD_openExperimental(); return 1;`);
  ok(await until(`!!document.querySelector("#sbrExperimental .sbr-sw")`, 8000), "Experimental opened with switches");
  await sleep(350);
  const expSw = await ev(`return JSON.stringify(Array.prototype.slice.call(document.querySelectorAll("#sbrExperimental .sbr-sw")).map(function(b){return {role:b.getAttribute("role"), checked:b.getAttribute("aria-checked"), label:b.getAttribute("aria-label")};}));`);
  const expSwList = JSON.parse(expSw || "[]");
  ok(expSwList.length > 0 && expSwList.every((b) => b.role === "switch" && (b.checked === "true" || b.checked === "false") && !!b.label), `every Experimental switch (${expSwList.length}) has role=switch, aria-checked and aria-label`);
  const exp = report("Experimental", await runScan(`document.querySelector("#sbrExperimental")`));
  if (STRICT && exp && !exp.err) ok(exp.under44.length === 0 && exp.unlabelled.length === 0, "Experimental scan clean");
  await ev(`var b=document.querySelector("#sbrExperimental .sbr-set-back"); if(b) b.click(); return 1;`); await sleep(400);

  // (g) one module: Documents tile (list + opened form)
  await ev(`var t=document.querySelector('#rnavToolsGrid .rnav-tile[data-act="docs"]'); if(t){t.scrollIntoView({block:"center"}); t.click();} return !!t;`);
  ok(await until(`!!document.querySelector("#smdDocs .dl-type")`, 8000), "Documents module opened");
  await sleep(400);
  const modList = report("Module(docs:list)", await runScan(`document.querySelector("#smdDocs")`));
  if (STRICT && modList && !modList.err) ok(modList.under44.length === 0 && modList.unlabelled.length === 0, "Module(docs:list) scan clean");
  await ev(`var item=document.querySelector("#smdDocs .dl-type"); if(item) item.click(); return !!item;`); await sleep(400);
  const modForm = report("Module(docs:form)", await runScan(`document.querySelector("#smdDocs")`));
  if (STRICT && modForm && !modForm.err) ok(modForm.under44.length === 0 && modForm.unlabelled.length === 0, "Module(docs:form) scan clean");

  // (h) dark mode spot-check (Home + DisplaySheet)
  await ev(`var x=document.querySelector("#smdDocs .kit-x"); if(x) x.click(); document.body.classList.add("dark"); return 1;`); await sleep(300);
  const darkHome = report("Home(dark)", await runScan("document.body"));
  if (STRICT && darkHome && !darkHome.err) ok(darkHome.under44.length === 0 && darkHome.unlabelled.length === 0, "Home(dark) scan clean");
  await ev(`window.SMD_openDisplay(); return 1;`); await sleep(400);
  await ev(`document.querySelectorAll("#hvSheet details").forEach(function(d){d.open=true;}); return 1;`); await sleep(150);
  const darkSheet = report("DisplaySheet(dark)", await runScan(`document.querySelector("#hvSheet")`));
  if (STRICT && darkSheet && !darkSheet.err) ok(darkSheet.under44.length === 0 && darkSheet.unlabelled.length === 0, "DisplaySheet(dark) scan clean");
  await ev(`try{document.getElementById("hvScrim").click()}catch(e){} document.body.classList.remove("dark"); return 1;`); await sleep(300);

  // (i) gesture surfaces keep touch-action: none locally
  const bannerTa = await ev(`var b=document.getElementById("hrfBanner"); return b ? getComputedStyle(b).touchAction : "";`);
  console.log("banner touch-action:", bannerTa);

  console.log(fails === 0 ? "\nALL GREEN" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
