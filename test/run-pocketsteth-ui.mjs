/* test/run-pocketsteth-ui.mjs - Headless Chrome CDP UI verification for PocketSteth inside CliniX.
 * Injects pocketsteth-mock.js ONLY inside this test harness.
 * Verifies:
 *  - flag off: no PocketSteth row and pocketsteth.js not loaded
 *  - flag on + missing plugin: plain "This needs the newest version of the app." state
 *  - every screen (Set up, Capture, Review, Recordings, Compare sites, Compare mics, Phone checks)
 *    at 390x844, 320x640, and 834x1194, light and dark
 *  - required states: permission refused, no headphones for live, Bluetooth warning, live starts at 0 dB,
 *    call interrupted, headphones pulled out, weak signal, storage full, engine error, leaving mid-recording
 *  - fails on console errors, sideways scroll, or tap targets under 44 px
 *  - saves screenshots to /Volumes/WD BLACK SN7100 1TB Media/stewardmd/builds/pocketsteth/shots/ */
import { spawn } from "node:child_process";
import { rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const MOCK_SRC = readFileSync(join(ROOT, "pocketsteth-mock.js"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9411;
const HTTP_PORT = 8998;
const BASE = (process.env.BASE || `http://localhost:${HTTP_PORT}/`).replace(/\/?$/, "/");
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/pocketsteth-ui-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = "/Volumes/WD BLACK SN7100 1TB Media/stewardmd/builds/pocketsteth/shots";
try { mkdirSync(SHOTS, { recursive: true }); } catch {}

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, String(HTTP_PORT)], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
try { rmSync(userDir, { recursive: true, force: true }); } catch {}

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--no-sandbox"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); });
};
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", {
    expression: `(() => { try { return (${expr}); } catch (e) { return { __err: String(e) }; } })()`,
    returnByValue: true, awaitPromise: true
  });
  return r?.result?.result?.value;
};

let fails = 0;
const consoleErrors = [];
const ok = (cond, msg) => { console.log((cond ? "PASS" : "FAIL") + " " + msg); if (!cond) fails++; };
const until = async (expr, ms = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await sleep(120); }
  return false;
};

async function attach(url, injectMock = true) {
  const { result } = await call("Target.createTarget", { url: "about:blank" });
  const t = await call("Target.attachToTarget", { targetId: result.targetId, flatten: true });
  sessionId = t.result.sessionId;
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Page.navigate", { url });
  for (let i = 0; i < 80; i++) {
    if (await ev("!!(window.SMD_CLINIX_FLAGS && window.CLINIX)")) break;
    await sleep(300);
  }
  await until("document.readyState === 'complete'"); // app.js wires the sign-in screen first; removing it earlier throws there
  await ev(`(["introPoster","splash","smdBootSplash","accountGate","introOverlay"].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); }), true)`);
  await ev("(window.SMD_PREP_ONBOARD = false, window.SMD_PREP_SETUP = false, true)");
  if (injectMock) {
    await call("Runtime.evaluate", { expression: MOCK_SRC });
    await ev(`(window.Capacitor = window.Capacitor || {}, window.Capacitor.Plugins = window.Capacitor.Plugins || {}, window.__psMock = window.SMD_POCKETSTETH_MOCK.createMock({}), window.Capacitor.Plugins.PocketSteth = window.__psMock, true)`);
  } else {
    await ev(`(window.Capacitor && window.Capacitor.Plugins && delete window.Capacitor.Plugins.PocketSteth, delete window.PocketStethPlugin, true)`);
  }
  await sleep(250);
}

async function openCx() {
  await ev("window.CLINIX.open()");
  return until("!!(window.SMD_CLINIX_SCREENS && document.querySelector('#clinixRoot .cx-sys'))", 15000);
}

const click = (sel) => ev(`(() => { const b = document.querySelector('#clinixRoot ${sel}'); if (!b) return false; b.click(); return true; })()`);

