/* Module samples in the REAL app bundle (headless Chrome, a test harness, not a product): Anaesthetica (Narke) as a
 * free and as a paid account, with smd_module_samples on, and with it off.
 *   - flag off, free: every unit and lesson is open (today's behaviour), no sample lock anywhere
 *   - flag on, free: the first unit opens, a lesson in unit 2 shows the Pro notice with its own key and does not open
 *   - flag on, paid: everything opens, no notice
 * USAGE: node test/run-module-samples-ui.mjs   (PORT=<free port> CHROME_PORT=<free port>) */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || 8987) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || 9389), userDir = (process.env.CLAUDE_JOB_DIR || process.env.TMPDIR || "/tmp") + "/module-samples-chrome-" + PORT;
rmSync(userDir, { recursive: true, force: true });
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8987"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--window-size=390,844"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(200); } return false; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start");
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;

  // One scenario: fresh Narke state, flag on/off, paid or free; open Learn and try unit 1 and unit 2.
  async function scenario(name, flag, paid) {
    await call("Page.navigate", { url: BASE });
    await until(`return !!(window.NARKE && window.SMD_showHome && window.SMD_MODULE_SAMPLES);`, 30000);
    await ev(`try{["smd_narke","smd_narke_prefs","smd_narke_v1","smd_module_samples"].forEach(function(k){localStorage.removeItem(k)}); ${flag ? `localStorage.setItem("smd_module_samples","1");` : ""} localStorage.setItem("smd_my_specialty","anaesthesia");}catch(e){} return 1;`);
    await call("Page.navigate", { url: BASE });
    await until(`return !!(window.NARKE && window.SMD_showHome && window.SMD_MODULE_SAMPLES);`, 30000);
    await ev(clean); await ev(`SMD_showHome(); return 1;`); await sleep(500);
    if (paid) await ev(`SMD_PRO.isProSync = function(){return true;}; return 1;`);
    ok(await ev(`return SMD_MODULE_SAMPLES.on() === ${!!flag} && SMD_MODULE_SAMPLES.active() === ${!!(flag && !paid)};`) === true, `${name}: helper reports on=${!!flag} active=${!!(flag && !paid)}`);
    ok(await ev(`return !!document.querySelector('.rnav-tile[data-act=narke]');`) === true, `${name}: the Anaesthetica Home tile is still there`);
    await ev(`SMD_openRoute("narke"); return 1;`);
    ok(await until(`return NARKE.isOpen() && !!document.querySelector('#smdNarke [data-act=pick][data-t=learn]');`, 20000), `${name}: Anaesthetica opens`);
    await ev(`document.querySelector('#smdNarke [data-act=pick][data-t=learn]').click(); return 1;`);
    ok(await until(`return document.querySelectorAll('#smdNarke .ln-unit').length > 1;`, 20000), `${name}: the unit list renders`);
    // the old Resident trial badge is also .sp-pro ("1 free try"); the sample lock reads exactly "Pro"
    const chips = await ev(`return Array.prototype.filter.call(document.querySelectorAll('#smdNarke .ln-unit .sp-pro'), function(e){return /(^|\\s)Pro$/.test(e.textContent.trim());}).length;`);
    const rows = await ev(`return document.querySelectorAll('#smdNarke .ln-unit .ln-row').length;`);
    const noticeUp = `return !!document.getElementById("smdProNotice");`;
    // unit 1, first lesson
    await ev(`document.querySelectorAll('#smdNarke .ln-unit')[0].querySelector('.ln-row').click(); return 1;`);
    await sleep(700);
    ok(await ev(`return NARKE._st.view === "lesson";`) === true && await ev(noticeUp) === false, `${name}: a lesson in unit 1 opens, no notice`);
    await ev(`NARKE.back(); return 1;`); await sleep(400);
    await ev(`var u=document.querySelectorAll('#smdNarke .ln-unit'); if(!u.length){ document.querySelector('#smdNarke [data-act=pick][data-t=learn]') && 0; } return 1;`);
    ok(await until(`return document.querySelectorAll('#smdNarke .ln-unit').length > 1;`, 8000), `${name}: back to the unit list`);
    // unit 2, first lesson
    await ev(`document.querySelectorAll('#smdNarke .ln-unit')[1].querySelector('.ln-row').click(); return 1;`);
    await sleep(900);
    const view = await ev(`return NARKE._st.view;`);
    const title = await ev(`var d=document.getElementById("smdProNotice"); return d ? d.querySelector("h3").textContent : "";`);
    return { chips, rows, view, noticeUp: await ev(noticeUp), title };
  }

  const off = await scenario("flag off, free", false, false);
  ok(off.chips === 0, `flag off, free: no sample lock on any row (${off.chips} chips, ${off.rows} rows)`);
  ok(off.view === "lesson" && !off.noticeUp, "flag off, free: a unit 2 lesson opens, no notice (today's behaviour)");

  const free = await scenario("flag on, free", true, false);
  ok(free.chips > 0, `flag on, free: locked units and rows show a Pro lock (${free.chips} locks over ${free.rows} lesson rows)`);
  ok(free.noticeUp && free.view !== "lesson", "flag on, free: a unit 2 lesson does not open and the Pro notice shows");
  ok(/The full Anaesthetica course/.test(free.title), `flag on, free: the notice is the module's own (${JSON.stringify(free.title)})`);
  ok(!/[\u2013\u2014]/.test(free.title), "flag on, free: no dash in the notice title");

  const paid = await scenario("flag on, paid", true, true);
  ok(paid.chips === 0, "flag on, paid: no sample lock on any row");
  ok(paid.view === "lesson" && !paid.noticeUp, "flag on, paid: a unit 2 lesson opens, no notice");

  // Ophthalmos is patched from outside (its files stay byte-identical to the module repo): same checks through the real Learn tab.
  async function ophScenario(name, paid) {
    await call("Page.navigate", { url: BASE });
    await until(`return !!(window.OPHTHALMOS && window.SMD_showHome && window.SMD_MODULE_SAMPLES);`, 30000);
    await ev(`try{["smd_ophthalmos","smd_ophthalmos_v1","smd_ophthalmos_prefs"].forEach(function(k){localStorage.removeItem(k)}); localStorage.setItem("smd_module_samples","1");}catch(e){} return 1;`);
    await call("Page.navigate", { url: BASE });
    await until(`return !!(window.OPHTHALMOS && window.SMD_showHome && window.SMD_MODULE_SAMPLES);`, 30000);
    await ev(clean); await ev(`SMD_showHome(); return 1;`); await sleep(500);
    if (paid) await ev(`SMD_PRO.isProSync = function(){return true;}; return 1;`);
    await ev(`OPHTHALMOS.open(); return 1;`);
    ok(await until(`return !!document.querySelector('#smdOphthalmos [data-act=lnpick][data-t=learn]');`, 30000), `${name}: Ophthalmos opens`);
    await until(`return !!(window.OPHTHALMOS._sampled);`, 20000);
    ok(await ev(`return window.OPHTHALMOS._sampled === true;`) === true, `${name}: the sample patch loaded with the module`);
    await ev(`document.querySelector('#smdOphthalmos [data-act=lnpick][data-t=learn]').click(); return 1;`);
    ok(await until(`return document.querySelectorAll('#smdOphthalmos .ln-unit').length > 1;`, 20000), `${name}: the unit list renders`);
    await sleep(500);
    const locks = await ev(`return document.querySelectorAll('#smdOphthalmos [data-sample-lock]').length;`);
    await ev(`document.querySelectorAll('#smdOphthalmos .ln-unit')[0].querySelector('.ln-row').click(); return 1;`);
    await sleep(900);
    const first = await ev(`return !!document.getElementById("smdProNotice");`) === false;
    await ev(`OPHTHALMOS.back(); return 1;`);
    await until(`return document.querySelectorAll('#smdOphthalmos .ln-unit').length > 1;`, 8000);
    await ev(`document.querySelectorAll('#smdOphthalmos .ln-unit')[1].querySelector('.ln-row').click(); return 1;`);
    await sleep(900);
    const title = await ev(`var d=document.getElementById("smdProNotice"); return d ? d.querySelector("h3").textContent : "";`);
    return { locks, first, title };
  }
  const oFree = await ophScenario("Ophthalmos flag on, free", false);
  ok(oFree.first, "Ophthalmos flag on, free: a unit 1 lesson opens with no notice");
  ok(oFree.locks > 0, `Ophthalmos flag on, free: locked units and rows show a Pro lock (${oFree.locks})`);
  ok(/The full Ophthalm\u00f3s course/.test(oFree.title), `Ophthalmos flag on, free: a unit 2 lesson shows the module's own notice (${JSON.stringify(oFree.title)})`);
  const oPaid = await ophScenario("Ophthalmos flag on, paid", true);
  ok(oPaid.locks === 0 && oPaid.title === "", "Ophthalmos flag on, paid: no locks and a unit 2 lesson opens with no notice");

  console.log(fails === 0 ? "\nALL GREEN: module samples gate Anaesthetica for free accounts only, flag on only" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
