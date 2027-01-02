/* MaiK: the Knowledge Base page that asks before MaiK writes, and one figure search per topic
 * (audit sections 7 and 8, 2026-09-25) — real headless browser. SMD_AI's cloud calls are stubbed.
 *
 * An exact Knowledge Base match is the answer, with a "Write answer" button. No model runs until it is
 * tapped; then MaiK's answer is always typed out, even when it arrives in one piece. Flag "0" turns the
 * page off. Figures: a follow-up on the same topic does not search again.
 *
 * USAGE: BASE=http://localhost:8986/ node test/run-maik-kbpreview-ui.mjs [--shot <dir>]
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8986/").replace(/\/?$/, "/");
const PORT = 9396, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/maik-kbpreview-chrome-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOT = (process.argv.includes("--shot") ? process.argv[process.argv.indexOf("--shot") + 1] : "");
if (SHOT) mkdirSync(SHOT, { recursive: true });

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8986"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const shot = async (name) => { if (!SHOT) return; const { result: { data } } = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOT, name + ".png"), Buffer.from(data, "base64")); };
// Held cloud stub: the test streams words (window.__delta) and settles the answer (window.__settle).
const HOLD = `window.__calls = []; window.__settle = null; window.__delta = null;
  var st = function (pkg, opts, onDelta) { window.__calls.push({ q: pkg && pkg.question }); window.__delta = onDelta || null; return new Promise(function (res) { window.__settle = res; }); };
  window.SMD_AI.explainGrounded = function (pkg, opts) { return st(pkg, opts, null); }; window.SMD_AI.explainGroundedStream = st;
  window.__figN = 0; window.SMD_AI.figures = function (q) { window.__figN++; return Promise.resolve({ figures: [] }); }; return 1;`;
const ask = (q) => ev(`var e = document.getElementById("maikQ"); e.value = ${JSON.stringify(q)}; e.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("maikSend").click(); return 1;`);
const waitCalls = async (n) => { for (let i = 0; i < 50; i++) { await sleep(200); if ((await ev(`return (window.__calls || []).length`)) >= n) return true; } return false; };
const lastAI = `var a = document.querySelectorAll("#maikBody .maik-b.ai"), h = a[a.length - 1];`;
const newChat = async () => { await ev(`__MAIK_TEST.clearCache(); var n = document.getElementById("maikNew"); if (n) n.click(); return 1;`); await sleep(500); };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_AI && window.MaiKKB)`) === true) { ready = true; break; } }
  ok(ready, "the app, MaiK and the Knowledge Base load");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); localStorage.setItem("smd_device_id","kbprev"); localStorage.removeItem("smd_maik_kb_preview"); return 1;`);
  await ev(`SMD_askMaik(""); return 1;`); await sleep(1300);

  // Owner 2026-12-22: the card is never shown unasked. First Show card / Write answer, nothing else.
  {
    const OFFER = `${lastAI} var o = h && h.querySelector(".maik-kboffer");`;
    let got = false;
    for (const q of ["diabetic ketoacidosis", "acute pancreatitis", "community acquired pneumonia"]) {
      await newChat(); await ev(HOLD); await ask(q);
      for (let i = 0; i < 40 && !got; i++) { await sleep(150); got = await ev(`${OFFER} return !!o;`) === true; }
      if (got) break;
    }
    ok(got, "an exact match first asks: Show card or Write answer");
    if (got) {
      const o1 = JSON.parse(await ev(`${OFFER} return JSON.stringify({ calls: window.__calls.length, card: /Still want MaiK/.test(h.textContent), show: !!o.querySelector("[data-kb-show]"), write: !!o.querySelector("[data-maik-write]"), box: !!o.querySelector("[data-kb-remember]") });`));
      ok(o1.calls === 0 && !o1.card && o1.show && o1.write && o1.box, `no card and no model before a choice (${JSON.stringify(o1)})`);
      await sleep(1500); await shot("offer");
      await ev(`${OFFER} o.querySelector("[data-kb-remember]").click(); o.querySelector("[data-kb-show]").click(); return 1;`); await sleep(600);
      const o2 = JSON.parse(await ev(`${lastAI} return JSON.stringify({ offer: !!h.querySelector(".maik-kboffer"), still: /Still want MaiK to write an answer\?/.test(h.textContent), len: h.textContent.length, pick: localStorage.getItem("smd_maik_kb_pick"), calls: window.__calls.length });`));
      ok(!o2.offer && o2.still && o2.len > 80 && o2.pick === "card" && o2.calls === 0, `Show card shows it, no model runs, and "Don't ask next time" remembers (${JSON.stringify(o2)})`);
      await shot("card-after-ask");
    }
  }
  // Write answer from the offer runs the model; ticked, it remembers "write" and the next exact match skips the offer.
  {
    const OFFER = `${lastAI} var o = h && h.querySelector(".maik-kboffer");`;
    await ev(`localStorage.removeItem("smd_maik_kb_pick"); return 1;`);
    await newChat(); await ev(HOLD); await ask("acute pancreatitis");
    let got = false; for (let i = 0; i < 40 && !got; i++) { await sleep(150); got = await ev(`${OFFER} return !!o;`) === true; }
    ok(got, "the offer shows again once nothing is remembered");
    if (got) {
      await ev(`${OFFER} o.querySelector("[data-kb-remember]").click(); o.querySelector("[data-maik-write]").click(); return 1;`);
      ok(await waitCalls(1), "Write answer from the offer starts MaiK");
      ok(await ev(`return localStorage.getItem("smd_maik_kb_pick")`) === "write", "ticked Write answer remembers write");
      await ev(`window.__settle({ text: "Answer one.", mode: "grounded" }); return 1;`); await sleep(800);
      await newChat(); await ev(HOLD); await ask("acute pancreatitis");
      ok(await waitCalls(1), "with write remembered, the next exact match goes straight to MaiK");
      ok(await ev(`${OFFER} return !o && !(h && h.querySelector("[data-kb-show]"));`) === true, "and no offer or card is shown first");
      await ev(`window.__settle({ text: "Answer two.", mode: "grounded" }); return 1;`); await sleep(800);
    }
    // Unticked: a choice is not remembered.
    await ev(`localStorage.removeItem("smd_maik_kb_pick"); return 1;`);
    await newChat(); await ev(HOLD); await ask("acute pancreatitis"); await sleep(1500);
    await ev(`${OFFER} if (o) o.querySelector("[data-kb-show]").click(); return 1;`); await sleep(500);
    ok(await ev(`return localStorage.getItem("smd_maik_kb_pick")`) === null, "an unticked choice is not remembered");
  }
  await ev(`localStorage.setItem("smd_maik_kb_pick", "card"); return 1;`);   // the checks below cover the remembered-card flow

  // Find a question the strict gate accepts (exact, unambiguous disease name).
  const CANDIDATES = ["acute pancreatitis", "community acquired pneumonia", "diabetic ketoacidosis", "hypertension", "asthma"];
  let Q = "";
  const ASKBTN = `${lastAI} var w = h && h.querySelector("[data-maik-write]");`;
  const waitAsk = async () => { for (let i = 0; i < 40; i++) { await sleep(150); if (await ev(`${ASKBTN} return !!w;`) === true) return true; } return false; };
  for (const q of CANDIDATES) { await newChat(); await ev(HOLD); await ask(q); if (await waitAsk()) { Q = q; break; } }
  ok(!!Q, `an exact disease question shows the Knowledge Base page with the button ("${Q}")`);

  if (Q) {
    await sleep(1500);
    const pg = JSON.parse(await ev(`${ASKBTN} var r = w.getBoundingClientRect(); return JSON.stringify({ calls: window.__calls.length, len: h.textContent.length, t: w.closest(".maik-ask").textContent, hgt: r.height });`));
    ok(pg.calls === 0 && pg.len > 80 && /Still want MaiK to write an answer\?/.test(pg.t), `no model runs before the tap (${JSON.stringify(pg)})`);
    ok(pg.hgt >= 44, `the button is at least 44 px tall (${pg.hgt})`);
    await ev(`${ASKBTN} w.scrollIntoView({ block: "center" }); return 1;`); await sleep(200); await shot("ask-light");
    await ev(`document.body.classList.add("v3-dark"); return 1;`); await sleep(300); await shot("ask-dark");
    await ev(`document.body.classList.remove("v3-dark"); return 1;`);

    // The same question again shows the saved page, still with the button.
    await ask(Q); await sleep(800);
    ok(await ev(`${ASKBTN} return !!w && window.__calls.length === 0;`) === true, "asking again shows the page with the button, still without a model call");

    // Tap: the model runs once, and an answer that lands in ONE piece is typed out.
    const before = await ev(`return document.querySelectorAll("#maikBody .maik-b.ai").length`);
    await ev(`${ASKBTN} w.click(); return 1;`); ok(await waitCalls(1), "the tap starts MaiK");
    const LONG = Array.from({ length: 60 }, (_, i) => `Sentence ${i + 1} of the written answer.`).join(" ") + " THE END";
    await ev(`window.__lens = []; window.__iv = setInterval(function () { ${lastAI} var s = h.querySelector(".maik-streaming"); if (s) { var n = s.textContent.length; if (window.__lens[window.__lens.length - 1] !== n) window.__lens.push(n); } }, 25); window.__settle({ text: ${JSON.stringify(LONG)}, mode: "grounded" }); return 1;`);
    await sleep(700); await shot("writing");
    await sleep(3800);
    const wr = JSON.parse(await ev(`clearInterval(window.__iv); ${ASKBTN} return JSON.stringify({ lens: window.__lens, end: /THE END/.test(h.textContent), ask: !!w, calls: window.__calls.length, n: document.querySelectorAll("#maikBody .maik-b.ai").length });`));
    ok(wr.lens.length >= 10 && wr.lens[0] < LONG.length / 4 && wr.end, `a whole answer is typed out in ${wr.lens.length} steps, then finished`);
    ok(wr.calls === 1 && !wr.ask && wr.n === before + 1, "one model call, no second Knowledge Base page, one new answer");

    // Stop while it is typing keeps what is on screen.
    await newChat(); await ev(HOLD); await ask(Q); await waitAsk(); await ev(`${ASKBTN} w.click(); return 1;`); await waitCalls(1);
    await ev(`window.__settle({ text: ${JSON.stringify(LONG)}, mode: "grounded" }); return 1;`); await sleep(500);
    await ev(`document.getElementById("maikSend").click(); return 1;`); await sleep(1500);
    const sp = JSON.parse(await ev(`${lastAI} return JSON.stringify({ st: !!h.querySelector(".maik-stopped"), end: /THE END/.test(h.textContent), txt: /Sentence 1 /.test(h.textContent) });`));
    ok(sp.st && !sp.end && sp.txt, `Stop while typing keeps the words so far (${JSON.stringify(sp)})`);

    // A failed answer: Try again goes to MaiK, not back to the page.
    await newChat(); await ev(HOLD); await ask(Q); await waitAsk(); await ev(`${ASKBTN} w.click(); return 1;`); await waitCalls(1);
    await ev(`window.__settle({ error: "server 500" }); return 1;`); await sleep(500);
    await ev(`${lastAI} var b = Array.from(h.querySelectorAll("button")).find(function (x) { return x.textContent === "Try again"; }); b.click(); return 1;`);
    ok(await waitCalls(2), "Try again asks MaiK again");
    await ev(`window.__settle({ text: "Answer.", mode: "grounded" }); return 1;`); await sleep(600);

    // A photo waiting to be sent needs the model: no page, straight to MaiK.
    await newChat(); await ev(HOLD);
    await ev(`window.__cp = window.__cp || window.__MAIK_IMAGES.cloudPending; window.__MAIK_IMAGES.cloudPending = function () { return ["x"]; }; return 1;`);
    await ask(Q); ok(await waitCalls(1), "an attached photo goes straight to MaiK");
    await ev(`window.__settle({ text: "Answer.", mode: "grounded" }); window.__MAIK_IMAGES.cloudPending = window.__cp; return 1;`); await sleep(600);

    // Flag off: no preview.
    await ev(`localStorage.setItem("smd_maik_kb_preview","0"); return 1;`);
    await newChat(); await ev(HOLD); await ask(Q); await waitCalls(1); await sleep(300);
    ok(await ev(`${lastAI} return !h.querySelector("[data-maik-write]");`) === true, "smd_maik_kb_preview = 0 turns the preview off");
    await ev(`window.__settle({ text: "Answer.", mode: "grounded" }); localStorage.removeItem("smd_maik_kb_preview"); return 1;`); await sleep(600);
  }

  // Figures: the same topic twice in a session searches once; a new topic searches again.
  await newChat();
  await ev(HOLD); await ask("treatment of heart failure"); await sleep(1500); await ev(`${lastAI} var w = h.querySelector("[data-maik-write]"); if (w && !window.__calls.length) w.click(); return 1;`); await waitCalls(1); await ev(`window.__settle({ text: "Answer one.", mode: "grounded" }); return 1;`); await sleep(900);
  const f1 = await ev(`return window.__figN`);
  await ev(`var n = window.__figN; ${HOLD.replace("window.__figN = 0;", "")} window.__figN = n; return 1;`);
  await ask("treatment of heart failure"); await sleep(1500); await ev(`${lastAI} var w = h.querySelector("[data-maik-write]"); if (w && !window.__calls.length) w.click(); return 1;`); await waitCalls(1); await ev(`window.__settle({ text: "Answer two.", mode: "grounded" }); return 1;`); await sleep(900);
  const f2 = await ev(`return window.__figN`);
  ok(f1 === 1 && f2 === 1, `a repeated topic does not search for figures again (${f1} then ${f2})`);

  console.log(fails === 0 ? "\nALL GREEN: Knowledge Base preview and figure memo behave in a real browser" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
