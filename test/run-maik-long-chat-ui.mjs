/* Long chats keep their disease (owner 2026-12-17: "its forgetting second one after first question"), in the real app in headless Chrome.
 * USAGE: node test/run-maik-long-chat-ui.mjs   Screenshots: $CLAUDE_JOB_DIR/tmp maik-chat-*.png */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8999/").replace(/\/?$/, "/");
const OUT = (process.env.CLAUDE_JOB_DIR ? process.env.CLAUDE_JOB_DIR + "/tmp" : "/tmp");
const PORT = 9418, userDir = OUT + "/maik-chat-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8999"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu"], { stdio: "ignore", detached: true });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const shot = async (name) => { const r = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/maik-chat-${name}.png`, Buffer.from(r.result.data, "base64")); };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };


try {
  let ver, tries = 0; while (tries++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_AI && window.SMD_MaiK)`) === true) { ready = true; break; } }
  ok(ready, "the app and MaiK load");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); try{localStorage.setItem("smd_druglink_ask","0")}catch(e){} return 1;`);
  await ev(`SMD_askMaik(""); return 1;`); await sleep(1200);
  await ev(`window.__pk=[]; SMD_AI.explainGrounded=function(p){__pk.push(p);return Promise.resolve({text:"Short answer about it.",engine:"cloud"})}; SMD_AI.explainGroundedStream=function(p){return SMD_AI.explainGrounded(p)}; SMD_MAIK_ENGINE.effective=function(){return "local"}; return 1;`);
  // HOW to explain is a follow-up, on MaiK Cloud too: it defined the word "naive" instead (owner transcript 2026-12-17).
  await ev(`window.__eff=SMD_MAIK_ENGINE.effective; SMD_MAIK_ENGINE.effective=function(){return "cloud"}; document.getElementById("maikNew").click(); return 1;`); await sleep(1200);
  for (const [q, first] of [["Alcohol withdrawal explain simply", 1], ["Not very naive in medical terms"], ["I mean explain in medicsl terms the same topic"], ["treatment"]]) {
    await ev(`window.__pk=[];document.getElementById("maikQ").value=${JSON.stringify(q)};document.getElementById("maikSend").click();return 1;`);
    for (let i = 0; i < 80 && !(await ev(`return __pk.length&&!document.querySelector("#maikBody [data-mg]")?1:0;`)); i++) await sleep(250);
    const p = JSON.parse(await ev(`var p=__pk[__pk.length-1]||{};return JSON.stringify({q:p.question||"",nt:!!p.newTopic,h:(p.history||[]).length});`));
    ok(/alcohol withdrawal/i.test(p.q) && (first || (!p.nt && p.h > 0 && !/simply/.test(p.q))), `cloud: "${q}" is asked as: ${p.q} (history ${p.h}, new topic ${p.nt})`);
  }
  await ev(`SMD_MAIK_ENGINE.effective=window.__eff; return 1;`);
  // What the phone does with the package the chat screen builds: which topic it holds, and which card (if any) opens.
  const CHATS = [["Scrub typhus", ["pathogenesis", "etiology", "drug of choice", "duration?", "alternatives", "in pregnancy?", "treatment", "tell me in detail"], "scrub typhus"],
    ["Acute severe asthma in adult", ["dose of magnesium?", "he is not improving", "discharge criteria", "why steroids"], "asthma"],
    ["snake bite", ["how much antivenom", "reaction to it?", "what next", "treatment?"], "snake bite"],
    ["DKA", ["when to start potassium?", "what if K is 3.0", "complications", "monitoring"], "dka"]];
  for (const [first, next, topic] of CHATS) {
    await ev(`document.getElementById("maikNew").click(); return 1;`); await sleep(1200);
    let n = 0;
    for (const q of [first, ...next]) {
      await ev(`window.__pk=[];window.__out=null;document.getElementById("maikQ").value=${JSON.stringify(q)};document.getElementById("maikSend").click();return 1;`);
      for (let i = 0; i < 80 && !(await ev(`return __pk.length&&!document.querySelector("#maikBody [data-mg]")?1:0;`)); i++) await sleep(250);
      await ev(`var p=__pk[__pk.length-1];if(!p){window.__out="NO PACKAGE";return 1}SMD_MAIK_CARDS.answer(p.asked||p.question,p.history,SMD_MAIK_LOCAL.continues).then(function(c){window.__out=JSON.stringify({q:p.question,h:(p.history||[]).length,card:c&&c.id,search:SMD_MAIK_LOCAL.ragQuestion(p)})});return 1;`); await sleep(400);
      const out = await ev(`return window.__out;`), o = /^\{/.test(out) ? JSON.parse(out) : { search: "", q: out };
      const held = o.card ? o.card.toLowerCase().replace(/[-_]/g, " ") : o.search.toLowerCase(), want = { "snake bite": /snake ?bite/, dka: /dka|diabetic ketoacidosis/ }[topic] || new RegExp(topic);
      ok(want.test(held) || (!n && o.q === "NO PACKAGE"), `${first} > ${q}: ${JSON.stringify(o)}`); n++;
    }
  }
  // The list under an answer (owner 2026-12-17): full book names behind a tap, rows in one column, no crossed-out lines.
  await ev(`document.getElementById("maikNew").click(); SMD_AI.explainGrounded=function(p){return SMD_MAIK_CARDS.answer(p.asked||p.question,p.history,SMD_MAIK_LOCAL.continues).then(function(c){return {text:c.text,refs:c.refs,sources:[],engine:"local"}})}; return 1;`); await ev(`document.body.classList.remove("dark");return 1;`); await sleep(1000);
  for (const [q, name] of [["nasopharyngeal carcinoma in detail", "foot-card"], ["DKA", "foot-protocol"]]) {
    await ev(`document.getElementById("maikQ").value=${JSON.stringify(q)};document.getElementById("maikSend").click();return 1;`); await sleep(3500);
    const f = JSON.parse(await ev(`var b=[].slice.call(document.querySelectorAll("#maikBody .maik-b.ai")).pop(),n=b.querySelector(".maik-next"),R=n?[].slice.call(n.children):[];
      var d=n&&n.querySelector("details");if(d){d.open=true;d.scrollIntoView({block:"start"})}
      var lab=R.map(function(e){var x=(e.querySelector("summary")||e),t=x.querySelector("span:not(.maik-rowic)")||x;return Math.round(x.querySelector("svg,.maik-rowic").getBoundingClientRect().left)});
      return JSON.stringify({rows:R.map(function(e){var r=(e.querySelector("summary")||e).getBoundingClientRect();return [Math.round(r.left),Math.round(r.width),Math.round(r.height)]}),icons:lab,refs:d?[].map.call(d.querySelectorAll("li"),function(l){return l.textContent}):[],fs:d?getComputedStyle(d.querySelector("li")).fontSize:"",text:b.innerText,over:document.getElementById("maikBody").scrollWidth-document.getElementById("maikBody").clientWidth});`));
    await sleep(300); await shot(name);
    ok(f.rows.length >= 2 && f.rows.every((x) => x[0] === f.rows[0][0] && x[1] === f.rows[0][1] && x[2] >= 44), q + ": rows share one edge and width: " + JSON.stringify(f.rows));
    ok(new Set(f.icons).size === 1, "icons in one column: " + f.icons);
    ok(f.refs.length >= 3 && (name !== "foot-card" || f.refs.some((x) => /Harrison/.test(x)) && !/Davidson/.test(f.refs.join())) && f.refs.every((x) => x.length > 8), "references: " + f.refs.join(" | "));
    ok(!/by AI|Sources:|Standard textbooks|Different topic|Show less/i.test(f.text) && f.over <= 0, "crossed-out lines are gone, nothing wider than the screen; list text " + f.fs);
    await ev(`document.body.classList.add("dark");return 1;`); await sleep(300); await shot(name + "-dark");
    await ev(`document.body.classList.remove("dark");return 1;`);
  }
  // Every answer is drawn as sheets, the welcome panel leaves, and the word "book" never shows (owner 2026-12-17).
  await ev(`document.getElementById("maikNew").click(); return 1;`); await sleep(1000);
  const PLAIN = "Empiric fluoroquinolones are avoided in India.\\n\\nFrom MaiK's own knowledge (not in the StewardMD Knowledge Base):\\n- CAP is an infection of the lung parenchyma.\\n- The most common pathogen is *Streptococcus pneumoniae*.";
  for (const [q, name, want] of [["Etilogy pathogensis pathophysiology and management of Pneumonia CAP", "sheets-cap", /^Causes\|Outpatient/], ["dengue and malaria together in a farmer", "sheets-model", /^From MaiK's own knowledge$/], ["is it viral or bacterial mostly", "sheets-list", /^Key points$/]]) {
    await ev(`SMD_AI.explainGrounded=function(p){return SMD_MAIK_CARDS.answer(p.asked||p.question,p.history,SMD_MAIK_LOCAL.continues).then(function(c){return c&&${name === "sheets-cap"}?{text:c.text,refs:c.refs,sources:[],engine:"local"}:{text:${name === "sheets-list"}?"Mostly viral in children.\\n\\n- **Viral**: RSV, influenza.\\n- **Bacterial**: pneumococcus.":"${PLAIN}",sources:[],engine:"local"}})}; document.getElementById("maikQ").value=${JSON.stringify(q)};document.getElementById("maikSend").click();return 1;`); await sleep(3500);
    const g = JSON.parse(await ev(`var B=document.getElementById("maikBody"),b=[].slice.call(B.querySelectorAll(".maik-b.ai")).pop(),e=B.querySelector(".maik-empty"),y=B.querySelector(".maik-b.you");
      return JSON.stringify({t:[].map.call(b.querySelectorAll(".maik-sec-title"),function(x){return x.textContent.trim()}).join("|"),empty:e?e.offsetHeight:0,gap:y.offsetTop,text:b.innerText.slice(0,400)})`));
    await shot(name);
    ok(want.test(g.t), name + " is drawn as sheets: " + g.t); ok(!g.empty && g.gap < 60, "no blank area above the first question: " + g.gap + " px");
    if (name === "sheets-model") ok(/Not in the StewardMD Knowledge Base/.test(g.text), "unchecked points say so");
  }
  const bk = JSON.parse(await ev(`var S=document.getElementById("maikSheet").cloneNode(true);[].forEach.call(S.querySelectorAll(".smd-books-keep,script,style"),function(x){x.remove()});var o=[];[].forEach.call(S.querySelectorAll("*"),function(x){["aria-label","title","placeholder"].forEach(function(a){o.push(x.getAttribute(a)||"")})});return JSON.stringify((S.textContent+" | "+o.join(" | ")).match(/.{0,40}\\b(?:text)?books?\\b.{0,40}/gi)||[])`));
  ok(!bk.length, 'the word "book" is nowhere on the screen: ' + JSON.stringify(bk));
} catch (e) { ok(false, "harness: " + (e && e.message)); }
try { process.kill(-chrome.pid); } catch {} if (serveProc) serveProc.kill();
console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit(fails ? 1 : 0);
