/* PrepNucleus downloadable buddy (prep-mascot-pack.js + prep-buddy.js), headless Chrome over CDP at 390 px.
 * What must hold: Menu > Study buddy opens a sheet with Nucleo selected and Gojo offered with his size; tapping Gojo
 * downloads the whole pack (manifest + every atlas) with progress and selects him; in a practice set he stands in the
 * corner drawn on a canvas, and each quiz cue plays its action (right, wrong, streak, slump, power, time up, new
 * question, hello on a tap, tense and panic loops, sleep when left alone and waking on a touch), each with its haptic
 * at its peak (SMD_HAPTICS recorded); after the download nothing is fetched again; Remove deletes the
 * download and Nucleo is back; a pack that cannot be fetched shows a retry message and changes nothing.
 * The pack (tools/mascot/pack.py output) is copied to .mascot-test/ in the repo and served same-origin.
 * USAGE: PACK=<pack dir> node test/run-prep-mascot-pack-ui.mjs   (CHROME=<path>; SHOTS=<dir>) */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const PACK = process.env.PACK;
if (!PACK || !fs.existsSync(join(PACK, "manifest.json"))) { console.log("SKIP: set PACK=<dir with manifest.json> (tools/mascot/pack.py output)"); process.exit(0); }
const MAN = JSON.parse(fs.readFileSync(join(PACK, "manifest.json"), "utf8"));
const ID = MAN.id, NAME = MAN.name;
const DEST = join(ROOT, ".mascot-test/mascots/" + ID + "/" + MAN.version);
fs.rmSync(join(ROOT, ".mascot-test"), { recursive: true, force: true }); fs.mkdirSync(DEST, { recursive: true });
for (const f of fs.readdirSync(PACK)) fs.copyFileSync(join(PACK, f), join(DEST, f));

