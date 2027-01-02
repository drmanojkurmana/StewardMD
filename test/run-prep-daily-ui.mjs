/* The Daily (prep-arena.js + prep.js home card, owner 2026-12-13) in the REAL app (headless Chrome over CDP), against
 * the fixture bank and a mocked /api/prep/arena (all paths). What must hold: a guest sees "Sign in to take tonight's Daily" on
 * home; signed in and NOT in the Arena, the home card says the Daily is open, the lobby opens with no consent sheet and
 * says only the student sees the result, the run submits { ans } once, the result says the percentile comes at 11 pm
 * and offers Share your grid; the card then says Taken; after the close the card offers tonight's result, which shows
 * the 92nd percentile, the taker count and the most-missed question; Share builds squares-only text with no answers;
 * no consent call is ever a POST; no uncaught PrepNucleus error.
 *
 * USAGE: node test/run-prep-daily-ui.mjs   (CHROME=<path>; SHOTS=<dir> saves dark and light screenshots)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-daily-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : (fs.existsSync("/opt/pw-browsers/chromium-1194/chrome-linux/chrome") ? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
const FIX = "/test/fixtures/prep/";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8996"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

/* ---- the mocked Arena server: The Daily (19:00 to 23:00 IST, ids from 20261214) ---- */
const NOW = Date.now();
const S = { joined: false, submitted: 0, calls: [], lastSubmit: null, closed: false };
const KEY = { "dq1": 0, "dq2": 1, "dq3": 2, "dq4": 3, "dq5": 0 };
const ID = "daily-neet-pg-20261220";
// Open now for 3 more hours; after S.closed the same id has closed (the result is out) and tomorrow's is coming.
const events = () => ({ events: S.closed ? [
  { role: "current", id: ID, kind: "daily", exam: "neet-pg", startsAt: NOW - 5 * 3600e3, endsAt: NOW - 60e3, n: 5, secs: 1200, status: "closed", entry: S.submitted ? "submitted" : null },
  { role: "next", id: "daily-neet-pg-20261221", kind: "daily", exam: "neet-pg", startsAt: NOW + 20 * 3600e3, endsAt: NOW + 24 * 3600e3, n: 5, secs: 1200, status: "upcoming", entry: null }]
  : [{ role: "current", id: ID, kind: "daily", exam: "neet-pg", startsAt: NOW - 3600e3, endsAt: NOW + 3 * 3600e3, n: 5, secs: 1200, status: "open", entry: S.submitted ? "submitted" : null },
  { role: "next", id: "daily-neet-pg-20261221", kind: "daily", exam: "neet-pg", startsAt: NOW + 23 * 3600e3, endsAt: NOW + 27 * 3600e3, n: 5, secs: 1200, status: "upcoming", entry: null }] });
