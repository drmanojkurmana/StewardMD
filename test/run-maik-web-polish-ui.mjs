/* test/run-maik-web-polish-ui.mjs — real headless Chrome CDP test for on-device webPolish.
 *
 * Drives the full app (index.html + reasoning.js + maik-engine.js + maik-local.js + home.js)
 * on the Local engine with mocked Capacitor Llama + mocked /api/ai/research endpoint:
 *   A. Research chip under an answer on Local -> researchSnippets(fetchTop:true) -> webPolish ->
 *      renders polished answer + "From <site>" + clickable source link, no raw HTML/JSON, no KB claim.
 *   B. Composer Research toggle (#maikResearch) on Local -> runs the same path (no "needs MaiK Cloud"
 *      toast, no evidence-review call, no "x of 2 today" counter), renders polished answer + link.
 *   C. Captures a screenshot to CLAUDE_JOB_DIR (or /tmp) as visual proof.
 *
 * USAGE: node test/run-maik-web-polish-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8999/").replace(/\/?$/, "/");
const PORT = 9399;
const userDir = mkdtempSync(join(tmpdir(), "maik-webpolish-chrome-"));
const CHROME = process.env.CHROME || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/opt/pw-browsers/chromium"].find((p) => existsSync(p));
const SHOT = process.env.SHOT || "/Users/mkk/.claude/jobs/93001407/tmp/webpolish/web-polish-ui.png";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8999"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(async function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true, awaitPromise: true });
  return r.result && r.result.result ? r.result.result.value : null;
};
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });

  let ready = false;
  for (let i = 0; i < 75; i++) {
    await sleep(400);
    if (await ev(`return !!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_ENGINE && window.SMD_MAIK_LOCAL && window.SMD_MAIK_MODELS)`) === true) { ready = true; break; }
  }
  ok(ready, "app, MaiK, Engine, Local, Models all loaded");

  await ev(`
    ["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();});
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.__toasts = [];
    window.toast = function(m){ window.__toasts.push(String(m || "")); };
    var M = window.SMD_MAIK_MODELS;
    localStorage.setItem("smd_maik_pack_maik-lite", "1");
    localStorage.setItem("smd_maik_packsha_maik-lite", M.PACKS["maik-lite"].files[0].sha256);
    localStorage.setItem("smd_maik_local_bypass", "1");
    localStorage.removeItem("smd_maik_research_use");
    M.setDevice({ platform: "android", ramGB: 8, at: 1 });
    M.setActivePack("maik-lite");
    window.Capacitor = {
      isNativePlatform: function(){ return true; },
      getPlatform: function(){ return "android"; },
      Plugins: {
        Filesystem: {
          stat: async function(){ return { uri: "file:///tmp/maik-lite.gguf", size: 1e9 }; },
          getUri: async function(){ return { uri: "file:///tmp/maik-lite.gguf" }; }
        },
        Llama: {
          available: async function(){ return { available: true, loaded: true, debugBuild: true, availableMemory: 0 }; },
          load: async function(){ return { loaded: true }; },
          generate: async function(o){
            window.__llamaCalls.push(o);
            return { text: "For mild outpatient CAP, amoxicillin 500 mg orally three times daily for 5 days is recommended.", ms: 15 };
          },
          cancel: async function(){ return {}; },
          release: async function(){ return { released: true }; },
          addListener: function(){ return { remove: function(){} }; }
        }
      }
    };
    window.AI_PROXY = "/api/ai";
    window.SMD_MAIK_ENGINE.setPref("local");
    var origFetch = window.fetch;
    window.fetch = async function(url, init){
      var u = String(url || "");
      if (u.indexOf("/api/ai/") >= 0) {
        var b = init && init.body ? JSON.parse(init.body) : null;
        window.__netCalls.push({ url: u, body: b });
        if (u.indexOf("/api/ai/research") >= 0 && b && b.snippetsOnly) {
          return new Response(JSON.stringify({
            sources: [{ title: "CDC CAP Guidance", url: "https://www.cdc.gov/pneumonia/hcp/clinical-guidance", site: "CDC", snippet: "Amoxicillin 500 mg TID for 5 days." }],
            top: {
              url: "https://www.cdc.gov/pneumonia/hcp/clinical-guidance",
              title: "CDC CAP Guidance",
              site: "CDC",
              text: "For mild outpatient community-acquired pneumonia, amoxicillin 500 mg orally three times daily for 5 days is recommended."
            }
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ error: "unexpected-cloud-call" }), { status: 500 });
      }
      return origFetch.apply(window, arguments);
    };
    SMD_askMaik("");
    return window.SMD_MAIK_ENGINE.effective();
  `);
  await sleep(1000);
  ok(await ev(`return window.SMD_MAIK_ENGINE.effective() === "local" && !!document.getElementById("maikBody");`) === true, "MaiK sheet open on Local engine");

  // A. Research chip under an answer on Local
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    var d = document.createElement("div");
    d.className = "maik-b ai";
    d.innerHTML = "<p>Initial answer.</p>";
    d.appendChild(__MAIK_TEST.webChipEl("outpatient CAP treatment"));
    document.getElementById("maikBody").appendChild(d);
    document.querySelector("#maikBody .maik-webchip").click();
    return 1;
  `);
  await sleep(1000);
  const chipState = await ev(`
    var body = document.getElementById("maikBody");
    var bubbles = body.querySelectorAll(".maik-b.ai");
    var webBub = bubbles[bubbles.length - 1];
    var txt = webBub ? (webBub.textContent || "") : "";
    var link = webBub ? webBub.querySelector('.maik-src a[href="https://www.cdc.gov/pneumonia/hcp/clinical-guidance"]') : null;
    return JSON.stringify({
      txt: txt,
      hasLink: !!link,
      linkText: link ? link.textContent : "",
      netCalls: window.__netCalls,
      llamaCalls: window.__llamaCalls
    });
  `);
  const cs = JSON.parse(chipState);
  ok(/500 mg/.test(cs.txt) && /From CDC/.test(cs.txt), "A: polished answer and 'From CDC' rendered");
  ok(cs.hasLink && /CDC CAP Guidance/.test(cs.linkText), "A: clickable source link rendered in .maik-src");
  ok(!/<script|\{"results"|&#39;|StewardMD Knowledge Base|of 2 today/i.test(cs.txt), "A: no raw HTML/JSON/KB claim/quota counter (got: " + cs.txt.slice(0, 160) + ")");
  ok(cs.netCalls.length === 1 && cs.netCalls[0].body && cs.netCalls[0].body.snippetsOnly === true && cs.netCalls[0].body.fetchTop === true, "A: only snippetsOnly+fetchTop called (got: " + JSON.stringify(cs.netCalls) + ")");
  ok(cs.llamaCalls.length === 1, "A: on-device Llama.generate ran once (got: " + cs.llamaCalls.length + ")");

  // B. Composer Research toggle (#maikResearch) on Local
  await ev(`
    window.__netCalls = [];
    window.__toasts = [];
    var b = document.getElementById("maikResearch");
    if (b && !b.classList.contains("on")) b.click();
    var q = document.getElementById("maikQ");
    q.value = "outpatient CAP amoxicillin dose";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await sleep(1000);
  const togState = await ev(`
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var txt = last ? (last.textContent || "") : "";
    var link = last ? last.querySelector('.maik-src a[href="https://www.cdc.gov/pneumonia/hcp/clinical-guidance"]') : null;
    return JSON.stringify({
      txt: txt,
      hasLink: !!link,
      netCalls: window.__netCalls,
      toasts: window.__toasts,
      usageKey: localStorage.getItem("smd_maik_research_use")
    });
  `);
  const ts = JSON.parse(togState);
  ok(!ts.toasts.some((m) => /needs MaiK Cloud/i.test(m)), "B: no 'needs MaiK Cloud' toast shown");
  ok(ts.netCalls.length === 1 && ts.netCalls[0].body.snippetsOnly === true && ts.netCalls[0].body.fetchTop === true && !ts.netCalls[0].body.mode, "B: composer toggle ran snippetsOnly+fetchTop, no evidence-review");
  ok(/500 mg/.test(ts.txt) && /From CDC/.test(ts.txt) && ts.hasLink, "B: polished answer, From CDC, and source link rendered");
  ok(!/MaiK Evidence Review|of 2 today/i.test(ts.txt) && ts.usageKey === null, "B: no Evidence Review header, no 'x of 2 today' counter, no daily cap saved");

  const shot = await call("Page.captureScreenshot", { format: "png" });
  if (shot && shot.result && shot.result.data) {
    writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
    console.log("Screenshot saved:", SHOT);
  }

  console.log(fails === 0 ? "\nALL GREEN: webPolish UI harness passed" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