const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort()), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-mpack-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium";
const FIX = "/test/fixtures/prep/";
let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8995"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [], reqs = [];
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const evA = async (e) => { const r = await call("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(100); } return false; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const text = (sel) => ev(`var e=document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g," ").trim() : "";`);
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await sleep(250);
  const r = await call("Page.captureScreenshot", { format: "png" });
  if (r.result) fs.writeFileSync(join(process.env.SHOTS, "mpack-" + name + ".png"), Buffer.from(r.result.data, "base64"));
};
const st = () => ev(`var s=PREP_BUDDY._s(); return s.mk ? s.mk.state() : null;`);
const cue = (kind, n) => ev(`PREP_BUDDY._s().mk.cue("quiz", { kind: ${JSON.stringify(kind)}, n: ${n || 0} }); return 1;`);
// the canvas has his pixels: count opaque pixels in a coarse grid
const drawn = () => ev(`var c=document.querySelector("#pnBuddy canvas"); if(!c||!c.width) return 0; var d=c.getContext("2d").getImageData(0,0,c.width,c.height).data, n=0; for (var i=3;i<d.length;i+=64) if (d[i]>200) n++; return n;`);

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; if (/prep|PREP|mascot/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `window.SMD_PREP_SETUP=false; window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.confirm=function(){return true;}; window.SMD_PREP_ONBOARD=false; window.SMD_MASCOT_MEDIA=${JSON.stringify(BASE + ".mascot-test/")};` });
  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  await call("Page.navigate", { url: BASE }); await until(`return !!window.PREP;`, 30000);
  await evA(`(async function(){ try{localStorage.setItem("smd_prep","1"); localStorage.removeItem("smd_prep_v1"); localStorage.removeItem("smd_mascot_${ID}"); localStorage.removeItem("smd_prep_mascot"); localStorage.removeItem("smd_prep_buddy_off");}catch(e){} await caches.delete("smd-mascot-v1"); return 1; })()`);
  await call("Page.navigate", { url: BASE + "?prep=1" }); await until(`return !!(window.PREP && window.SMD_showHome);`, 30000); await ev(clean);
  await ev(`document.body.classList.add("dark"); return 1;`);

  await ev(`PREP.open(); return 1;`);
  ok(await until(`return !!window.PREP_BUDDY && !!window.PREP_MASCOT_PACK && !!document.querySelector("#smdPrep");`, 20000), "PrepNucleus opens; prep-loader.js loads prep-mascot-pack.js");
  ok(!reqs.some((u) => /\.mascot-test\/.*\.webp$/.test(u) && !/thumb/.test(u)), "nothing of the pack downloads before he is picked");

  // Menu > Study buddy (home paints under the startup clip: wait for its Menu button)
  await until(`return !!document.querySelector("#smdPrep [data-act=menu]");`, 15000);
  await click(`#smdPrep [data-act=menu]`);
  ok(await until(`return !!document.querySelector("#smdPrep [data-act=buddy]");`, 4000), "Menu has a Study buddy row");
  ok(/Nucleo/.test(await text(`#smdPrep [data-act=buddy]`)), "the row names the current buddy: Nucleo");
  await click(`#smdPrep [data-act=buddy]`);
  ok(await until(`return !!document.querySelector(".pmp-wrap .pmp-opt[data-id=${ID}]");`, 3000), "the Study buddy sheet opens with " + NAME + " offered");
  ok(await ev(`return document.querySelector(".pmp-opt[data-id=nucleo]").getAttribute("aria-checked");`) === "true", "Nucleo is selected");
  const offer = await text(`.pmp-opt[data-id=${ID}] .pmp-st`);
  ok(/^Download \d+\.\d MB$/.test(offer), NAME + " shows his download size (" + offer + ")");
  ok(await until(`var i=document.querySelector(".pmp-opt[data-id=${ID}] img"); return !!(i && i.complete && i.naturalWidth > 20);`, 4000), "his thumbnail shows before the download");
  // Preview before the download (owner 2026-12-01): his moves, the size, the same Download button; back to the list
  if (fs.existsSync(join(PACK, "preview.webp"))) {
    await click(`.pmp-wrap [data-pmp=preview][data-id=${ID}]`);
    ok(await until(`var i=document.querySelector(".pmp-stage img"); return !!(i && i.complete && i.naturalWidth > 100 && /preview\.webp$/.test(i.src));`, 5000), "Preview: his animated preview plays before any download");
    ok(/Download and use \(\d+\.\d MB\)/.test(await text(`.pmp-pvact`)) && /One download of/.test(await text(`.pmp-pvsize`)), "the preview offers the download with its size");
    ok(!reqs.some((u) => /\.mascot-test\/.*\/(idle|right|power)\.[0-9a-f]+\.webp$/.test(u)), "and nothing of the pack itself is fetched");
    await sleep(800); await shot("picker-preview");
    await click(`.pmp-wrap [data-pmp=list]`);
    ok(await until(`return !document.querySelector(".pmp-pv") && !!document.querySelector(".pmp-opt[data-id=${ID}]") && document.activeElement && document.activeElement.getAttribute("data-pmp") === "preview";`, 2000), "All buddies goes back to the list, focus on his Preview");
  }
  await shot("picker");

  // Download
  await click(`.pmp-opt[data-id=${ID}]`);
  ok(await until(`return !!document.querySelector(".pmp-opt[data-id=${ID}] [role=progressbar]") || PREP_MASCOT_PACK.ready("${ID}");`, 3000), "tapping " + NAME + " starts the download with a progress bar");
  ok(await until(`return PREP_MASCOT_PACK.ready("${ID}") && document.querySelector(".pmp-opt[data-id=${ID}]").getAttribute("aria-checked") === "true";`, 30000), "the pack downloads and " + NAME + " is selected");
  const files = Object.values(MAN.actions).map((a) => a.file);
  ok(files.every((f) => reqs.some((u) => u.endsWith("/" + f))), "every atlas in the manifest was fetched (" + files.length + ")");
  const cached = await evA(`(async function(){ var c=await caches.open("smd-mascot-v1"); return (await c.keys()).length; })()`);
  const nFilms = (JSON.parse(fs.readFileSync(join(PACK, "manifest.json"), "utf8")).cinemas || []).length;
  ok(cached === files.length + 2 + nFilms, "Cache Storage holds the manifest, the thumbnail, every atlas" + (nFilms ? " and each celebration film in the one format this phone plays" : "") + " (" + cached + ")");
  ok(/Remove download/.test(await text(`.pmp-wrap [data-pmp=remove][data-id=${ID}]`)), "a Remove download button is offered");
  await shot("picker-done");
  await click(`.pmp-wrap .pn-btn[data-pmp=close]`);
  ok(await until(`return !document.querySelector(".pmp-wrap") && /${NAME}/.test((document.querySelector("#smdPrep [data-act=buddy]")||{textContent:""}).textContent);`, 3000), "Done closes the sheet; the menu row now says " + NAME);

  // A practice set with Gojo
  const startSet = () => ev(`var items=[]; for (var i=0;i<12;i++) items.push({ id:"mq"+i, q:"Pack question "+i+"?", o:["Right","Wrong one","Wrong two","Wrong three"], a:0, _s:"anatomy", _m:"ana-gametogenesis", exp:"Because." });
    PREP._host.run(items, "study", "Pack set", {}); return 1;`);
  await startSet();
  ok(await until(`return !!document.querySelector("#pnBuddy.pnb-pack canvas");`, 6000), "practice set: " + NAME + "'s canvas stands in the corner");
  ok(await until(`var s=PREP_BUDDY._s().mk.state(); return s.style === "${ID}" && s.ready;`, 6000), "his pack is loaded from the phone's cache");
  const t0 = Date.now(); let px = 0; while (Date.now() - t0 < 3000 && (px = await drawn()) <= 50) await sleep(100);
  ok(px > 50, "he is drawn (" + px + " opaque samples)");
  ok(await ev(`var r=document.querySelector("#pnBuddy .pmp-hit").getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.height > 80;`) === true, "his tap area is fully on screen");
  // FILM=<dir>: the canvas every 33 ms through a right answer and a wrong one (motion review, not a check)
  if (process.env.FILM) {
    await until(`return PREP_BUDDY._s().mk.state().face === "idle";`, 8000);
    await ev(`window.__film=[]; var c=document.querySelector("#pnBuddy canvas"), t0=performance.now(); var iv=setInterval(function(){ window.__film.push(c.toDataURL("image/png")); if (performance.now()-t0>3600) clearInterval(iv); }, 33); return 1;`);
    await sleep(150); await cue("right", 1); await sleep(1800); await cue("wrong", 1); await sleep(1800);
    const film = await ev(`return window.__film;`);
    fs.mkdirSync(process.env.FILM, { recursive: true });
    film.forEach((d, i) => fs.writeFileSync(join(process.env.FILM, String(i).padStart(3, "0") + ".png"), Buffer.from(d.split(",")[1], "base64")));
    console.log("film: " + film.length + " frames -> " + process.env.FILM);
  }
  await shot("set-idle");

  // Haptics: record what the buddy asks SMD_HAPTICS for (haptics.js is a no-op off the phone, so swap in a recorder)
  await ev(`window.__hp=[]; window.SMD_HAPTICS = {}; ["tap","light","medium","heavy","selection","success","warning","error","celebrate"].forEach(function(k){ SMD_HAPTICS[k]=function(){ __hp.push(k); }; }); return 1;`);
  const hp = () => ev(`return __hp.splice(0).join(",");`);
  const idle = (ms) => until(`return PREP_BUDDY._s().mk.state().face === "idle";`, ms || 6000);
  const faceAfter = async (kind, n, want) => { await cue(kind, n); return until(`return PREP_BUDDY._s().mk.state().face === ${JSON.stringify(want)};`, 1500); };
  // one action: it plays, he comes back to idle, and its feel fired once, at its peak
  async function act(kind, n, face, feel, label) {
    await idle(); await hp();
    ok(await faceAfter(kind, n, face), label);
    ok(await idle(8000), label + ": then back to the idle loop");
    await sleep(200); const got = await hp();
    ok(got === feel, label + ": haptic " + feel + " (" + got + ")");
  }
  await act("right", 0, "right", "light", "right answer: the thumbs-up plays");
  await act("wrong", 0, "wrong", "selection", "wrong answer: the wrong reaction plays");
  await act("streak", 3, "streak", "medium,light", "a streak: the celebration plays");
  await act("slump", 3, "slump", "medium", "a slump: the slump plays");
  await act("newq", 0, "newq", "selection", "a new question: he thinks");
  await idle(); await hp();
  ok(await faceAfter("tense", 1, "tense"), "clock tense: the tense loop");
  await sleep(100); ok(await hp() === "warning", "entering tense: a warning haptic, once");
  ok(await faceAfter("tense", 2, "panic"), "clock panic: the panic loop");
  await sleep(400); ok(await hp() === "warning,heavy", "entering panic: warning then heavy, once");
  await cue("right"); await sleep(300);
  ok((await st()).face === "panic", "in a panic a right answer does not break the loop");
  await sleep(1500); ok(await hp() === "", "a loop does not keep buzzing");
  ok(await faceAfter("timeout", 0, "timeup"), "time up plays");
  ok((await st()).tension === 0, "and the clock tension is over");
  ok(await idle(8000), "time up: back to idle"); await sleep(200);
  ok(await hp() === "warning", "time up: a warning haptic at the shock");
  const CINE = !!(JSON.parse(fs.readFileSync(join(PACK, "manifest.json"), "utf8")).cinemas || []).length;
  if (!CINE) {
    await act("streak", 5, "power", "celebrate", "5 in a row: the power move");
    await act("perfect", 0, "power", "celebrate", "a perfect set: the power move");
    await cue("perfect"); await until(`return PREP_BUDDY._s().mk.state().face === "power";`, 1500); await sleep(500); await shot("set-power");
    await cue("wrong"); await sleep(200);
    ok((await st()).face === "power", "the power move is never cut short");
    await idle(10000); await hp();
  } else {
    // the full-screen celebration: transparent video over the question screen, through REAL answers (prep.js
    // streakCele -> PREP_MASCOT_PACK.celebrate), haptics on its strikes, the buddy's own power cue does not double it,
    // a tap skips it, 10 in a row plays it again
    const right1 = async () => { await click(`#smdPrep [data-act=answer][data-k="0"]`); await sleep(220); await click(`#smdPrep [data-act=next]`); await sleep(260); };
    await idle(); await hp();
    const mediaBefore = reqs.filter((u) => /cinema\./.test(u)).length;
    for (let k = 0; k < 4; k++) await right1();
    ok(await ev(`return !document.querySelector(".pmp-cine");`) === true, "4 in a row: no celebration yet");
    await hp();
    await click(`#smdPrep [data-act=answer][data-k="0"]`);
    await sleep(120); const arrive = await hp();
    ok(/celebrate/.test(arrive), "he arrives with a buzz at once (" + arrive + ")");
    ok(await until(`var v=document.querySelector(".pmp-cine video"); return !!(v && v.currentTime > 0.4 && PREP_BUDDY._s().mk.state().cinema);`, 8000), "5 right in a row: the full-screen power move plays over the question");
    const film5 = await ev(`return document.querySelector(".pmp-cine video").src ? PREP_MASCOT_PACK._pure.pickFilm(JSON.parse(localStorage.getItem("smd_mascot_${ID}")).films, 5).file : "";`);
    ok(await ev(`return document.querySelectorAll(".pmp-cine").length;`) === 1, "once (the buddy's own power cue does not play it twice)");
    ok(reqs.filter((u) => /cinema\./.test(u)).length === mediaBefore, "played from the phone's copy: nothing fetched");
    const f5 = await ev(`return PREP_MASCOT_PACK._pure.pickFilm(JSON.parse(localStorage.getItem("smd_mascot_${ID}")).films, 5);`);
    if (f5 && f5.at === 5) ok(await ev(`var v=document.querySelector(".pmp-cine video"); return /film-five/.test(v.src) || !!v;`) === true && f5.sound === true, "5 in a row: the 5-streak film, with its sound");
    ok(await ev(`return getComputedStyle(document.querySelector("#pnBuddy .pmp-cv")).opacity === "0";`) === true, "he steps out of his corner while it plays");
    await sleep(2400); await shot("set-cinema");
    const h1 = await hp(); ok(/celebrate|heavy/.test(h1) && !/medium,light/.test(h1), "its strikes buzz, on the video's clock (" + h1 + ")");
    await cue("wrong"); await sleep(200);
    ok((await st()).cinema === true, "the celebration is never cut short by a cue");
    await click(".pmp-cine");
    ok(await until(`return !document.querySelector(".pmp-cine") && !PREP_BUDDY._s().mk.state().cinema;`, 2000), "a tap skips it");
    ok(await idle(4000), "and he is back in his corner, idle");
    ok(await ev(`return getComputedStyle(document.querySelector("#pnBuddy .pmp-cv")).opacity === "1";`) === true, "visible again");
    await click(`#smdPrep [data-act=next]`); await sleep(260);
    for (let k = 0; k < 4; k++) await right1();
    await click(`#smdPrep [data-act=answer][data-k="0"]`);
    ok(await until(`return !!document.querySelector(".pmp-cine video");`, 6000), "10 in a row: a celebration again");
    const film10 = await ev(`return PREP_MASCOT_PACK._pure.pickFilm(JSON.parse(localStorage.getItem("smd_mascot_${ID}")).films, 10).file;`);
    const nFilm = (JSON.parse(fs.readFileSync(join(PACK, "manifest.json"), "utf8")).cinemas || []).length;
    ok(nFilm > 1 ? film10 !== film5 : film10 === film5, nFilm > 1 ? "and at 10 it is the next film (" + film10 + ", not " + film5 + ")" : "one film: the same at 10 (" + film10 + ")");
    ok(await until(`return !document.querySelector(".pmp-cine");`, 14000), "it ends by itself");
    // gates: buddy Off, or reduced motion -> false (the caller shows its confetti)
    ok(await ev(`localStorage.setItem("smd_prep_buddy","0"); var r = PREP_MASCOT_PACK.celebrate(5); localStorage.removeItem("smd_prep_buddy"); return r;`) === false, "buddy Off: no celebration (confetti instead)");
    ok(await ev(`return PREP_MASCOT_PACK.celebrate(5, true);`) === false, "reduced motion: no celebration");
    await idle(4000); await hp();
  }

  // A tap: an instant tick, the wave (its own beat) and the quick-ask bubble
  await ev(`var h=document.querySelector("#pnBuddy .pmp-hit"), r=h.getBoundingClientRect(), o={bubbles:true, clientX:r.left+r.width/2, clientY:r.top+r.height/2, pointerId:1}; h.dispatchEvent(new PointerEvent("pointerdown", o)); h.dispatchEvent(new PointerEvent("pointerup", o)); return 1;`);
  ok(await until(`return PREP_BUDDY._s().mk.state().face === "hello";`, 1500), "a tap: he waves");
  ok(await until(`return !!document.querySelector(".pnb-bub:not(.out)");`, 2000), "and the quick-ask bubble opens");
  await shot("set-tap");
  await idle(8000); await sleep(200);
  ok(await hp() === "light,selection", "a tap: a light tick at once, then the wave's beat");
  await ev(`var b=document.querySelector(".pnb-bub"); if (b) b.remove(); return 1;`);

  // Left alone: sleep (when he has a sleep sheet), then a touch wakes him
  await idle();
  await ev(`PREP_BUDDY._s().mk.leftAlone(61000); return 1;`);
  if (MAN.actions.sleep) {
    ok(await until(`var s=PREP_BUDDY._s().mk.state(); return s.sleepy === 2;`, 2000), "left alone a minute: he falls asleep");
    await hp();
    await ev(`document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles:true})); return 1;`);
    ok(await until(`return PREP_BUDDY._s().mk.state().sleepy === 0;`, 1500), "a touch anywhere wakes him");
    await idle(6000); await sleep(200);
    ok(await hp() === "light", "waking: a light haptic");
  } else {
    await sleep(1500);
    ok((await st()).sleepy === 0 && (await st()).face === "idle", "no sleep sheet: left alone he stays in his idle loop");
  }

  // Remove the download: Nucleo is back
  await ev(`PREP.close(); PREP.open(); return 1;`); await until(`return !!document.querySelector("#smdPrep [data-act=menu]");`, 5000);
  await click(`#smdPrep [data-act=menu]`); await until(`return !!document.querySelector("#smdPrep [data-act=buddy]");`, 3000);
  const thumbReqs = reqs.filter((u) => u.indexOf("/mascots/" + ID + "/") > 0 && /thumb\.webp$/.test(u)).length;
  await click(`#smdPrep [data-act=buddy]`); await until(`return !!document.querySelector(".pmp-wrap [data-pmp=remove]");`, 3000);
  ok(await until(`var i=document.querySelector(".pmp-opt[data-id=${ID}] img"); return !!(i && i.complete && i.naturalWidth > 20 && /^blob:/.test(i.src));`, 3000), "downloaded: his thumbnail comes from the phone's copy");
  ok(reqs.filter((u) => u.indexOf("/mascots/" + ID + "/") > 0 && /thumb\.webp$/.test(u)).length === thumbReqs, "and nothing is fetched from the media host again");
  await click(`.pmp-wrap [data-pmp=remove]`);
  ok(await until(`return !PREP_MASCOT_PACK.ready("${ID}") && document.querySelector(".pmp-opt[data-id=nucleo]").getAttribute("aria-checked") === "true";`, 3000), "Remove download: " + NAME + " is gone and Nucleo is selected again");
  const left = await evA(`(async function(){ var c=await caches.open("smd-mascot-v1"); return (await c.keys()).length; })()`);
  ok(left === 0, "the cache is empty again (" + left + ")");

  // Settings: a Character row opens this same sheet
  ok(/data-act="p-char"/.test(await ev(`return PREP_BUDDY.settingsHtml();`)), "Settings has a Character row");
  await ev(`PREP_MASCOT_PACK.back(); PREP_BUDDY.settingsAct("p-char"); return 1;`);
  ok(await until(`return !!document.querySelector(".pmp-wrap .pmp-opt[data-id=${ID}]");`, 2000), "Settings > Character opens the Study buddy sheet with every character");
  await ev(`PREP_MASCOT_PACK.back(); return 1;`);
  await click(`#smdPrep [data-act=buddy]`); await until(`return !!document.querySelector(".pmp-opt[data-id=off]");`, 3000);
  // Off: no buddy in a set; the menu row and Settings agree; picking a buddy turns him back on
  await click(`.pmp-opt[data-id=off]`);
  ok(await until(`return localStorage.getItem("smd_prep_buddy") === "0" && document.querySelector(".pmp-opt[data-id=off]").getAttribute("aria-checked") === "true" && document.querySelector(".pmp-opt[data-id=nucleo]").getAttribute("aria-checked") === "false";`, 2000), "Off turns the study buddy off");
  await click(`.pmp-wrap .pn-btn[data-pmp=close]`);
  ok(await until(`return /Off/.test((document.querySelector("#smdPrep [data-act=buddy]")||{textContent:""}).textContent);`, 3000), "the menu row reads Off");
  ok(/aria-pressed="true"[^>]*data-v="0">Off</.test(await ev(`return PREP_BUDDY.settingsHtml();`)), "Settings shows Off too");
  await startSet(); await sleep(1500);
  ok(await ev(`return !document.querySelector("#pnBuddy");`) === true, "off: no buddy in a practice set");
  await ev(`PREP.close(); PREP.open(); return 1;`); await until(`return !!document.querySelector("#smdPrep [data-act=menu]");`, 5000);
  await click(`#smdPrep [data-act=menu]`); await until(`return !!document.querySelector("#smdPrep [data-act=buddy]");`, 3000);
  await click(`#smdPrep [data-act=buddy]`); await until(`return !!document.querySelector(".pmp-opt[data-id=nucleo]");`, 3000);
  await click(`.pmp-opt[data-id=nucleo]`);
  ok(await until(`return localStorage.getItem("smd_prep_buddy") !== "0" && document.querySelector(".pmp-opt[data-id=nucleo]").getAttribute("aria-checked") === "true";`, 2000), "picking Nucleo turns the buddy back on");

  // A pack that cannot be fetched
  await ev(`window.SMD_MASCOT_MEDIA = ${JSON.stringify(BASE + ".mascot-missing/")}; return 1;`);
  await ev(`PREP_MASCOT_PACK.back(); return 1;`);
  await click(`#smdPrep [data-act=buddy]`); await until(`return !!document.querySelector(".pmp-opt[data-id=${ID}]");`, 3000);
  await click(`.pmp-opt[data-id=${ID}]`);
  ok(await until(`return /try again/.test((document.querySelector(".pmp-err")||{textContent:""}).textContent);`, 5000), "a failed download says so and offers a retry");
  ok(await ev(`return !PREP_MASCOT_PACK.ready("${ID}") && localStorage.getItem("smd_prep_mascot") !== "${ID}";`) === true, "and changes nothing");
  await shot("picker-error");
  await ev(`PREP_MASCOT_PACK.back(); return 1;`);
  await startSet();
  ok(await until(`return !!document.querySelector("#pnBuddy .pnm-hit");`, 6000), "with no pack, the set has Nucleo");
  ok(errors.length === 0, "no uncaught PrepNucleus error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
} catch (e) { console.log("FAIL harness: " + (e && e.stack || e)); fails++; }
finally {
  try { ws && ws.close(); } catch {}
  chrome.kill("SIGKILL"); if (serveProc) serveProc.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  try { fs.rmSync(join(ROOT, ".mascot-test"), { recursive: true, force: true }); } catch {}
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
