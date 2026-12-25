/* A module asked for in MaiK opens in front, whatever was open before, and Back returns to that (owner 2026-12-25: "i dont see
 * it opening correctly in prepnucleus or other modules"). Real headless browser at phone size against the real app.
 * USAGE: node test/run-module-front-ui.mjs   (CHROME=<binary>) */
import { spawn } from "node:child_process"; import { setTimeout as sleep } from "node:timers/promises"; import { writeFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
async function open(dir, port, init = "") {
  const BASE = `http://localhost:${port}/`, DP = port + 1000, ud = join(process.env.TMPDIR || "/tmp", `front-${port}-${Date.now()}`);
  const serve = spawn("node", [dir + "/test/serve.mjs", dir, String(port)], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
  const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--remote-debugging-port=${DP}`, `--user-data-dir=${ud}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
  let ver; for (let i = 0; i < 100; i++) { try { ver = await (await fetch(`http://localhost:${DP}/json/version`)).json(); break; } catch { await sleep(200); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  let id = 1, sid; const pend = new Map(), logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") logs.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === "Runtime.consoleAPICalled" && /error|warn/.test(m.params.type)) logs.push(m.params.type + " " + m.params.args.map((a) => a.value || a.description || "").join(" ").slice(0, 240));
    if (m.method === "Network.responseReceived" && m.params.response.status >= 400) logs.push(m.params.response.status + " " + m.params.response.url.slice(0, 160)); };
  const call = (method, params) => new Promise((r) => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId: sid })); });
  const t = await call("Target.createTarget", { url: "about:blank" }); sid = (await call("Target.attachToTarget", { targetId: t.result.targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable"); await call("Network.enable"); await call("Page.enable");
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("smd_prep_startup","0");localStorage.setItem("smd_onboard_story","0")}catch(e){} window.SMD_PREP_ONBOARD=false;` + init });
  await call("Page.navigate", { url: BASE });
  const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(async function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };
  for (let i = 0; i < 150; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_EDGE && window.PREP_LOADER)`) === true) break; }
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();})`);
  const ask = (q) => ev(`var q=document.getElementById("maikQ"); q.value=${JSON.stringify(q)}; q.dispatchEvent(new Event("input",{bubbles:true})); document.getElementById("maikSend").click();`);
  const shot = async (f) => { const r = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(f, Buffer.from(r.result.data, "base64")); };
  return { ev, ask, shot, logs, call, close() { try { ws.close(); } catch {} chrome.kill(); serve.kill(); } };
}
const TOPR = `(function(){var e=document.elementFromPoint(195,420);while(e&&e.parentElement&&e.parentElement!==document.body)e=e.parentElement;return e?(e.id||String(e.className).slice(0,30)):""})()`;
const ALL = [["antibiogram","10 mcqs on dengue","smdPrep",/Dengue/i],["prep","open tokos","smdTokos"],["drugs","10 mcqs on heart failure","smdPrep",/Heart failure/i],["prep","open ophthalmos","smdOphthalmos"],["prep","practice my mistakes","smdPrep",/My mistakes/i],["prep","timed test on surgery 25 questions","smdPrep",/Surgery/i],["antibiogram","open endovision","smdEndolab"],["antibiogram","open wells dvt calculator","mcOverlay",/Wells/i],["tokos","open prepnucleus","smdPrep"],["clinix","open radioanatome","smdAtlas"],["","open prepnucleus","smdPrep"],["","open surgx","surgxRoot"],["","open kardiq x","kardioxRoot"],["","start code blue","cblRoot"],["","open prep nucleus","smdPrep"]];
const port = 9391, Q = ALL; let bad = 0; const a = await open(join(dirname(fileURLToPath(import.meta.url)), ".."), port, `try{localStorage.setItem("smd_onboard_done","1")}catch(e){}`);
for (const [x, q, want, re] of Q) {
  await a.call("Page.navigate", { url: "about:blank" }); await sleep(400); await a.call("Page.navigate", { url: `http://localhost:${port}/` });
  for (let i = 0; i < 80; i++) { await sleep(300); if (await a.ev(`return !!(window.SMD_askMaik && window.SMD_EDGE && window.PREP_LOADER && document.readyState==="complete")`) === true) break; }
  await a.ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash","smdFlowCover"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); window.SMD_ACCOUNT=window.SMD_ACCOUNT||{}; SMD_ACCOUNT.profile=function(){return {signedIn:true,name:"T"}}`);
  if (x) { await a.ev(`SMD_openRoute(${JSON.stringify(x)})`); await sleep(4500); }
  await a.ev(`SMD_askMaik("")`); await sleep(1500); await a.ask(q); await sleep(2600);
  const pick = await a.ev(`var b=[].slice.call(document.querySelectorAll("#maikBody .maik-b.ai")).pop();var t=b?[].slice.call(b.querySelectorAll("button")).filter(function(y){return /^(open|start)/i.test(y.innerText.trim())})[0]:null;if(!t)return "";t.click();return t.innerText.trim()`); await sleep(2500);
  let top = ""; for (let i = 0; i < 40 && top !== want; i++) { await sleep(500); top = await a.ev(`return ${TOPR}`); }
  await sleep(2000); top = await a.ev(`return ${TOPR}`);   // still in front once it has settled
  const txt = await a.ev(`var e=document.getElementById(${JSON.stringify(want)});return e?e.innerText.replace(/\\s+/g," ").slice(0,900):""`);
  const good = top === want && (!re || re.test(txt));
  let back = ""; if (x && want !== (await a.ev(`return (window.SMD_FRONT&&SMD_FRONT.ROUTE||{})[${JSON.stringify(x)}]||""`))) { for (let i = 0; i < 6; i++) { const now = await a.ev(`return ${TOPR}`); if (now !== want) break; await a.ev(`SMD_SWIPE_BACK.goBack()`); await sleep(1100); } back = await a.ev(`return ${TOPR}`); }
  if (!good) bad++; console.log(good ? "OK  " : "BAD ", `[${x || "home"}] "${q}" tap:${pick} -> top ${top}${back ? " | after Back: " + back : ""}${good ? "" : " | " + txt.slice(0, 110) + " " + a.logs.filter((l) => /^EXC/.test(l)).slice(-1)}`);
}
a.close(); console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
