/* The OTA download card (native-ota.js progressUI + the meter in install()): bar, MB, live speed, speed graph, in the real page
 * with a fake updater plugin whose download() stays pending. A fake fetch answers the ranged speed probes. Checks:
 *  - the card appears and fills: "about N of 100 MB", a speed in MB/s, an ETA, a rising bar and a speed graph;
 *  - the figures are estimates ("about") until the plugin sends an intermediate percentage, then they are exact;
 *  - a dead network (no probe answers for over 20 s) shows "Waiting for the network" and stops the bar (meter unit);
 *  - the plugin's 70% event switches the card to Installing; the finished download restarts the app (set() called);
 *  - no probe traffic when nobody is watching (the silent auto-update path).
 * USAGE: CHROME=<path> CHROME_FLAGS=--no-sandbox node test/run-ota-progress-ui.mjs */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8916/").replace(/\/?$/, "/");
const PORT = 9473, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/ota-progress-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8916"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
const J = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };

// A fake CapacitorUpdater + App, wired up so a real @capgo/capacitor-updater method call is
// recorded and answered exactly like the real plugin would. Injected BEFORE navigation so
// native-bridge.js's own `native = !!(Capacitor && ...)` check sees a genuine native platform,
// and native-ota.js's document-start notifyAppReady() call has something real to hit.
const BOOT = `
  window.__calls = []; window.__dlCbs = []; window.__probes = 0; window.__appStateCbs = [];
  var pendingResolve = null;
  var FAKE_UPDATER = {
    notifyAppReady: function () { return Promise.resolve({}); },
    download: function (opts) { window.__calls.push(["download", opts]); return new Promise(function (res, rej) { pendingResolve = res; window.__finishDownload = function () { res({ id: "bundle-9" }); }; window.__failDownload = function () { rej(new Error("Timed out downloading bundle")); }; }); },
    set: function (opts) { window.__calls.push(["set", opts]); return Promise.resolve(); },
    next: function (opts) { window.__calls.push(["next", opts]); return Promise.resolve({}); },
    reset: function () { return Promise.resolve(); },
    addListener: function (name, cb) { if (name === "download") window.__dlCbs.push(cb); return Promise.resolve({ remove: function () {} }); },
    list: function () { return Promise.resolve({ bundles: [] }); },
    current: function () { return Promise.resolve({ bundle: { id: "builtin" } }); },
    delete: function () { return Promise.resolve(); }
  };
  var FAKE_APP = { getInfo: function () { return Promise.resolve({ build: "7", version: "2.1" }); }, addListener: function (n, cb) { if (n === "appStateChange") window.__appStateCbs.push(cb); return Promise.resolve({ remove: function () {} }); } };
  window.Capacitor = { isNativePlatform: function () { return true; }, platform: "ios", Plugins: { CapacitorUpdater: FAKE_UPDATER, App: FAKE_APP } };
  var realFetch = window.fetch.bind(window);
  window.__probeDelay = 100;   // ms per 384 KB probe, about 3.7 MB/s
  window.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf("/api/ota/probe") !== -1) {
      window.__probes++;
      return new Promise(function (res) { setTimeout(function () { res(new Response("a".repeat(393216), { status: 200 })); }, window.__probeDelay); });
    }
    if (u.indexOf("/api/ota/file/") !== -1) {
      window.__probes++;
      return new Promise(function (res) { setTimeout(function () { res(new Response(new ArrayBuffer(393216), { status: 206 })); }, window.__probeDelay); });
    }
    if (u.indexOf("/api/ota/check") !== -1) return Promise.resolve(new Response(JSON.stringify({ ota: false }), { status: 200 }));
    return realFetch(url, opts);
  };
`;