function arena(method, path, body) {
  S.calls.push(method + " " + path);
  if (path === "consent" && method === "GET") return [200, { joined: S.joined, name: "" }];
  if (/^events\?exam=/.test(path)) return [200, events()];
  if (path === `events/${ID}/start`) return [200, { id: ID, startedAt: NOW, endsAt: NOW + 1200e3, secs: 1200, items: Object.keys(KEY).map((id, i) => ({ id, q: "Daily question " + (i + 1) + ": which nerve supplies the deltoid muscle?", o: ["Axillary", "Radial", "Ulnar", "Median"] })) }];
  if (path === `events/${ID}/submit`) {
    S.submitted++; S.lastSubmit = body;
    let right = 0, wrong = 0; Object.keys(KEY).forEach((id) => { if (body.ans[id] == null) return; if (body.ans[id] === KEY[id]) right++; else wrong++; });
    return [200, { score: right * 4 - wrong, right, wrong, blank: 5 - right - wrong, ms: 61000, rank: 3, of: 140, key: KEY }];
  }
  if (/^events\/[^/]+\/board/.test(path)) return [200, { rows: [], me: null }];
  if (path === `events/${ID}/result`) {
    if (!S.closed) return [425, { error: "not-closed" }];
    return [200, { id: ID, takers: 412, mean: 6.4, me: { rank: 33, pct: 92, score: 7, right: 2, wrong: 1, blank: 2 },
      missed: [{ id: "dq4", q: "Daily question 4: which nerve supplies the deltoid muscle?", o: ["Axillary", "Radial", "Ulnar", "Median"], a: 3, right: 61, of: 412 }] }];
  }
  return [404, { error: "nope" }];
}

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = []; const reqs = [];
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const evA = async (e) => { const r = await call("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
// Screenshots land on the final frame: after 150 ms (Motion starts its animations on the next frame), finite animations
// (entrances, ring draw) are finished; loops keep running.
const shotCall = async (p) => { await sleep(150); await ev(`document.getAnimations().forEach(function (a) { try { var t = a.effect && a.effect.getTiming(); if (t && t.iterations !== Infinity) a.finish(); } catch (e) {} }); return 1;`); return call("Page.captureScreenshot", p); };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(120); } return false; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
// Dark and light, each at 390x844 and, when the body scrolls, also the whole body ("-full").
// Motion strips (STRIP=<dir>): every running animation is paused and stepped to each time in ms, one frame a step.
const strip = async (name, ts) => {
  if (!process.env.STRIP) return;
  const fsx = await import("node:fs");
  if (process.env.PN_LIGHT) await ev(`document.body.classList.remove("dark"); return 1;`);
  for (const t of ts) {
    await ev(`document.getAnimations().forEach(function (a) { try { a.pause(); a.currentTime = ${t}; } catch (e) {} }); return 1;`);
    const r = await call("Page.captureScreenshot", { format: "png" });
    if (r.result) fsx.writeFileSync(join(process.env.STRIP, name + "-" + (process.env.PN_LIGHT ? "light" : "dark") + "-" + String(t).padStart(4, "0") + ".png"), Buffer.from(r.result.data, "base64"));
  }
  await ev(`document.getAnimations().forEach(function (a) { try { a.play(); } catch (e) {} }); return 1;`);
};
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  for (const mode of ["dark", "light"]) {
    await ev(`document.body.classList.toggle("dark", ${mode === "dark"}); return 1;`); await sleep(120);
    let r = await shotCall({ format: "png" });
    if (r.result) fs.writeFileSync(join(process.env.SHOTS, `daily-${mode}-${name}.png`), Buffer.from(r.result.data, "base64"));
    const h = await ev(`var b=document.querySelector("#smdPrep .pn-body"); return b && b.scrollHeight > b.clientHeight + 4 ? Math.ceil(b.scrollHeight - b.clientHeight + 844) : 0;`);
    if (h) {
      await call("Emulation.setDeviceMetricsOverride", { width: 390, height: Math.min(h, 4000), deviceScaleFactor: 2, mobile: true }); await sleep(200);
      r = await shotCall({ format: "png" });
      if (r.result) fs.writeFileSync(join(process.env.SHOTS, `daily-${mode}-${name}-full.png`), Buffer.from(r.result.data, "base64"));
      await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(120);
    }
  }
  await ev(`document.body.classList.add("dark"); return 1;`);
};

