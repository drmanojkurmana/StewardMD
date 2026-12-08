/* PrepNucleus Play, squads and revenge in the REAL app (headless Chromium over raw CDP), owner 2026-10-30.
 * Every /api/prep/play, /api/prep/social and /api/prep/arena call is MOCKED here; the bank is the fixture bank with a
 * richer anatomy module. What must hold:
 *  - home has a Play section (feed, spot, boss, quick fire, voice, focus, Wrapped, season, freezes);
 *  - feed: snapped cards, an answer marks right and wrong in place and is recorded (study hour, month counts);
 *  - spot: intro, one image, four options, the answer is stored for the day and POSTed, the board shows;
 *  - boss: 3 wrong ends the fight ("The boss won"); all right beats it and stores the win;
 *  - quick fire starts a one-question set; voice mode reads, hears "B" (stubbed recognizer) and answers B by itself;
 *  - focus: the live count is the server's, start posts a heartbeat, end posts on:false and logs the minutes;
 *  - mnemonics show under an explained question, Helpful posts a vote, Post sends the text;
 *  - Wrapped: story cards to a share card; season shows the tier from the server;
 *  - a freeze covers yesterday's gap on the next home paint; squads show the streak and the squad board; revenge
 *    replays a battle's missed rounds without recording them;
 *  - ?play=0 removes Play; no em or en dash on screen; new screens' buttons at least 44 px; no uncaught error.
 * SHOTS=<dir>: phone 390 x 844, light and dark.
 * USAGE: node test/run-prep-play-ui.mjs   (CHROME, CHROME_PORT, BASE, SHOTS)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || tmpdir()) + "/prep-play-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium";
const FIX = "/test/fixtures/prep/";
const DASH = new RegExp("[" + String.fromCharCode(8211, 8212) + "]");
const SHOTS = process.env.SHOTS || "";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8998"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
function moduleFile() {
  const items = [];
  for (let i = 0; i < 30; i++) items.push({ id: "bp-" + i, q: "Which root forms nerve " + i + "?", o: ["C5", "C6", "C7", "C8"], a: i % 4, exp: "Fixture explanation " + i + ". More text.", kp: i % 3 === 1 ? "Pearl number " + i : undefined, t: "ana-brachial-plexus", d: i < 24 ? 3 : 2, prov: "LIC" });
  return { topic: "ana-brachial-plexus", items };
}
const IMG = { v: 1, set: "eyetest", items: [0, 1, 2, 3, 4, 5].map((i) => ({ img: "i-" + i + ".webp", deck: "OCT", modality: "OCT", dx: "Diagnosis " + i, finding: "Finding " + i, reason: "Reason " + i, credit: "Test", licence: "CC BY 4.0" })) };
const api = { calls: [], posts: [] };
function playReply(method, path, body) {
  api.calls.push(method + " " + path);
  if (path === "focus") return [200, { now: body && body.on === false ? 11 : 12 }];
  if (path === "spot") return [200, { day: body ? body.day : "x", n: 3, rows: [{ rank: 1, name: "Bilal K", ms: 2100 }, { rank: 2, name: "Asha Rao", ms: 4000, me: true }], me: { rank: 2, ok: true, ms: 4000 } }];
  if (/^mn\?/.test(path)) return [200, { items: [{ id: "mn0000000000000001", text: "ARMS: axillary, radial, musculocutaneous", up: 4, mine: false, voted: false }, { id: "mn0000000000000002", text: "Mine: C5 C6 deltoid", up: 1, mine: true, voted: false }] }];
  if (path === "mn") return [200, { id: "mn0000000000000003" }];
  if (path === "mn/vote") return [200, { up: 5 }];
  if (/^season/.test(path)) return [200, { season: { n: 6, start: Date.now() - 10 * 864e5, end: Date.now() + 46 * 864e5 }, me: { points: 22, rank: 7, tier: "Silver", at: 15, next: { tier: "Gold", at: 40 } }, rows: [{ rank: 1, name: "Bilal K", points: 90, tier: "Platinum" }, { rank: 7, name: "Asha Rao", points: 22, tier: "Silver", me: true }], last: { n: 5, points: 44, tier: "Gold" } }];
  return [404, { error: "not-found" }];
}
function socialReply(method, path) {
  api.calls.push("social " + method + " " + path);
  if (path === "groups") return [200, { groups: [{ code: "ABC234", name: "Ward 5", dailyTarget: 20, owner: "Asha Rao", mine: true, squad: true, streak: 4, todayAll: false, members: [{ name: "Asha Rao", todayDone: 25 }, { name: "Bilal K", todayDone: 10 }, { name: "Chitra M", todayDone: 21 }] }] }];
  if (path === "squads/board") return [200, { week: "2026-10-26", rows: [{ rank: 1, name: "Night shift", size: 5, score: 900 }, { rank: 2, name: "Ward 5", size: 3, score: 610, mine: true }], me: [{ name: "Ward 5", rank: 2, score: 610 }] }];
  if (/^groups\/board/.test(path)) return [200, { week: "2026-10-26", rows: [] }];
  if (path === "progress") return [200, { ok: true }];
  return [200, {}];
}

await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });
let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [];
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(150); } return false; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const text = (sel) => ev(`var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g," ").trim() : "";`);
const screenText = () => ev(`var r=document.getElementById("smdPrep"); return r ? r.innerText : "";`);
const small = (scope) => ev(`var r=document.querySelector(${JSON.stringify(scope)}); if(!r) return "none"; return [].filter.call(r.querySelectorAll("button"), function(b){ return b.offsetParent && !b.closest(".pn-bar") && b.getBoundingClientRect().height < 44 * 0.95 - 0.5; }).map(function(b){ return (b.getAttribute("data-act")||"") + ":" + Math.round(b.getBoundingClientRect().height); }).join(",");`);
const act = (a, v) => ev(`var r=document.getElementById("smdPrep"), b=document.createElement("button"); b.type="button"; b.setAttribute("data-act", ${JSON.stringify(a)}); ${v != null ? `b.setAttribute("data-v", ${JSON.stringify(String(v))});` : ""} b.hidden=true; r.appendChild(b); b.click(); if (b.parentNode) b.parentNode.removeChild(b); return 1;`);
const home = () => ev(`while (PREP._host.stack().length > 1) PREP._host.stack().pop(); PREP._st.run = null; PREP._host.rerender(); return 1;`);
const store = (expr) => ev(`var s=PREP._host.store(); return ${expr};`);
async function shot(name) {
  if (!SHOTS) return;
  for (const dark of [false, true]) {
    await ev(`document.body.classList.toggle("dark", ${dark}); document.getAnimations().forEach(function (a) { try { var t = a.effect && a.effect.getTiming(); if (t && t.iterations !== Infinity) a.finish(); } catch (e) {} }); return 1;`);
    await sleep(200);
    const r = await call("Page.captureScreenshot", { format: "png" });
    if (r.result) writeFileSync(join(SHOTS, name + (dark ? "-dark" : "-light") + ".png"), Buffer.from(r.result.data, "base64"));
  }
  await ev(`document.body.classList.remove("dark"); return 1;`);
}
// The app's own auth bootstrap may assign window.SMD_AUTH after boot; pin the signed-in stub for the whole run.
const SIGN_IN = `(function(){var A={currentUser:{uid:"u1",displayName:"Asha Rao",getIdToken:function(){return Promise.resolve("tok-asha");}}}; try{Object.defineProperty(window,"SMD_AUTH",{configurable:true,get:function(){return A;},set:function(){}});}catch(e){window.SMD_AUTH=A;}})(); try{localStorage.setItem("smd_prep_arena_in","1");}catch(e){}`;
// Speech stubs: speaking ends at once; the recognizer hears "B" the first time and nothing after.
const SPEECH = `window.SMD_PREP_VOICE=false; window.SpeechSynthesisUtterance=function(t){this.text=t;}; window.__said=[]; Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{speak:function(u){window.__said.push(u.text); setTimeout(function(){u.onend&&u.onend();},20);},cancel:function(){}}});
window.SpeechRecognition=window.webkitSpeechRecognition=function(){var self=this; this.start=function(){window.__heard=(window.__heard||0)+1; setTimeout(function(){ if (!window.__heardB) { window.__heardB = 1; self.onresult&&self.onresult({results:[[{transcript:"B"}]]}); } self.onend&&self.onend();},30);}; this.stop=function(){};};`;

try {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start: " + chromeErr.slice(-600));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
    if (m.method === "Fetch.requestPaused") {
      const p = m.params, url = p.request.url, method = p.request.method;
      let post = p.request.postData;
      if (!post && p.request.hasPostData) { const r = await call("Fetch.getRequestPostData", { requestId: p.requestId }); post = r.result && r.result.postData; }
      const body = post ? JSON.parse(post) : null;
      let status = 404, out = { error: "not-found" };
      const pm = url.match(/\/api\/prep\/play\/(.*)$/), sm = url.match(/\/api\/prep\/social\/(.*)$/), am = url.match(/\/api\/prep\/arena\/(.*)$/);
      if (pm) { if (method === "POST") api.posts.push([pm[1], body]); [status, out] = playReply(method, pm[1], body); }
      else if (sm) [status, out] = socialReply(method, sm[1]);
      else if (am) { status = 200; out = am[1] === "consent" ? { joined: true, name: "Asha Rao" } : { events: [] }; }
      else if (/imglearn\/eye\.json/.test(url)) { status = 200; out = IMG; }
      else if (/imglearn\/psm\.json/.test(url)) { status = 200; out = { v: 1, set: "psm", items: [] }; }
      else if (/ana-brachial-plexus\.json/.test(url)) { status = 200; out = moduleFile(); }
      call("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: status, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(out)).toString("base64") });
    }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {}); await call("DOM.enable", {});
  await call("Fetch.enable", { patterns: ["*/api/prep/play/*", "*/api/prep/social/*", "*/api/prep/arena/*", "*imglearn/*", "*ana-brachial-plexus.json*"].map((u) => ({ urlPattern: u, requestStage: "Request" })) });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.SMD_PREP_SETUP=false; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false; try{localStorage.setItem("smd_prep","1");}catch(e){} ${SPEECH}` });
  // PrepReels off here: Swipe feed is PrepReels when it is on (owner 2026-11-17), so the old feed below is its fallback.
  await call("Page.navigate", { url: BASE + "?medigram=0" });
  ok(await until(`return !!(window.PREP && window.SMD_showHome);`, 30000), "app boots");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); try{localStorage.removeItem("smd_prep_v1"); localStorage.removeItem("smd_prep_focus");}catch(e){} indexedDB.deleteDatabase("prep-bank"); ${SIGN_IN} return 1;`);
  await ev(`PREP.open(); return 1;`);
  ok(await until(`return !!window.PREP_PLAY && !!document.querySelector("#smdPrep [data-act=v-feed]");`, 20000), "Play loads and home shows its section");
  ok(await ev(`return ["v-feed","v-spot","v-boss","v-quick","v-voice","v-focus","v-wrap","v-season","v-freeze"].every(function(a){ return !!document.querySelector("#smdPrep [data-act="+a+"]"); }) && PREP_LOADER.V === "prep199";`) === true, "all nine Play rows; loader prep199");
  // Header: Close and Search at the same gutter (owner screenshot 2026-10-30: Search sat one slot in from the edge).
  const gut = await ev(`var c=document.querySelector("#smdPrep .pn-bar-brand [data-act=close]"), f=document.querySelector("#smdPrep .pn-bar-brand [data-act=find]"), m=document.querySelector("#smdPrep .pn-bar-brand [data-act=menu]"); var a=c.getBoundingClientRect(), b=f.getBoundingClientRect(); return JSON.stringify({ l: Math.round(a.left), r: Math.round(innerWidth - b.right), nav: document.getElementById("smdPrep").classList.contains("pn-navon"), menu: m ? getComputedStyle(m).display : "none" });`);
  const g = JSON.parse(gut);
  ok(!g.nav || (Math.abs(g.l - g.r) <= 2 && g.menu === "none"), "header: Search flush right, same gutter as Close " + gut);
  await shot("play-home");

  // ---- feed
  await click("#smdPrep [data-act=v-feed]");
  ok(await until(`return document.querySelectorAll("#pvFeed .vf-q").length > 3;`, 15000), "feed: question cards");
  ok(await ev(`var f=document.getElementById("pvFeed"), cs=getComputedStyle(f); return cs.scrollSnapType.indexOf("y") === 0 && cs.overflowY === "auto" && getComputedStyle(f.querySelector(".vf-c")).scrollSnapAlign.indexOf("start") >= 0;`) === true, "feed: a vertical snap scroller");
  ok(await ev(`return !!document.querySelector("#pvFeed .vf-pearl") && !!document.querySelector("#pvFeed .vf-img img");`) === true, "feed: pearl and image cards between questions");
  await shot("play-feed");
  const fid = await ev(`return PREP_PLAY._p.feed.cards[0].it.id;`);
  const fa = await ev(`return PREP_PLAY._p.feed.cards[0].it.a;`);
  await click(`#pvFeed .vf-c[data-i="0"] .pn-opt[data-k="${(fa + 1) % 4}"]`);
  ok(await ev(`var c=document.querySelector('#pvFeed .vf-c[data-i="0"]'); return !!c.querySelector(".pn-opt.wrong") && !!c.querySelector('.pn-opt.right[data-k="${fa}"]') && !c.querySelector(".vf-why").hidden && /answer is/.test(c.querySelector(".vf-why").textContent);`) === true, "feed: wrong marked, right shown, the why line");
  ok(await store(`!!s.mt["${fid}"] && (s.hr||[]).reduce(function(a,b){return a+(b||0);},0) === 1 && !!s.wm`) === true, "feed: the answer is recorded (mistakes, study hour, month counts)");
  ok(/0 of 1 right/.test(await text("#smdPrep .pn-bar .pn-t p")), "feed: the bar counts right answers");

  // ---- spot
  await home(); await click("#smdPrep [data-act=v-spot]");
  ok(await until(`return !!document.querySelector("#smdPrep [data-act=v-spotgo]");`, 8000), "spot: intro with Start");
  await click("#smdPrep [data-act=v-spotgo]");
  ok(await until(`return !!document.querySelector("#smdPrep .pv-spot-fig img") && document.querySelectorAll("#smdPrep [data-act=v-spota]").length === 4 && !!document.querySelector("#smdPrep .pv-tbar i");`, 5000), "spot: the image, 4 options and the 10 s bar");
  await shot("play-spot");
  const sa = await ev(`return PREP_PLAY._p.spot.pick.a;`);
  await click(`#smdPrep [data-act=v-spota][data-k="${sa}"]`);
  ok(await until(`return /Right/.test(document.querySelector("#smdPrep .pn-verdict").textContent);`, 3000), "spot: right");
  ok(await store(`!!s.spot && s.spot.ok === true && s.spot.ms >= 0 && s.spot.ms <= 10000`) === true, "spot: stored for the day");
  ok(await until(`return document.querySelectorAll("#smdPrep .pv-board li").length === 2;`, 5000) && api.posts.some((x) => x[0] === "spot" && x[1].ok === true), "spot: result POSTed, the board shows");
  await shot("play-spot-done");

  // ---- boss: lose
  await home(); await click("#smdPrep [data-act=v-boss]");
  ok(await until(`return !!document.querySelector('#smdPrep [data-act=v-bossgo][data-v=anatomy]');`, 5000), "boss: subjects listed");
  ok(await small("#smdPrep .pv-boss") === "", "boss list buttons at least 44 px " + await small("#smdPrep .pv-boss"));
  await shot("play-boss-list");
  await click('#smdPrep [data-act=v-bossgo][data-v=anatomy]');
  ok(await until(`var r=PREP._st.run; return !!r && r.items.length === 20 && /3 lives/.test(r.title);`, 15000), "boss: 20 questions, 3 lives");
  await shot("play-boss-question");
  ok(await ev(`return PREP._st.run.items.every(function(x){ return x.d >= 2; }) && PREP._st.run.items.slice(0,20).filter(function(x){return x.d===3;}).length === 20;`) === true, "boss: the hard questions");
  for (let i = 0; i < 3; i++) {
    await ev(`var r=PREP._st.run, it=r.items[r.i]; document.querySelector('#smdPrep .pn-opt[data-k="'+((it.a+1)%4)+'"]').click(); return 1;`);
    if (i < 2) { await until(`return !!document.querySelector("#smdPrep [data-act=next]");`, 3000); ok(await ev(`return /${2 - i} li/.test(PREP._st.run.title);`) === true, "boss: " + (2 - i) + " left after " + (i + 1) + " wrong"); await click("#smdPrep [data-act=next]"); }
  }
  ok(await until(`return /The boss won/.test(document.querySelector("#smdPrep .pv-boss-end").textContent);`, 5000), "boss: three wrong ends it");
  ok(await store(`s.boss.anatomy.tries === 1 && !s.boss.anatomy.won`) === true, "boss: the try is stored");
  await shot("play-boss-lost");
  // win
  await click('#smdPrep [data-act=v-bossgo][data-v=anatomy]');
  await until(`var r=PREP._st.run; return !!r && !r.done && r.items.length === 20;`, 10000);
  // Owner 2026-11-11: right answers in a row burst confetti (3, 5, 10, every 10); a boss win is a full celebration.
  await ev(`window.__cf = []; window.__cs = []; var C = window.SMD_CELEBRATE; var cf = C.confetti, sh = C.show;
    C.confetti = function (o) { window.__cf.push(PREP._st.run ? PREP._st.run.i + 1 : -1); return cf.apply(this, arguments); };
    C.show = function (o) { window.__cs.push(o.title + "|" + (o.big ? "big" : "")); return sh.apply(this, arguments); };
    var B = window.SMD_BOSS_CELE; if (B) { var bp = B.play; B.play = function (o) { window.__cs.push("clip:" + o.eyebrow + "|" + o.title); return bp.apply(this, arguments); }; } return 1;`);
  for (let i = 0; i < 20; i++) {
    await ev(`var r=PREP._st.run, it=r.items[r.i]; document.querySelector('#smdPrep .pn-opt[data-k="'+it.a+'"]').click(); return 1;`);
    await until(`return !!document.querySelector("#smdPrep [data-act=next]");`, 3000);
    if (i === 2) { ok(await ev(`return window.__cf.join();`) === "3", "streak: confetti at 3 right in a row " + await ev(`return window.__cf.join();`)); await sleep(350); await shot("play-boss-3-in-a-row"); }
    await click("#smdPrep [data-act=next]");
  }
  ok(await ev(`return window.__cf.slice(0, 4).join();`) === "3,5,10,20", "streak: bursts at 3, 5, 10, 20 " + await ev(`return window.__cf.join();`));
  ok(await until(`return /Boss beaten/.test(document.querySelector("#smdPrep .pv-boss-end").textContent);`, 5000), "boss: all right beats it");
  ok(await store(`!!s.boss.anatomy.won && s.boss.anatomy.best === 20 && s.boss.anatomy.tries === 2`) === true, "boss: the win is stored");
  ok(await ev(`return window.__cs.some(function (t) { return /^clip:Anatomy boss beaten\|You are the boss$/.test(t); });`) === true, "boss win: the You are the boss clip " + await ev(`return window.__cs.join(";");`));
  ok(await until(`return !!document.getElementById("smdBoss") || window.__cs.some(function (t) { return /boss beaten\|big$/.test(t); });`, 3000), "boss win: clip on screen (or the card if the video cannot play)");
  await sleep(1200); await shot("play-boss-won-clip");
  await ev(`var b = document.querySelector("#smdBoss .bc-skip, #smdBoss .bc-go"); if (b) b.click(); return 1;`); await sleep(400);
  await sleep(450); await shot("play-boss-won");

  // ---- quick fire
  await home(); await click("#smdPrep [data-act=v-quick]");
  ok(await until(`var r=PREP._st.run; return !!r && r.items.length === 1 && r.title === "Quick fire";`, 10000), "quick fire: one question");

  // ---- mnemonics (under the explanation of the quick fire question)
  await ev(`var r=PREP._st.run, it=r.items[0]; document.querySelector('#smdPrep .pn-opt[data-k="'+it.a+'"]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll("#smdPrep .pv-mnl li").length === 2;`, 5000), "mnemonics: two under the explanation");
  ok(/not checked by StewardMD/.test(await text("#smdPrep .pv-mn")), "mnemonics: labelled as students' and unchecked");
  await click('#smdPrep [data-act=v-mnup][data-v="mn0000000000000001"]');
  ok(await until(`var b=document.querySelector('#smdPrep [data-act=v-mnup]'); return !!b && b.getAttribute("aria-pressed")==="true" && /5/.test(b.textContent);`, 3000) && api.posts.some((x) => x[0] === "mn/vote" && x[1].up === true), "mnemonics: Helpful posts a vote");
  await click("#smdPrep [data-act=v-mnadd]");
  ok(await until(`return !!document.querySelector("#pvSheet #pvMnIn");`, 3000), "mnemonics: the add sheet");
  await ev(`document.getElementById("pvMnIn").value = "Deltoid = Axillary, C5 C6"; return 1;`);
  await click("#pvSheet [data-act=v-mnsave]");
  ok(await until(`return !document.getElementById("pvSheet");`, 3000) && api.posts.some((x) => x[0] === "mn" && x[1].text === "Deltoid = Axillary, C5 C6"), "mnemonics: Post sends the text");
  await shot("play-mnemonics");

  // ---- voice mode (stubbed speech and recognizer that hears "B")
  await home(); await click("#smdPrep [data-act=v-voice]");
  ok(await until(`var r=PREP._st.run; return !!r && r.title === "Voice mode" && !!document.getElementById("pvVoice");`, 10000), "voice: a set with the voice bar");
  ok(await ev(`var b=[].slice.call(document.querySelectorAll("#pvVoice .pv-vbtns button")); return b.length===3 && b.every(function(x){ return x.getBoundingClientRect().height>=43; }) && b[0].offsetTop===b[1].offsetTop && b[1].offsetTop===b[2].offsetTop;`) === true, "voice bar: speed, Repeat and Stop voice on one row, each 44 px");
  await until(`var d=document.getElementById("pvVoice"), b=document.getElementById("pnBuddy"); return !b || (d && b.getBoundingClientRect().bottom <= d.getBoundingClientRect().top);`, 3000);   // he slides up in 0.22 s
  const dock = JSON.parse(await ev(`var d=document.getElementById("pvVoice").getBoundingClientRect(), b=document.getElementById("pnBuddy"), bb=b&&b.getBoundingClientRect(), l=document.querySelector("#smdPrep .pn-opt .pn-l"); return JSON.stringify({ bottom: Math.round(innerHeight - d.bottom), dots: (function(){ var c=document.querySelector("#pvVoice .pv-vwave"); if(!c||!c.width) return 0; var px=c.getContext("2d").getImageData(0,0,c.width,c.height).data, n=0; for(var i=3;i<px.length;i+=4000) if(px[i]>0) n++; return n; })(), buddyOver: bb ? Math.round(bb.bottom - d.top) : -99, num: getComputedStyle(l, "::after").content });`));
  ok(dock.bottom <= 2 && dock.dots > 20 && dock.buddyOver <= 0 && dock.num === '"1"', "voice: dock with its sea waves drawn at the foot, MaiK buddy above it, choices numbered " + JSON.stringify(dock));
  ok(await until(`var r=PREP._st.run; return r && r.ans[0] === 1;`, 8000), "voice: heard B and answered B");
  ok(await until(`return PREP._st.run.i >= 1;`, 8000), "voice: told the verdict and moved on by itself");
  ok(await ev(`return window.__said.length >= 2 && /Option A\\./.test(window.__said.join(" "));`) === true, "voice: read the question and the options aloud");
  await shot("play-voice");
  // The stub hears "B" once only, so question 2 hears nothing: two tries, then "Tap your answer" (no endless loop).
  await until(`return /Tap your answer/.test((document.getElementById("pvVoiceT")||{}).textContent || "");`, 8000);
  const sorry = await ev(`return window.__said.filter(function(t){ return /^Sorry/.test(t); }).length;`);
  await sleep(1500);
  ok(sorry === 1 && await ev(`return window.__said.filter(function(t){ return /^Sorry/.test(t); }).length;`) === 1, "voice: hears nothing twice, then waits for a tap (" + sorry + " sorry)");
  ok(/say option A to D/.test(await ev(`return window.__said.filter(function(t){ return /^Sorry/.test(t); }).join(" ");`)), "voice: the spoken miss prompt steers to option A to D");
  // Repeat after "Tap your answer": re-reads the question (more speech) and listens again.
  const saidBeforeRepeat = await ev(`return window.__said.length;`);
  await click("#smdPrep [data-act=v-voicerepeat]");
  ok(await until(`return window.__said.length > ${saidBeforeRepeat};`, 6000), "voice: Repeat re-reads after Tap your answer");
  await until(`return /Tap your answer/.test((document.getElementById("pvVoiceT")||{}).textContent || "");`, 10000);
  // Stop voice: the bar stays as Voice off with Start voice (no Repeat), across re-renders and answer taps.
  const runIds = await ev(`var r=PREP._st.run; return r.items.map(function(x){return x.id;}).join(",");`);
  await click("#smdPrep [data-act=v-voicestop]");
  ok(await until(`return !!document.getElementById("pvVoice") && /Voice off/.test(document.getElementById("pvVoice").textContent) && !!document.querySelector("#pvVoice [data-act=v-voicestart]") && !document.querySelector("#pvVoice [data-act=v-voicerepeat]") && !PREP_PLAY._p.voice;`, 3000), "voice: Stop voice leaves Voice off with Start voice");
  await ev(`PREP._host.rerender(); return 1;`);
  ok(await ev(`return /Voice off/.test(document.getElementById("pvVoice").textContent);`) === true, "voice: Voice off survives a re-render");
  // Speed in the off state saves the lessons' shared rate and survives a re-render.
  await click("#smdPrep [data-act=v-voicespeed]");
  ok(await store(`s.lsp && s.lsp.r === 1.25`) === true && /1\.25x/.test(await text("#pvVoice [data-act=v-voicespeed]")), "voice: speed button saves the shared rate (1.25x)");
  await ev(`PREP._host.rerender(); return 1;`);
  ok(/1\.25x/.test(await text("#pvVoice [data-act=v-voicespeed]")), "voice: speed label persists across a re-render");
  const ansBeforeStart = await ev(`var r=PREP._st.run; return r.ans.join(",");`);
  await ev(`var r=PREP._st.run, it=r.items[r.i]; document.querySelector('#smdPrep .pn-opt[data-k="'+it.a+'"]').click(); return 1;`);
  ok(await ev(`return /Voice off/.test(document.getElementById("pvVoice").textContent);`) === true, "voice: Voice off survives an answer tap");
  // Start voice resumes the same run and questions, answers kept, and carries on with feedback.
  const saidBeforeStart = await ev(`return window.__said.length;`);
  await click("#smdPrep [data-act=v-voicestart]");
  ok(await ev(`return !!PREP_PLAY._p.voice && !!document.querySelector("#pvVoice [data-act=v-voicerepeat]") && !!document.querySelector("#pvVoice [data-act=v-voicestop]");`) === true, "voice: Start voice resumes with Repeat and Stop voice");
  const runIdsAfter = await ev(`var r=PREP._st.run; return r.items.map(function(x){return x.id;}).join(",");`);
  ok(runIdsAfter === runIds, "voice: the same questions after restart");
  ok(await ev(`var r=PREP._st.run; return r.ans.join(",").indexOf(${JSON.stringify(ansBeforeStart.split(",")[0])}) === 0 && r.ans[0] === 1;`) === true, "voice: earlier answers kept after restart");
  ok(await until(`return window.__said.length > ${saidBeforeStart} || PREP._st.run.i >= 2;`, 8000), "voice: restart continues with feedback on the answered question");
  await click("#smdPrep [data-act=v-voicestop]");
  ok(await until(`return /Voice off/.test(document.getElementById("pvVoice").textContent);`, 3000), "voice: Stop voice again leaves Voice off");

  // ---- live voice on Whisper tiny (iOS store build: continuous capture). The stub mic hears the reader's own words while
  // it reads (echo, never an answer), then "Thank you." (Whisper on silence, ignored), then "Option C.", then "Skip.".
  await home();
  await ev(`window.__capWas = window.Capacitor; window.__wh = []; window.__liveQ = ["Thank you.", "Yes.", "Option A.", "Thank you.", "Often sea.", "Next.", "Repeat.", "Thank you.", "Often sea."];
    window.__setupSeen = {}; window.__setupSampler = setInterval(function () { var T = document.getElementById("pvVoiceT"); if (T) window.__setupSeen[T.textContent] = 1; if (document.querySelector("#pvVoice [data-act=v-vsetskip]")) window.__setupSeen.skipBtn = 1; }, 50);
    window.Capacitor = { getPlatform: function () { return "ios"; }, Plugins: { Whisper: {} } };
    window.__natWas = window.SMD_NATIVE; var N = window.SMD_NATIVE = Object.create(window.SMD_NATIVE || {});
    N.whisperCanFlush = function () { return true; };
    N.whisperModelInstalled = function (m) { window.__wh.push("check:" + m); return Promise.resolve({ installed: true }); };
    N.downloadWhisperModel = function () { return Promise.reject(new Error("no")); };
    N.cancelWhisper = function () { window.__wh.push("cancel"); window.__tok = (window.__tok || 0) + 1; };
    window.__micWhileSpeaking = 0; window.__spkSampler = setInterval(function () { var V = PREP_PLAY._p.voice; if (!window.__noSample && V && V.speaking && V.lv) window.__micWhileSpeaking++; }, 15);
    // One turn per session, ended by the plugin's end-of-speech detector: the phrase arrives as onFinal ~0.9 s later.
    function fin(o, tk, t) { if (window.__tok === tk && window.__lo === o) { window.__lo = null; o.onFinal(t); } }
    N.stopWhisper = function () { var o = window.__lo, tk = window.__tok; if (o) setTimeout(function () { fin(o, tk, ""); }, 20); };
    N.transcribeWhisper = function (o) { window.__wh.push(o); window.__lo = o; var tk = window.__tok = (window.__tok || 0) + 1;
      setTimeout(function () { if (window.__tok === tk) o.onStateChange("listening"); }, 30);
      setTimeout(function () { var V = PREP_PLAY._p.voice, t;
        if (window.__tok !== tk) return;
        if (window.__dropOne) { window.__dropOne = false; return; }   // no end of speech: the 8 s cap closes the turn
        if (window.__inject) { t = window.__inject; window.__inject = null; }
        else if (V && V.speaking) t = V.said; else t = window.__liveQ.shift() || "";
        fin(o, tk, t); }, 900);
      return function () {}; };
    return 1;`);
  await click("#smdPrep [data-act=v-voice]");
  ok(await until(`var r=PREP._st.run; return r && r.title === "Voice mode" && r.ans[0] >= 0;`, 20000) && await ev(`return PREP._st.run.ans[0];`) === 2, "voice (live): after setup, the learned \u201Coften sea\u201D answered C " + await ev(`var V = PREP_PLAY._p.voice || {}, r = PREP._st.run; return JSON.stringify({ i: r.i, ans: r.ans, mode: V.mode, lv: !!V.lv, on: !!(V.lv && V.lv.on), speaking: V.speaking, title: V.title, q: window.__liveQ, heard: V.heardTx, said: V.said });`));
  // One-time setup (owner 2026-12-08, like Siri): a sample, five practice words, odd hearings learned for this user.
  const vs = JSON.parse(await ev(`clearInterval(window.__setupSampler); var v = PREP._host.store().vset || {}; return JSON.stringify({ got: v.got, of: v.of, al: v.al, seen: window.__setupSeen, said: window.__said.join(" | ") });`));
  ok(vs.got === 5 && vs.of === 5 && vs.al && vs.al["often sea"] === "k2" && Object.keys(vs.al).length === 1, "voice setup: five words heard, \u201Coften sea\u201D learned as option C, silence-talk never learned " + JSON.stringify(vs.al));
  ok(vs.seen["Say \u201COption A\u201D"] && vs.seen["Say \u201CRepeat\u201D"] && vs.seen.skipBtn, "voice setup: the dock shows each word to say, with Skip " + JSON.stringify(Object.keys(vs.seen)));
  ok(/set up your voice/.test(vs.said) && /Say yes if you can hear me/.test(vs.said) && /All set/.test(vs.said) && /I listen whenever I stop reading/.test(vs.said) && vs.said.indexOf("Which root", vs.said.lastIndexOf("set up your voice")) > vs.said.lastIndexOf("All set"), "voice setup: speaks the sample, ends with All set, and only then reads the question " + vs.said.slice(-500));
  const whO = JSON.parse(await ev(`var o = window.__wh.filter(function (x) { return typeof x === "object"; })[0] || {}; return JSON.stringify({ check: window.__wh[0], model: o.model, lang: o.language, prompt: o.initialPrompt || "", end: o.silenceEndpointMs, mode: PREP_PLAY._p.voice && PREP_PLAY._p.voice.mode });`));
  ok(whO.check === "check:tiny-q5_1" && whO.model === "tiny-q5_1" && whO.lang === "en" && whO.prompt === "" && whO.end === 700 && whO.mode === "live", "voice (live): tiny model, English, no hint (no made-up answers on silence), each phrase ends on silence " + JSON.stringify(whO));
  ok(await until(`return PREP._st.run.i >= 1;`, 15000), "voice (live): moved on to question 2");
  ok(await until(`var d=document.getElementById("pvVoice"); return d && d.getAttribute("data-st") === "listen" && /Listening/.test(document.getElementById("pvVoiceT").textContent) && /option A to D, or next/.test(document.getElementById("pvVoiceS").textContent);`, 15000), "voice (live): dock says Listening with the commands while the mic is open");
  if (SHOTS) {
    await shot("play-voice-live");
    await ev(`window.__noSample = 1; var V = PREP_PLAY._p.voice; V.speaking = true; V.cap = "Option B. C6."; document.querySelector("#pvVoice [data-act=v-voicespeed]").click(); return 1;`); await sleep(1500); await shot("play-voice-reading");
    await ev(`var V = PREP_PLAY._p.voice; V.speaking = false; V.cap = null; window.__noSample = 0; return 1;`);
    // iPad, both ways round (owner 2026-12-08): the dock and its waves at tablet widths.
    for (const [w, h, nm] of [[820, 1180, "play-voice-ipad"], [1180, 820, "play-voice-ipad-land"]]) {
      await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(700); await shot(nm);
    }
    await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(300);
  }
  await ev(`window.__dropOne = true; window.__inject = "Skip."; return 1;`);
  ok(await until(`return PREP._st.run.ans[1] === -2;`, 12000), "voice (live): a turn that never ends is closed by the 8 s cap; Skip still heard");
  // Owner 2026-12-08: an open mic sent the reader to the earpiece and the recogniser heard it. The mic is closed for every sentence and re-opened after.
  const micLog = JSON.parse(await ev(`return JSON.stringify({ during: window.__micWhileSpeaking, cancels: window.__wh.filter(function (x) { return x === "cancel"; }).length, starts: window.__wh.filter(function (x) { return typeof x === "object"; }).length });`));
  ok(micLog.during === 0 && micLog.cancels >= 1 && micLog.starts >= 2, "voice (live): the mic is never open while the reader speaks, and re-opens after each reading " + JSON.stringify(micLog));
  await ev(`clearInterval(window.__spkSampler); return 1;`);
  // Owner 2026-12-08: answers matching the reader's last words ("Option D. C8") were thrown away as echo; never again.
  const at2 = await until(`var r = PREP._st.run, V = PREP_PLAY._p.voice; return r.i === 2 && V && V.lv && V.lv.on;`, 20000);
  await ev(`window.__inject = "Option D."; return 1;`);
  ok(at2 && await until(`return PREP._st.run.ans[2] === 3;`, 15000), "voice (live): \u201COption D\u201D, the last option read, is taken as an answer " + await ev(`var r = PREP._st.run; return JSON.stringify({ i: r.i, ans: r.ans });`));
  await ev(`var b = document.querySelector("#pvVoice [data-act=v-voicestop]"); if (b) b.click(); return 1;`);
  // Skip: the setup is never forced; skipping keeps going to the questions and does not ask again.
  await home();
  await ev(`var s = PREP._host.store(); delete s.vset; window.__liveQ = []; window.__said = []; return 1;`);
  await click("#smdPrep [data-act=v-voice]");
  ok(await until(`return !!document.querySelector("#pvVoice [data-act=v-vsetskip]");`, 20000), "voice setup: runs again when it was never finished, with Skip");
  if (SHOTS) await shot("play-voice-setup");
  await click("#pvVoice [data-act=v-vsetskip]");
  ok(await until(`var v = PREP._host.store().vset; return !!(v && v.skip) && /Voice ready/.test(window.__said.join(" ")) && !document.querySelector("#pvVoice [data-act=v-vsetskip]");`, 10000), "voice setup: Skip saves it as done and goes on to Voice ready");
  await ev(`var b = document.querySelector("#pvVoice [data-act=v-voicestop]"); if (b) b.click(); return 1;`);

  // ---- live conversation (store builds with the live engine, iOS 26+): the mic stays open all session behind echo
  // cancelling, speech plays through the engine, words stream in. Owner 2026-12-08: "like live voice on Claude or Gemini".
  await home();
  await ev(`var s = PREP._host.store(); s.vset = { at: 1, got: 5, of: 5, al: {} }; window.__said = []; window.__lw = { calls: [], subs: {} };
    var W = { liveAvailable: function () { return Promise.resolve({ available: true }); },
      addListener: function (ev, fn) { var a = window.__lw.subs[ev] = window.__lw.subs[ev] || []; a.push(fn); return { remove: function () { var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }; },
      liveStart: function () { window.__lw.calls.push("start"); setTimeout(function () { window.__lwEmit("liveState", { state: "listening" }); }, 60); return Promise.resolve({ ok: true }); },
      liveStop: function () { window.__lw.calls.push("stop"); return Promise.resolve({}); },
      liveHush: function () { window.__lw.calls.push("hush"); var p = window.__lwPend; window.__lwPend = null; if (p) p({}); return Promise.resolve({}); },
      liveSay: function (o) { window.__lw.calls.push("say"); window.__said.push(o.text); return new Promise(function (res) { window.__lwPend = res; setTimeout(function () { if (window.__lwPend === res) { window.__lwPend = null; res({}); } }, 350); }); },
      livePlay: function () { return Promise.resolve({}); } };
    window.__lwEmit = function (ev, d) { (window.__lw.subs[ev] || []).slice().forEach(function (f) { f(d); }); };
    window.__lwSay = function (t, fin) { window.__lwEmit("liveText", { text: t, final: !!fin }); };
    window.Capacitor = { getPlatform: function () { return "ios"; }, Plugins: { Whisper: W } };
    return 1;`);
  await click("#smdPrep [data-act=v-voice]");
  ok(await until(`var V = PREP_PLAY._p.voice; return V && V.mode === "duplex" && /Talk to me any time/.test(window.__said.join(" ")) && V.speakingBlock === "ask";`, 20000), "duplex: live engine chosen, says you can talk any time, reads the question " + await ev(`var V = PREP_PLAY._p.voice || {}; return JSON.stringify({ mode: V.mode, said: window.__said.slice(-3), calls: window.__lw.calls.slice(0, 5) });`));
  // What the canceller leaves of the reader's own sentence never answers or interrupts.
  await ev(`var V = PREP_PLAY._p.voice; window.__lwSay(V.cap, true); return 1;`); await sleep(900);
  ok(await ev(`return PREP._st.run.ans[0] === -1 && !/barge-in/.test(PREP_PLAY.voiceLog()) && PREP_PLAY._p.voice.speaking;`), "duplex: the reader's own words (echo residue) are ignored while it reads");
  await ev(`var V = PREP_PLAY._p.voice, w = String(V.cap).split(" "); window.__lwSay(w[0] + " " + w[1] + " uh her", false); return 1;`); await sleep(900);
  ok(await ev(`return PREP._st.run.ans[0] === -1 && !/barge-in/.test(PREP_PLAY.voiceLog()) && PREP_PLAY._p.voice.speaking;`), "duplex: a garbled echo of the reader is not taken as a barge-in or an answer");
  await ev(`var V = PREP_PLAY._p.voice; V.__sp = V.speaking; V.speaking = false; V.saidAt = Date.now(); V.said = "Option B. Hypertension with a raised pulse"; window.__lwSay("option b hypertension with a raised pulse", true); return 1;`); await sleep(300);
  ok(await ev(`var V = PREP_PLAY._p.voice, ok = PREP._st.run.ans[0] === -1; V.speaking = V.__sp; return ok;`), "duplex: a late final of the reader's own sentence just after it stops is not an answer");
  // Barge-in: an answer spoken over the reading stops it and answers; the final of the same phrase does not act twice.
  await until(`return PREP_PLAY._p.voice.speaking;`, 5000);
  await ev(`window.__lwSay("I think it's B", false); return 1;`); await sleep(120);
  ok(await ev(`return /barge-in/.test(PREP_PLAY.voiceLog()) && PREP_PLAY._p.voice.speakingBlock !== "ask";`), "duplex: talking over the reader stops the reading at once");
  ok(await until(`return PREP._st.run.ans[0] === 1;`, 3000), "duplex: “I think it's B” answered B after it settled " + await ev(`return JSON.stringify(PREP._st.run.ans.slice(0, 3));`));
  await ev(`window.__lwSay("I think it's B.", true); return 1;`);
  // "why" during the feedback explains (and then moves on).
  await until(`var V = PREP_PLAY._p.voice; return V.speakingBlock === "fb";`, 5000);
  await ev(`window.__lwSay("Why is that?", true); return 1;`);
  ok(await until(`return PREP_PLAY._p.voice.title === "Why";`, 3000), "duplex: “why” explains the answer");
  ok(await until(`return PREP._st.run.i === 1 && PREP_PLAY._p.voice.speakingBlock === "ask";`, 15000), "duplex: after the explanation it moves on to the next question");
  // "I don't know" tells the answer and moves on.
  await ev(`window.__lwSay("Um, I don't know.", true); return 1;`);
  ok(await until(`return PREP._st.run.ans[1] === -2 && /The answer is/.test(window.__said.join(" "));`, 4000), "duplex: “I don't know” tells the answer");
  ok(await until(`return PREP._st.run.i === 2;`, 15000), "duplex: then the next question");
  await ev(`window.__said.length = 0; window.__lwSay("Why?", true); return 1;`);
  ok(await until(`return /On the last question/.test(window.__said.join(" ")) && PREP._st.run.i === 2;`, 4000), "duplex: “why” just after moving on explains the last question");
  ok(await until(`return PREP_PLAY._p.voice.speakingBlock === "ask" && PREP._st.run.i === 2;`, 15000), "duplex: then it asks the current question again");
  await ev(`window.__said.length = 0; window.__lwSay("Why?", true); return 1;`);
  ok(await until(`return /Please answer the question first/.test(window.__said.join(" "));`, 4000), "duplex: “why” before answering says to answer first");
  // "go back" returns to the last question; a "next" that settles early and is then confirmed moves exactly once.
  await ev(`window.__lwSay("Go back", true); return 1;`);
  ok(await until(`return PREP._st.run.i === 1;`, 4000), "duplex: “go back” returns to the last question");
  await sleep(400);
  await ev(`window.__lwSay("next", false); return 1;`); await sleep(1000); await ev(`window.__lwSay("Next.", true); return 1;`); await sleep(1200);
  ok(await ev(`return PREP._st.run.i;`) === 2, "duplex: one “next” (partial, then final) moves one question, not two " + await ev(`return PREP._st.run.i;`));
  // Talk that is not a command, over the reader: it stops, says what works.
  await until(`return PREP_PLAY._p.voice.speaking;`, 5000);
  await ev(`window.__lwSay("hang on what was that about the nerve", true); return 1;`);
  ok(await until(`return /Sorry, I did not get that/.test(window.__said.join(" "));`, 4000), "duplex: unclear talk over the reader gets a short what-to-say " + (await ev(`return PREP_PLAY.voiceLog();`)).split("\n").slice(-8).join(" | "));
  const lwc = JSON.parse(await ev(`return JSON.stringify(window.__lw.calls);`));
  ok(lwc.filter((x) => x === "start").length === 1 && lwc.indexOf("stop") < 0, "duplex: the mic opened once and never closed during the session " + JSON.stringify(lwc.filter((x) => x !== "say")));
  ok(/barge-in/.test(await ev(`return PREP_PLAY.voiceLog();`)) && /mode duplex/.test(await ev(`return PREP_PLAY.voiceLog();`)), "duplex: the voice log records the mode and each barge-in");
  await ev(`var b = document.querySelector("#pvVoice [data-act=v-voicestop]"); if (b) b.click(); return 1;`);
  ok(await until(`return window.__lw.calls.indexOf("stop") >= 0;`, 3000), "duplex: Stop voice closes the live engine");
  await ev(`window.Capacitor = window.__capWas; window.SMD_NATIVE = window.__natWas; return 1;`);

  // ---- focus
  await home(); await click("#smdPrep [data-act=v-focus]");
  ok(await until(`return /12 doctors are in a focus session now/.test(document.querySelector("#smdPrep .pv-focus").innerText);`, 5000), "focus: the live count from the server");
  ok(await small("#smdPrep .pv-focus") === "", "focus buttons at least 44 px " + await small("#smdPrep .pv-focus"));
  await click('#smdPrep [data-act=v-fstart][data-v="25"]');
  ok(await until(`return /25 min/.test(document.querySelector("#pvFocusLeft").textContent);`, 3000) && api.posts.some((x) => x[0] === "focus" && x[1].on === true), "focus: in session, heartbeat sent");
  await shot("play-focus");
  await click("#smdPrep [data-act=v-fend]");
  ok(await until(`return !document.getElementById("pvFocusLeft");`, 3000) && api.posts.some((x) => x[0] === "focus" && x[1].on === false), "focus: End posts on:false");
  ok(await store(`!s.fxm || !s.fxm[PREP_PLAY._pure.ym(Date.now())]`) === true, "focus: a session under a minute logs nothing");
  await ev(`localStorage.setItem("smd_prep_focus", JSON.stringify({ start: Date.now() - 31 * 60e3, end: Date.now() + 60e3, min: 32 })); PREP._host.rerender(); return 1;`);
  await click("#smdPrep [data-act=v-fend]");
  ok(await until(`var s=PREP._host.store(); return !!s.fxm && s.fxm[PREP_PLAY._pure.ym(Date.now())] === 31;`, 3000), "focus: 31 minutes logged for the month");

  // ---- Wrapped
  await home(); await click("#smdPrep [data-act=v-wrap]");
  ok(await until(`return !!document.querySelector("#smdPrep .pv-slide .pv-num");`, 3000), "wrapped: the first card");
  await shot("play-wrapped");
  for (let i = 0; i < 8 && await ev(`return !!document.querySelector("#smdPrep [data-act=v-wnext]");`) === true; i++) await click("#smdPrep [data-act=v-wnext]");
  ok(await until(`return !!document.querySelector("#smdPrep [data-act=v-wshare]");`, 3000), "wrapped: tapping through ends on the share card");
  await click("#smdPrep [data-act=v-wshare]");
  ok(await until(`return PREP_PLAY._p.lastShare > 1000;`, 5000), "wrapped: the share image is drawn");
  await shot("play-wrapped-share");

  // ---- season
  await home(); await click("#smdPrep [data-act=v-season]");
  ok(await until(`return /Silver/.test(document.querySelector("#smdPrep .pv-tname") ? document.querySelector("#smdPrep .pv-tname").textContent : "") && /18 more to Gold/.test(document.querySelector("#smdPrep .pv-season").innerText);`, 8000), "season: tier, points to the next");
  await shot("play-season");

  // ---- streak freeze covers yesterday
  await ev(`var s=PREP._host.store(), td=PREP._host.today(); s.days={}; s.days[td-2]=12; s.days[td-3]=9; s.frz={bank:1,used:[]}; PREP._host.save(); PREP_PLAY._p.freezeDay=null; return 1;`);
  await home();
  ok(await until(`var s=PREP._host.store(), td=PREP._host.today(); return s.frz.bank === 0 && s.frz.used.indexOf(td-1) >= 0 && PREP._host.core().streak(s, td) === 2;`, 3000), "freeze: yesterday covered, the streak holds at 2");

  // ---- squads
  await ev(`PrepSocial.open("groups"); return 1;`);
  ok(await until(`return /Squad · 4 days all in/.test(document.getElementById("smdPrep").innerText);`, 8000), "squads: the streak on the group row");
  await click('#smdPrep [data-act=s-group][data-v="ABC234"]');
  ok(await until(`return !!document.querySelector("#smdPrep .ps-squad") && /1 still to hit the target today/.test(document.querySelector("#smdPrep .ps-squad").textContent);`, 5000), "squads: streak card says who is still to hit the target");
  await shot("play-squad");
  await ev(`PREP._host.back(); return 1;`);
  await until(`return !!document.querySelector("#smdPrep [data-act=s-squads]");`, 3000);
  await click("#smdPrep [data-act=s-squads]");
  ok(await until(`return document.querySelectorAll("#smdPrep .pn-board .pn-lb").length === 2 && !!document.querySelector("#smdPrep .pn-lb.me");`, 5000), "squads: the board with my squad marked");

  // ---- revenge: a lost battle's missed rounds
  await home();
  await ev(`PREP_ARENA._a.battle = { phase: "end", id: "b1", result: "loss", score: [1, 3], opp: { name: "Bilal K", rating: 1210 }, log: [{ q: "Battle Q one?", o: ["w","x","y","z"], a: 1, k: 0 }, { q: "Battle Q two?", o: ["w","x","y","z"], a: 2, k: 2 }, { q: "Battle Q three?", o: ["w","x","y","z"], a: 3, k: -1 }] }; PREP_ARENA.act("a-revenge", document.createElement("button"), PREP._host); return 1;`);
  ok(await until(`var r=PREP._st.run; return !!r && r.title === "Revenge" && r.items.length === 2 && r.norec === true;`, 3000), "revenge: the two missed rounds, not recorded");
  const before = await store(`Object.keys(s.cards).length`);
  for (let i = 0; i < 2; i++) { await ev(`var r=PREP._st.run, it=r.items[r.i]; document.querySelector('#smdPrep .pn-opt[data-k="'+it.a+'"]').click(); return 1;`); await until(`return !!document.querySelector("#smdPrep [data-act=next]");`, 3000); await click("#smdPrep [data-act=next]"); }
  ok(await until(`return /2 of 2/.test(document.querySelector("#smdPrep .pn-score").textContent) && !!document.querySelector("#smdPrep [data-act=a-again]");`, 3000), "revenge: 2 of 2, Battle again");
  ok(await store(`Object.keys(s.cards).length`) === before, "revenge: nothing written to memory");

  ok(!DASH.test(await screenText()), "no em or en dash");

  // ---- one feed: with PrepReels on, Swipe feed is PrepReels (home row gone, the act and the deep link open the reel)
  await call("Page.navigate", { url: BASE + "?medigram=1" });
  ok(await until(`return !!(window.PREP && window.SMD_showHome);`, 30000), "boots with PrepReels on");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); PREP.open(); return 1;`);
  ok(await until(`return !!window.PREP_MEDIGRAM && !!document.querySelector("#smdPrep .pn-home [data-act=mg-open]") && !!document.querySelector("#smdPrep .pn-strip [data-act=v-spot]");`, 20000), "home: the PrepReels card and the Play strip");
  ok(await ev(`return !document.querySelector("#smdPrep [data-act=v-feed]") && !document.querySelector("#smdPrep .pn-strip [data-act=v-freeze]") && !!document.querySelector("#smdPrep .pn-home > .pn-you [data-act=v-freeze]");`) === true, "home: no Swipe feed row; Streak freezes sits with the progress");
  ok(await ev(`var s=document.querySelector("#smdPrep .pn-strip"); return s.scrollWidth > s.clientWidth && document.documentElement.scrollWidth <= innerWidth;`) === true, "home: the strip scrolls sideways inside the screen");
  await ev(`PREP_PLAY.act("v-feed", document.createElement("i"), PREP._host); return 1;`);
  ok(await until(`return !!document.querySelector("#smdPrep #pnMgFeed") && !document.getElementById("pvFeed");`, 15000), "v-feed opens PrepReels");
  await home(); await ev(`PREP.close(); return 1;`); await ev(`PREP.open({ play: "feed" }); return 1;`);
  ok(await until(`return !!document.querySelector("#smdPrep #pnMgFeed");`, 15000), "the feed deep link (widget, watch, notification) opens PrepReels");

  // ---- flag off
  await call("Page.navigate", { url: BASE + "?play=0" });
  ok(await until(`return !!(window.PREP && window.SMD_showHome);`, 30000), "boots with ?play=0");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); PREP.open(); return 1;`);
  ok(await until(`return !!document.querySelector("#smdPrep .pn-home");`, 20000) && await ev(`return !window.PREP_PLAY && !document.querySelector("#smdPrep [data-act=v-feed]");`) === true, "?play=0: no Play section");
  ok(errors.length === 0, "no uncaught error " + errors.join(" | "));
} catch (e) { console.log("FAIL " + (e && e.stack || e)); fails++; }
finally {
  try { chrome.kill(); } catch {} try { if (serveProc) serveProc.kill(); } catch {}
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
}
