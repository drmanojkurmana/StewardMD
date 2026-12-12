/* Headless Chrome UI test for licecg Phase 1:
 *   - KardiQ X Learn loads all 1,141 lessons with zero [blog] prefixes
 *   - Withdrawn lessons show "ECG image being redrawn", keep lesson text, and send zero requests to /assets/kardiox-learn/
 *   - Quiz for a withdrawn lesson shows "ECG image being redrawn" instead of fake SVG
 *   - PrepNucleus ECG Atlas shows "ECG image being redrawn" and zero [blog] prefixes
 * USAGE: node test/run-licecg-phase1-ui.mjs */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || await freePort();
const BASE = (process.env.BASE || `http://localhost:${port}/`).replace(/\/?$/, "/");
const CDP_PORT = +(process.env.CHROME_PORT || await freePort());
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/kx-licecg-chrome-" + CDP_PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(port)], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu", "--mute-audio"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
const netReqs = [];
const errors = [];
let ws, sessionId;

const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); });
};
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const until = async (e, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(150); }
  return false;
};

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

try {
  let ver, t = 0;
  while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") netReqs.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") errors.push((m.params.exceptionDetails && m.params.exceptionDetails.text) || "exception");
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable", {});
  await call("Network.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_ONBOARD=false;` });

  await call("Page.navigate", { url: BASE + "?kardiox=1&kardioxbackend=0&mlab=0" });
  ok(await until(`return !!(window.KARDIOX && window.SMD_KARDIOX_ROUTER && window.SMD_KARDIOX_CONTENT && window.PREP);`, 25000),
    "app boots with KardiQ X and PrepNucleus");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();}); return 1;`);

  await ev(`KARDIOX.open(); return 1;`);
  await sleep(300);
  await ev(`var b=document.querySelector(".smd-beta-b"); if(b) b.click(); return 1;`);
  ok(await until(`return (window.SMD_KARDIOX_CONTENT && window.SMD_KARDIOX_CONTENT.ecgs && window.SMD_KARDIOX_CONTENT.ecgs.length === 1141);`, 20000),
    "KardiQ X lazy-loads all 1,141 lessons");

  await ev(`SMD_KARDIOX_ROUTER.nav("library"); return 1;`);
  ok(await until(`return document.querySelectorAll("#kxLibSections .kx-lib-row").length === 1141;`, 15000),
    "KardiQ X Learn library renders all 1,141 lesson rows");

  const hasBlogLib = await ev(`return [].some.call(document.querySelectorAll("#kxLibSections .kx-lib-row"), function(r){ return /\\[blog\\]/i.test(r.textContent); });`);
  ok(hasBlogLib === false, "KardiQ X Learn library has zero [blog] prefixes");

  await ev(`SMD_KARDIOX_ROUTER.openLesson("brugada-01"); return 1;`);
  ok(await until(`var s=document.getElementById("kxScroll"); return !!(s && /ECG image being redrawn/.test(s.textContent));`, 10000),
    "withdrawn/unmatched lesson displays 'ECG image being redrawn'");

  const lesState = JSON.parse(await ev(`
    var s = document.getElementById("kxScroll");
    var imgs = [].map.call(s.querySelectorAll("img"), function(i){ return i.getAttribute("src")||""; });
    return JSON.stringify({
      hasBlog: /\\[blog\\]/i.test(s.textContent),
      imgs: imgs.length,
      textLen: s.textContent.length,
      hasOverview: !!s.querySelector(".kx-lesson-overview")
    });
  `));
  ok(!lesState.hasBlog && lesState.imgs === 0 && lesState.textLen > 200 && lesState.hasOverview,
    "withdrawn lesson preserves overview/text, strips [blog], and renders no <img>");

  await ev(`var q=document.querySelector('[data-act="kxnav:quiz"]'); if(q) q.click(); return 1;`);
  ok(await until(`var s=document.getElementById("kxScroll"); return !!(s && /ECG image being redrawn/.test(s.textContent));`, 10000),
    "withdrawn lesson quiz displays 'ECG image being redrawn'");
  ok(await ev(`var s=document.getElementById("kxScroll"); return !s.querySelector(".kx-quiz-stem svg") && s.querySelectorAll("img").length===0;`) === true,
    "withdrawn lesson quiz does not substitute fake SVG or legacy <img>");

  await ev(`KARDIOX.close(); return 1;`);
  await sleep(200);
  await ev(`PREP.open({ subject: "ss-cardiology" }); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act="il-ecg"]');`, 20000),
    "PrepNucleus Cardiology subject screen shows ECG atlas button");
  await ev(`document.querySelector('[data-act="il-ecg"]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll(".pn-il-card").length === 1141;`, 15000),
    "PrepNucleus ECG atlas renders all 1,141 cards");

  const pnState = JSON.parse(await ev(`
    var cards = document.querySelectorAll(".pn-il-card");
    var pending = document.querySelectorAll(".pn-il-pending").length;
    var legacyImgs = [].filter.call(document.querySelectorAll(".pn-il-fig img"), function(i){ return /^\\/?assets\\/kardiox-learn\\//.test(i.getAttribute("src")||""); }).length;
    var v2Imgs = [].filter.call(document.querySelectorAll(".pn-il-fig img"), function(i){ return /\\/assets\\/kardiox-learn-v2\\//.test(i.getAttribute("src")||""); }).length;
    var hasBlog = [].some.call(cards, function(c){ return /\\[blog\\]/i.test(c.textContent); });
    return JSON.stringify({ cards: cards.length, pending: pending, legacyImgs: legacyImgs, v2Imgs: v2Imgs, hasBlog: hasBlog });
  `));
  ok(pnState.pending === 427 && pnState.v2Imgs === 714 && pnState.legacyImgs === 0 && !pnState.hasBlog,
    `PrepNucleus ECG atlas shows ${pnState.v2Imgs} v2 ECGs, ${pnState.pending} pending notices, 0 legacy images, and no [blog]`);

  const legacyNet = netReqs.filter((u) => /\/assets\/kardiox-learn\//.test(u));
  ok(legacyNet.length === 0, `zero network requests to /assets/kardiox-learn/ (got ${legacyNet.length})`);
  ok(errors.length === 0, `zero uncaught JS exceptions (got ${errors.length})`);
} catch (e) {
  console.error("HARNESS ERROR:", e.message);
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
  if (serveProc) serveProc.kill();
  process.exit(fails === 0 ? 0 : 1);
}