try {
  let ver, t = 0; while (t++ < 150) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start in 30 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: BOOT });
  await call("Page.navigate", { url: BASE });
  for (let i = 0; i < 90; i++) { await sleep(300); if (await ev(`return typeof window.SMD_OTA`) === "object") break; }
  await ev(`["introPoster","splash","smdBootSplash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);

  // ---- the meter on its own (pure, explicit clock) ----
  const m = await J(`var m = SMD_OTA._meter(100 * 1048576); m.sample(1048576, 1000); var t0 = Date.now(); var a = m.read(t0 + 1000, "download"); var b = m.read(t0 + 2000, "download"); var w = m.read(t0 + 30000, "download"); var i = m.read(t0 + 31000, "install"); return JSON.stringify({ a: a, b: b, w: w, i: i });`);
  ok(m.a.speed > 900000 && m.b.bytes > m.a.bytes && m.b.est === true, "the meter turns a measured 1 MB/s into rising estimated bytes: " + Math.round(m.a.bytes) + " then " + Math.round(m.b.bytes));
  ok(m.w.phase === "waiting" && m.w.speed === 0 && Math.abs(m.w.bytes - m.b.bytes) < 1, "no samples for over 20 s: phase waiting, speed 0, the bar stops");
  ok(m.i.phase === "install" && m.i.pct === 100, "the install phase reads 100%");
  const n0 = await J(`var m = SMD_OTA._meter(100 * 1048576); var t0 = Date.now(); var r = m.read(t0 + 30000, "download"); m.fail("HTTP 403"); var r2 = m.read(t0 + 31000, "download"); return JSON.stringify({ r: r, r2: r2 });`);
  ok(n0.r.phase === "download" && n0.r.samples === 0 && n0.r.elapsed >= 30000, "a probe that never answered is NOT 'waiting for the network' (the native download is still running): phase " + n0.r.phase);
  ok(n0.r2.err === "HTTP 403", "the probe's failure reason reaches the card: " + n0.r2.err);

  // ---- the card, fed by a real install() ----
  await ev(`var d = document.createElement("div"); d.id = "otpHost"; d.style.cssText = "position:fixed;left:12px;right:12px;top:12px;z-index:999999;background:#fff;padding:8px"; document.body.appendChild(d);
    window.__last = null; window.__pu = SMD_OTA.progressUI(d);
    window.__inst = SMD_OTA.install({ version: 99, zipUrl: "https://stewardmd.in/api/ota/file/abc", zipHash: "abc", zipSize: 100 * 1048576 }, function (p, l, info) { window.__last = info; window.__pu.update(p, l, info); });
    return 1;`);
  ok(await ev(`return !!document.querySelector("#otpHost .otp-bar") && /Starting|Downloading/.test(document.querySelector("#otpHost").textContent);`) === true, "the card appears as soon as the download starts");
  await sleep(5500);
  const c1 = await J(`var q=function(s){var e=document.querySelector("#otpHost "+s);return e?e.textContent:""}; return JSON.stringify({ mb: q(".otp-mb"), sp: q(".otp-sp"), pc: q(".otp-pc"), w: document.querySelector("#otpHost .otp-bar i").style.width, spark: !!document.querySelector("#otpHost .otp-spark polyline"), probes: window.__probes, est: window.__last && window.__last.est, speed: window.__last && window.__last.speed });`);
  ok(/^about [\d.]+ of 100\.0 MB$/.test(c1.mb), "it shows the estimated MB of the total: " + c1.mb);
  ok(/MB\/s/.test(c1.sp) && /left|working/.test(c1.sp), "it shows the live speed and an ETA: " + c1.sp);
  ok(parseFloat(c1.w) > 0 && parseInt(c1.pc) > 0, "the bar is filling: " + c1.w + " / " + c1.pc);
  ok(c1.spark === true, "a speed graph is drawn");
  ok(c1.probes >= 2 && c1.probes <= 6, "a few small probes, not a flood (" + c1.probes + " in 5.5 s)");
  const shot = process.env.SHOTS; if (shot) { const r = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(shot + "/otp-card.png", Buffer.from(r.result.data, "base64")); }

  // ---- an intermediate percentage from the plugin makes the figures exact ----
  await ev(`window.__dlCbs.forEach(function (cb) { cb({ percent: 35 }); }); return 1;`);
  await sleep(1300);
  const c2 = await J(`var q=function(s){var e=document.querySelector("#otpHost "+s);return e?e.textContent:""}; return JSON.stringify({ mb: q(".otp-mb"), est: window.__last.est, bytes: window.__last.bytes });`);
  ok(c2.est === false && /^50\.0 of 100\.0 MB$/.test(c2.mb), "a 35% event (of the 70% download band) reads as exactly 50.0 of 100.0 MB: " + c2.mb);

  // ---- the plugin's 70% event: installing ----
  await ev(`window.__dlCbs.forEach(function (cb) { cb({ percent: 70 }); }); return 1;`);
  await sleep(1300);
  ok(/Installing/.test(await ev(`return document.querySelector("#otpHost .otp-ph").textContent;`)), "the 70% event switches the card to Installing");
  const probesAt70 = await ev(`return window.__probes;`); await sleep(3500);
  ok(await ev(`return window.__probes;`) === probesAt70, "the speed probes stop once the file has landed");
  await ev(`window.__finishDownload(); return 1;`);
  await sleep(600);
  ok(await ev(`return window.__calls.some(function (c) { return c[0] === "set" && c[1].id === "bundle-9"; });`) === true, "the finished download is applied with set()");

  // ---- no probe traffic when nobody is watching ----
  const before = await ev(`return window.__probes;`);
  await ev(`window.__calls = []; SMD_OTA.install({ version: 100, zipUrl: "https://stewardmd.in/api/ota/file/def", zipHash: "def", zipSize: 100 * 1048576 }, null, false); return 1;`);
  await sleep(3500);
  ok(await ev(`return window.__probes;`) === before, "the silent auto-update path sends no probe requests");
  await ev(`window.__finishDownload && window.__finishDownload(); return 1;`);
  await sleep(300);

  /* ---- owner's iPhone, 2026-12-17: "97%, about 3 s left" for 30+ minutes on a 294.6 MB update ----
   * The probe is fast, the real download says nothing (iOS zip): once the estimate reaches its ceiling the card must say
   * "Still downloading" with the time so far, never a countdown or a near-full percent. */
  await ev(`window.__probeDelay = 5; window.__calls = []; var d = document.getElementById("otpHost"); window.__pu = SMD_OTA.progressUI(d);
    window.__inst = SMD_OTA.install({ version: 101, zipUrl: "https://stewardmd.in/api/ota/file/cap", zipHash: "cap", zipSize: 20 * 1048576 }, function (p, l, info) { window.__last = info; window.__pu.update(p, l, info); });
    return 1;`);
  await sleep(7000);
  const cap = await J(`var q=function(s){var e=document.querySelector("#otpHost "+s);return e?e.textContent:""}; return JSON.stringify({ ph: q(".otp-ph"), pc: q(".otp-pc"), sp: q(".otp-sp"), mb: q(".otp-mb"), ind: document.querySelector("#otpHost .otp-bar").classList.contains("ind"), capped: window.__last && window.__last.capped });`);
  ok(cap.capped === true && cap.ph === "Still downloading", "once the estimate runs out the card says Still downloading: " + cap.ph);
  ok(cap.pc === "" && !/left/.test(cap.sp), "no near-full percent and no countdown: '" + cap.pc + "' / " + cap.sp);
  ok(/so far/.test(cap.sp) && /20\.0 MB/.test(cap.mb) && cap.ind, "it shows the time so far, the size and a moving bar: " + cap.mb + " / " + cap.sp);
  if (shot) { const r = await call("Page.captureScreenshot", { format: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 390, height: 300, scale: 1 } }); (await import("node:fs")).writeFileSync(shot + "/otp-still-downloading.jpg", Buffer.from(r.result.data, "base64")); }

  // ---- a second request for the same version joins the running download ----
  await ev(`window.__join = SMD_OTA.install({ version: 101, zipUrl: "https://stewardmd.in/api/ota/file/cap", zipHash: "cap", zipSize: 20 * 1048576 }, null, false); return 1;`);
  await sleep(300);
  ok(await ev(`return window.__calls.filter(function (c) { return c[0] === "download"; }).length;`) === 1, "Automatic updates and a tap on the same version share ONE download");

  // ---- the updater times out twice: a plain error with Try again, never a frozen card ----
  await ev(`window.__failDownload(); return 1;`);
  await sleep(1500);
  ok(await ev(`return window.__calls.filter(function (c) { return c[0] === "download"; }).length;`) === 2, "one automatic second try after the first times out");
  ok(/again|second try/.test(await ev(`return document.querySelector("#otpHost").textContent;`)), "the card names the second try");
  await ev(`window.__failDownload(); return 1;`);
  const res = await J(`return window.__inst.then(function (r) { window.__pu.fail("The connection was too slow or dropped. Check your connection and try again.", function () { window.__retried = 1; }); return JSON.stringify(r); });`);
  ok(res && res.ok === false && res.error === "network", "after the second time-out install() reports a network failure: " + JSON.stringify(res));
  const er = await J(`var h=document.getElementById("otpHost"); var b=h.querySelector(".otp-retry"); return JSON.stringify({ t: h.textContent, btn: !!b, alert: !!h.querySelector('[role="alert"]') });`);
  ok(er.btn && er.alert && /didn.t finish/.test(er.t), "the card turns into an error with a Try again button: " + er.t);
  if (shot) { const r = await call("Page.captureScreenshot", { format: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 390, height: 300, scale: 1 } }); (await import("node:fs")).writeFileSync(shot + "/otp-error.jpg", Buffer.from(r.result.data, "base64")); }
  await ev(`document.querySelector("#otpHost .otp-retry").click(); return 1;`);
  ok(await ev(`return window.__retried === 1;`) === true, "Try again runs the retry");

  /* ---- owner 2026-12-18: "When automatic updates are on they should be automatically downloaded in background once app
   * is open and ask can we restart to use new version before restart". The automatic download stores the update and
   * asks; nothing restarts until Restart now. */
  // A fresh start of the page: the card checks above left an apply in flight (the fake set() does not reload).
  // This time start as a returning signed-in tester, so the pictures show the question over the real Home screen.
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",email:"qa@example.test",name:"Dr Test"}))}catch(e){}` });
  await call("Page.navigate", { url: BASE + "?tour=0" });
  for (let i = 0; i < 90; i++) { await sleep(300); if (await ev(`return typeof window.SMD_OTA`) === "object") break; }
  for (let i = 0; i < 50; i++) { if (await ev(`return !!document.querySelector("#homeV2 .hrf-head")`)) break; await sleep(300); }
  await ev(`["introPoster","splash","smdBootSplash","accountGate","introOverlay","smdOb2Pre"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await sleep(900);
  await ev(`document.getElementById("otpHost") && document.getElementById("otpHost").remove(); window.__calls = []; window.__bundles = [];
    window.Capacitor.Plugins.CapacitorUpdater.list = function () { return Promise.resolve({ bundles: window.__bundles }); };
    window.__auto = SMD_OTA.install({ version: 1031, zipUrl: "https://stewardmd.in/api/ota/file/rdy", zipHash: "rdy", zipSize: 20 * 1048576 }, null, "ready");
    return 1;`);
  await sleep(400);
  await ev(`window.__bundles = [{ id: "bundle-9", version: "1031", status: "pending" }]; window.__finishDownload(); return 1;`);
  const au = await J(`return window.__auto.then(function (r) { return JSON.stringify({ r: r, calls: window.__calls.map(function (c) { return c[0]; }), ready: SMD_OTA.ready() }); });`);
  ok(au.r && au.r.ok && au.r.ready, "the background download finishes as ready: " + JSON.stringify(au.r));
  ok(au.calls.indexOf("set") === -1 && au.calls.indexOf("next") === -1, "nothing restarts or is queued by itself: " + au.calls.join(","));
  ok(au.ready && au.ready.id === "bundle-9" && au.ready.version === 1031, "the waiting update is remembered");
  /* Owner 2026-12-18 on the first look: "This looks vibe coded". Three looks (localStorage smd_ota_ask_style) for him
   * to pick from, each checked on phone and iPad, light and dark: text, 44-point buttons, on screen, the real app icon. */
  const STYLES = ["card", "sheet", "banner"];
  const sizes = [["phone", 390, 844], ["ipad", 820, 1180]];
  async function askOnce(style, dark) {
    await ev(`var o = document.querySelector("#smdOtaAsk .oa-later"); if (o) o.click(); return 1;`);
    await sleep(500);
    await ev(`document.body.classList.toggle("dark", ${dark}); document.documentElement.classList.toggle("dark", ${dark}); localStorage.setItem("smd_ota_ask_style", "${style}"); localStorage.removeItem("smd_ota_later_at"); SMD_OTA.askRestart(true); return 1;`);
    await sleep(700);
  }
  for (const [nm, w, h] of sizes) {
    await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    for (const style of STYLES) for (const dark of [false, true]) {
      await askOnce(style, dark);
      const d = await J(`var e = document.getElementById("smdOtaAsk"); if (!e) return JSON.stringify(null); var bx = e.querySelector(".oa-box"), b = bx.getBoundingClientRect(); var bs = [].map.call(e.querySelectorAll("button"), function (x) { var r = x.getBoundingClientRect(); return { t: x.textContent, a: x.getAttribute("aria-label") || "", h: Math.round(r.height), w: Math.round(r.width) }; });
        var ic = e.querySelector(".oa-ic"), icr = ic.getBoundingClientRect();
        return JSON.stringify({ cls: e.className, t: e.textContent, w: Math.round(b.width), x: Math.round(b.left), y: Math.round(b.top), bh: Math.round(b.height), bs: bs, fg: getComputedStyle(e.querySelector("h2")).color, ic: getComputedStyle(ic).backgroundImage, icw: Math.round(icr.width), role: e.querySelector('[role="alertdialog"]') ? 1 : 0, dim: getComputedStyle(e).backgroundColor, pe: getComputedStyle(e).pointerEvents });`);
      const tag = style + " " + nm + (dark ? " dark" : " light");
      ok(d && d.cls.indexOf("oa-" + style) >= 0, tag + ": the chosen look is used");
      ok(d && /ready/.test(d.t) && /StewardMD \d+\.\d+/.test(d.t), tag + ": says it is ready and names the version: " + (d && d.t));
      ok(d && d.role === 1 && d.bs.length === 2 && (d.bs[0].t === "Later" || d.bs[0].a === "Later") && /^Restart/.test(d.bs[1].t), tag + ": Later and Restart buttons: " + JSON.stringify(d && d.bs));
      ok(d && d.bs.every(function (b) { return b.h >= 44 && b.w >= 44; }), tag + ": every button is at least 44 points: " + JSON.stringify(d && d.bs));
      ok(d && d.x >= 0 && d.x + d.w <= w && d.y >= 0 && d.y + d.bh <= h && Math.abs((d.x + d.w / 2) - w / 2) <= 1, tag + ": on screen and centred across");
      ok(d && /apple-touch-icon\.png/.test(d.ic) && d.icw >= 44, tag + ": the real StewardMD icon");
      ok(d && (dark ? /^rgb\(255, 255, 255/.test(d.fg) : /^rgb\(0, 0, 0/.test(d.fg)), tag + ": title colour fits the mode: " + (d && d.fg));
      const cut = await J(`return JSON.stringify([].map.call(document.querySelectorAll("#smdOtaAsk h2, #smdOtaAsk p:not([hidden])"), function (x) { return x.scrollWidth > x.clientWidth + 1 ? x.textContent : ""; }).filter(Boolean));`);
      ok(cut.length === 0, tag + ": no text is cut off: " + JSON.stringify(cut));
      if (style === "banner") ok(d && d.pe === "none" && /rgba\(0, 0, 0, 0\)|transparent/.test(d.dim), tag + ": the banner leaves the screen usable (no dimming)");
    }
  }
  await ev(`var o = document.querySelector("#smdOtaAsk .oa-later"); if (o) o.click(); localStorage.removeItem("smd_ota_ask_style"); return 1;`);
  await sleep(500);

  /* Owner 2026-12-18, shown the three looks: "Use as per situation". Each look where it fits: the bottom sheet on Home
   * for the first ask, the centred card on Home once he has said Later, the top banner inside a screen (it blocks
   * nothing and slides away by itself), and nothing at all while he types, dictates or records. SMD_PROMPT's own
   * turn-taking (calm period, gap after the last prompt) is skipped here so each case shows at once. */
  // The test tester account is not a Firebase sign-in, so SMD_PROMPT_OK (signed in, no gate up) is stood in for too.
  await ev(`window.__realPrompt = window.SMD_PROMPT; window.__realOK = window.SMD_PROMPT_OK; window.SMD_PROMPT = { try: function () { return true; }, done: function () {} }; window.SMD_PROMPT_OK = function () { return true; }; return 1;`);
  async function clearAsk() {
    // Close any open question the way a doctor would not see: remove it and reset the module's own record of it.
    await ev(`var o = document.querySelector("#smdOtaAsk .oa-later"); if (o) { o.click(); } return 1;`);
    await sleep(500);
    await ev(`localStorage.removeItem("smd_ota_later_at"); localStorage.removeItem("smd_ota_later_n"); SMD_OTA._askReset(); return 1;`);
  }
  async function openScreen() {
    await ev(`if (window.MEDCALC && MEDCALC.openList) MEDCALC.openList(); else if (window.ELYTE && ELYTE.open) ELYTE.open(); else if (window.SMD_hideHome) SMD_hideHome(); return 1;`);
    await sleep(900);
  }
  // The first-run "download for offline" sheet (first-resources.js) is its own prompt; it is taken away so Home is clear.
  async function goHomeNow() { await ev(`var f = document.getElementById("frsSheet"); if (f) f.remove(); if (window.SMD_goHome) SMD_goHome(); return 1;`); await sleep(700); }
  async function look() { return J(`var e = document.getElementById("smdOtaAsk"); return JSON.stringify(e ? e.className.split(" ")[0] : null);`); }
  const sitShot = async (name, nm, dark) => { if (shot) { const r = await call("Page.captureScreenshot", { format: "jpeg", quality: 80 }); (await import("node:fs")).writeFileSync(shot + "/otp-sit-" + name + "-" + nm + "-" + (dark ? "dark" : "light") + ".jpg", Buffer.from(r.result.data, "base64")); } };
  for (const [nm, w, h] of sizes) for (const dark of [false, true]) {
    const tag = nm + (dark ? " dark" : " light");
    await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await ev(`document.body.classList.toggle("dark", ${dark}); document.documentElement.classList.toggle("dark", ${dark}); return 1;`);
    // 1. Home, first ask: the bottom sheet.
    await clearAsk(); await goHomeNow();
    const sitNow = await J(`return JSON.stringify(SMD_OTA._askSituation(false));`);
    if (sitNow !== "sheet") console.log("   home probe: " + await ev(`var h = document.getElementById("homeV2"), c = document.elementFromPoint(innerWidth / 2, innerHeight / 2), a = document.activeElement, ch = []; for (var n = c; n && ch.length < 6; n = n.parentElement) ch.push(n.tagName + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className ? "." + n.className.split(" ").slice(0, 2).join(".") : "")); return JSON.stringify({ home: h && h.className, screens: h ? [].map.call(h.querySelectorAll(".v3-screen.on,.hv-casepanel.on"), function (x) { return x.id || x.className; }) : null, centre: ch, active: a && (a.tagName + "#" + a.id + "." + a.className), media: [].map.call(document.querySelectorAll("video,audio"), function (m) { return m.tagName + ":" + m.paused + ":" + m.readyState; }) });`));
    ok(sitNow === "sheet", tag + ": on Home the first ask is the bottom sheet: " + sitNow);
    await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(2400);
    ok(await look() === "oa-sheet", tag + ": the bottom sheet appears on Home: " + await look());
    await sitShot("home-first", nm, dark);
    // 2. Home after Later: the centred card (once the day has passed).
    await ev(`document.querySelector("#smdOtaAsk .oa-later").click(); return 1;`); await sleep(600);
    ok(await ev(`return localStorage.getItem("smd_ota_later_n") === "1";`) === true, tag + ": Later is counted");
    await ev(`localStorage.setItem("smd_ota_later_at", String(Date.now() - 25 * 3600 * 1000)); SMD_OTA.askRestart(); return 1;`); await sleep(2400);
    ok(await look() === "oa-card", tag + ": the next day, after a Later, Home shows the centred card: " + await look());
    await sitShot("home-after-later", nm, dark);
    // 3. Inside a screen: the top banner, which blocks nothing and slides away by itself.
    await clearAsk(); await openScreen();
    ok(await J(`return JSON.stringify(SMD_OTA._askSituation(false));`) === "banner", tag + ": inside a screen it is the top banner");
    await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(2400);
    ok(await look() === "oa-banner", tag + ": the banner appears inside the screen: " + await look());
    await sitShot("in-screen", nm, dark);
    if (nm === "phone" && !dark) {
      await sleep(10600);
      ok(await look() === null, "the banner slides away by itself after about 10 seconds");
      ok(await ev(`return !localStorage.getItem("smd_ota_later_at") && !!SMD_OTA.ready();`) === true, "sliding away is not a Later: the update still waits");
      await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(2400);
      ok(await look() === null, "inside a screen the banner comes once; after that the question waits for Home");
      await goHomeNow(); await sleep(2400);
      ok(await look() === "oa-sheet", "back on Home, the waiting question shows as the bottom sheet: " + await look());
    }
    await goHomeNow();
  }
  // 4. Busy: no question at all while he types, dictates or records; it shows once he stops.
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`document.body.classList.remove("dark"); document.documentElement.classList.remove("dark"); return 1;`);
  await clearAsk(); await goHomeNow();
  // A real tap on the field: the app (native-bridge.js) blurs a field focused by code, to keep the keyboard down.
  await ev(`var i = document.createElement("input"); i.id = "__typing"; i.type = "text"; i.style.cssText = "position:fixed;top:12px;left:12px;width:120px;height:30px;z-index:2147483000"; document.body.appendChild(i); return 1;`);
  await call("Input.dispatchMouseEvent", { type: "mousePressed", x: 60, y: 27, button: "left", clickCount: 1 });
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: 60, y: 27, button: "left", clickCount: 1 });
  await sleep(300);
  await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(2400);
  const typ = await J(`var a = document.activeElement; return JSON.stringify({ look: (document.getElementById("smdOtaAsk") || {}).className || null, active: a && (a.tagName + "#" + a.id), sit: SMD_OTA._askSituation(false) });`);
  ok(typ.look === null, "while he is typing in a field, nothing appears: " + JSON.stringify(typ));
  await ev(`var i = document.getElementById("__typing"); i.blur(); i.remove(); return 1;`); await sleep(2400);
  ok(await look() === "oa-sheet", "once he stops typing, the question shows: " + await look());
  await clearAsk();
  await ev(`var d = document.createElement("div"); d.id = "__dict"; d.className = "smdv-sheet"; d.setAttribute("data-state", "recording"); document.body.appendChild(d); return 1;`);
  await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(2400);
  ok(await look() === null, "while dictation is recording, nothing appears");
  await ev(`document.getElementById("__dict").setAttribute("data-state", "idle"); return 1;`); await sleep(2400);
  ok(await look() === "oa-sheet", "when dictation stops, the question shows");
  await ev(`document.getElementById("__dict").remove(); return 1;`);
  await clearAsk();
  await ev(`window.__realAmb = window.SMD_AMBIENT; window.SMD_AMBIENT = { live: function () { return !!window.__ambLive; } }; window.__ambLive = true; SMD_OTA.askRestart(); return 1;`); await sleep(2400);
  ok(await look() === null, "while a scribe session is listening, nothing appears");
  await ev(`window.__ambLive = false; return 1;`); await sleep(2400);
  ok(await look() === "oa-sheet", "when the scribe session stops, the question shows");
  await ev(`window.SMD_AMBIENT = window.__realAmb; return 1;`);
  // 5. He asks for it himself (askRestart(true)): the centred card, wherever he is.
  await clearAsk();
  ok(await J(`return JSON.stringify(SMD_OTA._askSituation(true));`) === "card", "when he asks for it himself, it is the centred card");
  await clearAsk();
  await ev(`window.SMD_PROMPT = window.__realPrompt; window.SMD_PROMPT_OK = window.__realOK; return 1;`);

  await ev(`localStorage.removeItem("smd_ota_later_at"); SMD_OTA.askRestart(true); return 1;`);
  await sleep(600);
  await ev(`document.body.classList.remove("dark"); document.documentElement.classList.remove("dark"); return 1;`);
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // Later: closes, nothing restarts, the update waits for the next start, and the question does not come back today.
  await ev(`window.__calls = []; document.querySelector("#smdOtaAsk .oa-later").click(); return 1;`);
  await sleep(700);
  ok(await ev(`return !document.getElementById("smdOtaAsk") && window.__calls.length === 0 && !!SMD_OTA.ready() && !!localStorage.getItem("smd_ota_later_at");`) === true, "Later closes the question, restarts nothing and keeps the update for the next start");
  await ev(`SMD_OTA.askRestart(); return 1;`); await sleep(300);
  ok(await ev(`return !document.getElementById("smdOtaAsk");`) === true, "after Later it is not asked again the same day");
  // Restart now: applies the stored download with set(), no second download.
  await ev(`window.__calls = []; SMD_OTA.askRestart(true); return 1;`); await sleep(400);
  await ev(`document.querySelector("#smdOtaAsk .oa-go").click(); return 1;`); await sleep(400);
  const rn = await J(`return JSON.stringify(window.__calls.map(function (c) { return [c[0], c[1] && c[1].id]; }));`);
  ok(rn.length === 1 && rn[0][0] === "set" && rn[0][1] === "bundle-9", "Restart now restarts into the stored update, with no second download: " + JSON.stringify(rn));
  ok(await ev(`return SMD_OTA.ready() === null;`), "the waiting record is cleared once applied");

  /* ---- owner's Android, 2026-12-19: "Once I switch app or go back to app home page it stops downloading" ----
   * The download runs on in the updater; the Software update page used to forget it (coming back showed "Check for
   * updates" and a new card from 0%). Now: tap Download, leave the page, come back: the same download, same point. */
  await ev(`(function(){ var a = document.getElementById("smdOtaAsk"); if (a) a.remove(); })(); localStorage.removeItem("smd_ota_ready"); window.__calls = []; return 1;`);
  await ev(`var d = document.createElement("div"); d.id = "otpLeave"; document.body.appendChild(d); window.__puL = SMD_OTA.progressUI(d);
    window.__instL = SMD_OTA.install({ version: 101, zipUrl: "https://stewardmd.in/api/ota/file/ghi", zipHash: "ghi", zipSize: 100 * 1048576 }, function (p, l, info) { if (info) window.__puL.update(p, l, info); }, function () { var e = document.getElementById("otpLeave"); return !!(e && e.isConnected); });
    return 1;`);
  await sleep(1500);
  await ev(`document.getElementById("otpLeave").remove(); return 1;`);   // he goes back to Home
  await ev(`window.__dlCbs.forEach(function (cb) { cb({ percent: 35 }); }); return 1;`);   // the download carries on meanwhile
  ok(await J(`return JSON.stringify(SMD_OTA.downloading() && SMD_OTA.downloading().version);`) === "101", "after leaving the page the download is still running");
  await ev(`SMD_openSettings(); return 1;`); await sleep(900);
  await ev(`var r = document.querySelector('#sbrSettings [data-sv2-go="update"]'); if (r) r.click(); return 1;`); await sleep(1600);
  const back = await J(`var pg = document.querySelector('[data-sv2-page="update"]'); var q = function (s) { var e = pg && pg.querySelector(s); return e ? e.textContent : ""; };
    var chk = pg && pg.querySelector("#otaCheck"), prog = pg && pg.querySelector("#otaProg");
    return JSON.stringify({ page: !!pg, card: !!(prog && !prog.hidden && prog.querySelector(".otp-bar")), mb: q(".otp-mb"), checkShown: !!(chk && chk.style.display !== "none"), downloads: window.__calls.filter(function (c) { return c[0] === "download"; }).length, note: q(".otp-note") });`);
  ok(back.page && back.card, "coming back to Software update shows the download card straight away: " + JSON.stringify(back));
  ok(/^50\.0 of 100\.0 MB$/.test(back.mb), "it is the same download at the same point, not a new card at 0%: " + back.mb);
  ok(back.checkShown === false, "no 'Check for updates' while it downloads");
  ok(back.downloads === 1, "still one download: " + back.downloads);
  ok(/use the rest of the app/.test(back.note) && !/Keep the app open/.test(back.note), "the card says he can use the rest of the app: " + back.note);
  if (shot) { const r = await call("Page.captureScreenshot", { format: "jpeg", quality: 80 }); (await import("node:fs")).writeFileSync(shot + "/otp-rejoin-phone-light.jpg", Buffer.from(r.result.data, "base64")); }
  await ev(`try { for (var k = 0; k < 4 && document.getElementById("sbrSettings") && window.SMD_SWIPE_BACK && SMD_SWIPE_BACK.goBack(); k++) {} } catch (e) {} var s = document.getElementById("sbrSettings"); if (s) s.remove(); return 1;`); await sleep(600);
  // It lands while he is on Home: nothing restarts; the update waits for the restart question.
  await ev(`window.__finishDownload(); return 1;`); await sleep(800);
  const landed = await J(`return JSON.stringify({ sets: window.__calls.filter(function (c) { return c[0] === "set"; }).length, ready: SMD_OTA.ready() && SMD_OTA.ready().version });`);
  ok(landed.sets === 0, "the download landed while he was elsewhere: no restart in the middle of work");
  ok(landed.ready === 101, "the update waits for the restart question instead: " + JSON.stringify(landed));
  // iPhone: leaving the app cuts the updater's request off; it starts again by itself on return, with no error card.
  await ev(`localStorage.removeItem("smd_ota_ready"); window.__calls = []; window.__resL = null;
    SMD_OTA.install({ version: 102, zipUrl: "https://stewardmd.in/api/ota/file/jkl", zipHash: "jkl", zipSize: 100 * 1048576 }, null, "ready").then(function (r) { window.__resL = r; });
    return 1;`);
  await sleep(400);
  await call("Emulation.setFocusEmulationEnabled", { enabled: false });
  await ev(`Object.defineProperty(document, "visibilityState", { configurable: true, get: function () { return window.__vis || "visible"; } }); window.__vis = "hidden"; document.dispatchEvent(new Event("visibilitychange")); window.__failDownload(); return 1;`);
  await sleep(1200);
  ok(await ev(`return window.__calls.filter(function (c) { return c[0] === "download"; }).length === 1 && window.__resL === null;`) === true, "while the app is in the background nothing retries and no error is shown");
  await ev(`window.__vis = "visible"; document.dispatchEvent(new Event("visibilitychange")); return 1;`);
  await sleep(1500);
  ok(await ev(`return window.__calls.filter(function (c) { return c[0] === "download"; }).length === 2;`) === true, "back in the app, the download starts again by itself");
  await ev(`window.__finishDownload(); return 1;`); await sleep(600);
  ok(await ev(`return !!(window.__resL && window.__resL.ok);`) === true, "and finishes with no error");
} catch (e) { console.log("❌ harness: " + (e && e.stack || e)); fails++; }
finally { try { chrome.kill(); } catch {} try { serveProc && serveProc.kill(); } catch {} }
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