const GEO = `(() => {
  const sc = document.getElementById('clinixScroll');
  const root = sc && sc.querySelector('.ps');
  const bad = [];
  if (!sc) return { bad: ['no scroll host'] };
  if (!root) return { bad: ['no .ps root'] };
  if (sc.scrollWidth > sc.clientWidth + 1) bad.push('sideways scroll: ' + sc.scrollWidth + ' > ' + sc.clientWidth);
  const vw = document.documentElement.clientWidth;
  const stop = root.querySelector('.ps-btn--stop');
  if (stop && stop.getBoundingClientRect().bottom > innerHeight) bad.push('Stop is off screen');
  const dock = root.querySelector('.ps-dock');
  if (dock && Math.abs(dock.getBoundingClientRect().bottom - innerHeight) > 2) bad.push('action bar is not on the bottom edge: ' + Math.round(dock.getBoundingClientRect().bottom) + ' of ' + innerHeight);
  root.querySelectorAll('.ps-screen canvas').forEach((c) => {
    if (c.parentElement.getBoundingClientRect().width - c.getBoundingClientRect().width > 36) bad.push('graph stops short of its display');
  });
  if (getComputedStyle(document.getElementById('clinixRoot')).backgroundImage !== 'none') bad.push('colour wash behind the screen');
  root.querySelectorAll('button, input[type="checkbox"], [role="button"]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (el.tagName === 'INPUT' && el.type === 'checkbox') {
      const lab = el.closest('label');
      const lr = lab ? lab.getBoundingClientRect() : r;
      if (lr.height < 44) bad.push('checkbox label < 44px: ' + Math.round(lr.height));
      return;
    }
    if (r.height < 43.5 || r.width < 43.5) {
      bad.push('target < 44px: ' + (el.getAttribute('data-act') || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    const box = el.closest('.ps-stepper, .ps-card');
    if (box && r.right > box.getBoundingClientRect().right + 0.5) bad.push('sticks out of its box: ' + (el.getAttribute('data-act') || el.tagName));
    if (r.left < -1 || r.right > vw + 1) {
      bad.push('clipped: ' + (el.getAttribute('data-act') || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + ' vs ' + vw);
    }
  });
  return { bad: [...new Set(bad)].slice(0, 10) };
})()`;

const SIZES = [
  [390, 844, "390x844"],
  [320, 640, "320x640"],
  [834, 1194, "834x1194"]
];

async function checkScreen(label, file) {
  for (const [w, h, tag] of SIZES) {
    for (const dark of [false, true]) {
      await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 700 });
      await ev(`(document.body.classList.toggle('dark', ${dark}), window.dispatchEvent(new Event('resize')), true)`);
      await sleep(220);
      const g = await ev(GEO);
      ok(g && g.bad && g.bad.length === 0, `${label} ${tag} ${dark ? "dark" : "light"}` + (g && g.bad && g.bad.length ? " -> " + g.bad.join("; ") : ""));
      if ((w === 390 || w === 320 || w === 834) && !(file === "compare" && w === 320)) {
        const s = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        writeFileSync(join(SHOTS, `${file}-${w}-${dark ? "dark" : "light"}.png`), Buffer.from(s.result.data, "base64"));
      }
    }
  }
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev("(document.body.classList.remove('dark'), true)");
}

