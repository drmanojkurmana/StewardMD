/* Headless Chrome UI test for licecg Phase 2:
 *   - Matched lessons (e.g. stemi-anterior-01, wpw-01) load real PTB-XL WebPs from /assets/kardiox-learn-v2/
 *     with naturalWidth > 0 and PTB-XL CC BY 4.0 attribution caption on lesson and quiz screens
 *   - Unmatched lessons (e.g. brugada-01) still display "ECG image being redrawn"
 *   - PrepNucleus ECG Atlas renders 457 v2 WebPs + 684 pending notices with zero legacy /assets/kardiox-learn/
 *     (strict follow-up counts; the two lead-review partial-match lessons show "being redrawn")
 *   - Image Library Cardiology system loads cleared PTB-XL ECG library items
 *   - Zero network requests to /assets/kardiox-learn/ and zero uncaught JS exceptions
 * USAGE: node test/run-licecg-phase2-ui.mjs */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || await freePort();
const BASE = (process.env.BASE || `http://localhost:${port}/`).replace(/\/?$/, "/");
const CDP_PORT = +(process.env.CHROME_PORT || await freePort());
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/kx-licecg2-chrome-" + CDP_PORT + "-" + Date.now();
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
  ok(await until(`return !!(window.KARDIOX && window.SMD_KARDIOX_ROUTER && window.SMD_KARDIOX_CONTENT && window.PREP && window.SMD_IMGLIB);`, 25000),
    "app boots with KardiQ X, PrepNucleus, and Image Library");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();}); return 1;`);

  await ev(`KARDIOX.open(); return 1;`);
  await sleep(300);
  await ev(`var b=document.querySelector(".smd-beta-b"); if(b) b.click(); return 1;`);
  ok(await until(`return (window.SMD_KARDIOX_CONTENT && window.SMD_KARDIOX_CONTENT.ecgs && window.SMD_KARDIOX_CONTENT.ecgs.length === 1141);`, 20000),
    "KardiQ X loads all 1,141 lessons");

  // 1. Matched v2 lesson renders real WebP + PTB-XL CC BY 4.0 caption
  await ev(`SMD_KARDIOX_ROUTER.openLesson("wpw-01"); return 1;`);
  ok(await until(`var i=document.querySelector("#kxScroll img.kx-lesson-ecg-img"); return !!(i && i.complete && i.naturalWidth > 0);`, 12000),
    "matched lesson (wpw-01) loads v2 PTB-XL WebP with naturalWidth > 0");
  const wpwState = JSON.parse(await ev(`
    var s = document.getElementById("kxScroll");
    var i = s.querySelector("img.kx-lesson-ecg-img");
    var c = s.querySelector(".kx-lesson-ecg-cap");
    return JSON.stringify({ src: i ? i.getAttribute("src") : "", w: i ? i.naturalWidth : 0, cap: c ? c.textContent : "" });
  `));
  ok(/^\/assets\/kardiox-learn-v2\/ptbxl-.*\.webp$/.test(wpwState.src) && wpwState.w > 200 && /PTB-XL.*CC BY 4\.0/.test(wpwState.cap),
    `wpw-01 shows ${wpwState.src} (${wpwState.w}px) and credit "${wpwState.cap}"`);

  // 2. Matched lesson quiz renders v2 WebP stem
  await ev(`var q=document.querySelector('[data-act="kxnav:quiz"]'); if(q) q.click(); return 1;`);
  ok(await until(`var i=document.querySelector("#kxScroll img.kx-quiz-stem-img"); return !!(i && i.complete && i.naturalWidth > 0);`, 10000),
    "matched lesson quiz renders v2 PTB-XL WebP stem image");

  // 3. Unmatched lesson stays "ECG image being redrawn"
  await ev(`SMD_KARDIOX_ROUTER.openLesson("brugada-01"); return 1;`);
  ok(await until(`var s=document.getElementById("kxScroll"); return !!(s && /ECG image being redrawn/.test(s.textContent));`, 10000),
    "unmatched lesson (brugada-01) displays 'ECG image being redrawn'");

  // 3b. Strict follow-up: the lead-review partial-match lesson now shows "being redrawn"
  await ev(`SMD_KARDIOX_ROUTER.openLesson("tb-ecg-ecg-inferior-wall-m-i-with-third-degree-av-block"); return 1;`);
  ok(await until(`var s=document.getElementById("kxScroll"); return !!(s && /ECG image being redrawn/.test(s.textContent));`, 10000),
    "strict-dropped lesson (inferior MI with third-degree AV block) displays 'ECG image being redrawn'");

  // 4. PrepNucleus ECG Atlas renders 457 v2 WebPs + 684 pending notices
  await ev(`KARDIOX.close(); return 1;`);
  await sleep(200);
  await ev(`PREP.open({ subject: "ss-cardiology" }); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act="il-ecg"]');`, 20000),
    "PrepNucleus Cardiology shows ECG atlas button");
  await ev(`document.querySelector('[data-act="il-ecg"]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll(".pn-il-card").length === 1141;`, 15000),
    "PrepNucleus ECG atlas renders all 1,141 cards");
  const pnState = JSON.parse(await ev(`
    var cards = document.querySelectorAll(".pn-il-card").length;
    var pending = document.querySelectorAll(".pn-il-pending").length;
    var v2Imgs = [].filter.call(document.querySelectorAll(".pn-il-fig img"), function(i){ return /\\/assets\\/kardiox-learn-v2\\//.test(i.getAttribute("src")||""); }).length;
    var ptbCaps = [].filter.call(document.querySelectorAll(".pn-il-fig figcaption"), function(c){ return /PTB-XL.*CC BY 4\\.0/.test(c.textContent); }).length;
    return JSON.stringify({ cards: cards, pending: pending, v2Imgs: v2Imgs, ptbCaps: ptbCaps });
  `));
  ok(pnState.cards === 1141 && pnState.v2Imgs === 457 && pnState.pending === 684 && pnState.ptbCaps === 457,
    `PrepNucleus ECG atlas shows ${pnState.v2Imgs} v2 WebPs with PTB-XL credit and ${pnState.pending} pending notices`);

  // 5. Image Library cardiology loads cleared PTB-XL ECGs
  await ev(`PREP.close(); return 1;`);
  await sleep(200);
  await ev(`SMD_IMGLIB.open({ system: "cardiology" }); return 1;`);
  ok(await until(`return document.querySelectorAll("#smdImgLib .igl-card").length > 0;`, 15000),
    "Image Library Cardiology opens with cleared images");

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
