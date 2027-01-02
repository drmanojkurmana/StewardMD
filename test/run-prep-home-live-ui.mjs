/* PrepNucleus home: live Play icons, the strip sliding itself, and the three IQoach home looks (owner 2026-11-29).
 * What must hold: every Play strip card has its live icon; the strip slides by itself and stops for good once touched,
 * and stays still under reduced motion; IQoach looks a, b and c (smd_ky_home) are one compact card each with the three
 * group counts, open the full IQoach screen on tap, and fit 390 px. Unset is look b (owner pick); "full" is the old section.
 * USAGE: node test/run-prep-home-live-ui.mjs   (CHROME=<path>; SHOTS=<dir>)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const LOADER_V = (await import("node:fs")).readFileSync(new URL("../prep-loader.js", import.meta.url), "utf8").match(/var V = "([^"]+)"/)[1];
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-home-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium";
const FIX = "/test/fixtures/prep/";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8995"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [];
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
// Screenshots land on the final frame: finite animations (entrances, ring draw) are finished first; loops keep running.
const shotCall = async (p) => { await ev(`document.getAnimations().forEach(function (a) { try { var t = a.effect && a.effect.getTiming(); if (t && t.iterations !== Infinity) a.finish(); } catch (e) {} }); return 1;`); return call("Page.captureScreenshot", p); };
const evA = async (e) => { const r = await call("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(120); } return false; };
const reqs = []; let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const text = (sel) => ev(`var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g," ").trim() : "";`);
let W = 390, LIGHT = false;
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await sleep(300);
  const r = await shotCall({ format: "png" });
  if (r.result) fs.writeFileSync(join(process.env.SHOTS, "home-" + W + "-" + (LIGHT ? "light-" : "dark-") + name + ".png"), Buffer.from(r.result.data, "base64"));
};
const overflow = () => ev(`var o=[]; document.querySelectorAll("#smdPrep *").forEach(function(e){ var r=e.getBoundingClientRect(); if(r.width && r.right>innerWidth+1 && !e.closest(".pn-filters,.pn-tabs,.pn-zoom-sc,.pn-strip,.pn-mgx-strip")) o.push(e.className||e.tagName); }); return o.slice(0,5).join("|");`);

async function theme(light) { LIGHT = light; await ev(light ? `document.body.classList.remove("dark"); return 1;` : `document.body.classList.add("dark"); return 1;`); await sleep(120); }

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_SETUP=false; window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false;` });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await ev(`try{localStorage.setItem("smd_prep","1"); localStorage.removeItem("smd_prep_v1"); localStorage.setItem("smd_prep_focus","0");}catch(e){} indexedDB.deleteDatabase("prep-bank"); return 1;`);

  // Sample IQoach groups so every look has numbers: 2 read again, 3 just revise, 1 exam ready, 4 still fresh.
  const stubCoach = `var CO=window.PREP_COACH; if(!CO) return "nocoach"; var T=[]; function add(g,k){ for(var i=0;i<k;i++) T.push({t:"|m"+g+i, group:g, ok:3, n:5, why:"", tierWhy:""}); }
    add("reread",2); add("revise",3); add("ready",1); add("fresh",4); CO.analyze=function(){ return { topics: T.slice() }; }; return 1;`;
  const openHome = async (look) => {
    await ev(look ? `localStorage.setItem("smd_ky_home", ${JSON.stringify(look)}); return 1;` : `localStorage.removeItem("smd_ky_home"); return 1;`);
    await call("Page.navigate", { url: BASE + "?prep=1" }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean);
    await ev(`PREP.open(); return 1;`);
    await until(`return !!window.PREP_COACH && !!window.PREP_PLAY && !!document.querySelector("#smdPrep .pn-home > .pn-strip");`, 20000);
    const st1 = await ev(stubCoach); const st2 = await ev(`if (!window.PREP || !PREP._host) return "nohost"; PREP._host.rerender(); return document.querySelector("#smdPrep .pn-home") ? "home" : "other";`);
    if (st1 !== 1 || st2 !== "home") console.log("NOTE stub " + st1 + " rerender " + st2);
    await ev(`var b=document.querySelector('#smdPrep [data-act="back"]'); return 1;`);
  };
  const rehome = () => ev(`if (window.SMD_showHome) { var r=document.getElementById("smdPrep"); } return 1;`);
  await theme(false);

  // 1. Live icons and the strip sliding itself.
  await openHome("");
  const acts = ["v-spot", "v-boss", "v-quick", "v-voice", "v-focus", "v-wrap"];
  for (const a of acts) ok(await ev(`var c=document.querySelector('#smdPrep .pn-strip [data-act="${a}"]'); return !!c && c.classList.contains("pn-pl") && !!c.querySelector(".pl-sc svg");`) === true, a + " is a media card with its scene");
  ok(await ev(`var z=document.querySelector("#smdPrep .pl-spot .pl-ret"); return !!z && getComputedStyle(z).animationName === "pl-lock";`) === true, "spot: the reticle locks onto the lesion");
  ok(await ev(`var z=document.querySelector("#smdPrep .pl-boss .pl-hp"); return !!z && getComputedStyle(z).animationName === "pl-hp";`) === true, "boss: the health bar drains");
  ok(await ev(`return getComputedStyle(document.querySelector("#smdPrep .pl-spot")).backgroundColor === "rgb(21, 21, 27)" && getComputedStyle(document.querySelector("#smdPrep .pl-spot .pn-rb b")).color === "rgb(255, 255, 255)";`) === true, "cards are dark with white titles in the light theme too");
  await ev(`document.querySelector("#smdPrep .pn-home > .pn-strip").scrollIntoView({block:"center"}); return 1;`);
  ok(await until(`return document.querySelector("#smdPrep .pn-home > .pn-strip").scrollLeft > 20;`, 7000), "the strip slides on by itself");
  await sleep(300); await shot("strip-sliding");
  // REC=<dir>: about 10 s of frames of IQoach and the Play strip (light theme) for a screen recording.
  if (process.env.REC) {
    await theme(true);
    await ev(`var s=document.querySelector("#smdPrep .pn-home > .pn-strip"); s.scrollLeft=0; var k=document.querySelector("#smdPrep .ky-home"); (k||s).scrollIntoView({block:"start"}); document.querySelector("#smdPrep .pn-body, #smdPrep .pn-home").scrollTop -= 90; return 1;`);
    await sleep(200);
    const box = JSON.parse(await ev(`var a=(document.querySelector("#smdPrep .ky-home")||document.querySelector("#smdPrep .pn-home > .pn-strip")).getBoundingClientRect(), b=document.querySelector("#smdPrep .pn-home > .pn-strip").getBoundingClientRect(); return JSON.stringify({ y: Math.max(0, a.top - 14), h: Math.min(innerHeight, b.bottom + 18) - Math.max(0, a.top - 14) });`));
    const t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < 10500) {
      const r = await call("Page.captureScreenshot", { format: "jpeg", quality: 88, clip: { x: 0, y: box.y, width: 390, height: box.h, scale: 2 } });
      if (r.result) fs.writeFileSync(join(process.env.REC, "f" + String(n++).padStart(4, "0") + ".jpg"), Buffer.from(r.result.data, "base64"));
    }
    console.log("REC " + n + " frames in " + (Date.now() - t0) + " ms");
  }
  await ev(`var s=document.querySelector("#smdPrep .pn-home > .pn-strip"); s.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true})); window.__x0=s.scrollLeft; return 1;`);
  await sleep(6000);
  ok(await ev(`return Math.abs(document.querySelector("#smdPrep .pn-home > .pn-strip").scrollLeft - window.__x0) < 2;`) === true, "a touch stops it: it stays where the student left it");
  ok(!(await overflow()), "nothing wider than the screen with the live strip");

  // Reduced motion: no sliding, icons still.
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await openHome("");
  await ev(`document.querySelector("#smdPrep .pn-home > .pn-strip").scrollIntoView({block:"center"}); return 1;`);
  await sleep(6000);
  ok(await ev(`return document.querySelector("#smdPrep .pn-home > .pn-strip").scrollLeft === 0;`) === true, "reduced motion: the strip does not slide");
  ok(await ev(`return getComputedStyle(document.querySelector("#smdPrep .pl-spot .pl-ret")).animationName === "none";`) === true, "reduced motion: the scenes are still");
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  // Low Power Mode (html.smd-low-power) keeps everything live now (owner 2026-11-29); close sits right of search.
  await ev(`document.documentElement.classList.add("smd-low-power"); return 1;`);
  await openHome("");
  await ev(`document.querySelector("#smdPrep .pn-home > .pn-strip").scrollIntoView({block:"center"}); return 1;`);
  ok(await until(`return document.querySelector("#smdPrep .pn-home > .pn-strip").scrollLeft > 20;`, 7000), "Low Power: the strip still slides");
  ok(await ev(`return getComputedStyle(document.querySelector("#smdPrep .pl-spot .pl-ret")).animationName === "pl-lock" && getComputedStyle(document.querySelector("#smdPrep .pn-mgx-track")).animationName !== "none";`) === true, "Low Power: Play scenes and the PrepReels reel stay live");
  ok(await ev(`var b=document.querySelector("#smdPrep .pn-bar"), l=b.lastElementChild, f=l.previousElementSibling; return l.getAttribute("data-act")==="close" && f.getAttribute("data-act")==="menu" || (f.getAttribute("data-act")==="find" && l.getAttribute("data-act")==="close");`) === true, "close is the last button, beside search");
  await ev(`document.documentElement.classList.remove("smd-low-power"); return 1;`);

  // 2. IQoach: no choice keeps the full section; a, b, c are one compact card that opens the full screen.
  await openHome("");
  ok(await ev(`return !!document.querySelector("#smdPrep .pn-home .ky-home.ky-b") && !document.querySelector("#smdPrep .pn-home .ky-sec");`) === true, "no smd_ky_home: look b, the rising bars (owner pick)");
  await openHome("full");
  ok(await ev(`return !!document.querySelector("#smdPrep .pn-home .ky-sec") && !document.querySelector("#smdPrep .ky-home");`) === true, "smd_ky_home=full: the full IQoach section as before");
  const fullH = await ev(`return Math.round(document.querySelector("#smdPrep .pn-home .ky-sec").getBoundingClientRect().height);`);
  for (const look of ["a", "b", "c"]) {
    for (const light of [true, false]) {
      await openHome(look); await theme(light);
      const card = `#smdPrep .pn-home .ky-home.ky-${look}`;
      ok(await ev(`return !!document.querySelector(${JSON.stringify(card)}) && !document.querySelector("#smdPrep .pn-home .ky-sec");`) === true, `look ${look}${light ? " light" : " dark"}: one compact card`);
      const h = await ev(`var c=document.querySelector(${JSON.stringify(card)}); c.scrollIntoView({block:"center"}); return Math.round(c.getBoundingClientRect().height);`);
      ok(h > 40 && h < fullH * 0.6, `look ${look}: ${h} px tall against ${fullH} px for the full section`);
      if (look !== "c") ok(/Read again[\s\S]*Just revise[\s\S]*Exam ready/.test(await text(card)) && /2/.test(await text(card)), `look ${look} shows the three groups with counts (${await text(card)})`);
      else ok(/due today|to read again/.test(await text(card)), `look c reads one line (${await text(card)})`);
      ok(!(await overflow()), `look ${look}: nothing wider than the screen`);
      await sleep(900); await shot("ky-" + look);
    }
    await click(`#smdPrep .ky-home.ky-${look}`);
    ok(await until(`return !!document.querySelector("#smdPrep .pn-ky .ky-sec") && /IQoach/.test(document.querySelector("#smdPrep .pn-bar h1").textContent);`, 4000), `look ${look}: a tap opens the full IQoach screen`);
    if (look === "a") { await sleep(400); await shot("ky-screen"); }
  }

  ok(errors.length === 0, "no PrepNucleus script errors" + (errors.length ? ": " + errors.join(" | ") : ""));
} catch (e) { console.log("FAIL harness: " + (e && e.stack || e)); fails++; }
finally { try { chrome.kill("SIGKILL"); } catch {} try { serveProc && serveProc.kill(); } catch {} try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {} }
console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit(fails ? 1 : 0);
