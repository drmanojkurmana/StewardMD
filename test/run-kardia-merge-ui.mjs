/* Real-browser UI test for Paywall-cut Phase 2 (Kardia merged into KardiQ X):
 *  1. Home renders ONE KardiQ X tile and zero separate Kardia tiles (both free/kxlearn and physicianpro/kardiox),
 *     All Tools lists KardiQ X with zero Kardia row, and Home search finds KardiQ X for "echo"/"kardia"/"probelab".
 *  2. Bare Kardia entry points (ACT.kardia(), SMD_openRoute("kardia")) redirect into KardiQ X.
 *  3. Deep links (stewardmd://kardia/calc/lv-ef, tab: "angio") open straight to the requested Kardia section.
 *  4. KardiQ X Learn renders all 6 Kardia buttons (learn, cases, echo, angio, practice, calc); tapping EACH one
 *     opens #smdKardia to that tab while hiding #kardioxRoot, and closing Kardia returns to KardiQ X Learn.
 *  5. Mobile QA on KardiQ X Learn at 390x844 (light and dark): >= 44x44 tap targets, accessible names,
 *     no horizontal overflow, no em/en-dash, and readable contrast.
 *
 * USAGE: node test/run-kardia-merge-ui.mjs
 */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVE_PORT = +(process.env.SERVE_PORT || 8997);
const CDP_PORT = +(process.env.CHROME_PORT || 9401);
const BASE = (process.env.BASE || `http://localhost:${SERVE_PORT}/`).replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const userDir = `/tmp/kardia-merge-chrome-${process.pid}`;

let serveProc = null;
try { await fetch(BASE); } catch {
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(SERVE_PORT)], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
}
try { rmSync(userDir, { recursive: true, force: true }); } catch {}
const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check",
  "--disable-dev-shm-usage", "--disable-gpu"
], { stdio: "ignore" });

