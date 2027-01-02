/* Narkē patient audio guide (narke-audio.js) in headless Chrome at phone width (375 x 812). speechSynthesis is stubbed
 * (en-IN and hi-IN voices, each sentence "ends" after 150 ms), so this checks the screen, not a real voice.
 * Flag off: no entry. Flag on: the Test hub lists it, the screen shows the draft line, six languages and three scripts,
 * Play reads sentence by sentence with the highlight and the polite live line moving, Pause stops and keeps the place,
 * Next, Previous and Repeat respond, the speed toggle passes 0.75 to the voice, a language with no voice (Tamil) shows
 * the note and keeps the text, Hindi chrome works, no horizontal scroll, targets of 44 px, no dashes, no uncaught errors.
 * USAGE: PORT=<free port> CHROME_PORT=<free port> node test/run-narke-audio-ui.mjs   (SHOTS=<dir> saves screenshots)
 */
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || 8989) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || 9391), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/narke-audio-chrome-" + PORT;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8987"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [];
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(150); } return false; };
const key = async (k, code, vk, text) => { await call("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text }); await call("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true });
const shot = async (name) => { if (!process.env.SHOTS) return; const r = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); writeFileSync(join(process.env.SHOTS, name + ".png"), Buffer.from(r.result.data, "base64")); };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
const R = `var R=document.getElementById("smdNarke");`;

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  // A fake speech engine: records what it was asked to say, ends each sentence after 150 ms.
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `(function(){
    var said=[], voices=[{lang:"en-IN",name:"E"},{lang:"hi-IN",name:"H"}];
    function U(t){ this.text=t; this.rate=1; this.lang=""; this.voice=null; }
    var cur=null, timer=null;
    window.SpeechSynthesisUtterance=U;
    Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{
      getVoices:function(){return voices;}, addEventListener:function(){}, removeEventListener:function(){},
      speak:function(u){ said.push({text:u.text,rate:u.rate,lang:u.lang}); cur=u; timer=setTimeout(function(){ cur=null; if(u.onend)u.onend({}); },150); },
      cancel:function(){ if(timer)clearTimeout(timer); var u=cur; cur=null; if(u&&u.onerror)u.onerror({error:"interrupted"}); }
    }});
    window.__said=said;
    window.SMD_PREP_VOICE=false;   // keep the real Phonon model out of this screen test, as the PrepNucleus UI tests do
  })();` });
  await call("Page.navigate", { url: BASE });
  await until(`return !!window.NARKE_LOADER;`, 20000);

  // Flag off: loaded, but no entry.
  await ev(`localStorage.removeItem("smd_narke_patient_audio"); NARKE_LOADER.load(); return 1;`);
  ok(await until(`return !!(window.NARKE && NARKE._internal && window.NARKE_AUDIO);`, 20000), "loader brings narke-audio.js");
  ok(await ev(`return !NARKE._sims.some(function(x){return x.id==="patient-audio";}) && !NARKE._patientAudio;`) === true, "flag off (default): the tool is not registered");

  // Flag on: reload.
  await ev(`localStorage.setItem("smd_narke_patient_audio","1"); localStorage.removeItem("smd_narke_audio_prefs"); localStorage.setItem("smd_narke_prefs",JSON.stringify({level:"mbbs",lang:"en",tab:"test"})); return 1;`);
  await call("Page.navigate", { url: BASE });
  await until(`return !!window.NARKE_LOADER;`, 20000); await ev(`NARKE_LOADER.load(); return 1;`);
  ok(await until(`return !!(window.NARKE && NARKE._patientAudio);`, 20000), "flag on: the tool registers");
  await ev(`document.body.className="dark"; document.body.innerHTML='<div id="smdNarke"></div>'; NARKE.open(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=sim][data-s="patient-audio"]');`, 15000), "the Test hub lists Patient audio guide");
  await ev(`document.querySelector('[data-act=sim][data-s="patient-audio"]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('#smdNarke .nka-s').length > 10;`, 10000), "the script loads and is split into sentences");
  ok(await ev(`return /Draft text, awaiting clinical and language review/.test(document.querySelector('.nka-draft').textContent);`) === true, "draft line is shown");
  ok(await ev(`return document.querySelectorAll('[data-act=nka-lang]').length===6 && document.querySelectorAll('[data-act=nka-script]').length===3;`) === true, "six languages and three scripts");
  ok(await ev(`var n=document.querySelector('.nka-now'); return n.getAttribute('aria-live')==='polite' && /Sentence 1 of/.test(n.textContent) && n.querySelector('.nka-cur').textContent.length>10;`) === true, "polite live line shows sentence 1");
  ok(await until(`return document.querySelector('.nka-voice').textContent==="";`, 4000), "English voice found: no voice note");
  ok(await ev(`return [].every.call(document.querySelectorAll('#smdNarke button'), function(b){ return (b.getAttribute('aria-label')||b.textContent).trim().length>0; });`) === true, "every button has an accessible name");
  await shot("audio-en");

  // Play: sentences advance with the highlight. English goes through the app's shared voice (SMD_SPEAK: Phonon on device).
  await ev(`window.__shared=0; if(window.SMD_SPEAK){ var o=SMD_SPEAK.say; SMD_SPEAK.say=function(t,op){ window.__shared++; return o.call(SMD_SPEAK,t,op); }; } return 1;`);
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);
  ok(await ev(`return !!window.SMD_SPEAK && window.__shared===1;`) === true, "English Play goes through SMD_SPEAK, the shared on-device voice");
  ok(await ev(`return window.__said.length===1 && window.__said[0].lang==="en-IN";`) === true, "Play speaks the first sentence at once with an en-IN voice");
  ok(await until(`return +document.querySelector('.nka-s.on').getAttribute('data-i')>=2;`, 5000), "the highlight moves on as sentences end");
  ok(await ev(`return document.querySelector('[data-act=nka-play]').getAttribute('aria-label')==="Pause" && document.querySelector('.nka-s.on').getAttribute('aria-current')==="true";`) === true, "while playing the button says Pause; the sentence has aria-current");
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);
  const at = await ev(`return +document.querySelector('.nka-s.on').getAttribute('data-i');`), n0 = await ev(`return window.__said.length;`);
  await sleep(700);
  ok(await ev(`return +document.querySelector('.nka-s.on').getAttribute('data-i');`) === at && await ev(`return window.__said.length;`) === n0, "Pause stops and keeps the place");
  ok(await ev(`return document.querySelector('[data-act=nka-play]').getAttribute('aria-label')==="Play";`) === true, "after Pause the button says Play");
  await ev(`document.querySelector('[data-act=nka-next]').click(); return 1;`);
  ok(await ev(`return +document.querySelector('.nka-s.on').getAttribute('data-i');`) === at + 1, "Next moves one sentence while paused");
  await ev(`document.querySelector('[data-act=nka-prev]').click(); document.querySelector('[data-act=nka-prev]').click(); return 1;`);
  ok(await ev(`return +document.querySelector('.nka-s.on').getAttribute('data-i');`) === at - 1, "Previous moves back");
  await ev(`document.querySelector('[data-act=nka-rate][data-r="0.75"]').click(); document.querySelector('[data-act=nka-again]').click(); return 1;`);
  ok(await ev(`var s=window.__said[window.__said.length-1]; return s.rate===0.75 && s.text===document.querySelector('.nka-s.on').textContent;`) === true, "Repeat reads the current sentence again at 0.75x");
  ok(await ev(`return document.querySelector('[data-act=nka-rate][data-r="0.75"]').getAttribute('aria-pressed');`) === "true", "speed toggle shows 0.75x pressed");
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);

  // Hindi script.
  await ev(`document.querySelector('[data-act=nka-lang][data-l=hi]').click(); return 1;`);
  ok(await until(`return document.querySelector('.nka-text').getAttribute('lang')==="hi" && /।$/.test(document.querySelector('.nka-s').textContent);`), "Hindi script: lang=hi, sentences end with the danda");
  ok(await ev(`return document.activeElement && document.activeElement.getAttribute('data-l');`) === "hi", "focus stays on the language button after the switch");
  const sh0 = await ev(`return window.__shared;`);
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);
  ok(await ev(`return window.__said[window.__said.length-1].lang;`) === "hi-IN", "Hindi uses the hi-IN voice");
  ok(await ev(`return window.__shared;`) === sh0, "Hindi does not go through the English-only shared voice");
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);

  // Tamil: no voice on this "phone".
  await ev(`document.querySelector('[data-act=nka-lang][data-l=ta]').click(); return 1;`);
  ok(await until(`return /no Tamil voice/.test(document.querySelector('.nka-voice').textContent);`, 4000), "Tamil without a voice: the note names the language and how to add it");
  const before = await ev(`return window.__said.length;`);
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);
  ok(await ev(`return window.__said.length;`) === before && await ev(`return document.querySelectorAll('.nka-s').length > 10;`) === true, "with no voice, Play says nothing and the text stays");
  ok(await ev(`return document.querySelector('[data-act=nka-play]').disabled && document.querySelector('[data-act=nka-again]').disabled;`) === true, "with no voice, Play and Repeat are disabled");
  await shot("audio-ta-novoice");

  // Script switch and phone-width checks.
  await ev(`document.querySelector('[data-act=nka-lang][data-l=en]').click(); return 1;`);
  await until(`return document.querySelector('.nka-voice').textContent==="";`, 4000);
  await ev(`document.querySelector('[data-act=nka-script][data-s="fasting-child"]').click(); return 1;`);
  ok(await until(`return /1 hour before/.test(document.querySelector('.nka-text').textContent);`), "fasting for children loads");
  // The engine's root box itself can measure wider than the viewport; what matters is that nothing inside it overflows.
  const sw = await ev(`var o=[]; [].forEach.call(document.querySelectorAll("#smdNarke .nka-view *, #smdNarke .nka-foot *"), function(e){ var r=e.getBoundingClientRect(); if (r.width && (r.right>375.5 || r.left<-0.5)) o.push((e.className||e.tagName)+" "+Math.round(r.left)+"-"+Math.round(r.right)); }); var v=document.querySelector(".nka-view"); return document.documentElement.scrollWidth<=375 && v.scrollWidth<=v.clientWidth && !o.length ? true : o.slice(0,6).join(" ; ");`);
  ok(sw === true, "no horizontal scroll at 375 px" + (sw === true ? "" : ": " + sw));
  const tb = await ev(`var bad=[].filter.call(document.querySelectorAll('#smdNarke .nka-view button, #smdNarke .nka-foot button'), function(b){ return b.offsetWidth && !(b.offsetHeight>=44 && b.offsetWidth>=44); }).map(function(b){var r={width:b.offsetWidth,height:b.offsetHeight}; return (b.getAttribute('data-act')||b.className)+" "+Math.round(r.width)+"x"+Math.round(r.height);}); return bad.length ? bad.join(";") : true;`);
  // offsetWidth/offsetHeight: layout size, unaffected by the engine's screen transitions (a scaled root shrinks the rects).
  ok(tb === true, "tool buttons are at least 44 px" + (tb === true ? "" : ": " + tb));

  // Hindi chrome.
  await ev(`document.querySelector('[data-act=lang]').click(); return 1;`);
  ok(await until(`return /ड्राफ़्ट/.test(document.querySelector('.nka-draft').textContent) && /वाक्य/.test(document.querySelector('.nka-count').textContent);`), "Hindi app language: chrome in Hindi");
  await ev(`document.querySelector('[data-act=lang]').click(); return 1;`);
  await shot("audio-child");

  // Light theme renders; back leaves and stops speech.
  await ev(`document.body.className=""; return 1;`);
  ok(await ev(`return getComputedStyle(document.querySelector('.nka-now')).backgroundColor !== "rgba(0, 0, 0, 0)";`) === true, "light theme paints the reading card");
  await shot("audio-light");
  await ev(`document.querySelector('[data-act=nka-play]').click(); return 1;`);
  const n1 = await ev(`return window.__said.length;`);
  await ev(`document.querySelector('.sp-back').click(); return 1;`);
  await sleep(600);
  ok(await ev(`return !document.querySelector('.nka-view') && window.__said.length;`) === n1, "Back leaves the screen and stops reading");

  const txt = await ev(`return document.getElementById("smdNarke").innerText;`); 
  await ev(`document.querySelector('[data-act=sim][data-s="patient-audio"]').click(); return 1;`);
  await until(`return document.querySelectorAll('.nka-s').length > 5;`);
  const t2 = await ev(`return document.getElementById("smdNarke").innerText;`), dm = /[\s\S]{0,40}[\u2013\u2014][\s\S]{0,40}/.exec(t2 + txt);
  ok(!dm, "no em or en dash on screen" + (dm ? ": " + dm[0] : ""));
  ok(errors.length === 0, "no uncaught errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails === 0 ? "\nALL GREEN: Narkē patient audio guide" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
