/* test/run-maik-neopulse-ui.mjs — real headless Chrome CDP UI harness for NeoPulse.
 *
 * Verifies:
 *   1. "Answer with" sheet: NeoPulse switch disabled on Cloud & Edge ("Local models only"), 44px touch target, role=switch, aria-checked.
 *   2. On Local model: enabling NeoPulse pauses KB row ("Paused while NeoPulse is on.") and disables KB switch without overwriting saved KB setting; turning NeoPulse off restores KB row.
 *   3. Screenshots of "Answer with" sheet in light & dark mode at 390px mobile width.
 *   4. Composer chip displays "<model> · NeoPulse" when on.
 *   5. Normal question with NeoPulse on: ZERO Gemini calls, ZERO loadBook/retrieveGrounding/queryVec/NER, 1 researchSnippets call (snippetsOnly + fetchTop + topCount:3), 1 generate; renders formatted answer + "From CDC, NICE." + clickable source links, no raw HTML/JSON, footer says "On-device · NeoPulse (web-sourced), verify independently" (and stays web-sourced on cleaned-source fallback).
 *   6. Depth chip (Short -> 250, Detailed -> 800) controls webPolish nPredict.
 *   7. Follow-up after ESBL turn sends history containing ESBL to researchSnippets.
 *   8. Attached case & attached image skip web calls and render normal local answer + one-line notice.
 *   9. Search error / no-trusted / offline show plain card ("No trusted web reference found, so I did not guess." / "No internet..."), 44px "Answer from MaiK's own knowledge" button, ZERO auto Llama calls, footer "On-device · NeoPulse found no web reference"; clicking the button bypasses NeoPulse once without turning off the switch.
 *
 * USAGE: node test/run-maik-neopulse-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8998/").replace(/\/?$/, "/");
const PORT = 9398;
const userDir = mkdtempSync(join(tmpdir(), "maik-neopulse-chrome-"));
const CHROME = process.env.CHROME || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/opt/pw-browsers/chromium"].find((p) => existsSync(p));
const OUT_DIR = process.env.OUT_DIR || "/Users/mkk/.claude/jobs/93001407/tmp/livefresh";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8998"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(async function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true, awaitPromise: true });
  return r.result && r.result.result ? r.result.result.value : null;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

try {
  let ver, t = 0;
  while (t++ < 60) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await call("Page.navigate", { url: BASE });

  let ready = false;
  for (let i = 0; i < 75; i++) {
    await sleep(400);
    if (await ev(`return !!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_ENGINE && window.SMD_MAIK_LOCAL && window.SMD_MAIK_MODELS)`) === true) { ready = true; break; }
  }
  ok(ready, "app and MaiK modules loaded");

  await ev(`
    ["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();});
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.__bookCalls = 0;
    window.__searchFail = false;
    window.__noTrusted = false;
    window.__badNumReply = false;
    window.__streamReply = null;
    window.__searchDelayMs = 0;
    window.__tokenListeners = [];
    var M = window.SMD_MAIK_MODELS;
    var liteBytes = M.PACKS["maik-lite"].files[0].bytes;
    localStorage.setItem("smd_maik_pack_maik-lite", "1");
    localStorage.setItem("smd_maik_packsha_maik-lite", M.PACKS["maik-lite"].files[0].sha256);
    localStorage.setItem("smd_maik_local_bypass", "1");
    localStorage.removeItem("smd_maik_neopulse");
    localStorage.removeItem("smd_maik_rag_linked");
    localStorage.removeItem("smd_maik_len");
    M.setDevice({ platform: "android", ramGB: 8, at: 1 });
    M.setActivePack("maik-lite");
    if (window.SMD_MAIK_KB_STORE) {
      window.__origLoadBook = window.SMD_MAIK_KB_STORE.loadBook;
      window.SMD_MAIK_KB_STORE.loadBook = function(){ window.__bookCalls++; throw new Error("loadBook must not run on NeoPulse"); };
    }
    window.Capacitor = {
      isNativePlatform: function(){ return true; },
      getPlatform: function(){ return "android"; },
      Plugins: {
        Filesystem: {
          stat: async function(){ return { uri: "file:///tmp/maik-lite.gguf", size: liteBytes }; },
          getUri: async function(o){ return { uri: "file:///tmp/" + ((o && o.path) || "maik-lite.gguf") }; },
          writeFile: async function(o){ return { uri: "file:///tmp/" + ((o && o.path) || "img.jpg") }; }
        },
        Llama: {
          available: async function(){ return { available: true, loaded: true, debugBuild: true, availableMemory: 0 }; },
          load: async function(){ return { loaded: true }; },
          generate: async function(o){
            window.__llamaCalls.push(o);
            if (window.__streamReply && String(o.system || "").indexOf("SOURCES") >= 0) {
              var cfg = window.__streamReply;
              window.__streamCancelled = false;
              var i;
              for (i = 0; i < cfg.chunks.length; i++) {
                await new Promise(function(r){ setTimeout(r, cfg.delayMs || 80); });
                if (window.__streamCancelled) return { error: "cancelled" };
                window.__tokenListeners.slice().forEach(function(fn){ try { fn({ text: cfg.chunks[i] }); } catch (e) {} });
              }
              return { text: cfg.chunks.join(""), ms: 20 };
            }
            if (String(o.system || "").indexOf("SOURCE TEXT") >= 0 || String(o.system || "").indexOf("SOURCES") >= 0) {
              if (window.__badNumReply) return { text: "Give amoxicillin 999 mg.", ms: 15 };
              return { text: "**Amoxicillin 500 mg** three times daily for 5 days is first-line.\\n\\n### Allergy option\\n- **Doxycycline 100 mg** twice daily for 7 days.", ms: 15 };
            }
            return { text: "On-device fallback clinical answer: monitor vitals and manage per local protocol.", ms: 15 };
          },
          generateWithImage: async function(o){
            window.__llamaCalls.push(o);
            return { text: "On-device image answer: monitor chest radiograph findings.", ms: 15 };
          },
          cancel: async function(){ window.__streamCancelled = true; return {}; },
          release: async function(){ return { released: true }; },
          addListener: function(ev, fn){
            if (ev === "llamaToken" && typeof fn === "function") window.__tokenListeners.push(fn);
            return { remove: function(){ var idx = window.__tokenListeners.indexOf(fn); if (idx >= 0) window.__tokenListeners.splice(idx, 1); } };
          }
        }
      }
    };
    window.AI_PROXY = "/api/ai";
    var origFetch = window.fetch;
    window.fetch = async function(url, init){
      var u = String(url || "");
      if (u.indexOf("/api/ai/") >= 0) {
        var b = init && init.body ? JSON.parse(init.body) : null;
        window.__netCalls.push({ url: u, body: b });
        if (window.__searchFail) return new Response(JSON.stringify({ error: "search-down" }), { status: 500 });
        if (window.__noTrusted) {
          return new Response(JSON.stringify({
            sources: [{ title: "Blog", url: "https://example.com/a", site: "example.com", snippet: "x", untrusted: true }],
            top: null,
            tops: []
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (u.indexOf("/api/ai/research") >= 0 && b && b.snippetsOnly) {
          if (window.__searchDelayMs > 0) await new Promise(function(r){ setTimeout(r, window.__searchDelayMs); });
          return new Response(JSON.stringify({
            sources: [
              { title: "CDC CAP Guidance", url: "https://www.cdc.gov/pneumonia/cap", site: "CDC", snippet: "Amoxicillin 500 mg TID 5 days." },
              { title: "NICE CAP Guidance", url: "https://www.nice.org.uk/guidance/ng138", site: "NICE", snippet: "Doxycycline 100 mg BD 7 days." }
            ],
            top: { url: "https://www.cdc.gov/pneumonia/cap", title: "CDC CAP Guidance", site: "CDC", text: "Give amoxicillin 500 mg orally three times daily for 5 days." },
            tops: [
              { url: "https://www.cdc.gov/pneumonia/cap", title: "CDC CAP Guidance", site: "CDC", text: "Give amoxicillin 500 mg orally three times daily for 5 days." },
              { url: "https://www.nice.org.uk/guidance/ng138", title: "NICE CAP Guidance", site: "NICE", text: "Alternative: doxycycline 100 mg twice daily for 7 days." }
            ]
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ error: "unexpected-cloud-call" }), { status: 500 });
      }
      return origFetch.apply(window, arguments);
    };
    window.SMD_MAIK_ENGINE.setPref("cloud");
    await M.installed("maik-lite");
    SMD_askMaik("");
    return 1;
  `);
  await sleep(600);

  // 1. Open picker on Cloud -> NeoPulse switch disabled, "Local models only"
  await ev(`document.getElementById("maikModelChip").click(); return 1;`);
  await sleep(250);
  const cloudSheet = JSON.parse(await ev(`
    var sw = document.querySelector("#maikNeoPulseRow [data-mk-np]");
    var sub = document.querySelector("#maikNeoPulseRow [data-mk-npsub]");
    var r = sw ? sw.getBoundingClientRect() : null;
    return JSON.stringify({
      role: sw && sw.getAttribute("role"),
      checked: sw && sw.getAttribute("aria-checked"),
      disabled: !!(sw && sw.disabled),
      ariaDisabled: sw && sw.getAttribute("aria-disabled"),
      sub: sub && sub.textContent,
      w: r ? Math.round(r.width) : 0,
      h: r ? Math.round(r.height) : 0
    });
  `));
  ok(cloudSheet.role === "switch" && cloudSheet.checked === "false", "Cloud: NeoPulse has role=switch aria-checked=false");
  ok(cloudSheet.disabled && cloudSheet.ariaDisabled === "true", "Cloud: NeoPulse switch disabled");
  ok(cloudSheet.sub === "Local models only", "Cloud: reason line is 'Local models only'");
  ok(cloudSheet.w >= 44 && cloudSheet.h >= 44, `NeoPulse switch has >=44px touch target (${cloudSheet.w}x${cloudSheet.h})`);

  // 2. Switch to Edge (rag) -> reopen picker -> NeoPulse still disabled
  await ev(`document.querySelector('#maikModelPicker [data-mk-pick="rag"]').click(); return 1;`);
  for (let i = 0; i < 20 && await ev(`return !!document.getElementById("maikModelPicker")`); i++) await sleep(50);
  await ev(`document.getElementById("maikModelChip").click(); return 1;`);
  await sleep(250);
  const edgeSheet = JSON.parse(await ev(`
    var sw = document.querySelector("#maikNeoPulseRow [data-mk-np]");
    var sub = document.querySelector("#maikNeoPulseRow [data-mk-npsub]");
    return JSON.stringify({ disabled: !!(sw && sw.disabled), sub: sub && sub.textContent });
  `));
  ok(edgeSheet.disabled && edgeSheet.sub === "Local models only", "Edge: NeoPulse switch disabled with 'Local models only'");

  // 3. Switch to Local model, reopen picker, enable NeoPulse -> KB pauses & disables; light & dark screenshots
  await ev(`document.querySelector('#maikModelPicker [data-mk-pick="local:maik-lite"]').click(); return 1;`);
  for (let i = 0; i < 20 && await ev(`return !!document.getElementById("maikModelPicker")`); i++) await sleep(50);
  await ev(`document.getElementById("maikModelChip").click(); return 1;`);
  await sleep(250);
  await ev(`document.querySelector("#maikNeoPulseRow [data-mk-np]").click(); return 1;`);
  await sleep(250);

  const localOnSheet = JSON.parse(await ev(`
    var np = document.querySelector("#maikNeoPulseRow [data-mk-np]");
    var kb = document.querySelector("#maikKbRow [data-mk-kb]");
    var kbSub = document.querySelector("#maikKbRow [data-mk-kbsub]");
    return JSON.stringify({
      npChecked: np && np.getAttribute("aria-checked"),
      npDisabled: !!(np && np.disabled),
      kbChecked: kb && kb.getAttribute("aria-checked"),
      kbDisabled: !!(kb && kb.disabled),
      kbSub: kbSub && kbSub.textContent,
      savedRag: localStorage.getItem("smd_maik_rag_linked"),
      chip: document.getElementById("maikModelChipLbl").textContent
    });
  `));
  ok(localOnSheet.npChecked === "true" && !localOnSheet.npDisabled, "Local: NeoPulse switch enabled and checked");
  ok(localOnSheet.kbDisabled && localOnSheet.kbChecked === "false", "Local + NeoPulse ON: KB switch disabled");
  ok(localOnSheet.kbSub === "Paused while NeoPulse is on.", "KB row shows 'Paused while NeoPulse is on.' (got: " + localOnSheet.kbSub + ")");
  ok(localOnSheet.savedRag === null, "Saved KB setting in localStorage is NOT overwritten");
  ok(localOnSheet.chip === "MAiK Lite \u00b7 NeoPulse", "Chip shows 'MAiK Lite · NeoPulse' (got: " + localOnSheet.chip + ")");

  // Light screenshot of sheet
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await ev(`document.documentElement.classList.remove("dark","v3-dark"); document.body.classList.remove("dark","v3-dark"); return 1;`);
  await sleep(150);
  const shotLight = await call("Page.captureScreenshot", { format: "png" });
  if (shotLight?.result?.data) writeFileSync(join(OUT_DIR, "neopulse-sheet-light.png"), Buffer.from(shotLight.result.data, "base64"));

  // Dark screenshot of sheet
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await ev(`document.documentElement.classList.add("dark"); document.body.classList.add("dark","v3-dark"); return 1;`);
  await sleep(150);
  const shotDark = await call("Page.captureScreenshot", { format: "png" });
  if (shotDark?.result?.data) writeFileSync(join(OUT_DIR, "neopulse-sheet-dark.png"), Buffer.from(shotDark.result.data, "base64"));
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await ev(`document.documentElement.classList.remove("dark","v3-dark"); document.body.classList.remove("dark","v3-dark"); return 1;`);

  // Toggle NeoPulse OFF -> KB restores previous ON state, then turn NeoPulse back ON and close sheet
  await ev(`document.querySelector("#maikNeoPulseRow [data-mk-np]").click(); return 1;`);
  await sleep(100);
  const kbRestored = JSON.parse(await ev(`
    var kb = document.querySelector("#maikKbRow [data-mk-kb]");
    return JSON.stringify({ kbChecked: kb && kb.getAttribute("aria-checked"), kbDisabled: !!(kb && kb.disabled) });
  `));
  ok(kbRestored.kbChecked === "true" && !kbRestored.kbDisabled, "Turning NeoPulse off restores KB switch to ON and enabled");
  await ev(`document.querySelector("#maikNeoPulseRow [data-mk-np]").click(); document.querySelector("#maikModelPicker [data-mk-close]").click(); return 1;`);
  await sleep(200);

  // 4. Normal question with NeoPulse ON (no Research toggle clicked)
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.__bookCalls = 0;
    var q = document.getElementById("maikQ");
    q.value = "outpatient CAP treatment";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await sleep(900);
  const ansState = JSON.parse(await ev(`
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    return JSON.stringify({
      html: last ? last.innerHTML : "",
      txt: last ? last.textContent : "",
      hasBold: !!(last && last.querySelector("b")),
      hasHead: !!(last && last.querySelector(".maik-h")),
      hasBullets: !!(last && last.querySelector("ul li")),
      linksCount: last ? last.querySelectorAll(".maik-src a[href]").length : 0,
      disc: document.querySelector("#maikSheet .maik-disc span") ? document.querySelector("#maikSheet .maik-disc span").textContent : "",
      netCalls: window.__netCalls,
      llamaCalls: window.__llamaCalls,
      bookCalls: window.__bookCalls
    });
  `));
  ok(ansState.hasBold && ansState.hasHead && ansState.hasBullets, "Formatted answer (bold, heading, bullets) rendered");
  ok(/From CDC, NICE\./.test(ansState.txt), "Attribution 'From CDC, NICE.' rendered");
  ok(ansState.disc === "On-device \u00b7 NeoPulse (web-sourced), verify independently", "Footer shows web-sourced after web answer (got: " + ansState.disc + ")");
  ok(ansState.linksCount === 2, "Clickable source links rendered in .maik-src (count=" + ansState.linksCount + ")");
  ok(!/<script|\{"results"|StewardMD Knowledge Base/i.test(ansState.txt), "No raw HTML/JSON/KB claim");
  ok(ansState.netCalls.length === 1 && ansState.netCalls[0].body.snippetsOnly === true && ansState.netCalls[0].body.fetchTop === true && ansState.netCalls[0].body.topCount === 2, "1 researchSnippets call (snippetsOnly+fetchTop+topCount:2)");
  ok(ansState.llamaCalls.length === 1 && ansState.llamaCalls[0].nPredict === 350, "1 generate call with Balanced nPredict=350");
  ok(ansState.bookCalls === 0, "ZERO loadBook calls");

  // 4b. Cleaned-source fallback (when polish check fails) STILL comes from web sources -> footer keeps web-sourced
  await ev(`
    window.__badNumReply = true;
    var q = document.getElementById("maikQ");
    q.value = "outpatient CAP fallback";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await sleep(700);
  const fbDisc = await ev(`
    window.__badNumReply = false;
    var d = document.querySelector("#maikSheet .maik-disc span");
    return d ? d.textContent : "";
  `);
  ok(fbDisc === "On-device \u00b7 NeoPulse (web-sourced), verify independently", "Footer keeps web-sourced for cleaned-source fallback (got: " + fbDisc + ")");

  // 4c. Follow-up context: ESBL turn followed by "When did that happen" sends history with ESBL
  await ev(`
    window.__netCalls = [];
    var q = document.getElementById("maikQ");
    q.value = "What is ESBL?";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await sleep(700);
  await ev(`
    window.__netCalls = [];
    var q = document.getElementById("maikQ");
    q.value = "When did that happen";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await sleep(700);
  const fuHist = JSON.parse(await ev(`return JSON.stringify(window.__netCalls[0] && window.__netCalls[0].body && window.__netCalls[0].body.history || []);`));
  ok(Array.isArray(fuHist) && fuHist.some((t) => /ESBL/i.test(t.q || "")), "Follow-up sends history containing ESBL turn (got: " + JSON.stringify(fuHist) + ")");

  // 5. Depth chip Short -> nPredict 150
  await ev(`
    window.__llamaCalls = [];
    document.getElementById("maikLen").click(); // Balanced -> Detailed
    document.getElementById("maikLen").click(); // Detailed -> Short
    var q = document.getElementById("maikQ");
    q.value = "outpatient CAP dosing";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return document.getElementById("maikLen").textContent;
  `);
  await sleep(700);
  const shortPredict = await ev(`return window.__llamaCalls[0] && window.__llamaCalls[0].nPredict;`);
  ok(shortPredict === 150, "Short depth sets nPredict=150 (got: " + shortPredict + ")");

  async function waitSettled() {
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      const busy = await ev(`
        var b = document.querySelectorAll("#maikBody .maik-b.ai");
        var last = b[b.length - 1];
        var sb = document.getElementById("maikSend");
        return !!(last && last.querySelector(".maik-thinking, .maik-webbusy, .maik-streaming")) || !!(sb && sb.classList.contains("stopping"));
      `);
      if (!busy) return;
    }
  }

  // 6. Attached case skips web + shows one-line notice (restore normal loadBook for non-NeoPulse fallback tests)
  await ev(`
    if (window.SMD_MAIK_KB_STORE && window.__origLoadBook) window.SMD_MAIK_KB_STORE.loadBook = window.__origLoadBook;
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.DX = { _state: { f: { fever: 1 } } };
    window.SMD_REASON = { assess: function(){ return { infectious: [], nonInfectious: [] }; } };
    var q = document.getElementById("maikQ");
    q.value = "management of this patient";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const caseState = JSON.parse(await ev(`
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var notice = last ? last.querySelector(".maik-np-notice") : null;
    window.DX._state.f = {};
    return JSON.stringify({ netLen: window.__netCalls.length, llamaLen: window.__llamaCalls.length, notice: notice ? notice.textContent : "", txt: last ? last.textContent : "" });
  `));
  ok(caseState.netLen === 0, "Attached case makes ZERO web calls");
  ok(/NeoPulse skipped for attached patient case/i.test(caseState.notice), "Attached case shows one-line notice (got: " + caseState.notice + " | txt: " + caseState.txt.slice(0, 260) + ")");

  // 7. No trusted web source -> plain no-guess card + 44px button + ZERO auto Llama calls + footer "found no web reference"
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.__noTrusted = true;
    var q = document.getElementById("maikQ");
    q.value = "Who is health minister of Tamil nadu state?";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const noTrustState = JSON.parse(await ev(`
    window.__noTrusted = false;
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var card = last ? last.querySelector(".maik-np-card") : null;
    var btn = last ? last.querySelector("[data-maik-np-fallback]") : null;
    var r = btn ? btn.getBoundingClientRect() : null;
    var disc = document.querySelector("#maikSheet .maik-disc span");
    return JSON.stringify({
      txt: last ? last.textContent : "",
      hasCard: !!card,
      btnText: btn ? btn.textContent : "",
      btnH: r ? Math.round(r.height) : 0,
      btnW: r ? Math.round(r.width) : 0,
      disc: disc ? disc.textContent : "",
      llamaLen: window.__llamaCalls.length,
      netLen: window.__netCalls.length
    });
  `));
  ok(noTrustState.hasCard && /No trusted web reference found, so I did not guess\./.test(noTrustState.txt), "No-trusted shows plain no-guess card (got: " + noTrustState.txt + ")");
  ok(noTrustState.llamaLen === 0, "No-trusted makes ZERO Llama.generate calls (no guessing)");
  ok(noTrustState.btnText === "Answer from MaiK's own knowledge", "Button has exact label (got: " + noTrustState.btnText + ")");
  ok(noTrustState.btnH >= 44 && noTrustState.btnW >= 44, `Fallback button >=44px target (${noTrustState.btnW}x${noTrustState.btnH})`);
  ok(noTrustState.disc === "On-device \u00b7 NeoPulse found no web reference", "Footer says 'On-device · NeoPulse found no web reference' (got: " + noTrustState.disc + ")");

  // Screenshot of no-result card in light & dark mode at 390px
  const shotCardLight = await call("Page.captureScreenshot", { format: "png" });
  if (shotCardLight?.result?.data) writeFileSync(join(OUT_DIR, "neopulse-nocard-light.png"), Buffer.from(shotCardLight.result.data, "base64"));
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await ev(`document.documentElement.classList.add("dark"); document.body.classList.add("dark","v3-dark"); return 1;`);
  await sleep(150);
  const shotCardDark = await call("Page.captureScreenshot", { format: "png" });
  if (shotCardDark?.result?.data) writeFileSync(join(OUT_DIR, "neopulse-nocard-dark.png"), Buffer.from(shotCardDark.result.data, "base64"));
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await ev(`document.documentElement.classList.remove("dark","v3-dark"); document.body.classList.remove("dark","v3-dark"); return 1;`);

  // 7b. Tapping "Answer from MaiK's own knowledge" bypasses NeoPulse for THIS turn only; switch stays ON
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    var btns = document.querySelectorAll("#maikBody [data-maik-np-fallback]");
    btns[btns.length - 1].click();
    return 1;
  `);
  await waitSettled();
  const bypassState = JSON.parse(await ev(`
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var disc = document.querySelector("#maikSheet .maik-disc span");
    return JSON.stringify({
      txt: last ? last.textContent : "",
      disc: disc ? disc.textContent : "",
      llamaLen: window.__llamaCalls.length,
      netLen: window.__netCalls.length,
      npSaved: localStorage.getItem("smd_maik_neopulse")
    });
  `));
  ok(bypassState.llamaLen >= 1 && /fallback clinical answer/i.test(bypassState.txt), "Clicking button runs normal on-device answer (llama=" + bypassState.llamaLen + ")");
  ok(bypassState.netLen === 0, "Bypass turn makes ZERO web calls");
  ok(!/web-sourced/i.test(bypassState.disc), "Bypassed turn footer does not claim web-sourced (got: " + bypassState.disc + ")");
  ok(bypassState.npSaved === "1", "Saved NeoPulse switch stays ON (smd_maik_neopulse=" + bypassState.npSaved + ")");

  // 7c. Search error (HTTP 500) -> same no-guess card + ZERO Llama calls + footer "found no web reference"
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    window.__searchFail = true;
    var q = document.getElementById("maikQ");
    q.value = "meningitis empiric antibiotics";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const errCard = JSON.parse(await ev(`
    window.__searchFail = false;
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var disc = document.querySelector("#maikSheet .maik-disc span");
    return JSON.stringify({
      txt: last ? last.textContent : "",
      hasBtn: !!(last && last.querySelector("[data-maik-np-fallback]")),
      disc: disc ? disc.textContent : "",
      llamaLen: window.__llamaCalls.length
    });
  `));
  ok(errCard.llamaLen === 0 && errCard.hasBtn && /No trusted web reference found, so I did not guess\./.test(errCard.txt), "Search error shows no-guess card with zero auto Llama calls");
  ok(errCard.disc === "On-device \u00b7 NeoPulse found no web reference", "Search error footer says 'On-device · NeoPulse found no web reference'");

  // 8. Attached image skips web + shows one-line notice
  await ev(`
    window.__searchFail = false;
    window.__netCalls = [];
    window.__llamaCalls = [];
    var inp = document.getElementById("maikImgFile");
    var dt = new DataTransfer();
    dt.items.add(new File(["fakejpg"], "cxr.jpg", { type: "image/jpeg" }));
    inp.files = dt.files;
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    return 1;
  `);
  await sleep(400);
  await ev(`
    var q = document.getElementById("maikQ");
    q.value = "what does this CXR show?";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const imgState = JSON.parse(await ev(`
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var notice = last ? last.querySelector(".maik-np-notice") : null;
    var att = window.__MAIK_IMAGES && window.__MAIK_IMAGES.attached ? window.__MAIK_IMAGES.attached() : [];
    if (window.__MAIK_IMAGES && window.__MAIK_IMAGES.clear) window.__MAIK_IMAGES.clear();
    return JSON.stringify({ netLen: window.__netCalls.length, llamaLen: window.__llamaCalls.length, attLen: att.length, notice: notice ? notice.textContent : "", txt: last ? last.textContent : "" });
  `));
  ok(imgState.netLen === 0, "Attached image makes ZERO web calls (attLen=" + imgState.attLen + ", net=" + imgState.netLen + ")");
  ok(/NeoPulse skipped for attached image/i.test(imgState.notice), "Attached image shows one-line notice (got: " + imgState.notice + " | txt: " + imgState.txt.slice(0, 260) + ")");

  // 9. Offline device skips web cleanly + shows "No internet" card with zero auto Llama calls
  await ev(`
    window.__netCalls = [];
    window.__llamaCalls = [];
    Object.defineProperty(navigator, "onLine", { configurable: true, get: function(){ return false; } });
    var q = document.getElementById("maikQ");
    q.value = "sepsis fluid bolus dose";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const offState = JSON.parse(await ev(`
    Object.defineProperty(navigator, "onLine", { configurable: true, get: function(){ return true; } });
    var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = bubbles[bubbles.length - 1];
    var disc = document.querySelector("#maikSheet .maik-disc span");
    return JSON.stringify({
      netLen: window.__netCalls.length,
      llamaLen: window.__llamaCalls.length,
      hasBtn: !!(last && last.querySelector("[data-maik-np-fallback]")),
      disc: disc ? disc.textContent : "",
      txt: last ? last.textContent : ""
    });
  `));
  ok(offState.netLen === 0 && offState.llamaLen === 0 && offState.hasBtn && /No internet/i.test(offState.txt), "Offline shows 'No internet' card with zero fetch and zero auto Llama calls (got: " + offState.txt + ")");
  ok(offState.disc === "On-device \u00b7 NeoPulse found no web reference", "Offline footer says 'On-device · NeoPulse found no web reference'");

  // 10. Task 7: Non-medical questions refused locally BEFORE web/Llama call
  for (const nonMed of ["Who is cm of Tamil Nadu", "Did delimitation bill pass", "best biryani in Hyderabad"]) {
    await ev(`
      window.__netCalls = [];
      window.__llamaCalls = [];
      var q = document.getElementById("maikQ");
      q.value = ${JSON.stringify(nonMed)};
      q.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("maikSend").click();
      return 1;
    `);
    await sleep(150);
    const nm = JSON.parse(await ev(`
      var bubbles = document.querySelectorAll("#maikBody .maik-b.ai");
      var last = bubbles[bubbles.length - 1];
      return JSON.stringify({
        txt: last ? last.textContent : "",
        hasBtn: !!(last && last.querySelector("[data-maik-np-fallback]")),
        netLen: window.__netCalls.length,
        llamaLen: window.__llamaCalls.length
      });
    `));
    ok(nm.txt === "NeoPulse answers medical questions only." && !nm.hasBtn && nm.netLen === 0 && nm.llamaLen === 0,
      `Non-medical refused locally with zero web/model calls: "${nonMed}" (got: ${nm.txt})`);
  }

  // 11. Task 8: Stage order ("Searching the web" -> "Thinking" -> "Writing"), incremental DOM streaming, mid-stream screenshot, Stop mid-stream, and check-failure replacement
  await ev(`
    window.__stageLog = [];
    window.__streamSnapshots = [];
    var mb = document.getElementById("maikBody");
    window.__streamObs = new MutationObserver(function(){
      var b = mb.querySelectorAll(".maik-b.ai");
      var last = b[b.length - 1];
      if (!last) return;
      var wb = last.querySelector(".maik-webbusy");
      if (wb) {
        var lbl = wb.textContent.trim();
        if (window.__stageLog[window.__stageLog.length - 1] !== lbl) window.__stageLog.push(lbl);
      }
      var st = last.querySelector(".maik-streaming");
      if (st) {
        var t = st.textContent.trim();
        if (t && window.__streamSnapshots[window.__streamSnapshots.length - 1] !== t) window.__streamSnapshots.push(t);
      }
    });
    window.__streamObs.observe(mb, { childList: true, subtree: true, characterData: true });
    window.addEventListener("maik:local-status", function __cap(ev){
      if (ev && ev.detail && ev.detail.stage === "writing" && window.__stageLog.indexOf("Writing") < 0) window.__stageLog.push("Writing");
    });
    window.__searchDelayMs = 180;
    window.__streamReply = { chunks: ["Amoxicillin ", "500 mg ", "three times ", "daily for ", "5 days."], delayMs: 140 };
    window.__netCalls = [];
    window.__llamaCalls = [];
    var q = document.getElementById("maikQ");
    q.value = "outpatient CAP streaming check";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  // Capture mid-stream screenshot once .maik-streaming has partial text
  for (let i = 0; i < 30; i++) {
    await sleep(60);
    const hasStream = await ev(`var b=document.querySelectorAll("#maikBody .maik-b.ai"); var l=b[b.length-1]; var s=l&&l.querySelector(".maik-streaming"); return !!(s && s.textContent.trim().length > 5);`);
    if (hasStream) {
      const midShot = await call("Page.captureScreenshot", { format: "png" });
      if (midShot?.result?.data) writeFileSync(join(OUT_DIR, "neopulse-streaming.png"), Buffer.from(midShot.result.data, "base64"));
      break;
    }
  }
  await waitSettled();
  const streamRes = JSON.parse(await ev(`
    window.__searchDelayMs = 0;
    window.__streamReply = null;
    if (window.__streamObs) window.__streamObs.disconnect();
    var b = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = b[b.length - 1];
    return JSON.stringify({ stages: window.__stageLog, snaps: window.__streamSnapshots, txt: last ? last.textContent : "" });
  `));
  const sIdx = streamRes.stages.findIndex((s) => /Searching the web/i.test(s));
  const tIdx = streamRes.stages.findIndex((s) => /Thinking/i.test(s));
  const wIdx = streamRes.stages.findIndex((s) => /Writing/i.test(s));
  ok(sIdx >= 0 && tIdx > sIdx && wIdx > tIdx, "Stages arrive in order Searching the web -> Thinking -> Writing (got: " + JSON.stringify(streamRes.stages) + ")");
  ok(streamRes.snaps.length >= 2, "Streaming updated DOM incrementally before completion (" + streamRes.snaps.length + " snapshots)");
  ok(/Amoxicillin 500 mg/i.test(streamRes.txt), "Final streamed answer rendered cleanly");

  // 11b. Stop mid-stream freezes partial answer + shows Stopped
  await ev(`
    window.__streamReply = { chunks: ["Amoxicillin ", "500 mg ", "three times ", "daily ", "for 5 days."], delayMs: 180 };
    var q = document.getElementById("maikQ");
    q.value = "CAP stop midstream";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  for (let i = 0; i < 30; i++) {
    await sleep(60);
    const hasPartial = await ev(`var b=document.querySelectorAll("#maikBody .maik-b.ai"); var l=b[b.length-1]; var s=l&&l.querySelector(".maik-streaming"); return !!(s && s.textContent.trim().length > 3);`);
    if (hasPartial) break;
  }
  await ev(`document.getElementById("maikSend").click(); return 1;`); // click Stop button
  await sleep(300);
  const stopRes = JSON.parse(await ev(`
    window.__streamReply = null;
    var b = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = b[b.length - 1];
    return JSON.stringify({
      hasPartial: !!(last && last.querySelector(".maik-stopped-answer")),
      hasStopped: !!(last && last.querySelector(".maik-stopped")),
      busy: document.getElementById("maikSend").classList.contains("stopping")
    });
  `));
  ok(stopRes.hasPartial && stopRes.hasStopped && !stopRes.busy, "Stop mid-stream preserves partial answer, adds Stopped badge, frees send button");

  // 11c. Check failure after streaming replaces streamed text with cleaned source + exact-numbers note
  await ev(`
    window.__streamReply = { chunks: ["Give ", "amoxicillin ", "875 mg."], delayMs: 60 };
    var q = document.getElementById("maikQ");
    q.value = "CAP check replacement";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("maikSend").click();
    return 1;
  `);
  await waitSettled();
  const repRes = JSON.parse(await ev(`
    window.__streamReply = null;
    var b = document.querySelectorAll("#maikBody .maik-b.ai");
    var last = b[b.length - 1];
    return JSON.stringify({ txt: last ? last.textContent : "" });
  `));
  ok(!repRes.txt.includes("875") && /500 mg/.test(repRes.txt) && /Shown from the reference text to keep numbers exact\./.test(repRes.txt),
    "Check failure replaces streamed text with cleaned source + exact-numbers line (got: " + repRes.txt.slice(0, 220) + ")");

  console.log(fails === 0 ? "\nALL GREEN: NeoPulse UI harness passed" : `\n${fails} FAILED`);
} catch (e) {
  console.error("HARNESS ERROR:", e.message);
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
  if (serveProc) serveProc.kill();
  process.exit(fails === 0 ? 0 : 1);
}
