/* Points, daily goal and weekly league (prep-goal.js, owner 2026-12-13) in the REAL app (headless Chrome over CDP),
 * against the fixture bank and a mocked /api/prep/league. What must hold: the goal card shows on home with a ring,
 * points to go and Continue; earning points fills the ring, hitting the goal marks it met and celebrates; the goal
 * sheet changes the goal; the league line shows tier and rank; the league screen shows the emblem, 30 rows, the move
 * zones and the student's row; Show my name and Leave call the server; no uncaught PrepNucleus error.
 *
 * USAGE: node test/run-prep-goal-ui.mjs   (CHROME=<path>; SHOTS=<dir> saves dark and light screenshots)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-goal-chrome-" + PORT + "-" + Date.now();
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

/* ---- the mocked league server ---- */
const NOW = Date.now();
const S = { calls: [], shown: false, left: false, pts: 0 };
const NAMES = ["Meera K", "Arjun S", "Kavya R", "Rohan M", null, "Fatima N", "Vikram D", "Neha P", "Ishaan T", "Zoya A"];
function group() {
  const rows = [];
  for (let i = 0; i < 30; i++) rows.push({ name: i === 4 ? (S.shown ? "Asha R" : "Student 7c1e") : (NAMES[i % 10] || "Student " + (1000 + i)), pts: 600 - i * 18, me: i === 4 || undefined });
  rows[4].pts = Math.max(rows[4].pts, S.pts);
  return rows.sort((x, y) => y.pts - x.pts).map((r, i) => ({ rank: i + 1, ...r }));
}
function league(method, path, body) {
  S.calls.push(method + " " + path);
  if (method === "DELETE") { S.left = true; return [200, { left: true }]; }
  if (path === "join") S.left = false;
  if (S.left && method === "GET") return [200, { on: true, left: true }];
  if (path === "pts") { S.pts = Math.max(S.pts, body.pts || 0); const g = group(); return [200, { ok: true, pts: S.pts, rank: g.find((x) => x.me).rank }]; }
  if (path === "show") { S.shown = !!body.shown; return [200, { shown: S.shown }]; }
  const g = group(), me = g.find((x) => x.me);
  return [200, { on: true, left: false, week: "20261214", endsAt: NOW + 3 * 86400e3 + 5 * 3600e3, tier: 2, tierName: "JR2", tiers: [], promote: 7, demote: 5, minForMoves: 10, group: g, me: { rank: me.rank, pts: me.pts }, last: null, shown: S.shown }];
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
    if (r.result) fs.writeFileSync(join(process.env.SHOTS, `goal-${mode}-${name}.png`), Buffer.from(r.result.data, "base64"));
    const h = await ev(`var b=document.querySelector("#smdPrep .pn-body"); return b && b.scrollHeight > b.clientHeight + 4 ? Math.ceil(b.scrollHeight - b.clientHeight + 844) : 0;`);
    if (h) {
      await call("Emulation.setDeviceMetricsOverride", { width: 390, height: Math.min(h, 4000), deviceScaleFactor: 2, mobile: true }); await sleep(200);
      r = await shotCall({ format: "png" });
      if (r.result) fs.writeFileSync(join(process.env.SHOTS, `goal-${mode}-${name}-full.png`), Buffer.from(r.result.data, "base64"));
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
      const rq = m.params.request, path = (rq.url.split("/api/prep/league")[1] || "").replace(/^\//, "");
      let body = null; try { body = rq.postData ? JSON.parse(rq.postData) : null; } catch {}
      const auth = (rq.headers && (rq.headers.Authorization || rq.headers.authorization)) || "";
      const [code, json] = auth === "Bearer tok-asha" ? league(rq.method, path, body) : [401, { error: "auth" }];
      call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: code, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(json)).toString("base64") });
    }
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false; ${WS_STUB}` });
  await call("Fetch.enable", { patterns: [{ urlPattern: "*/api/prep/league*" }] });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  const load = async (url) => { reqs.length = 0; await call("Page.navigate", { url }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean); await sleep(300); };
  const openPrep = async () => { await ev(`PREP.close(); PREP.open(); return 1;`); return until(`return !!document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small") && /MCQs/.test(document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small").textContent);`, 20000); };

  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await ev(`try{localStorage.removeItem("smd_prep_v1"); localStorage.removeItem("smd_prep_goal");}catch(e){} indexedDB.deleteDatabase("prep-bank"); return 1;`);
  await load(BASE + "?prep=1");
  await ev(`var u={uid:"u1",displayName:"Asha Rao",email:"asha@example.com",getIdToken:function(){return Promise.resolve("tok-asha");},getIdTokenResult:function(){return Promise.resolve({token:"tok-asha",claims:{}});}}; Object.defineProperty(window, "SMD_AUTH", { configurable: true, get: function(){ return { currentUser: u }; }, set: function(){} }); return 1;`);
  ok(await openPrep(), "PrepNucleus opens with the fixture bank");
  ok(await until(`var g=document.getElementById("pnGoal"); return !!g && /50 points to go/.test(g.textContent) && !!g.querySelector(".gl-ar") && !!g.querySelector("[data-act=solvenext]");`, 6000), "goal card: ring, 50 points to go (30 min plan default), Continue");
  ok(await until(`var g=document.getElementById("pnGoal"); return /JR2 league/.test(g.textContent) && /5th of 30/.test(g.textContent) && /move-up zone/.test(g.textContent);`, 6000), "league line: JR2, 5th of 30, move-up zone");
  ok(await ev(`var g=document.getElementById("pnGoal"), p=Array.from(document.querySelectorAll("#smdPrep .pn-h")).filter(function(h){return /Practise/.test(h.textContent);})[0]; return !!(g.compareDocumentPosition(p) & 4);`) === true, "the card sits above Practise");
  await sleep(1500); await shot("home");
  for (let i = 0; i < 24; i++) await ev(`PREP_GOAL.add("answer", true); return 1;`);
  ok(await ev(`return PREP_GOAL.today().pts;`) === 48, "24 right answers are 48 points");
  ok(await ev(`return /2 points to go/.test(document.getElementById("pnGoal").textContent);`) === true, "the card repaints as points come in");
  await ev(`PREP_GOAL.add("answer", false); PREP_GOAL.add("answer", true); return 1;`);
  ok(await until(`return !!document.querySelector("#pnGoal .gl-ringb.met") && /Goal hit/.test(document.getElementById("pnGoal").textContent);`, 3000), "the goal is hit at 51: ring marked met");
  ok(await until(`var t=document.querySelector(".sc-t"); return !!t && /Daily goal hit/.test(t.textContent);`, 3000), "hitting the goal celebrates with a card");
  await sleep(2500); await shot("home-met");
  await click("#pnGoal [data-act=gl-goal]");
  ok(await until(`return document.querySelectorAll("#glSheet .gl-opt").length===4 && /Regular/.test(document.querySelector("#glSheet .gl-opt.on").textContent);`, 3000), "goal sheet: four tiers, Regular chosen");
  await shot("sheet");
  await click('#glSheet [data-act=gl-set][data-v="100"]');
  ok(await until(`return !document.getElementById("glSheet") && /49 points to go/.test(document.getElementById("pnGoal").textContent);`, 3000), "Serious (100): 49 points to go");
  await click("#pnGoal [data-act=gl-league]");
  ok(await until(`return document.querySelectorAll("#smdPrep .gl-row").length===30 && !!document.querySelector("#smdPrep .gl-emblem") && !!document.querySelector("#smdPrep .gl-row.me");`, 6000), "league screen: emblem, 30 rows, my row");
  ok(await ev(`return !!document.querySelector("#smdPrep .gl-sep.up") && !!document.querySelector("#smdPrep .gl-sep.down") && document.querySelectorAll("#smdPrep .gl-row.z-up").length===7 && document.querySelectorAll("#smdPrep .gl-row.z-down").length===5;`) === true, "move-up (7) and move-down (5) zones are marked");
  ok(S.calls.some((c) => c === "POST pts"), "this week's points are sent");
  await sleep(1500); await shot("league");
  await click("#smdPrep [data-act=gl-show]");
  ok(await until(`return /Asha R/.test(document.querySelector("#smdPrep .gl-row.me").textContent);`, 4000) && S.shown, "Show my name: the server is told and the row shows Asha R");
  await click("#smdPrep [data-act=gl-leave]");
  ok(await until(`return !!document.querySelector("#smdPrep [data-act=gl-join]");`, 4000) && S.left, "Leave: DELETE sent, the join screen shows");
  await click("#smdPrep [data-act=gl-join]");
  ok(await until(`return document.querySelectorAll("#smdPrep .gl-row").length===30;`, 4000), "Join brings the group back");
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
