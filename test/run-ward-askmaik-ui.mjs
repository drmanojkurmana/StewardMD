/* Headless Chrome UI test for Ask MaiK in Ward Sync (demo hospital via demo-hospital.js).
 * Opens StewardMD Hospital demo, opens a patient drawer, opens Ask MaiK, checks UI states,
 * captures the outgoing prompt via StewardRAG / SMD_AI stub, asserts zero patient identifiers
 * in the prompt, verifies follow-up turn + answer rendering, and saves screenshots to
 * docs/ward-sync/shots/ across mobile (light/dark) and desktop widths.
 *
 * USAGE: node test/run-ward-askmaik-ui.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SHOTS = join(ROOT, "docs/ward-sync/shots");
mkdirSync(SHOTS, { recursive: true });

const BASE = (process.env.BASE || "http://localhost:8993/").replace(/\/?$/, "/");
const PORT = 9394;
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/ward-askmaik-chrome-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8993"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) {
    try { await fetch(BASE); return; } catch { await sleep(200); }
  }
}
await ensureServer();

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDir}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--mute-audio"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => {
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId }));
  });
};
const ev = async (e) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`,
    returnByValue: true,
    awaitPromise: true
  });
  return r.result && r.result.result ? r.result.result.value : null;
};

let fails = 0;
const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };

async function shot(name) {
  const r = await call("Page.captureScreenshot", { format: "png" });
  if (r && r.result && r.result.data) {
    const out = join(SHOTS, name);
    writeFileSync(out, Buffer.from(r.result.data, "base64"));
    console.log("📸 saved:", out);
  }
}

async function openTarget(url, width = 390, height = 844) {
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 700 });
  await call("Page.navigate", { url });
  for (let i = 0; i < 60; i++) {
    await sleep(300);
    const ready = await ev(`return !!(window.GHIS && window.SMD_TEST_HOSPITAL && window.SMD_WARD_ASKMAIK && window.openGHIS);`);
    if (ready === true) return true;
  }
  return false;
}

try {
  let ver, t = 0;
  while (t++ < 60) {
    try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };

  ok(await openTarget(BASE + "?lazyboot=0", 390, 844), "Ward Sync, demo-hospital and ward-askmaik loaded");

  // Dismiss intro/splash gates and enable dark theme (default mobile dark check)
  await ev(`
    ["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){ var e=document.getElementById(k); if(e) e.remove(); });
    document.body.classList.add("dark");
    return 1;
  `);

  // Open Ward Sync -> select StewardMD Hospital demo
  await ev(`window.openGHIS(); window.ghisSelectHospital('stewardmd'); return 1;`);
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    if (await ev(`return document.querySelectorAll('#ghisPatientList .ghis-pt-card').length > 0;`) === true) break;
  }

  // Open Mohammed Ali (TH100006, ICU-1, Ritika Sen, StewardMD MICU)
  const ptInfo = JSON.parse(await ev(`
    var pts = GHIS.getPatients();
    var p = pts.find(function(x){ return /Mohammed Ali/i.test(x.patientFirstName); }) || pts[0];
    GHIS.onPatient(p.episodeId, p.patientId, p.patientFirstName);
    return JSON.stringify(p);
  `));
  await sleep(500);

  // Verify header button
  const btnInfo = JSON.parse(await ev(`
    var b = document.getElementById("ghisAskMaikBtn");
    if (!b) return JSON.stringify({ exists: false });
    var r = b.getBoundingClientRect();
    return JSON.stringify({ exists: true, visible: r.width > 0 && r.height > 0, h: Math.round(r.height), w: Math.round(r.width), txt: b.textContent.trim() });
  `));
  ok(btnInfo.exists && btnInfo.visible && btnInfo.h >= 44, `Ask MaiK header button renders in drawer header (${btnInfo.w}x${btnInfo.h})`);
  await shot("01-drawer-button.png");

  // Stub StewardRAG & SMD_AI to capture outgoing prompt and return a realistic answer
  await ev(`
    window.__capturedPrompts = [];
    window.StewardRAG = {
      buildPackage: function(assess, opts) {
        window.__capturedPrompts.push({ via: "rag", question: opts && opts.question, caseData: opts && opts.caseData });
        return Promise.resolve({ reasoning: { differential: [] }, grounding: [], question: opts && opts.question });
      }
    };
    window.SMD_AI = window.SMD_AI || {};
    window.SMD_AI.on = function() { return true; };
    window.SMD_AI.explainGrounded = function(pkg) {
      window.__capturedPrompts.push({ via: "explainGrounded", question: pkg && pkg.question });
      return Promise.resolve({ text: "## Summary\\n- **Abnormal labs:** WBC 14,200 /cumm (improving from 24,800), Creatinine 1.5 mg/dL, Potassium 5.3 mEq/L, CRP 62 mg/L, Lactate 2.1 mmol/L.\\n- **Radiology:** Mild hepatomegaly on USG; mild basal lung consolidation on CECT.\\n- **Needs attention:** Monitor potassium, renal trend, and respiratory status. Advisory only." });
    };
    window.SMD_AI.explain = function(summary, q) {
      window.__capturedPrompts.push({ via: "explain", summary: summary, question: q });
      return Promise.resolve({ text: "Fallback summary answer." });
    };
    return 1;
  `);

  // Tap Ask MaiK button -> opens bottom sheet
  await ev(`document.getElementById("ghisAskMaikBtn").click(); return 1;`);
  for (let i = 0; i < 30; i++) {
    await sleep(150);
    if (await ev(`return SMD_WARD_ASKMAIK.isOpen() && !SMD_WARD_ASKMAIK._getState().data.labsLoading && !SMD_WARD_ASKMAIK._getState().data.imagingLoading;`) === true) break;
  }
  await sleep(200);

  const sheetCheck = JSON.parse(await ev(`
    var dlg = document.getElementById("wardAskMaikDlg");
    var sum = document.getElementById("wamSumBtn");
    var chips = [].slice.call(document.querySelectorAll("#wamChips .wam-chip")).map(function(c){ return c.textContent.trim(); });
    var det = document.getElementById("wamPreview");
    var pre = document.getElementById("wamPreviewText");
    var foot = dlg ? dlg.querySelector(".wam-foot").textContent.trim() : "";
    var dr = dlg ? dlg.getBoundingClientRect() : { width: 0 };
    return JSON.stringify({
      open: !!dlg && dlg.open,
      hasSum: !!sum,
      chips: chips,
      hasPreview: !!det && !!pre && pre.textContent.length > 50,
      previewText: pre ? pre.textContent : "",
      foot: foot,
      overflowX: dlg ? dlg.scrollWidth > dlg.clientWidth : true,
      dlgW: Math.round(dr.width)
    });
  `));
  ok(sheetCheck.open && sheetCheck.hasSum, "Ask MaiK bottom sheet opens with Summarise primary action");
  ok(sheetCheck.chips.length === 4, "4 quick chips rendered: " + sheetCheck.chips.join(", "));
  ok(sheetCheck.hasPreview, "What MaiK sees collapsible populated");
  ok(sheetCheck.foot === "Advisory only. Names, IDs and dates are removed before anything is sent.", "exact privacy footer rendered");
  ok(!sheetCheck.overflowX, "no horizontal overflow at 390px mobile width");
  await shot("02-sheet-dark-mobile.png");

  // Tap "Summarise all reports"
  await ev(`document.getElementById("wamSumBtn").click(); return 1;`);
  for (let i = 0; i < 30; i++) {
    await sleep(150);
    if (await ev(`return document.querySelectorAll("#wamLog .wam-turn-a").length >= 1;`) === true) break;
  }
  await sleep(200);

  const ans1 = JSON.parse(await ev(`
    return JSON.stringify({
      prompts: window.__capturedPrompts,
      logHtml: document.getElementById("wamLog").innerText,
      previewText: document.getElementById("wamPreviewText").textContent
    });
  `));
  ok(ans1.prompts.length >= 1, "AI pipeline invoked when Summarise tapped");
  const allPromptText = JSON.stringify(ans1.prompts).toLowerCase();
  const demoIds = [
    "mohammed", "ali", ptInfo.patientId.toLowerCase(), ptInfo.episodeId.toLowerCase(),
    ptInfo.bedName.toLowerCase(), "ritika", "sen", "stewardmd hospital", "stewardmd micu"
  ];
  const leaked = demoIds.filter((tok) => {
    const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + esc + "(?=$|[^a-z0-9])", "i").test(allPromptText);
  });
  ok(leaked.length === 0, "no demo patient identifier in outgoing AI payload (leaked: " + leaked.join(",") + ")");
  ok(/creatinine/i.test(allPromptText) && /hepatomegaly/i.test(allPromptText), "outgoing prompt contains real de-identified labs and imaging");
  ok(/Abnormal labs/i.test(ans1.logHtml) && /Mild hepatomegaly/i.test(ans1.logHtml), "answer renders inside Ask MaiK sheet");
  await shot("03-answer-dark-mobile.png");

  // Send a follow-up free question containing planted PHI -> assert scrubbed + last-turn history sent
  await ev(`
    var ta = document.getElementById("wamInput");
    ta.value = "Should " + ${JSON.stringify(ptInfo.patientFirstName)} + " (" + ${JSON.stringify(ptInfo.patientId)} + ", 9876543210) get meropenem?";
    document.getElementById("wamSendBtn").click();
    return 1;
  `);
  for (let i = 0; i < 30; i++) {
    await sleep(150);
    if (await ev(`return document.querySelectorAll("#wamLog .wam-turn-a").length >= 2;`) === true) break;
  }
  const ans2 = JSON.parse(await ev(`
    return JSON.stringify({
      lastPrompt: window.__capturedPrompts[window.__capturedPrompts.length - 1],
      turns: document.querySelectorAll("#wamLog .wam-turn-q").length
    });
  `));
  const p2 = JSON.stringify(ans2.lastPrompt).toLowerCase();
  ok(ans2.turns === 2, "follow-up conversation turn recorded");
  ok(!p2.includes("mohammed") && !p2.includes(ptInfo.patientId.toLowerCase()) && !p2.includes("9876543210"), "follow-up question PHI scrubbed before sending");
  ok(/earlier in this conversation/i.test(p2), "follow-up carries earlier conversation context");

  // Light mode screenshot (390px mobile)
  await ev(`document.body.classList.remove("dark"); document.getElementById("wamPreview").open = true; return 1;`);
  await sleep(200);
  await shot("04-sheet-light-mobile.png");

  // Desktop viewport screenshot (1024x768)
  await call("Emulation.setDeviceMetricsOverride", { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await ev(`document.body.classList.add("dark"); return 1;`);
  await sleep(200);
  await shot("05-sheet-desktop.png");

  // Error + Retry flow inside the open sheet
  await ev(`
    window.__prevExplainGrounded = window.SMD_AI.explainGrounded;
    var calls = 0;
    window.SMD_AI.explainGrounded = function(pkg) {
      calls++;
      if (calls === 1) return Promise.resolve({ error: "timeout" });
      return window.__prevExplainGrounded(pkg);
    };
    document.querySelector('[data-wam-q="labs"]').click();
    return 1;
  `);
  for (let i = 0; i < 20; i++) {
    await sleep(150);
    if (await ev(`return !!document.getElementById("wamRetryBtn");`) === true) break;
  }
  const retryShown = await ev(`var r=document.getElementById("wamRetryBtn"); var e=document.querySelector(".wam-err"); return !!(r && e && /Retry/i.test(e.textContent));`);
  ok(retryShown, "error state shows Retry action on timeout");
  await ev(`document.getElementById("wamRetryBtn").click(); return 1;`);
  for (let i = 0; i < 20; i++) {
    await sleep(150);
    if (await ev(`return document.querySelectorAll("#wamLog .wam-turn-a").length >= 3 && !document.getElementById("wamRetryBtn");`) === true) break;
  }
  ok(await ev(`return document.querySelectorAll("#wamLog .wam-turn-a").length >= 3 && !document.getElementById("wamRetryBtn");`) === true, "Retry action recovers and appends answer");

  // SMD_setGhis(false) removes Ask MaiK + Ward Sync cleanly; SMD_setGhis(true) restores Ward Sync
  await ev(`window.SMD_setGhis(false); return 1;`);
  await sleep(150);
  ok(await ev(`return !document.getElementById("ghisPanel") && !document.getElementById("wardAskMaikDlg") && !document.getElementById("ghisAskMaikBtn");`) === true, "SMD_setGhis(false) removes Ward Sync and Ask MaiK cleanly");
  await ev(`window.SMD_setGhis(true); return 1;`);
  let ghisBack = false;
  for (let i = 0; i < 25; i++) {
    await sleep(150);
    if (await ev(`return !!document.getElementById("ghisPanel") && typeof window.SMD_WARD_ASKMAIK === "object";`) === true) { ghisBack = true; break; }
  }
  ok(ghisBack, "SMD_setGhis(true) re-injects #ghisPanel and SMD_WARD_ASKMAIK cleanly");

  // Flag OFF (?wardaskmaik=0) hides button
  ok(await openTarget(BASE + "?lazyboot=0&wardaskmaik=0", 390, 844), "reloads with ?wardaskmaik=0");
  await ev(`
    ["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){ var e=document.getElementById(k); if(e) e.remove(); });
    window.openGHIS(); window.ghisSelectHospital('stewardmd');
    return 1;
  `);
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    if (await ev(`return document.querySelectorAll('#ghisPatientList .ghis-pt-card').length > 0;`) === true) break;
  }
  await ev(`var p = GHIS.getPatients()[0]; GHIS.onPatient(p.episodeId, p.patientId, p.patientFirstName); return 1;`);
  await sleep(300);
  ok(await ev(`var b=document.getElementById("ghisAskMaikBtn"); return !b || b.hidden;`) === true, "?wardaskmaik=0 hides Ask MaiK button");

  console.log(fails === 0 ? "\nALL GREEN — Ward Sync Ask MaiK UI test passed" : `\n${fails} FAILED`);
} catch (e) {
  console.error("HARNESS ERROR:", e.message);
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { if (serveProc) serveProc.kill(); } catch {}
  process.exit(fails === 0 ? 0 : 1);
}
