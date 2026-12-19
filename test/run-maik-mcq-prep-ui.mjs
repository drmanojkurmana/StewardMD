/* "Create 10 MCQs on ..." in MaiK opens the right PrepNucleus module, in front of the chat (owner 2026-12-19: "it didnt take
 * me to correct prepnucleus module and also it open in background"). Real headless browser against the real app.
 * USAGE: BASE=http://localhost:8993/ CHROME=<chrome binary> node test/run-maik-mcq-prep-ui.mjs */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8993/").replace(/\/?$/, "/");
const PORT = 9418, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/maik-mcq-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8993"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };

const openMaik = async () => { await ev(`SMD_askMaik(""); return 1;`); await sleep(900); };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_EDGE && window.PREP_LOADER)`) === true) { ready = true; break; } }
  ok(ready, "the app, MaiK and the calculator registry load");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await openMaik();
  ok(await ev(`return !!document.getElementById("maikBody");`) === true, "the MaiK sheet opens");
  const ask = async (q) => { await ev(`var q=document.getElementById("maikQ"); q.value=${JSON.stringify(q)}; q.dispatchEvent(new Event("input",{bubbles:true})); document.getElementById("maikSend").click(); return 1;`); };
  const see = async (want) => { let o = {}; for (let i = 0; i < 60; i++) { await sleep(400); o = JSON.parse(await ev(`var p=document.getElementById("smdPrep"), e=document.elementFromPoint(195,500); return JSON.stringify({ sheet: !!document.getElementById("maikSheet"), top: !!(p && e && p.contains(e)), text: p ? p.innerText.slice(0,1500) : "" });`)); if (want.test(o.text) && o.top && !o.sheet) break; } return o; };
  await ev(`window.SMD_PREP_ONBOARD = false; try { localStorage.setItem("smd_prep_startup", "0"); localStorage.setItem("smd_onboard_story", "0"); } catch (e) {} return 1;`);
  let first = true;
  for (const [q, want, setup] of [
    ["create 10 mcqs on acute leukemia", /Acute leukaemias/i],
    ["make mcqs on medical oncology", /Medical Oncology/i],
    ["create 10 mcqs", /Heart failure/i, `__MAIK_TEST.setTopic({ topic: "Heart failure", question: "heart failure", ts: Date.now() });`]
  ]) {
    if (!first) { await ev(`PREP.close(); return 1;`); await sleep(500); await openMaik(); } first = false;
    if (setup) await ev(setup + " return 1;");
    await ask(q); const o = await see(want);
    ok(want.test(o.text), `"${q}" opens ${want.source}` + (want.test(o.text) ? "" : " | saw: " + o.text.slice(0, 160)));
    ok(o.top && !o.sheet, "PrepNucleus is in front and the MaiK chat is closed");
  }
  // Asked from a chat opened on top of PrepNucleus: it moves there instead of doing nothing.
  await openMaik(); await ask("10 mcqs on dengue"); const d = await see(/Dengue/i);
  ok(/Dengue/i.test(d.text) && d.top && !d.sheet, "with PrepNucleus already open, the new topic opens" + (/Dengue/i.test(d.text) ? "" : " | saw: " + d.text.slice(0, 160)));
  // No topic anywhere: MaiK asks which, and every subject button opens that subject (not a search miss).
  const anyTopic = async () => { await ev(`PREP.close(); return 1;`); await sleep(500); await openMaik(); await ev(`__MAIK_TEST.setTopic(null); return 1;`); await ask("give me mcqs"); await sleep(900); };
  await anyTopic();
  const subs = JSON.parse(await ev(`return JSON.stringify([].slice.call(document.querySelectorAll("#maikBody .maik-b.ai")).pop().innerText.indexOf("Which subject or topic?") < 0 ? [] : [].slice.call([].slice.call(document.querySelectorAll("#maikBody .maik-b.ai")).pop().querySelectorAll("[data-maik-send]")).map(function(b){return b.textContent;}));`));
  ok(subs.length >= 8, "MCQs with no topic: MaiK asks which subject or topic (" + subs.join(", ") + ")");
  for (const s of subs) {
    if (s !== subs[0]) await anyTopic();
    await ev(`[].slice.call(document.querySelectorAll("#maikBody [data-maik-send]")).filter(function(b){return b.textContent===${JSON.stringify(s)};}).pop().click(); return 1;`);
    const o = await see(new RegExp(s, "i"));
    ok(new RegExp("^\\W*(\\w+\\W+){0,6}?" + s, "i").test(o.text) && o.top && !o.sheet, `button "${s}" opens it | ` + o.text.replace(/\s+/g, " ").slice(0, 110));
  }
  await anyTopic(); await ask("heart failure"); const hf = await see(/Heart failure/i);
  ok(/Heart failure/i.test(hf.text) && hf.top && !hf.sheet, "a typed topic is the answer to that question");
  if (process.env.SHOT) { await sleep(4000); const r = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(process.env.SHOT, Buffer.from(r.result.data, "base64")); }
} catch (e) { console.log("❌ " + (e && e.stack || e)); fails++; }
finally { try { ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); }
console.log(fails ? fails + " FAILED" : "all passed"); process.exit(fails ? 1 : 0);
