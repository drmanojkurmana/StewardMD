/* AnatoScale headless browser verification (CDP + SwiftShader WebGL).
 * USAGE: node test/run-anatoscale-ui.mjs
 * Env: CDP_PORT (default 9391), BASE (default http://localhost:8991/), SHOTS
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8991/").replace(/\/?$/, "/");
const CDP_PORT = Number(process.env.CDP_PORT || 9391);
const SHOTS = process.env.SHOTS || "/Users/mkk/.gemini/antigravity/brain/f94351df-2aa9-4ee0-a030-5cffc9d03468/scratch/anatoscale-shots";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + `/anatoscale-chrome-${CDP_PORT}`;
const CREDIT_VERBATIM = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan";

mkdirSync(SHOTS, { recursive: true });

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8991"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) {
    try { await fetch(BASE); return; } catch { await sleep(200); }
  }
  throw new Error("Local server failed to start on " + BASE);
}

await ensureServer();

const chrome = spawn(CHROME, [
  "--headless=new",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${userDir}`,
  "--no-first-run",
  "--mute-audio",
  "--hide-scrollbars",
  "--window-size=1024,900"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws = null;
let sessionId = null;
const consoleErrors = [];
const pageErrors = [];

const call = (method, params, noSession) => {
  const id = msgId++;
  const payload = { id, method, params: params || {} };
  if (!noSession && sessionId) payload.sessionId = sessionId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify(payload));
  });
};

const ev = async (expr) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${expr}}catch(e){return {__err:String(e&&e.message||e)}}})()`,
    returnByValue: true,
    awaitPromise: true
  });
  return r && r.result && r.result.result ? r.result.result.value : null;
};

let passes = 0;
let fails = 0;
const ok = (cond, msg) => {
  if (cond) { passes++; console.log("PASS " + msg); }
  else { fails++; console.log("FAIL " + msg); }
};

const until = async (expr, ms = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const val = await ev(expr);
    if (val === true) return true;
    await sleep(180);
  }
  return false;
};

const shot = async (name) => {
  await ev(`
    var ld = document.querySelectorAll('.smd-loader, #smdLoader, [data-smd-loader]');
    ld.forEach(function(el){ el.remove(); });
    if (window.ANATOSCALE && window.ANATOSCALE._readFrame) window.ANATOSCALE._readFrame();
    return 1;
  `);
  await sleep(160);
  const r = await call("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, name), Buffer.from(r.result.data, "base64"));
  console.log("  shot " + join(SHOTS, name));
};

async function waitForWs() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://localhost:${CDP_PORT}/json/version`);
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome CDP did not start");
}

const wsUrl = await waitForWs();
ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
ws.onmessage = (evMsg) => {
  const msg = JSON.parse(evMsg.data);
  if (msg.id && pending.has(msg.id)) {
    const resolve = pending.get(msg.id);
    pending.delete(msg.id);
    resolve(msg);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params && msg.params.type === "error") {
    const txt = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
    consoleErrors.push(txt);
  } else if (msg.method === "Runtime.exceptionThrown") {
    const det = msg.params && msg.params.exceptionDetails;
    pageErrors.push(det ? (det.text + " " + (det.exception && det.exception.description || "")) : "unknown exception");
  }
};

async function setViewport(w, h, mobile) {
  await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await ev(`window.dispatchEvent(new Event('resize')); return 1;`);
  await sleep(220);
}

async function openCatalog(url) {
  const created = await call("Target.createTarget", { url: "about:blank" }, true);
  const targetId = created.result.targetId;
  const attached = await call("Target.attachToTarget", { targetId, flatten: true }, true);
  sessionId = attached.result.sessionId;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Page.addScriptToEvaluateOnNewDocument", { source: "window.SMD_ATLAS_MEDIA = '';" });
  await setViewport(430, 900, true);
  await call("Page.navigate", { url });
  const booted = await until(`return !!(window.ATLAS && window.ATLAS.open && window.ANATOSCALE)`, 30000);
  ok(booted, "App booted with ATLAS and ANATOSCALE stub at " + url);
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await ev(`window.ATLAS.open(); return 1;`);
  await until(`return !!document.getElementById('atlasBrowse');`, 15000);
  await sleep(250);
}

const waitIdle = () => until(`var s=window.ANATOSCALE && window.ANATOSCALE._state; return !!(s && s.open && s.manifestLoaded && !s.loadingMsg && s.meshCount > 0);`, 45000);

try {
  // 1. Default ON flow
  await openCatalog(BASE);
  const hasCard = await ev(`return !!document.querySelector('.atlas-as-card') && !document.querySelector('.atlas-as-card').classList.contains('atlas-3d-card');`);
  ok(hasCard, "Catalog renders .atlas-as-card separate from .atlas-3d-card");
  await shot("01-catalog-card-430.png");

  // Open AnatoScale from catalog card
  await ev(`document.querySelector('.atlas-as-card').click(); return 1;`);
  const wbReady = await waitIdle();
  ok(wbReady, "AnatoScale Whole Body loaded via .atlas-as-card");
  await sleep(300);

  const wbFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(wbFrame && wbFrame.lit > 10, `Whole Body renders lit pixels (${wbFrame && wbFrame.lit})`);
  await shot("02-wholebody-430.png");

  // Verify credit is NOT permanently overlaid on the main viewport
  const creditOnStage = await ev(`
    var info = document.getElementById('asInfo');
    var stage = document.getElementById('asStage');
    var sheet = document.getElementById('asSheet');
    var credit = ${JSON.stringify(CREDIT_VERBATIM)};
    return (info.hidden) && ((stage.textContent || '').includes(credit) || (sheet.textContent || '').includes(credit));
  `);
  ok(creditOnStage === false, "Credit string is NOT shown on main viewport when #asInfo is closed");

  // Toggle vessels layer and confirm pixels change
  const beforeMeshCount = await ev(`return window.ANATOSCALE._state.meshCount;`);
  await ev(`document.querySelector('[data-layer="vessels"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.layers.vessels === true && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount > ${beforeMeshCount};`, 30000);
  await sleep(250);
  const wbVessels = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(wbVessels && wbVessels.hash !== wbFrame.hash, `Toggling Vessels layer changes rendered pixels (${wbFrame.hash}->${wbVessels && wbVessels.hash}, lit ${wbFrame.lit}->${wbVessels && wbVessels.lit})`);

  // Enable muscles layer & test _MID muscle picking
  await ev(`document.querySelector('[data-layer="muscles"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.layers.muscles === true && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  const pickedMuscle = await ev(`return window.ANATOSCALE._pickMuscleAt(5);`);
  ok(typeof pickedMuscle === "string" && pickedMuscle.length > 0, `Muscle _MID=5 picked: ${pickedMuscle}`);
  const sheetShowsMuscle = await ev(`return document.getElementById('asSheetTitle').textContent === ${JSON.stringify(pickedMuscle)};`);
  ok(sheetShowsMuscle, "Inspector displays picked muscle name");

  // 2. Organs: Heart
  await ev(`document.querySelector('.as-tab[data-mode="organ"]').click(); return 1;`);
  const heartReady = await waitIdle();
  ok(heartReady, "Organ view (Heart) loaded");
  await sleep(250);
  const heartFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(heartFrame && heartFrame.lit > 10, `Heart renders lit pixels (${heartFrame && heartFrame.lit})`);

  // Select a part in Heart inspector list and verify FMA + drug targets
  await ev(`var b = document.querySelector('#asSheetBody [data-part-key="lv"]'); if (b) b.click(); return 1;`);
  await sleep(200);
  const heartMetaOk = await ev(`
    var txt = document.getElementById('asSheetBody').textContent || '';
    return txt.includes('FMA') && txt.includes('Amlodipine');
  `);
  ok(heartMetaOk, "Heart part inspector shows FMA badge and drug target link");
  await shot("03-organ-heart-430.png");

  // Organs: Brain
  await ev(`document.querySelector('[data-organ="brain"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.organId === 'brain' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount > 0;`, 30000);
  await sleep(250);
  const brainFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(brainFrame && brainFrame.lit > 10, `Brain renders lit pixels (${brainFrame && brainFrame.lit})`);
  await shot("04-organ-brain-430.png");

  // Click drug target link back to Molecules
  await ev(`document.querySelector('#asSheetBody [data-jump-mol="sertraline"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.mode === 'molecule' && window.ANATOSCALE._state.molId === 'sertraline' && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  const sertFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(sertFrame && sertFrame.lit > 10, `Drug target link opened Sertraline (${sertFrame && sertFrame.lit})`);

  // 3. Molecules: Statin + Cutaway vs Whole
  await ev(`window.ANATOSCALE.openMolecule('statin'); return 1;`);
  await until(`return window.ANATOSCALE._state.molId === 'statin' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount > 0;`, 30000);
  await sleep(250);
  const statinCut = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(statinCut && statinCut.lit > 10, `Statin cutaway renders lit pixels (${statinCut && statinCut.lit})`);
  await shot("05-mol-statin-430.png");

  await ev(`document.querySelector('[data-tool="toggleCut"]').click(); return 1;`);
  await sleep(150);
  const statinWhole = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(statinWhole && statinWhole.hash !== statinCut.hash, "Cutaway vs Whole toggle changes Statin pixels");

  // Gabapentin (3 subunits)
  await ev(`window.ANATOSCALE.openMolecule('gabapentin'); return 1;`);
  await until(`return window.ANATOSCALE._state.molId === 'gabapentin' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount === 3;`, 30000);
  const gabFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(gabFrame && gabFrame.lit > 10, `Gabapentin (3 subunits) renders lit pixels (${gabFrame && gabFrame.lit})`);

  // OCT1 (dual-state toggle)
  await ev(`window.ANATOSCALE.openMolecule('oct1'); return 1;`);
  await until(`return window.ANATOSCALE._state.molId === 'oct1' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount > 0;`, 30000);
  const octOut = await ev(`return window.ANATOSCALE._readFrame();`);
  await ev(`document.querySelector('[data-tool="toggleOct"]').click(); return 1;`);
  await sleep(150);
  const octIn = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(octOut && octIn && octOut.lit > 10 && octIn.hash !== octOut.hash, "OCT1 state toggle changes rendered pixels");

  // Mito (8 complexes)
  await ev(`window.ANATOSCALE.openMolecule('mito'); return 1;`);
  await until(`return window.ANATOSCALE._state.molId === 'mito' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount === 8;`, 30000);
  await sleep(250);
  const mitoFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(mitoFrame && mitoFrame.lit > 10, `Mito (8 complexes) renders lit pixels (${mitoFrame && mitoFrame.lit})`);
  await shot("06-mol-mito-430.png");

  // Nucleosome (6 InstancedMeshes)
  await ev(`window.ANATOSCALE.openMolecule('nucleosome-1kx5'); return 1;`);
  await until(`return window.ANATOSCALE._state.molId === 'nucleosome-1kx5' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount === 6;`, 30000);
  await sleep(250);
  const nucFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(nucFrame && nucFrame.lit > 10, `Nucleosome (6 instanced groups) renders lit pixels (${nucFrame && nucFrame.lit})`);
  await shot("07-mol-nucleosome-430.png");

  // 4. Unified search
  await ev(`document.getElementById('asSearchBtn').click(); return 1;`);
  await sleep(120);
  await ev(`var i=document.getElementById('asSearchInput'); i.value='statin'; i.dispatchEvent(new Event('input')); return 1;`);
  await sleep(120);
  const searchHasStatin = await ev(`return !document.getElementById('asSearch').hidden && document.getElementById('asSearchResults').textContent.includes('Atorvastatin');`);
  ok(searchHasStatin, "Unified search finds Atorvastatin");
  await ev(`var i=document.getElementById('asSearchInput'); i.value='FMA7333'; i.dispatchEvent(new Event('input')); return 1;`);
  await sleep(120);
  const searchHasFma = await ev(`return document.getElementById('asSearchResults').textContent.includes('Right upper lobe');`);
  ok(searchHasFma, "Unified search finds organ part by FMA ID");
  await ev(`document.getElementById('asSearchClose').click(); return 1;`);

  // 5. Info / credits screen
  await ev(`document.getElementById('asInfoBtn').click(); return 1;`);
  await sleep(150);
  const infoText = await ev(`return document.getElementById('asInfoBody').textContent || '';`);
  ok(infoText.includes(CREDIT_VERBATIM), "Info screen displays verbatim BodyParts3D credit");
  ok(infoText.includes("wwPDB entries (CC0)"), "Info screen displays wwPDB CC0 credit");
  ok(infoText.includes("PDB 1KX5"), "Info screen displays active molecule PDB source");
  await shot("08-info-credits-430.png");
  await ev(`document.getElementById('asInfoClose').click(); return 1;`);

  // 6. Touch targets & overflow checks
  const layout430 = await ev(`
    var ov = document.getElementById('smdAnatoScale');
    var btns = Array.from(ov.querySelectorAll('header button, .as-toolbar button')).filter(function(b){ var r=b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    var small = btns.filter(function(b){ var r=b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map(function(b){ return b.textContent || b.id; });
    return { overflow: ov.scrollWidth > ov.clientWidth + 1, small: small };
  `);
  ok(layout430 && !layout430.overflow, "No horizontal overflow at 430x900");
  ok(layout430 && layout430.small.length === 0, "Primary controls >= 44x44px touch targets" + (layout430 && layout430.small.length ? " small=" + layout430.small.join(",") : ""));

  // 390x844 phone
  await setViewport(390, 844, true);
  await ev(`window.ANATOSCALE.openOrgan('heart'); return 1;`);
  await until(`return window.ANATOSCALE._state.organId === 'heart' && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  const ov390 = await ev(`var ov=document.getElementById('smdAnatoScale'); return ov.scrollWidth <= ov.clientWidth + 1;`);
  ok(ov390 === true, "No horizontal overflow at 390x844");
  await shot("09-phone-390.png");

  // 1024x768 iPad two-column workbench
  await setViewport(1024, 768, false);
  await sleep(250);
  const ipadCheck = await ev(`
    var ov = document.getElementById('smdAnatoScale');
    var m = ov.querySelector('.as-main');
    var cs = getComputedStyle(m);
    return { overflow: ov.scrollWidth <= ov.clientWidth + 1, grid: cs.display === 'grid' };
  `);
  ok(ipadCheck && ipadCheck.overflow && ipadCheck.grid, "iPad 1024x768 uses two-column grid with zero overflow");
  await shot("10-ipad-1024.png");

  // Back unwinding
  const backRes = await ev(`return window.ATLAS.back();`);
  ok(backRes === true, "ATLAS.back() delegates to ANATOSCALE.back()");
  const isClosed = await ev(`return window.ANATOSCALE.isOpen() === false;`);
  ok(isClosed === true, "AnatoScale closed back to RadioAnatome catalog");

  // 7. Feature flag kill switch (?anatoscale=0)
  await openCatalog(BASE + "?anatoscale=0");
  const flagHidden = await ev(`return !document.querySelector('.atlas-as-card');`);
  ok(flagHidden === true, "?anatoscale=0 hides .atlas-as-card");

  ok(consoleErrors.length === 0, "Zero console errors" + (consoleErrors.length ? ": " + consoleErrors.join(" | ") : ""));
  ok(pageErrors.length === 0, "Zero page errors" + (pageErrors.length ? ": " + pageErrors.join(" | ") : ""));
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}

console.log(`\nAnatoScale UI: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