// The WebSocket stub: every socket is kept in window.__ws; the test pushes server messages with __ws[i].emit(obj).
const WS_STUB = `(function(){
  var list = window.__ws = [];
  function FakeWS(url, protocols) { this.url = url; this.protocols = protocols; this.sent = []; this.readyState = 0; var self = this; list.push(this);
    setTimeout(function () { self.readyState = 1; if (self.onopen) self.onopen({}); }, 30); }
  FakeWS.prototype.send = function (d) { this.sent.push(JSON.parse(d)); };
  FakeWS.prototype.close = function () { if (this.readyState === 3) return; this.readyState = 3; var self = this; setTimeout(function () { if (self.onclose) self.onclose({}); }, 0); };
  FakeWS.prototype.emit = function (m) { if (this.onmessage) this.onmessage({ data: JSON.stringify(m) }); };
  FakeWS.prototype.drop = function () { this.readyState = 3; if (this.onclose) this.onclose({ code: 1006 }); };
  window.WebSocket = FakeWS;
})();`;
const SIGN_IN = `window.SMD_AUTH={currentUser:{uid:"u1",displayName:"Asha Rao",email:"asha@example.com",getIdToken:function(){return Promise.resolve("tok-asha");},getIdTokenResult:function(){return Promise.resolve({token:"tok-asha",claims:{}});}}}; return 1;`;

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Fetch.requestPaused") {
      const rq = m.params.request, path = rq.url.split("/api/prep/arena/")[1] || "";
      let body = null; try { body = rq.postData ? JSON.parse(rq.postData) : null; } catch {}
      const auth = (rq.headers && (rq.headers.Authorization || rq.headers.authorization)) || "";
      const [code, json] = auth === "Bearer tok-asha" ? arena(rq.method, path, body) : [401, { error: "auth" }];
      call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: code, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(json)).toString("base64") });
    }
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false; ${WS_STUB}` });
  await call("Fetch.enable", { patterns: [{ urlPattern: "*/api/prep/arena/*" }] });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  const load = async (url) => { reqs.length = 0; await call("Page.navigate", { url }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean); await sleep(300); };
  const openPrep = async () => { await ev(`PREP.close(); PREP.open(); return 1;`); return until(`return !!document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small") && /MCQs/.test(document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small").textContent);`, 20000); };

  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await ev(`try{localStorage.removeItem("smd_prep_arena"); localStorage.removeItem("smd_prep_arena_in"); localStorage.removeItem("smd_prep_daily"); localStorage.removeItem("smd_prep_v1"); localStorage.setItem("smd_prep_shuffle","0");}catch(e){} indexedDB.deleteDatabase("prep-bank"); return 1;`);
  await load(BASE + "?prep=1");
  // guest
  await ev(`Object.defineProperty(window, "SMD_AUTH", { configurable: true, get: function(){ return { currentUser: null }; }, set: function(){} }); return 1;`);
  ok(await openPrep(), "PrepNucleus opens with the fixture bank");
  ok(await until(`var d=document.getElementById("pnDaily"); return !!d && /Sign in to take tonight.s Daily/.test(d.textContent) && /7 to 11 pm/.test(d.textContent);`, 5000), "guest: the home card asks to sign in, names 7 to 11 pm");
  // signed in, not in the Arena
  await ev(`var u={uid:"u1",displayName:"Asha Rao",email:"asha@example.com",getIdToken:function(){return Promise.resolve("tok-asha");},getIdTokenResult:function(){return Promise.resolve({token:"tok-asha",claims:{}});}}; Object.defineProperty(window, "SMD_AUTH", { configurable: true, get: function(){ return { currentUser: u }; }, set: function(){} }); return 1;`);
  await openPrep();
  ok(await until(`var d=document.getElementById("pnDaily"); return !!d && /Open now till 11 pm/.test(d.textContent);`, 8000), "signed in: the card says the Daily is open now till 11 pm");
  ok(await ev(`var d=document.getElementById("pnDaily"), p=document.getElementById("pnPlanTop")||document.getElementById("pnQotd"), pr=Array.from(document.querySelectorAll("#smdPrep .pn-h")).filter(function(h){return /Practise/.test(h.textContent);})[0]; return !!pr && !!(d.compareDocumentPosition(pr) & 4);`) === true, "the card sits above Practise");
  ok(await ev(`var b=document.querySelector("#pnDaily .pn-daily-b").getBoundingClientRect(); return b.height >= 44;`) === true, "the card is a 44px+ tap target");
  await shot("home-open");
  await click("#pnDaily [data-act=a-daily]");
  ok(await until(`return /The Daily/.test((document.querySelector("#smdPrep .pn-t h1")||{}).textContent||"") && !!document.querySelector("#smdPrep [data-act=a-start]:not([disabled])");`, 5000), "the lobby opens without a consent sheet; Start is on");
  ok(await ev(`return !document.getElementById("pnSheet") && /Only you see your result/.test(document.querySelector("#smdPrep .pn-rules").textContent) && /7 to 11 pm/.test(document.querySelector("#smdPrep .pn-rules").textContent);`) === true, "lobby: no sheet; says only you see the result and the 7 to 11 pm window");
  await shot("lobby");
  await click("#smdPrep [data-act=a-start]");
  ok(await until(`return /Daily question 1/.test(document.getElementById("smdPrep").textContent);`, 5000), "the run shows the first question");
  await click('#smdPrep .pn-opt[data-k="0"]');
  await click("#smdPrep [data-act=next]"); await click('#smdPrep .pn-opt[data-k="1"]');
  await click("#smdPrep [data-act=next]"); await click('#smdPrep .pn-opt[data-k="0"]');
  await click("#smdPrep [data-act=qgrid]");
  await click("#smdPrep .pn-qgrid + p + [data-act=submit]");
  ok(await until(`var st=document.querySelector("#smdPrep .dy-stage"); return !!st && /Locked in/.test(st.textContent) && /lands at 11 pm/.test(st.textContent) && /of 5 right/.test(st.getAttribute("aria-label")) && !!document.querySelector("#smdPrep .dy-share[data-act=a-dshare]");`, 8000), "after submit: Locked in stage, percentile at 11 pm, Share your night");
  ok(await ev(`return document.querySelectorAll("#smdPrep .dy-grid i").length===5 && document.querySelectorAll("#smdPrep .dy-grid i.ok").length===2 && document.querySelectorAll("#smdPrep .dy-stat").length===3 && !!document.querySelector("#smdPrep .dy-ring .ar");`) === true, "stage: drawn ring, 3 stat tiles, the 5-square grid with 2 right");
  await sleep(2600);
  ok(await ev(`return document.querySelector("#smdPrep .dy-num").textContent === "2" && getComputedStyle(document.querySelector("#smdPrep .dy-badge")).opacity === "1";`) === true, "the count-up ends on the real number and the badge has popped in");
  ok(S.submitted === 1 && S.lastSubmit && typeof S.lastSubmit.ans === "object", "one submit with { ans }");
  ok(await ev(`var r=JSON.parse(localStorage.getItem("smd_prep_daily")||"{}")["${ID}"]; return !!r && r.n===5 && /^[\u25A0\u25A1\\n]+$/.test(r.g);`) === true, "the grid is kept on this phone, squares only");
  await shot("submitted");
  await ev(`window.__shared=null; navigator.share=function(o){ window.__shared=o.text; return Promise.resolve(); }; return 1;`);
  await click("#smdPrep [data-act=a-dshare]");
  ok(await until(`return typeof window.__shared === "string" && /PrepNucleus Daily/.test(window.__shared) && !/Axillary|Radial|deltoid/.test(window.__shared);`, 3000), "share text has the grid and no question or answer");
  await ev(`PREP.close(); return 1;`);
  await openPrep();
  ok(await until(`var d=document.getElementById("pnDaily"); return !!d && /Taken/.test(d.textContent);`, 8000), "home card: Taken, percentile at 11 pm");
  // the Daily closes
  S.closed = true;
  await ev(`PREP_ARENA._a.events=null; PREP.close(); return 1;`);
  await openPrep();
  ok(await until(`var d=document.getElementById("pnDaily"); return !!d && /result is ready/.test(d.textContent);`, 8000), "after 11 pm the card offers tonight's result");
  await click("#pnDaily [data-act=a-dres]");
  ok(await until(`var st=document.querySelector("#smdPrep .dy-stage"); return !!st && /92nd percentile/.test(st.getAttribute("aria-label")) && /Top 10% tonight/.test(st.textContent) && /beat 378 of 412 students tonight/.test(st.textContent);`, 6000), "result stage: 92nd percentile, Top 10% badge, beat 378 of 412");
  ok(await ev(`var m=document.querySelector("#smdPrep .dy-miss"); return !!m && /Only 15% got this right/.test(m.textContent) && /Median/.test(m.textContent) && !!m.querySelector(".dy-bar i");`) === true, "most missed: answer chip and a bar of who got it right");
  ok(await ev(`return document.querySelectorAll("#smdPrep .dy-spark").length===3;`) === true, "a top-10% night gets the orbiting sparks");
  await sleep(2600);
  ok(await ev(`return document.querySelector("#smdPrep .dy-num").textContent;`) === "92nd", "count-up lands on 92nd");
  ok(await ev(`return !!document.getElementById("smdConfetti") || "hidden:" + document.hidden + " cel:" + typeof window.SMD_CELEBRATE + " on:" + (window.SMD_CELEBRATE && SMD_CELEBRATE.enabled());`) === true, "a top-10% night fires the confetti");
  await shot("result");
  await ev(`window.__shared=null; return 1;`);
  await click("#smdPrep [data-act=a-dshare]");
  ok(await until(`return typeof window.__shared === "string" && /92nd percentile/.test(window.__shared);`, 3000), "share after the close carries the percentile");
  ok(!S.calls.some((c) => c === "POST consent"), "the student never joined the Arena");
  await ev(`PREP.close(); return 1;`);
  ok(!errors.length, "no uncaught PrepNucleus error" + (errors.length ? ": " + errors.join(" | ") : ""));
} catch (e) {
  console.error(e); fails++;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill("SIGKILL"); if (serveProc) serveProc.kill();
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