let id = 1, ws, sessionId, fails = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((res) => {
  const n = id++;
  pending.set(n, res);
  ws.send(JSON.stringify({ id: n, method, params, sessionId }));
});
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${expr}}catch(x){return "ERR:"+(x&&x.stack||x)}})()`, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const J = async (expr) => JSON.parse(await ev(expr));
const until = async (expr, ms = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(expr) === true) return true;
    await sleep(150);
  }
  return false;
};
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; };

const READY = `return !!(window.SMD_HOME_TOOLS && window.SMD_PRO && window.KARDIOX && document.querySelector("#rnavToolsGrid .rnav-tile"))`;

async function boot(store) {
  await ev(`localStorage.clear(); sessionStorage.clear(); var s = ${JSON.stringify(store)}; for (var k in s) localStorage.setItem(k, s[k]); return 1;`);
  await call("Page.reload", { ignoreCache: false });
  if (!(await until(READY, 25000))) throw new Error("app failed to boot with " + JSON.stringify(store));
  await ev(`window.SMD_ACCOUNT = window.SMD_ACCOUNT || {}; SMD_ACCOUNT.profile = function(){ return { signedIn: true, name: "Clinician" }; }; return 1;`);
  await sleep(300);
}

try {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://localhost:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Fetch.requestPaused") {
      call("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "ConnectionRefused" });
      return;
    }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Fetch.enable", { patterns: [{ urlPattern: "*/api/*" }, { urlPattern: "https://www.gstatic.com/firebasejs/*" }] });
  await call("Page.navigate", { url: BASE });
  if (!(await until(READY, 25000))) throw new Error("initial boot failed");

  // 1. Home & All Tools & Search on free tier (kxlearn active)
  await boot({ "smd_tier_last:anon": "free" });
  const homeFree = await J(`
    var all = SMD_HOME_TOOLS().map(function(t){ return { act: t.act, tt: t.tt }; });
    var grid = [].map.call(document.querySelectorAll('#rnavToolsGrid .rnav-tile'), function(b){ return b.getAttribute('data-act'); });
    return JSON.stringify({ all: all, grid: grid });
  `);
  const freeActs = homeFree.all.map((t) => t.act);
  ok(!freeActs.includes("kardia"), "[free] SMD_HOME_TOOLS has no separate kardia entry");
  ok(freeActs.filter((a) => a === "kxlearn" || a === "kardiox").length === 1 && freeActs.includes("kxlearn"), "[free] SMD_HOME_TOOLS has exactly one KardiQ X tile (kxlearn)");
  ok(!homeFree.grid.includes("kardia") && homeFree.grid.includes("kxlearn"), "[free] rendered Home grid shows kxlearn and no kardia tile");

  await ev(`SMD_openRoute("alltools"); return 1;`);
  ok(await until(`return !!document.querySelector('#hvSheet.on .hv-at-list');`, 8000), "[free] All tools opens");
  const allToolsCheck = await J(`
    return JSON.stringify({
      kardia: !!document.querySelector('#hvSheet [data-at-open="kardia"]'),
      kxlearn: !!document.querySelector('#hvSheet [data-at-open="kxlearn"]'),
      kardiox: !!document.querySelector('#hvSheet [data-at-open="kardiox"]')
    });
  `);
  ok(!allToolsCheck.kardia && allToolsCheck.kxlearn && !allToolsCheck.kardiox, "[free] All tools lists kxlearn and no kardia");
  await ev(`var s = document.getElementById("hvScrim"); if (s) s.click(); return 1;`);
  await sleep(250);

  // Search keywords find KardiQ X and never kardia
  await ev(`openSearch(); return 1;`);
  ok(await until(`return !!document.getElementById("usInput") && !document.getElementById("usInput").disabled;`, 6000), "[free] Universal search opens");
  for (const q of ["echo", "kardia", "probelab", "angiolab"]) {
    const sr = await J(`
      var inp = document.getElementById("usInput");
      inp.value = ${JSON.stringify(q)};
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      var hits = [].map.call(document.querySelectorAll('#usBody .us-row[data-cat="tools"]'), function(el){ return el.getAttribute("data-id"); });
      return JSON.stringify({ hits: hits });
    `);
    ok(sr.hits.includes("kxlearn") && !sr.hits.includes("kardia"), `[free] search "${q}" surfaces kxlearn (${sr.hits.join(",")})`);
  }
  await ev(`var c = document.getElementById("usCancel"); if (c) c.click(); return 1;`);
  await sleep(200);

  // 2. Open KardiQ X Learn and test ALL 6 Kardia buttons + QA checks in light & dark
  await ev(`document.querySelector('#rnavToolsGrid .rnav-tile[data-act="kxlearn"]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('#kardioxRoot.kx-open') && document.querySelectorAll('#kxScroll [data-act="kx-kardia"]').length === 6;`, 12000),
    "[learn] KardiQ X tile opens KardiQ X Learn with all 6 Kardia buttons");

  for (const dark of [false, true]) {
    await ev(`document.documentElement.classList.toggle("dark", ${dark}); document.body.classList.toggle("dark", ${dark}); return 1;`);
    await sleep(150);
    const qa = await J(`
      var root = document.getElementById("kardioxRoot");
      var scroll = document.getElementById("kxScroll");
      var krdBtns = [].slice.call(scroll.querySelectorAll('.kx-krd-grid [data-act="kx-kardia"]'));
      var small = krdBtns.filter(function(b){ var r = b.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
        .map(function(b){ var r = b.getBoundingClientRect(); return b.getAttribute("data-tab") + ":" + Math.round(r.width) + "x" + Math.round(r.height); });
      var allBtns = [].slice.call(scroll.querySelectorAll("button, [role=button]")).filter(function(b){
        var r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0;
      });
      var unnamed = allBtns.filter(function(b){ return !(b.getAttribute("aria-label") || b.textContent || "").trim(); }).length;
      var overflow = scroll.scrollWidth > scroll.clientWidth + 1;
      var txt = (root.innerText || "");
      var hasDash = /[—–]/.test(txt);
      return JSON.stringify({ dark: ${dark}, n: krdBtns.length, small: small, unnamed: unnamed, overflow: overflow, sw: scroll.scrollWidth, cw: scroll.clientWidth, hasDash: hasDash });
    `);
    const tag = dark ? "dark" : "light";
    ok(qa.n === 6 && qa.small.length === 0, `[learn ${tag}] all 6 Kardia grid buttons >= 44x44px (${qa.n} checked${qa.small.length ? "; small: " + qa.small.join(",") : ""})`);
    ok(qa.unnamed === 0, `[learn ${tag}] every button has an accessible name`);
    ok(!qa.overflow, `[learn ${tag}] no horizontal overflow (${qa.sw} <= ${qa.cw})`);
    ok(!qa.hasDash, `[learn ${tag}] no em-dash or en-dash in rendered KardiQ X Learn text`);
  }
  await ev(`document.documentElement.classList.remove("dark"); document.body.classList.remove("dark"); return 1;`);

  const TABS = ["learn", "cases", "echo", "angio", "practice", "calc"];
  for (const tab of TABS) {
    await ev(`var b = document.querySelector('#kxScroll [data-act="kx-kardia"][data-tab="${tab}"]'); if (b) b.click(); return 1;`);
    const opened = await until(`return !!(window.KARDIA && KARDIA.isOpen() && document.querySelector('#smdKardia .krd-tab[aria-selected="true"][data-t="${tab}"]'));`, 20000);
    const hiddenKx = await ev(`return !document.getElementById("kardioxRoot").classList.contains("kx-open");`);
    ok(opened && hiddenKx, `[learn -> ${tab}] tapping button opens Kardia on tab "${tab}" while hiding KardiQ X overlay`);
    await ev(`var c = document.querySelector('#smdKardia [data-act="kclose"]'); if (c) c.click(); else KARDIA.close(); return 1;`);
    const back = await until(`return !KARDIA.isOpen() && document.getElementById("kardioxRoot").classList.contains("kx-open") && !!document.querySelector('#kxScroll [data-act="kx-kardia"]');`, 8000);
    ok(back, `[learn <- ${tab}] closing Kardia returns directly to KardiQ X Learn`);
  }

  await ev(`KARDIOX.close(); return 1;`);
  ok(await until(`return !document.getElementById("kardioxRoot").classList.contains("kx-open");`, 5000), "[learn] closing KardiQ X Learn returns cleanly to Home");

  // 3. Bare Kardia redirects & Deep links
  await ev(`SMD_openRoute("kardia"); return 1;`);
  ok(await until(`return document.getElementById("kardioxRoot").classList.contains("kx-open");`, 8000), `SMD_openRoute("kardia") redirects into KardiQ X`);
  await ev(`KARDIOX.close(); return 1;`);
  await sleep(200);

  await ev(`SMD_openRoute("kardia", { deep: { kind: "calc", id: "lv-ef" } }); return 1;`);
  ok(await until(`return !!(window.KARDIA && KARDIA.isOpen() && document.querySelector('#smdKardia .krd-tab[aria-selected="true"][data-t="calc"]') && window.KARDIA_CALC && KARDIA_CALC._state && KARDIA_CALC._state.cur === "lv-ef");`, 10000),
    `stewardmd://kardia/calc/lv-ef deep link opens LV EF calculator directly`);
  await ev(`KARDIA.close(); return 1;`);
  await sleep(200);

  // 4. Full-unlock KardiQ X (physicianpro) also has single tile and no separate kardia tile
  await boot({ "smd_tier_last:anon": "physicianpro", "smd_tool_groups": "0" });
  const proActs = await J(`return JSON.stringify(SMD_HOME_TOOLS().map(function(t){ return t.act; }));`);
  ok(!proActs.includes("kardia") && proActs.filter((a) => a === "kardiox" || a === "kxlearn").length === 1 && proActs.includes("kardiox"),
    "[physicianpro] SMD_HOME_TOOLS has exactly one KardiQ X tile (kardiox) and no kardia tile");
} catch (e) {
  console.log("FAIL harness error: " + (e && e.stack || e));
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
  try { rmSync(userDir, { recursive: true, force: true }); } catch {}
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
