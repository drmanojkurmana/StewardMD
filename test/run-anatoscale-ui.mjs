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
const SHOTS = process.env.SHOTS || "/Users/mkk/.gemini/antigravity/brain/f94351df-2aa9-42c5-8e71-d6a312297680/scratch/anatoscale-shots-v4";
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

/* Real-coordinate touch taps (sheet X / back / Remove regressions must not
   be exercised through element.click(), which bypasses hit-testing). */
const tapAt = async (x, y) => {
  await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  await sleep(60);
  await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(500);
};
const tapSel = async (sel) => {
  const pt = await ev(`var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height};`);
  if (!pt) return null;
  await tapAt(pt.x, pt.y);
  return pt;
};
const sheetState = () => ev(`var s=document.getElementById('asSheet'); var st=window.ANATOSCALE._state;
  return {cls:s.className, h:Math.round(s.getBoundingClientRect().height), open:st.sheetOpen, full:st.sheetFull, sel:st.selected, hidden:st.hidden};`);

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
  const tabLabels = await ev(`return Array.from(document.querySelectorAll('.as-tab')).map(function(x){return x.textContent.trim();});`);
  ok(tabLabels.length === 3 && !tabLabels.some(function(x){return /Mol/.test(x);}),
    "Mol section removed: tabs are Body / Organs / muM-Atlas only (" + tabLabels.join(" | ") + ")");

  // Verify credit is NOT permanently overlaid on the main viewport
  const creditOnStage = await ev(`
    var info = document.getElementById('asInfo');
    var stage = document.getElementById('asStage');
    var sheet = document.getElementById('asSheet');
    var credit = ${JSON.stringify(CREDIT_VERBATIM)};
    return (info.hidden) && ((stage.textContent || '').includes(credit) || (sheet.textContent || '').includes(credit));
  `);
  ok(creditOnStage === false, "Credit string is NOT shown on main viewport when #asInfo is closed");

  // Verify floating 3D labels render, stay inside bounds, and can be toggled
  const labCount = await ev(`return window.ANATOSCALE._state.labelCount;`);
  ok(labCount > 0, `Floating 3D labels rendered (${labCount})`);
  const labBoundsOk = await ev(`
    var st = document.getElementById('asStage').getBoundingClientRect();
    var labs = Array.from(document.querySelectorAll('.as-lab')).filter(function(el){ return getComputedStyle(el).display !== 'none'; });
    var clipped = labs.filter(function(el){ var r=el.getBoundingClientRect(); return r.left < st.left - 1 || r.right > st.right + 1; });
    return { count: labs.length, clipped: clipped.length };
  `);
  ok(labBoundsOk && labBoundsOk.clipped === 0, `No floating labels clip horizontally (${labBoundsOk && labBoundsOk.count} visible)`);
  await ev(`document.getElementById('asLabelsBtn').click(); return 1;`);
  const labHidden = await ev(`return document.getElementById('asLabels').hidden === true;`);
  ok(labHidden === true, "Labels toggle hides floating 3D labels");
  await ev(`document.getElementById('asLabelsBtn').click(); return 1;`);

  // Toggle vessels layer (starts ON) off and confirm pixels change
  const beforeMeshCount = await ev(`return window.ANATOSCALE._state.meshCount;`);
  await ev(`document.querySelector('[data-layer="vessels"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.layers.vessels === false && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  await sleep(250);
  const wbNoVessels = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(wbNoVessels && wbNoVessels.hash !== wbFrame.hash, `Toggling Vessels layer changes rendered pixels (${wbFrame.hash}->${wbNoVessels && wbNoVessels.hash}, lit ${wbFrame.lit}->${wbNoVessels && wbNoVessels.lit})`);
  await ev(`document.querySelector('[data-layer="vessels"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.layers.vessels === true && !window.ANATOSCALE._state.loadingMsg;`, 30000);

  // Enable muscles layer & test _MID muscle picking
  await ev(`document.querySelector('[data-layer="muscles"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.layers.muscles === true && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  const pickedMuscle = await ev(`return window.ANATOSCALE._pickMuscleAt(5);`);
  ok(typeof pickedMuscle === "string" && pickedMuscle.length > 0, `Muscle _MID=5 picked: ${pickedMuscle}`);
  const sheetShowsMuscle = await ev(`return document.getElementById('asSheetTitle').textContent === ${JSON.stringify(pickedMuscle)};`);
  ok(sheetShowsMuscle, "Inspector displays picked muscle name");

  // B: sheet X and back are 48px targets; X closes from open, full, and
  // after drag (regression: X used to leave is-full behind, so a full sheet
  // stayed at 78% height and the close looked intermittent).
  const targetSizes = await ev(`var x=document.getElementById('asSheetClose').getBoundingClientRect();
    var b=document.getElementById('asBackBtn').getBoundingClientRect();
    return {x:[x.width,x.height], back:[b.width,b.height]};`);
  ok(targetSizes.x[0] >= 48 && targetSizes.x[1] >= 48 && targetSizes.back[0] >= 48 && targetSizes.back[1] >= 48,
    "Sheet X and back targets are at least 48px " + JSON.stringify(targetSizes));
  for (let cycle = 1; cycle <= 3; cycle++) {
    await tapAt(215, 198); // head: selects skull, opens sheet
    let si = await sheetState();
    ok(si.open && si.sel && si.sel.type === "part", `Close cycle ${cycle}: canvas tap selects a structure and opens sheet`);
    if (cycle === 2) { await tapSel("#asSheetHandle"); si = await sheetState(); ok(si.full, "Sheet expands to full height"); }
    if (cycle === 3) {
      const hp = await ev(`var r=document.getElementById('asSheetHandle').getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2};`);
      await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: hp.x, y: hp.y, id: 1 }] });
      for (let i = 1; i <= 8; i++) { await call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: hp.x, y: hp.y - 260 * i / 8, id: 1 }] }); await sleep(30); }
      await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await sleep(500);
    }
    await tapSel("#asSheetClose");
    si = await sheetState();
    ok(!si.open && !si.full && si.h <= 62, `Close cycle ${cycle}: X tap at real coordinates closes sheet (h=${si.h})`);
  }
  // C: Remove skull, then the same tap reaches the brain underneath.
  await tapAt(215, 198);
  let selNow = (await sheetState()).sel;
  ok(selNow && selNow.key === "skull", "Skull selected before Remove");
  await tapSel('[data-sheet-act="remove"]');
  let hiddenNow = (await sheetState()).hidden;
  ok(hiddenNow.some((h) => h.key === "skull"), "Remove puts skull in the Removed list");
  await shot("02b-skull-removed-430.png");
  await tapAt(215, 198);
  selNow = (await sheetState()).sel;
  ok(selNow && selNow.key === "brain", "Tap passes through removed skull (and hair) to brain");
  await tapSel('[data-restore="whole|skull|M"]');
  hiddenNow = (await sheetState()).hidden;
  ok(hiddenNow.length === 0, "Restore chip brings the skull back");
  await tapAt(215, 198);
  await tapSel('[data-sheet-act="remove"]');
  await tapSel('[data-sheet-act="showAll"]');
  hiddenNow = (await sheetState()).hidden;
  ok(hiddenNow.length === 0, "Show all restores every removed structure");

  // 2. Organs: Heart + live ECG + Light/Dark toggle
  await ev(`document.querySelector('.as-tab[data-mode="organ"]').click(); return 1;`);
  const heartReady = await waitIdle();
  ok(heartReady, "Organ view (Heart) loaded");
  await sleep(280);
  const heartFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(heartFrame && heartFrame.lit > 10, `Heart renders lit pixels (${heartFrame && heartFrame.lit})`);
  const ecgShown = await ev(`return document.getElementById('asEcgWrap').hidden === false;`);
  ok(ecgShown === true, "Live ECG card visible on Heart view");
  await ev(`window.ANATOSCALE.setTheme('light'); return 1;`);
  await sleep(220);
  await shot("03-organ-heart-light-430.png");
  await ev(`window.ANATOSCALE.setTheme('dark'); return 1;`);
  await sleep(220);
  await shot("03-organ-heart-dark-430.png");
  const darkCheck = await ev(`return document.getElementById('smdAnatoScale').getAttribute('data-theme') === 'dark';`);
  ok(darkCheck === true, "Live theme toggle switches between Light and Dark mode");
  await ev(`window.ANATOSCALE.setTheme('light'); return 1;`);

  // Open Parts sheet and select a part in Heart inspector list
  await ev(`var sb = document.querySelector('[data-tool="sheet"]'); if (sb) sb.click(); return 1;`);
  await sleep(150);
  await ev(`var b = document.querySelector('#asSheetBody [data-part-key="lv"]'); if (b) b.click(); return 1;`);
  await sleep(200);
  const heartMetaOk = await ev(`
    var txt = document.getElementById('asSheetBody').textContent || '';
    return txt.includes('FMA');
  `);
  ok(heartMetaOk, "Heart part inspector shows FMA badge");
  await ev(`var sb = document.querySelector('[data-tool="sheet"]'); if (sb) sb.click(); return 1;`);
  await sleep(120);

  // Organs: Brain
  await ev(`document.querySelector('[data-organ="brain"]').click(); return 1;`);
  await until(`return window.ANATOSCALE._state.organId === 'brain' && !window.ANATOSCALE._state.loadingMsg && window.ANATOSCALE._state.meshCount > 0;`, 30000);
  await sleep(250);
  const brainFrame = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(brainFrame && brainFrame.lit > 10, `Brain renders lit pixels (${brainFrame && brainFrame.lit})`);
  await shot("04-organ-brain-430.png");
  const shown = `return window.ANATOSCALE._state.shownKeys;`;
  const glass = await ev(shown);
  ok(glass.includes("skull") && !glass.includes("eyes") && !glass.includes("teeth"), "Glass skull: no eyes and no teeth");
  await ev(`document.querySelector('[data-tool="fadeShell"]').click(); return 1;`);
  await sleep(300);
  const solid = await ev(shown);
  ok(solid.includes("eyes") && solid.includes("teeth"), "Solid skull: eyes and teeth are back");
  await ev(`document.querySelector('[data-tool="fadeShell"]').click(); return 1;`);
  await sleep(300);

  // Test Explode slider on Heart / Brain
  await ev(`var ex = document.getElementById('asExplodeInput'); if (ex) { ex.value = '55'; ex.dispatchEvent(new Event('input', { bubbles: true })); } return 1;`);
  await sleep(160);
  const brainExploded = await ev(`return window.ANATOSCALE._readFrame();`);
  ok(brainExploded && brainExploded.hash !== brainFrame.hash, "Explode slider separates Brain structures");
  await ev(`var ex = document.getElementById('asExplodeInput'); if (ex) { ex.value = '0'; ex.dispatchEvent(new Event('input', { bubbles: true })); } return 1;`);
  await sleep(120);

  // C: Brain dissection by removal. Skull shell first, then a lobe, then
  // deeper structures must become tappable at the same point.
  await tapAt(215, 330);
  let bsel = (await sheetState()).sel;
  if (bsel && bsel.key === "skull") {
    await tapSel('[data-sheet-act="remove"]');
    ok((await sheetState()).hidden.some((h) => h.key === "skull"), "Brain: skull shell removed");
  }
  await tapAt(215, 330);
  bsel = (await sheetState()).sel;
  ok(bsel && bsel.type === "part" && bsel.key !== "skull", "Brain: lobe/part selectable after skull removal (" + (bsel && bsel.key) + ")");
  const lobeKey = bsel && bsel.key;
  await tapSel('[data-sheet-act="remove"]');
  ok((await sheetState()).hidden.some((h) => h.key === lobeKey), "Brain: selected lobe removed");
  await shot("04b-brain-lobe-removed-430.png");
  await tapAt(215, 330);
  bsel = (await sheetState()).sel;
  ok(bsel && bsel.type === "part" && bsel.key !== lobeKey, "Brain: deeper structure selectable after lobe removal (" + (bsel && bsel.key) + ")");
  if (bsel) await tapSel('[data-sheet-act="remove"]');
  const removedPart = (await sheetState()).hidden.slice(-1)[0];
  if (removedPart) {
    await ev(`var b=document.querySelector('#asSheetBody [data-part-key="${removedPart.key}"][data-part-side="${removedPart.side}"]'); if(b) b.scrollIntoView(); return !!b;`);
    await sleep(250);
    await tapSel(`#asSheetBody [data-part-key="${removedPart.key}"][data-part-side="${removedPart.side}"]`);
    const afterList = await sheetState();
    ok(!afterList.hidden.some((h) => h.key === removedPart.key && h.side === removedPart.side) &&
       afterList.sel && afterList.sel.key === removedPart.key,
      "Brain: selecting a removed part from the list restores and selects it");
  }
  await tapSel('[data-sheet-act="clearSel"]');
  ok((await sheetState()).hidden.filter((h) => h.scope === "organ:brain").length === 0,
    "Brain: Reset restores all removed structures");

  // D: legacy openMolecule call opens the whole body, never crashes.
  await ev(`window.ANATOSCALE.openMolecule('statin'); return 1;`);
  await until(`var s=window.ANATOSCALE._state; return s.open && s.mode === 'whole' && !s.loadingMsg && s.meshCount > 0;`, 30000);
  ok((await ev(`return window.ANATOSCALE._state.mode;`)) === "whole", "openMolecule lands on Body (Mol section removed)");

  // 3b. μM·Atlas continuous single-human zoom (1.7 m <-> 12 nm in one 3D scene)
  await ev(`document.querySelector('.as-tab[data-mode="um"]').click(); return 1;`);
  await until(`var s=window.ANATOSCALE && window.ANATOSCALE._state; return !!(s && s.umActive && s.umReady && !s.loadingMsg);`, 45000);
  const umShown = await ev(`return document.getElementById('asUmHud').hidden === false && document.querySelectorAll('[data-um-chain]').length === 4;`);
  ok(umShown === true, "μM·Atlas continuous zoom HUD and 4 pathways render");
  await ev(`window.ANATOSCALE.setTheme('light'); return 1;`);
  await sleep(160);
  const umSet = async (val) => {
    await ev(`var sc=document.getElementById('asUmScrubber'); sc.value='${val}'; sc.dispatchEvent(new Event('input', { bubbles: true })); return 1;`);
    await sleep(220);
    return await ev(`return window.ANATOSCALE._readFrame();`);
  };
  const umF0 = await umSet(0);
  await shot("11-um-zoom-000-human.png");
  const umF28 = await umSet(280);
  await shot("11-um-zoom-028-chest.png");
  const umF48 = await umSet(480);
  await shot("11-um-zoom-048-heart.png");
  const umF90 = await umSet(900);
  await shot("11-um-zoom-090-molecule.png");
  ok(umF0 && umF28 && umF48 && umF90 && umF0.lit > 10 && umF48.lit > 10 && umF90.lit > 10 && umF0.hash !== umF28.hash && umF28.hash !== umF48.hash && umF48.hash !== umF90.hash, "μM·Atlas zooms continuously from human -> chest -> heart -> molecule in one scene");
  const scrubberOk = await ev(`return Math.abs(window.ANATOSCALE._state.umT - 0.9) < 0.02 && window.ANATOSCALE._state.umPlaying === false;`);
  ok(scrubberOk === true, "μM·Atlas scrubber seeks directly to 90% and pauses auto-play");
  await ev(`document.querySelector('.as-tab[data-mode="organ"]').click(); return 1;`);
  await until(`return !window.ANATOSCALE._state.umActive && !window.ANATOSCALE._state.loadingMsg;`, 30000);

  // 4. Unified search + empty state + Escape close
  await ev(`document.getElementById('asSearchBtn').click(); return 1;`);
  await sleep(120);
  await ev(`var i=document.getElementById('asSearchInput'); i.value='zzzznotfound'; i.dispatchEvent(new Event('input')); return 1;`);
  await sleep(100);
  const emptySearchOk = await ev(`return !!document.querySelector('[data-clear-search]') && document.getElementById('asSearchResults').textContent.includes('No matching');`);
  ok(emptySearchOk === true, "Empty search shows recovery hint and Clear search button");
  await ev(`document.querySelector('[data-clear-search]').click(); return 1;`);
  await sleep(100);
  await ev(`var i=document.getElementById('asSearchInput'); i.value='statin'; i.dispatchEvent(new Event('input')); return 1;`);
  await sleep(120);
  const searchHasStatin = await ev(`return document.getElementById('asSearchResults').textContent.includes('Atorvastatin');`);
  ok(searchHasStatin === false, "Search has no molecule hits (Mol section removed)");
  await ev(`var i=document.getElementById('asSearchInput'); i.value='FMA7333'; i.dispatchEvent(new Event('input')); return 1;`);
  await sleep(120);
  const searchHasFma = await ev(`return document.getElementById('asSearchResults').textContent.includes('Right upper lobe');`);
  ok(searchHasFma, "Unified search finds organ part by FMA ID");
  await ev(`document.getElementById('smdAnatoScale').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 1;`);
  await sleep(80);
  const escClosed = await ev(`return document.getElementById('asSearch').hidden === true;`);
  ok(escClosed === true, "Escape key closes Search modal");

  // 5. Info / credits screen
  await ev(`document.getElementById('asInfoBtn').click(); return 1;`);
  await sleep(150);
  const infoText = await ev(`return document.getElementById('asInfoBody').textContent || '';`);
  ok(infoText.includes(CREDIT_VERBATIM), "Info screen displays verbatim BodyParts3D credit");
  ok(infoText.includes("wwPDB entries (CC0)"), "Info screen displays wwPDB CC0 credit");
  await shot("08-info-credits-430.png");
  await ev(`document.getElementById('asInfoClose').click(); return 1;`);

  // 6. Touch targets & overflow checks (check only visible controls inside .as-header and .as-toolbar)
  const layout430 = await ev(`
    var ov = document.getElementById('smdAnatoScale');
    var btns = Array.from(ov.querySelectorAll('.as-header button, .as-toolbar button')).filter(function(b){ var r=b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    var small = btns.filter(function(b){ var r=b.getBoundingClientRect(); return r.width < 47.5 || r.height < 47.5; }).map(function(b){ return b.textContent || b.id; });
    return { overflow: ov.scrollWidth > ov.clientWidth + 1, small: small };
  `);
  ok(layout430 && !layout430.overflow, "No horizontal overflow at 430x900");
  ok(layout430 && layout430.small.length === 0, "Primary controls >= 48x48px touch targets" + (layout430 && layout430.small.length ? " small=" + layout430.small.join(",") : ""));

  // 390x844 phone
  await setViewport(390, 844, true);
  await ev(`window.ANATOSCALE.openOrgan('heart'); return 1;`);
  await until(`return window.ANATOSCALE._state.organId === 'heart' && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  await sleep(220);
  const ov390 = await ev(`
    var ov=document.getElementById('smdAnatoScale');
    var tabs=Array.from(ov.querySelectorAll('.as-tab'));
    var trunc=tabs.some(function(t){ return t.scrollWidth > t.clientWidth + 1; });
    return { ok: ov.scrollWidth <= ov.clientWidth + 1, trunc: trunc };
  `);
  ok(ov390 && ov390.ok && !ov390.trunc, "390x844 has zero horizontal overflow and untruncated tabs");
  await shot("09-phone-390.png");

  // Every organ and the whole body, both themes: nothing off the edge, no label on another, every line ends on the part it names
  await ev(`window.ANATOSCALE.open(); return 1;`); // with the muscles on, no organ shows and none is named
  await until(`var s = window.ANATOSCALE._state; return s.mode === 'whole' && !s.loadingMsg && s.meshCount > 0;`, 60000);
  await ev(`var b = document.querySelector('[data-layer="muscles"][aria-pressed="true"]'); if (b) b.click(); return 1;`);
  if (await ev(`return window.ANATOSCALE._state.sheetOpen;`)) await ev(`document.getElementById('asSheetClose').click(); return 1;`);
  for (const w of [390, 360]) {
    await setViewport(w, w === 390 ? 844 : 780, true);
    for (const organ of ["brain", "heart", "lungs", "liver", "gut", "organ", "body"]) {
      const theme = w === 390 ? "light" : "dark";
      await ev(`window.ANATOSCALE.setTheme('${theme}'); ${organ === "body" ? "window.ANATOSCALE.open()" : `window.ANATOSCALE.openOrgan('${organ}')`}; return 1;`);
      await until(`var s=window.ANATOSCALE._state; return !s.loadingMsg && s.meshCount > 0 && ${organ === "body" ? "s.mode === 'whole'" : `s.organId === '${organ}'`} && s.labelsSettled;`, 90000);
      await sleep(900);
      await until(`return window.ANATOSCALE._state.labelsSettled;`, 15000);
      const r = await ev(`
        var ov = document.getElementById('smdAnatoScale'), W = innerWidth, seen = function(e){ var b=e.getBoundingClientRect(), c=getComputedStyle(e); return b.width > 0 && c.display !== 'none' && c.visibility !== 'hidden'; };
        var ctl = Array.from(ov.querySelectorAll('.as-header button, .as-strip button, .as-toolbar button, .as-toolbar label, .as-lab')).filter(seen);
        var clip = ctl.filter(function(e){ var b=e.getBoundingClientRect(); return b.left < -0.5 || b.right > W + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map(function(e){ return e.textContent; });
        var L = Array.from(ov.querySelectorAll('.as-lab')).filter(seen).map(function(e){ return e.getBoundingClientRect(); }), lap = 0;
        var sb = ov.querySelector('.as-scalebar').getBoundingClientRect(); if (sb.width) L.forEach(function(a){ if (a.left < sb.right && sb.left < a.right && a.top < sb.bottom && sb.top < a.bottom) lap++; });
        L.forEach(function(a,i){ L.slice(0,i).forEach(function(b){ if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) lap++; }); });
        var small = Math.min.apply(null, ctl.map(function(e){ return e.textContent.trim() ? parseFloat(getComputedStyle(e).fontSize) : 99; }));
        var P = window.ANATOSCALE._state.labelProof();
        return { clip: clip, lap: lap, small: small, n: P.length, wrong: P.filter(function(q){ return q.hit !== q.label; }).map(function(q){ return q.label + ' > ' + q.hit; }) };
      `);
      ok(r && r.clip.length === 0 && r.lap === 0 && r.small >= 13, `${organ} ${w} ${theme}: nothing clipped, no label over another, text 13 px or more` + (r ? ` (${JSON.stringify(r.clip)}, ${r.lap}, ${r.small})` : ""));
      ok(r && r.n > 2 && r.wrong.length === 0, `${organ} ${w} ${theme}: ${r && r.n} labels, each on the part it names` + (r && r.wrong.length ? " WRONG " + r.wrong.join("; ") : ""));
    }
  }
  await setViewport(390, 844, true);
  await ev(`window.ANATOSCALE.setTheme('light'); window.ANATOSCALE.openOrgan('heart'); return 1;`);
  await until(`return window.ANATOSCALE._state.organId === 'heart' && !window.ANATOSCALE._state.loadingMsg;`, 30000);
  if (await ev(`return window.ANATOSCALE._state.playing;`)) await ev(`document.querySelector('[data-tool="play"]').click(); return 1;`);
  await sleep(600);
  const strip = await ev(`
    var c = document.querySelector('.as-ecg-canvas'), x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, lo = 1e9, hi = -1;
    for (var i = 3; i < x.length; i += 4) if (x[i] > 200) { var y = Math.floor(i / 4 / c.width); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    return (hi - lo) / c.height;`);
  ok(strip > 0.3, `Paused, the ECG still shows beats, not a flat line (height ${strip && strip.toFixed(2)})`);

  await ev(`window.ANATOSCALE.openOrgan('gut'); return 1;`);
  await until(`var s = window.ANATOSCALE._state; return s.organId === 'gut' && !s.loadingMsg && s.meshCount > 0;`, 40000);
  const shut = await ev(`return window.ANATOSCALE._state.shownKeys;`);
  await ev(`Array.from(document.querySelectorAll('#asSheetBody [data-part-key="stomach"]')).find(function(e){ return e.getAttribute('data-part-label') === 'Body of stomach'; }).click(); return 1;`);
  await sleep(500);
  await ev(`document.querySelector('[data-sheet-act="isolate"]').click(); return 1;`);
  await sleep(1200);
  await until(`return window.ANATOSCALE._state.labelsSettled;`, 20000);
  const lone = await ev(`var s = window.ANATOSCALE._state; return { keys: s.shownKeys, proof: s.labelProof() };`);
  ok(!shut.includes("mucosa") && !shut.includes("opened"), "Among the other organs the stomach is whole");
  ok(lone.keys.includes("mucosa") && lone.keys.includes("opened") && !lone.keys.includes("stomach"), "Alone it is opened and shows its lining");
  ok(lone.proof.some((q) => q.label === "Rugae of the stomach") && lone.proof.every((q) => q.label === q.hit), "The folds are named, every label on its part: " + lone.proof.map((q) => q.label).join(", "));
  await shot("09c-stomach-opened.png");
  await ev(`document.querySelector('[data-sheet-act="clearSel"]').click(); window.ANATOSCALE.openOrgan('heart'); return 1;`);
  await until(`var s = window.ANATOSCALE._state; return s.organId === 'heart' && !s.loadingMsg && s.meshCount > 0;`, 40000);
  await sleep(600);
  const closed = await ev(`return window.ANATOSCALE._state.shownKeys;`);
  await ev(`var ex = document.getElementById('asExplodeInput'); ex.value = '40'; ex.dispatchEvent(new Event('input', { bubbles: true })); return 1;`);
  await sleep(300);
  const apart = await ev(`return window.ANATOSCALE._state.shownKeys;`);
  await ev(`var ex = document.getElementById('asExplodeInput'); ex.value = '0'; ex.dispatchEvent(new Event('input', { bubbles: true })); return 1;`);
  await sleep(300);
  const again = await ev(`return window.ANATOSCALE._state.shownKeys;`);
  ok(!closed.includes("mitral") && apart.includes("mitral") && apart.includes("papillary") && !again.includes("mitral"), "Valves are drawn only when the heart is opened");
  const drift = await ev(`return window.ANATOSCALE._state.swellShift.map(Math.abs);`);
  ok(drift[0] < 0.01 && drift[1] < 0.01, "A beat swells the heart about its own middle, it does not lift it");

  const bar = await ev(`
    var s = window.ANATOSCALE._state, t = document.querySelector('.as-scalebar span').textContent, w = document.querySelector('.as-scalebar-line').offsetWidth, n = parseFloat(t) * (/mm/.test(t) ? 0.1 : 1);
    return { text: t, w: w, says: w / n, is: s.pxPerCm };`);
  ok(Math.abs(bar.says / bar.is - 1) < 0.05, `The scale bar is a true length (${bar.text} over ${bar.w} px, ${bar.is.toFixed(1)} px to a cm)`);

  // The sheet opens over the lower part: the model moves up into the room that is left
  if (await ev(`return window.ANATOSCALE._state.sheetOpen;`)) await ev(`document.getElementById('asSheetClose').click(); return 1;`);
  await until(`var s = window.ANATOSCALE._state; return !s.sheetOpen && s.freeSpace && Math.abs(s.framedFor - s.freeSpace.part) < 0.01 && s.labelsSettled;`, 15000);
  await sleep(900);
  const whereArch = `var q = window.ANATOSCALE._state.labelProof().find(function(x){ return x.label === 'Arch of aorta'; }); return q ? q.y : -1;`;
  const archBefore = await ev(whereArch);
  await ev(`Array.from(document.querySelectorAll('.as-lab')).find(function(e){ return e.title === 'Left ventricle'; }).click(); return 1;`);
  const moved = await until(`var s = window.ANATOSCALE._state; return s.sheetOpen && s.freeSpace && Math.abs(s.framedFor - s.freeSpace.part) < 0.01 && (function(){ ${whereArch} })() < ${archBefore - 15};`, 20000); // right after the tap the sheet has not slid yet and the first two are true at once
  await sleep(900);
  await until(`return window.ANATOSCALE._state.labelsSettled;`, 15000);
  const archAfter = await ev(whereArch);
  ok(moved && archAfter > 0 && archAfter < archBefore - 15, `The model makes room for the sheet (arch of aorta from ${archBefore} to ${archAfter})`);
  await shot("09b-selected-part-390.png");

  // 320x640 narrow stress test
  await setViewport(320, 640, true);
  await sleep(180);
  const ov320 = await ev(`var ov=document.getElementById('smdAnatoScale'); return ov.scrollWidth <= ov.clientWidth + 1;`);
  ok(ov320 === true, "No horizontal overflow at 320x640 narrow phone");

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
  await ev(`window.ANATOSCALE.setTheme('light'); return 1;`);
  await sleep(220);
  await shot("10-ipad-light-1024.png");
  await ev(`window.ANATOSCALE.setTheme('dark'); return 1;`);
  await sleep(220);
  await shot("10-ipad-dark-1024.png");

  // B: back < at real coordinates closes, and reopening works.
  await setViewport(430, 900, true);
  await tapSel("#asBackBtn");
  ok((await ev(`return window.ANATOSCALE.isOpen();`)) === false, "Back tap at real coordinates closes AnatoScale");
  await ev(`window.ANATOSCALE.open({from:'test'}); return 1;`);
  ok(await waitIdle(), "Reopen after back close works");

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