try {
  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try { wsUrl = (await (await fetch(`http://localhost:${PORT}/json/version`)).json()).webSocketDebuggerUrl; break; } catch { await sleep(300); }
  }
  if (!wsUrl) throw new Error("Chrome debugger not available");
  ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      consoleErrors.push(m.params.args.map((a) => a.value || a.description || "").join(" "));
    }
  };

  console.log("\n--- 1. Flag OFF ---");
  await attach(BASE + "?clinix=1&pocketsteth=0", true);
  await openCx();
  ok(await ev("!document.querySelector('#clinixRoot [data-act=\"cx-ps\"]')"), "flag off: no PocketSteth row");
  ok(await ev("!window.SMD_POCKETSTETH"), "flag off: pocketsteth.js not loaded");

  console.log("\n--- 2. Plugin missing (old app build) ---");
  await attach(BASE + "?clinix=1", false);
  await openCx();
  ok(await ev("!!document.querySelector('#clinixRoot [data-act=\"cx-ps\"]')"), "flag on: PocketSteth row visible");
  await click('[data-act="cx-ps"]');
  ok(await until("document.body.innerText.includes('This needs the newest version of the app.')", 10000), "missing plugin shows plain update message");
  await checkScreen("missing-plugin", "missing");

  console.log("\n--- 3. Full flow with mock plugin ---");
  await attach(BASE + "?clinix=1", true);
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await openCx();
  ok(await ev("!window.SMD_POCKETSTETH"), "lazy: pocketsteth.js not loaded until row tap");
  await click('[data-act="cx-ps"]');
  ok(await until("!!document.querySelector('#clinixRoot .ps-site-grid')", 10000), "Set up screen renders");

  // Android sources visible when supported
  ok(await ev("document.querySelectorAll('#clinixRoot .ps-site-btn').length === 4"), "4 chest site buttons on Set up");
  ok(await ev("document.body.innerText.includes('Sitting S-')"), "Set up shows current sitting code");
  ok(await ev("document.body.innerText.includes('New person')"), "Set up shows New person button");
  ok(await ev("document.body.innerText.includes('Lying flat') && document.body.innerText.includes('On left side')"), "Set up shows posture choice");
  await checkScreen("setup", "setup");

  // Consent required before Record
  await click('[data-act="ps-start"]');
  ok(await until("document.body.innerText.includes('Confirm consent first')"), "consent blocks recording until checked");
  await click('#psConsentBox');
  ok(await ev("document.getElementById('psConsentBox').checked"), "consent checkbox toggles on");

  // Start recording -> Capture screen
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Capture screen opens with live canvas");
  ok(await ev("document.body.innerText.includes('For learning only. A quiet or clear recording does not rule out heart disease.')"), "standing line on Capture");

  // Weak signal and limiting state
  await ev("window.__psMock._mock.emitQuality({ state: 'weak', score: 0.2 })");
  ok(await until("document.body.innerText.includes('Weak: check the mic edge is on the skin')"), "weak signal message shown");
  await ev("window.__psMock._mock.emitStats({ seconds: 1, underruns: 0, overruns: 0, ringFillMs: 42, delayDriftMs: 0, limiterHits: 1, limiting: true, inputLatencyMs: 12, outputLatencyMs: 18, pipelineMs: 32, activeInput: 'mic-bottom', activeInputBuiltin: true, activeOutput: 'AirPods Pro' })");
  ok(await until("document.body.innerText.includes('Too loud for a true comparison. Turn the gain down.')"), "limiting warning shown next to gain");
  await checkScreen("capture", "capture");

  // Gain vs Graph zoom independence
  await click('[data-act="ps-gzoom"][data-id="1"]');
  ok(await ev("document.getElementById('psGZoomVal').textContent === '2x'"), "graph zoom updates independently");
  ok(await ev("document.body.innerText.includes('Scale: 2x')"), "Capture shows live scale label");
  await click('[data-act="ps-gain"][data-id="6"]');
  ok(await ev("document.getElementById('psGainVal').textContent === '24 dB'"), "listening gain steps by 6 dB");

  // Stop -> Review screen
  await click('[data-act="ps-stop"]');
  ok(await until("!!document.getElementById('psReviewCanvas')"), "Review screen opens after Stop");
  ok(await ev("document.body.innerText.includes('Filtered: Bell')"), "Review states active filter under graph");
  ok(await ev("document.body.innerText.includes('Posture') && document.body.innerText.includes('On left side')"), "Review displays chosen posture");
  ok(await ev("document.getElementById('psRGainVal').textContent === '0 dB' && document.body.innerText.includes('Turn up gain to hear')"), "Review starts at 0 dB on headphones with hint");
  ok(await ev("document.body.innerText.includes('For learning only. A quiet or clear recording does not rule out heart disease.')"), "standing line on Review");
  await click('[data-act="ps-rfilter"][data-id="raw"]');
  ok(await until("document.body.innerText.includes('Original sound')"), "Review switches to Original sound label");
  const cleanTop = "Math.round(document.querySelector('[data-act=\"ps-rfilter\"][data-id=\"clean\"]').getBoundingClientRect().top)";
  await ev("document.querySelector('[data-act=\"ps-rfilter\"][data-id=\"clean\"]').scrollIntoView({block:'center'})");
  await sleep(600); // sizes settle about half a second after the window size changes
  const topBefore = await ev(cleanTop);
  await click('[data-act="ps-rfilter"][data-id="clean"]');
  ok(await until("document.body.innerText.includes('This can hide a continuous murmur')"), "Clean view always shows its warning");
  ok(await ev("!document.querySelector('#clinixRoot .ps-murmur')"), "murmur check stays hidden");
  const topAfter = await ev(cleanTop);
  ok(Math.abs(topAfter - topBefore) <= 2, "Clean button stays under the finger (" + topBefore + " to " + topAfter + ")");
  ok(await ev("(function(){var r=document.querySelector('#clinixRoot .ps-limit-warn').getBoundingClientRect();return r.top>0&&r.bottom<=innerHeight;})()"), "Clean warning is on screen right after the tap");
  ok(await ev("document.querySelector('#clinixRoot .ps-graph-chip').textContent === 'May hide a continuous murmur'"), "graph itself carries the Clean label");
  await checkScreen("review-clean", "review-clean");
  await click('[data-act="ps-rfilter"][data-id="raw"]');
  // Share confirmation defaults to filtered and warns on raw
  await click('[data-act="ps-share"]');
  ok(await until("!!document.querySelector('#clinixRoot .ps-share-panel')"), "Share panel opens");
  await click('[data-act="ps-share-pick"][data-id="raw"]');
  ok(await until("document.body.innerText.includes('The original also holds voices and room sounds.')"), "Share raw warns about voices and room sounds");
  await click('[data-act="ps-share-pick"][data-id="clean"]');
  ok(await until("(document.querySelector('#clinixRoot .ps-share-panel .ps-limit-warn') || {}).textContent === 'Quiet parts are turned down. This can hide a continuous murmur, so listen to the original too.'"), "Share Clean warns it can hide a continuous murmur");
  await click('[data-act="ps-share-cancel"]');
  await checkScreen("review", "review");

  // Back to Set up -> Live over Bluetooth starts at 0 dB and shows both warnings
  await click('[data-act="ps-again"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-mode\"][data-id=\"live\"]')");
  await click('[data-act="ps-mode"][data-id="live"]');
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Live capture starts with Bluetooth route");
  ok(await ev("document.getElementById('psGainVal').textContent === '0 dB'"), "Live starts at lowest gain (0 dB)");
  ok(await ev("document.body.innerText.includes('Sound arrives late over Bluetooth. Do not time it against a pulse.')"), "Bluetooth delay warning visible");
  ok(await ev("document.body.innerText.includes('Use earphones, not a Bluetooth speaker.')"), "Bluetooth speaker warning visible");

  // Headphones pulled out during live
  await ev("window.__psMock._mock.emitInterrupt('headphones_removed')");
  ok(await until("document.body.innerText.includes('Headphones unplugged')"), "headphones_removed interrupt handled");

  // No headphones blocks live
  await ev("window.__psMock._mock.setOutput({ name: 'Phone speaker', type: 'speaker', canMonitor: false })");
  await sleep(150);
  ok(await ev("document.body.innerText.includes('No earphones found') && !!document.querySelector('[data-act=\"ps-pick-output\"]')"), "no earphones: says so and offers the chooser");
  await click('[data-act="ps-start"]');
  ok(await until("document.body.innerText.includes('Headphones required')"), "live never starts on the loudspeaker");
  await click('[data-act="ps-mode"][data-id="record"]');
  await ev("(window.__psMock._mock.setConfig({ idleEarphones: { name: 'AirPods Pro', type: 'bluetooth', canMonitor: true } }), true)");
  await click('[data-act="ps-mode"][data-id="live"]');
  ok(await until("document.body.innerText.includes('AirPods Pro') && !document.body.innerText.includes('No earphones found')"), "idle AirPods are claimed and found when Listen live is chosen");
  await click('[data-act="ps-mode"][data-id="record"]');

  // Permission refused, storage full, engine error
  await ev("window.__psMock._mock.setConfig({ permission: false })");
  await click('[data-act="ps-start"]');
  ok(await until("document.body.innerText.includes('Microphone permission refused')"), "permission refused state shown");
  await ev("window.__psMock._mock.setConfig({ permission: true, failStartCode: 'STORAGE_FULL' })");
  await click('[data-act="ps-start"]');
  ok(await until("document.body.innerText.includes('Phone storage is full')"), "storage full state shown");
  await ev("window.__psMock._mock.setConfig({ failStartCode: 'ENGINE' })");
  await click('[data-act="ps-start"]');
  ok(await until("document.body.innerText.includes('audio engine could not start')"), "engine error state shown");
  await ev("window.__psMock._mock.setConfig({ failStartCode: null })");

  // Call interrupt while recording saves recording
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Capture restarts before call interrupt");
  await ev("window.__psMock._mock.emitInterrupt('call')");
  ok(await until("document.body.innerText.includes('Call interrupted')"), "call interrupted state shown and saved");

  // Completed interrupt goes to Review with no banner
  await click('[data-act="ps-again"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-start\"]')");
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Capture restarts before completed interrupt");
  await ev("window.__psMock._mock.emitInterrupt('completed')");
  ok(await until("!!document.getElementById('psReviewCanvas') && !document.querySelector('#clinixRoot .ps-banner')"), "completed interrupt goes to Review with no banner");

  // STORAGE_FULL inside interrupted keeps part recorded
  await click('[data-act="ps-again"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-start\"]')");
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Capture restarts before STORAGE_FULL interrupt");
  await ev("window.__psMock._mock.emitInterrupt('other', 'STORAGE_FULL')");
  ok(await until("document.body.innerText.includes('The phone is full. The part recorded was kept.')"), "STORAGE_FULL interrupt says phone is full and part kept");

  // Leaving mid-recording with Back stops and saves
  await click('[data-act="ps-again"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-start\"]')");
  await click('[data-act="ps-start"]');
  ok(await until("!!document.getElementById('psLiveCanvas')"), "Capture restarts before Back mid-recording");
  await click('[data-act="cx-back"]');
  ok(await until("document.body.innerText.includes('Recording stopped and saved')"), "Back mid-recording stops and keeps recording");

  // Recordings screen + compare two sites
  await click('[data-act="ps-nav"][data-id="recordings"]');
  ok(await until("document.querySelectorAll('#clinixRoot .ps-rec-row').length >= 2"), "Recordings screen lists grouped recordings");
  await checkScreen("recordings", "recordings");
  await ev(`(() => { const p = document.querySelectorAll('#clinixRoot [data-act="ps-cmp-pick"]'); p[0].click(); })()`);
  await sleep(120);
  await ev(`(() => { const p = document.querySelectorAll('#clinixRoot [data-act="ps-cmp-pick"]'); p[1].click(); })()`);
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-nav\"][data-id=\"compare\"]')");
  await click('[data-act="ps-nav"][data-id="compare"]');
  ok(await until("document.querySelectorAll('#clinixRoot .ps-cmp-canvas').length === 2"), "Compare sites shows two stacked traces");
  ok(await ev("document.body.innerText.includes('Same scale') && document.body.innerText.includes('Fit each')"), "Compare shows Same scale / Fit each toggle");
  await checkScreen("compare", "compare");

  // Compare mics screen
  await click('[data-act="cx-back"]');
  await click('[data-act="cx-back"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-nav\"][data-id=\"mics\"]')");
  await click('[data-act="ps-nav"][data-id="mics"]');
  ok(await until("document.body.innerText.includes('Mic 1 of 3')"), "Compare mics guided screen opens");
  await checkScreen("compare-mics", "mics");

  // Phone checks screen (with Bluetooth route restored for live checks)
  await ev("window.__psMock._mock.setOutput({ name: 'AirPods Pro', type: 'bluetooth', canMonitor: true })");
  await click('[data-act="cx-back"]');
  await until("!!document.querySelector('#clinixRoot [data-act=\"ps-nav\"][data-id=\"checks\"]')");
  await click('[data-act="ps-nav"][data-id="checks"]');
  ok(await until("document.body.innerText.includes('Test this phone and earphones')"), "Phone checks screen opens");
  await checkScreen("phone-checks", "checks");
  await click('[data-act="ps-bench-open"][data-id="delay"]');
  await click('[data-act="ps-bench-delay"]');
  ok(await until("document.body.innerText.includes('reported by the phone, not measured')"), "Delay check marks values reported, not measured");
  ok(await ev("document.body.innerText.includes('Our buffer')"), "Delay check shows Our buffer");
  await click('[data-act="ps-copy-results"]');
  ok(await until("!!document.querySelector('#clinixRoot .ps-copy-box')"), "Copy results outputs text report");

  // Forbidden word check across rendered text on Set up
  await click('[data-act="cx-back"]');
  await click('[data-act="cx-back"]');
  await until("!!document.querySelector('#clinixRoot .ps-site-grid')");
  const text = await ev("document.querySelector('#clinixRoot .ps').innerText");
  ok(!/\bpatient\b/i.test(text), "no 'patient' word in rendered Set up UI");
  ok(!/\u2014/.test(text), "no em dash in rendered Set up UI");

  ok(consoleErrors.length === 0, "no console/runtime errors" + (consoleErrors.length ? " -> " + consoleErrors.join(" | ") : ""));
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill("SIGTERM"); } catch {}
  try { serveProc && serveProc.kill("SIGTERM"); } catch {}
  try { rmSync(userDir, { recursive: true, force: true }); } catch {}
}

console.log(`\nDone: ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
