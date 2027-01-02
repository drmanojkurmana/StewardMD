/* Headless Chrome verification for ClinFix Phase 1 (Malaria Knowledge Library & clinical sync).
 * Loads the real app (index.html + kb-loader.js + reasoning.js + kb/dist/* + kb/treatments/*).
 * USAGE: node test/run-clinfix-malaria-ui.mjs
 */
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8821);
const CDP_PORT = Number(process.env.CDP_PORT || 9521);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const USER_DIR = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/clinfix-malaria-chrome-" + process.pid;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn("node", [join(ROOT, "test", "serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
for (let i = 0; i < 40; i++) {
  try { await fetch(`http://localhost:${PORT}/`); break; } catch { await sleep(150); }
}

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${USER_DIR}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "about:blank"
], { stdio: "ignore" });

let ws = null;
let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log("PASS:", msg);
  else { console.error("FAIL:", msg); failures++; }
};

try {
  let ver = null;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://localhost:${CDP_PORT}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  if (!ver) throw new Error("Chrome CDP did not come up");
  const pages = await (await fetch(`http://localhost:${CDP_PORT}/json/list`)).json();
  const target = pages.find((p) => p.type === "page") || await (await fetch(`http://localhost:${CDP_PORT}/json/new`)).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

  let seq = 1;
  const pending = new Map();
  const pageErrors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id); pending.delete(d.id);
      if (d.error) p.reject(new Error(d.error.message));
      else p.resolve(d.result);
    } else if (d.method === "Runtime.exceptionThrown") {
      pageErrors.push(d.params?.exceptionDetails?.text || "Runtime exception");
    }
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = seq++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expr) => {
    const r = await call("Runtime.evaluate", {
      expression: `(async () => { ${expr} })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/?kbv2=1&gatev2=1` });

  let ready = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    ready = await ev(`return !!(window.DX && window.DX.openRef && window.KB_CLINICAL && window.KB_CORE && window.SYNDROMES && window.SYNDROMES.MALARIA && window.SMD_KB_READY);`);
    if (ready) break;
  }
  ok(ready, "Real app booted with DX, KB_CLINICAL, KB_CORE, and SYNDROMES");

  const kbApplied = await ev(`
    await window.SMD_KB_READY;
    await new Promise(r => setTimeout(r, 50));
    var s = window.SYNDROMES.MALARIA;
    return {
      status: s.decision && s.decision.status,
      label: s.decision && s.decision.label,
      abxRel: s.antibioticRelevant,
      regCount: (s.regimens || []).length,
      flCount: (s.firstLine || []).length
    };
  `);
  ok(kbApplied.status === "orange", `SYNDROMES.MALARIA.decision.status === "orange" (got ${kbApplied.status})`);
  ok(kbApplied.label === "Antimalarial therapy indicated (not an antibiotic)", `SYNDROMES.MALARIA.decision.label updated after SMD_KB_READY (got ${kbApplied.label})`);
  ok(kbApplied.abxRel === false, `SYNDROMES.MALARIA.antibioticRelevant === false (got ${kbApplied.abxRel})`);
  ok(kbApplied.regCount >= 6, `SYNDROMES.MALARIA.regimens count >= 6 (got ${kbApplied.regCount})`);

  const reader1 = await ev(`
    window.DX.openRef("MALARIA", { standalone: true, from: "knowledge-library" });
    await new Promise(r => setTimeout(r, 80));
    var el = document.querySelector("#dxMgmt");
    var mgmt = el && el.querySelector("#kbr-mgmt");
    return {
      open: !!(el && el.classList.contains("on")),
      fullText: el ? el.innerText : "",
      mgmtHtml: mgmt ? mgmt.innerHTML : "",
      mgmtText: mgmt ? mgmt.innerText : ""
    };
  `);
  ok(reader1.open, "DX.openRef('MALARIA') opened #dxMgmt");
  ok(reader1.mgmtText.includes("Antimalarial therapy indicated (not an antibiotic)"), "Malaria reader renders accurate antimalarial decisionLabel");
  ok(!reader1.mgmtText.includes("Antibiotics NOT indicated"), "Malaria reader does NOT show misleading 'Antibiotics NOT indicated'");
  ok(reader1.mgmtText.includes("Artesunate + Sulfadoxine-Pyrimethamine") && reader1.mgmtText.includes("4 mg/kg") && reader1.mgmtText.includes("1.25 mg/kg"), "Renders AS+SP regimen for non-NE India");
  ok(reader1.mgmtText.includes("North-Eastern") && reader1.mgmtText.includes("Artemether-Lumefantrine"), "Renders ACT-AL regimen for North-Eastern states");
  ok(reader1.mgmtText.includes("0.75 mg/kg"), "Renders single-dose Primaquine 0.75 mg/kg gametocytocidal dose");
  ok(reader1.mgmtText.includes("Chloroquine") && reader1.mgmtText.includes("25 mg base/kg") && reader1.mgmtText.includes("0.25 mg/kg/day") && reader1.mgmtText.includes("14 days") && reader1.mgmtText.includes("G6PD"), "Renders P. vivax Chloroquine + 14-day Primaquine + G6PD check");
  ok(reader1.mgmtText.includes("2.4 mg/kg") && reader1.mgmtText.includes("0, 12, and 24") && reader1.mgmtText.includes("Quinine"), "Renders severe malaria IV artesunate 2.4 mg/kg + quinine alternative");
  ok(reader1.mgmtText.includes("1st trimester") && reader1.mgmtText.includes("10 mg salt/kg") && /contraindicated/i.test(reader1.mgmtText), "Renders pregnancy rules (1st-trimester quinine + primaquine contraindicated)");
  ok(!/\u2014|\u2013/.test(reader1.mgmtText), "Rendered Malaria management text contains zero em-dash or en-dash");

  // Clear SYNDROMES.MALARIA regimens & KB_RAG to verify live /kb/treatments/MALARIA.json fetch fallback
  const readerFallback = await ev(`
    var el = document.querySelector("#dxMgmt");
    if (el) el.classList.remove("on");
    window.KB_RAG = null;
    window.SYNDROMES.MALARIA.regimens = [];
    window.SYNDROMES.MALARIA.firstLine = [];
    window.SYNDROMES.MALARIA.alternatives = [];
    window.SYNDROMES.MALARIA.decision = { status: "green", label: "Antibiotics NOT indicated" };
    window.DX.openRef("MALARIA", { standalone: true, from: "knowledge-library" });
    for (var i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 50));
      var t = (document.querySelector("#dxMgmt #kbr-mgmt") || {}).innerText || "";
      if (t.includes("Artesunate + Sulfadoxine-Pyrimethamine")) break;
    }
    var m = document.querySelector("#dxMgmt #kbr-mgmt");
    return {
      text: m ? m.innerText : ""
    };
  `);
  ok(readerFallback.text.includes("Antimalarial therapy indicated (not an antibiotic)"), "Fallback /kb/treatments/MALARIA.json renders antimalarial decisionLabel");
  ok(!readerFallback.text.includes("Antibiotics NOT indicated"), "Fallback clears stale 'Antibiotics NOT indicated' label");
  ok(readerFallback.text.includes("Artesunate + Sulfadoxine-Pyrimethamine") && readerFallback.text.includes("2.4 mg/kg"), "Fallback renders NCVBDC regimens when syn.regimens is empty");
  ok(pageErrors.length === 0, `Zero unhandled runtime errors (${pageErrors.join("; ")})`);
} catch (err) {
  console.error("ERROR:", err);
  failures++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(200);
  process.exit(failures === 0 ? 0 : 1);
}
