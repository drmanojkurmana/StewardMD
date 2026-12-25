// test/run-tokos-ui.mjs
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url));
const CLINIC = JSON.parse(readFileSync(join(HERE, "..", "tokos/clinic.json"), "utf8")), EM = CLINIC.emergencies.length, QR = CLINIC.quick.length;
// BASE (a running server) or PORT (the server this harness starts) and CHROME_PORT override the defaults, so parallel sessions do not collide.
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || 8997) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || 9398), userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/tokos-ui-chrome-" + PORT;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8997"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId; const errors = [];
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const until = async (e, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(200); } return false; };
const key = async (k, code, vk, text) => { await call("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text }); await call("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
// Page-side bodies for the Clinic: only what the user can see counts (the home also holds hidden emergency cards for its search).
const SEEN = `function seen(q){return [].filter.call(document.querySelectorAll(q),function(x){var r=x.getBoundingClientRect(); return r.width > 0 && r.height > 0})} `;
const HOME = SEEN + `return seen('button.tcl-sos[data-act=tclsos]').length === 1 && document.querySelector('.ln-tabs [data-t=clinic]').getAttribute('aria-pressed') === 'true';`;
const EMLIST = SEEN + `return seen('.tcl-sosgrid [data-act=tclem]').length === ${EM};`;
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };

try {
  let ver, t = 0; while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }   // up to 60 s: a cold CI Chrome can take over 12
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  // Tokós loads lazily (tokos-loader.js): load the engine and Tokós files first, then drive the module.
  await until(`return !!window.TOKOS_LOADER;`, 15000); await ev(`TOKOS_LOADER.load(); return 1;`);
  ok(await until(`return !!(window.SPECIALTY_CORE && window.SPECIALTY_DATA && window.SPECIALTY_STAGE && window.TOKOS_CTG && window.TOKOS && !!TOKOS._internal);`, 15000), "engine core/data/stage and the CTG clinic load on demand");

  await ev(`try{localStorage.removeItem("smd_tokos_v1");localStorage.removeItem("smd_tokos_prefs");}catch(e){} document.body.innerHTML='<div id="smdTokos"></div>'; return 1;`);
  await ev(`TOKOS.open(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=pick][data-t=test]');`, 10000), "first open asks Learn or Test");
  await ev(`document.querySelector('[data-act=pick][data-t=test]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=clinic][data-t=ctg]');`, 10000), "hub renders the CTG clinic entry");

  await ev(`document.querySelector('[data-act=clinic]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('tokTrace');`), "clinic opens with a trace image");
  ok(await ev(`return document.getElementById('tokTrace').getAttribute('data-src').endsWith('.svg');`) === true, "trace is an SVG");

  await ev(`[].forEach.call(document.querySelectorAll('.tok-q'),function(f){f.querySelector('[data-act=ans]').click();}); return 1;`);
  await ev(`document.querySelector('[data-act=reveal]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('.tok-reveal');`), "reveal screen renders");
  ok(await ev(`var b=document.querySelectorAll('.tok-block'); return b.length===2;`) === true, "trace features and real outcome are two separate blocks (Review Focus)");

  // Spent-trial gate: must not fetch when the trial is already used.
  // The app's own background calls (analytics, device check) can land in this window on a cold run, so they are not
  // counted: only a Tokós file (tokos-loader.js BASE) would mean the gate let the clinic load.
  await ev(`localStorage.setItem("smd_tokos_v1", JSON.stringify({v:1,cards:{},conf:{},days:{},trials:{"clinic.ctg":1}})); localStorage.setItem("smd_tokos_prefs", JSON.stringify({level:"resident",lang:"en",tab:"test"})); TOKOS.close(); TOKOS.open(); return 1;`);
  await until(`return !!document.querySelector('[data-act=clinic][data-t=ctg]');`);
  let paywallShown = false;
  await ev(`window.__fc = []; var of = window.fetch; window.fetch = function(u){ u = u || ""; if (/tokos/i.test(String(u.url||u))) window.__fc.push(String(u.url||u)); return of.apply(this, arguments); }; return 1;`);
  await ev(`window.SMD_PRO_NOTICE = { show: function(){ window.__paywall = true; } }; return 1;`);
  await ev(`document.querySelector('[data-act=clinic]').click(); return 1;`);
  paywallShown = await ev(`return !!window.__paywall;`);
  ok(paywallShown === true, "spent trial hits the paywall (checked before any fetch)");
  const fetched = await ev(`return window.__fc.join(" ");`);
  ok(fetched === "", "spent trial fires no new Tokós fetch " + fetched);
  ok(await ev(`return !document.querySelector('.tok-clinic-view');`) === true, "spent trial does not open the clinic");

  // MBBS: 5 questions; submit disabled until all answered
  await ev(`localStorage.removeItem("smd_tokos_v1"); localStorage.setItem("smd_tokos_prefs", JSON.stringify({level:"mbbs",lang:"en",tab:"test"})); TOKOS.close(); TOKOS.open(); return 1;`);
  await until(`return !!document.querySelector('[data-act=clinic]');`);
  // Re-rendering the same view keeps focus on the control that caused it (not the back button)
  await ev(`document.querySelector('[data-act=lang]').focus(); return 1;`); await key("Enter", "Enter", 13, "\r");
  ok(await until(`return document.documentElement && document.querySelector('#smdTokos').getAttribute('lang') === 'hi';`), "language toggle works from the keyboard");
  ok(await ev(`return document.activeElement && document.activeElement.getAttribute('data-act') === 'lang';`) === true, "focus stays on the language toggle after it re-renders");
  await key("Enter", "Enter", 13, "\r");
  ok(await until(`return !document.querySelector('#smdTokos').hasAttribute('lang');`), "language toggles back to English");
  // Same tick as the click: the trace (and syncCal) has not mounted yet, so this reads the first markup.
  const steps0 = await ev(`document.querySelector('[data-act=clinic]').click(); return [].map.call(document.querySelectorAll('[data-act=nudge]'), function(b){ return b.getAttribute('aria-label') + '|' + b.textContent; }).join(';');`);
  ok(steps0 === "Move line 1 down 1 bpm|\u22121bpm;Move line 1 up 1 bpm|+1bpm", "caliper steppers carry text and an aria-label in the first markup: " + steps0);
  ok(await until(`return document.querySelectorAll('.tok-q').length === 5;`), "MBBS checklist has 5 questions");
  ok(await ev(`return document.querySelector('[data-act=reveal]').disabled;`) === true, "submit disabled until every question is answered");

  // Calipers read the same before and after zoom (drag in screen space, measured in viewBox units)
  ok(await until(`return !!(TOKOS._cal && document.getElementById('tokTrace'));`), "calipers attached to the inline trace");
  ok(await ev(`var t=document.getElementById('tokCalOut').textContent; return !/Range|Span/.test(t) && /Drag a line/.test(t);`) === true, "calipers start neutral: a prompt, no verdict, before the learner measures");
  ok(await ev(`var L=TOKOS._st.session.list[TOKOS._st.session.i].c.layout, s=TOKOS._cal.state(); return Math.abs(s.y1-TOKOS_CALIPERS.yForBpm(L,160))>1 && Math.abs(s.y2-TOKOS_CALIPERS.yForBpm(L,110))>1;`) === true, "calipers do not start on the 110/160 band");
  // Keyboard only: line 1 stepper, focus + Enter three times
  await ev(`document.querySelector('[data-act=nudge][data-d="1"]').focus(); return 1;`);
  for (let i = 0; i < 3; i++) await key("Enter", "Enter", 13, "\r");
  const rk = await ev(`return document.getElementById('tokCalOut').textContent;`);
  ok(/^Range: 19 bpm/.test(rk), "keyboard stepper (focus + Enter) moves line 1 and updates the readout: " + rk);
  ok(await ev(`return document.querySelector('[data-act=nudge][data-d="1"]').getAttribute('aria-label') === 'Move line 1 up 1 bpm';`) === true, "stepper carries a localized aria-label");
  const drag = async (key, bpm) => ev(`var svg=document.getElementById('tokTrace'), K=TOKOS_CALIPERS, L=TOKOS._st.session.list[TOKOS._st.session.i].c.layout;
    var hit=[].filter.call(svg.querySelectorAll('.tk-cal-hit'),function(h){return h.getAttribute('data-key')==='${key}';})[0];
    var m=svg.getScreenCTM(), from=svg.createSVGPoint(); from.x=L.padL+L.plotW/2; from.y=+hit.getAttribute('y1'); from=from.matrixTransform(m);
    var to=svg.createSVGPoint(); to.x=from.x; to.y=K.yForBpm(L,${bpm}); to=to.matrixTransform(m);
    function pe(t,p){ hit.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:7,clientX:p.x,clientY:p.y})); }
    pe('pointerdown',from); pe('pointermove',{x:from.x,y:to.y}); pe('pointerup',{x:from.x,y:to.y}); return document.getElementById('tokCalOut').textContent;`);
  await drag("y1", 160); const r1 = await drag("y2", 110);
  await ev(`TOKOS._stage.zoomBy(3); return 1;`); await sleep(300);
  await drag("y1", 160); const r2 = await drag("y2", 110);
  ok(/Range: 5[0-1] bpm/.test(r1) && r1 === r2, "caliper reads ~50 bpm at zoom 1 and zoom 3: " + r1 + " | " + r2);

  // Answering keeps the mounted trace (no refetch, same node)
  await ev(`window.__svgNode = document.getElementById('tokTrace'); return 1;`);
  await ev(`document.querySelector('.tok-q [data-act=ans]').click(); return 1;`);
  ok(await ev(`return document.getElementById('tokTrace') === window.__svgNode;`) === true, "answering a question keeps the mounted trace SVG");

  // Grading writes an FSRS card under the level's deck key
  await ev(`[].forEach.call(document.querySelectorAll('.tok-q'),function(f){f.querySelector('[data-act=ans]').click();}); return 1;`);
  await ev(`document.querySelector('[data-act=reveal]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('.tok-concord');`), "concordance table shows after submit");
  ok(await ev(`var s=JSON.parse(localStorage.getItem('smd_tokos_v1')); return Object.keys(s.cards).some(function(k){return k.indexOf('ctg.mbbs:')===0;});`) === true, "FSRS card saved under ctg.mbbs");
  ok(await ev(`return document.querySelectorAll('.tok-why li').length >= 1;`) === true, "rationale shown");
  ok(await ev(`return !/undefined|NaN/.test(document.querySelector('.tok-reveal').textContent);`) === true, "reveal shows no undefined or NaN");

  // Hindi: labels translate, clinical numbers stay ASCII
  await ev(`TOKOS._st.prefs.lang='hi'; TOKOS._render(); return 1;`);
  ok(await ev(`var t=document.querySelector('.tok-reveal').textContent; return /pH: \\d\\.\\d+/.test(t) && !/[\\u0966-\\u096F]/.test(t);`) === true, "Hindi reveal keeps pH as ASCII digits");
  ok(await ev(`var t=document.querySelector('.tok-reveal').textContent; return /जन्म का वज़न/.test(t) && !/Weight|Baseline:/.test(t);`) === true, "Hindi reveal labels are translated (R17)");
  await ev(`TOKOS._st.prefs.lang='en'; TOKOS._render(); return 1;`);

  // Escape unwinds one layer: reveal -> hub, then hub -> closed
  // app.js closes its modals on every Escape; this harness wiped <body>, so give it the stubs it expects.
  await ev(`(typeof MODAL_IDS !== 'undefined' ? MODAL_IDS : []).concat('modalBackdrop').forEach(function(id){ if(!document.getElementById(id)){ var d=document.createElement('div'); d.id=id; d.hidden=true; document.body.appendChild(d); } }); document.activeElement && document.activeElement.blur && document.activeElement.blur(); return 1;`);
  await key("Escape", "Escape", 27);
  ok(await until(`return TOKOS.isOpen() && TOKOS._st.view === 'hub' && !!document.querySelector('[data-act=clinic][data-t=ctg]');`, 3000), "Escape from the reveal returns to the hub");
  await key("Escape", "Escape", 27);
  ok(await until(`return !TOKOS.isOpen();`, 3000), "Escape from the hub closes Tokós");
  await ev(`TOKOS.open(); return 1;`);
  await until(`return !!document.querySelector('[data-act=clinic]');`);

  // Offline: failed load shows an error with Try again, and recovers
  await ev(`window.__f=window.fetch; window.fetch=function(){return Promise.reject(new Error('offline'));}; TOKOS._st.cfg=null; TOKOS._st.loading=null; TOKOS.close(); TOKOS.open(); return 1;`);
  ok(await until(`return !!document.querySelector('.sp-err [data-act=retry]');`), "offline load shows Try again");
  await ev(`window.fetch=window.__f; document.querySelector('[data-act=retry]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=clinic]');`), "Try again recovers");

  // A fetched SVG with anything scriptable is refused and the trace error with Try again shows instead
  await ev(`localStorage.removeItem("smd_tokos_v1"); TOKOS.close(); TOKOS.open(); return 1;`);
  await until(`return !!document.querySelector('[data-act=clinic]');`);
  await ev(`document.querySelector('[data-act=clinic]').click(); return 1;`);
  await until(`return !!TOKOS._cal;`);
  await ev(`var c=TOKOS._st.session.list[0].c; window.__good=TOKOS._st.svg[c.svg]; TOKOS._st.svg[c.svg]='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" onclick="window.__pwn=1"/></svg>'; TOKOS._render(); return 1;`);
  ok(await until(`return !!document.querySelector('.tok-err-trace [data-act=retrace]');`), "an SVG with an on* attribute is refused (trace error + Try again)");
  await ev(`var c=TOKOS._st.session.list[0].c; TOKOS._st.svg[c.svg]=window.__good; document.querySelector('[data-act=retrace]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('tokTrace');`), "Try again mounts the trace");

  // question bank: search reads only the index file (search.json) and shows previews; a topic loads when a result opens; the exam holds two topic files at a time.
  const bankBytes = `var r=performance.getEntriesByType('resource').filter(function(e){return /decks\\/mcq\\//.test(e.name)}); return JSON.stringify({n:r.length,bytes:r.reduce(function(a,e){return a+(e.encodedBodySize||e.decodedBodySize||0)},0),files:r.map(function(e){return e.name.split('/').pop().split('?')[0]})});`;
  await ev(`try{localStorage.setItem("smd_tokos_v1",JSON.stringify({}));}catch(e){} document.body.innerHTML='<div id="smdTokos"></div>'; performance.clearResourceTimings(); TOKOS.open(); return 1;`);
  await until(`return !!document.querySelector('[data-act=pick][data-t=test]') || !!document.querySelector('[data-act=bank]');`);
  await ev(`var p=document.querySelector('[data-act=pick][data-t=test]'); if(p)p.click(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=bank]');`), "hub lists the question bank");
  await ev(`document.querySelector('[data-act=bank]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('mcqSearch');`, 10000), "bank opens with a search box");
  const heap0 = await ev(`return performance.memory ? performance.memory.usedJSHeapSize : 0;`);
  await ev(`performance.clearResourceTimings(); var i=document.getElementById('mcqSearch'); i.value='eclampsia'; i.dispatchEvent(new Event('input')); return 1;`);
  ok(await until(`return document.querySelectorAll('#mcqResults .mcq-hit').length > 0 && !/topics loaded/.test(document.getElementById('mcqSearchS').textContent);`, 30000), "search lists hits");
  const sm = JSON.parse(await ev(bankBytes)), heap1 = await ev(`return performance.memory ? performance.memory.usedJSHeapSize : 0;`);
  console.log(`METRIC search "eclampsia": ${sm.n} bank files, ${sm.bytes} bytes fetched (${sm.files.join(", ")}), heap ${heap0} -> ${heap1} (${heap1 - heap0})`);
  ok(sm.files.length === 1 && sm.files[0] === "search.json", "search fetched only search.json");
  ok(await ev(`return document.querySelectorAll('#mcqResults .mcq-hit .sp-small').length === document.querySelectorAll('#mcqResults .mcq-hit').length;`) === true, "each hit shows its topic");
  await ev(`performance.clearResourceTimings(); document.querySelector('#mcqResults .mcq-hit').click(); return 1;`);
  ok(await until(`return !!document.getElementById('mcqStem');`, 15000), "opening a result loads its topic and shows the question");
  const om = JSON.parse(await ev(bankBytes));
  console.log(`METRIC open result: ${om.n} file(s), ${om.bytes} bytes (${om.files.join(", ")})`);
  ok(om.n === 1 && om.files[0] !== "search.json", "opening a result fetched one topic file");
  // exam: Pro gate first, then at most two topic files held at a time
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=mcqmode][data-m=exam]');`, 10000), "back to the bank");
  await ev(`performance.clearResourceTimings(); return 1;`);
  await ev(`document.querySelector('[data-act=mcqmode][data-m=exam]').click(); return 1;`);
  await ev(`document.querySelector('[data-act=mcqstart]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('mcqStem') || !!document.querySelector('.sp-pro, [data-act=paywall], .sp-sheet');`, 30000), "the exam starts or meets its Pro gate");
  const gated = await ev(`return !document.getElementById('mcqStem');`), xm = JSON.parse(await ev(bankBytes));
  if (gated) ok(xm.n === 0, "Pro gate: nothing fetched before the gate opens");
  else {
    console.log(`METRIC exam: ${xm.n} topic files, ${xm.bytes} bytes; cached topics after: ${await ev(`return Object.keys(TOKOS._mcq.items).length;`)}`);
    ok(await ev(`return TOKOS._mcq.run.exam && TOKOS._mcq.run.items.length === 30;`) === true, "exam drew 30 questions");
    ok(await ev(`return Object.keys(TOKOS._mcq.items).length <= 1;`) === true, "exam topics are not kept in memory");
  }

  // Clinic: the bedside tab beside Learn and Test (tokos-clinic.js, tokos/clinic.json).
  await ev(`try{localStorage.removeItem("smd_tokos_prefs");localStorage.removeItem("smd_tokos_clinic");}catch(e){} document.body.innerHTML='<div id="smdTokos"></div>'; TOKOS.open(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=pick][data-t=clinic]');`, 10000), "first open offers Clinic beside Learn and Test");
  await ev(`document.querySelector('[data-act=pick][data-t=clinic]').click(); return 1;`);
  ok(await until(HOME, 10000), "Clinic opens with the Emergency button");
  ok(await ev(SEEN + `return seen('[data-act=tclem]').length;`) === 0, "the emergency cards stay behind the Emergency button");
  await ev(`document.querySelector('[data-act=tclsos]').click(); return 1;`);
  ok(await until(EMLIST, 10000), "Emergency shows every emergency card");
  ok(await ev(`var h=document.documentElement.scrollWidth, r=document.querySelector('.tcl-sosgrid').getBoundingClientRect(); return r.right <= 390 && h <= 390;`) === true, "the emergency cards have no sideways scroll at 390 px");
  await ev(`document.body.classList.add('dark'); document.querySelector('[data-act=lang]').click(); document.querySelector('[data-act=lang]').click(); return 1;`);
  ok(await until(EMLIST, 10000) && await ev(`var c=[].slice.call(document.querySelectorAll('.tcl-dark .tcl-sosgrid .tcl-em')); return c.length === ${EM} && c.every(function(x){return x.getBoundingClientRect().right <= 390 && x.querySelector('b').getBoundingClientRect().bottom <= x.querySelector('.tcl-em-tx > span').getBoundingClientRect().top + 1});`) === true, "in dark mode the emergency cards fit 390 px, each title above its line");
  await ev(`document.body.classList.remove('dark'); document.querySelector('[data-act=lang]').click(); document.querySelector('[data-act=lang]').click(); return 1;`);
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(HOME, 10000), "back from Emergency to Clinic");
  ok(await ev(`return document.querySelectorAll('.ln-tabs [data-act=tab]').length === 3 && document.querySelector('.ln-tabs [data-t=clinic]').getAttribute('aria-pressed') === 'true';`) === true, "three tabs, Clinic pressed");
  ok(await ev(`return document.querySelectorAll('[data-act=tcltool]').length >= 10 && document.querySelectorAll('[data-act=tclref]').length === ${QR} && document.querySelectorAll('.tcl [data-act=exopen]').length === 4;`) === true, "calculators, quick references and explorers are listed");
  ok(await ev(`var h=document.documentElement.scrollWidth, r=document.querySelector('.tcl').getBoundingClientRect(); return r.right <= 390 && h <= 390;`) === true, "no sideways scroll at 390 px");
  // LMP 70 days before today: 10 weeks 0 days, EDD 210 days after today (local dates, as the screen uses).
  await ev(`function f(x){return x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)+'-'+('0'+x.getDate()).slice(-2)} var n=new Date(), a=new Date(n.getFullYear(),n.getMonth(),n.getDate()-70), e=new Date(n.getFullYear(),n.getMonth(),n.getDate()+210); window.__edd=e.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][e.getMonth()]+' '+e.getFullYear(); var i=document.getElementById('tclLmp'); i.value=f(a); i.dispatchEvent(new Event('change')); return 1;`);
  ok(await until(`var t=document.getElementById('tclDateOut').textContent; return /10 weeks 0 days/.test(t) && t.indexOf(window.__edd) >= 0;`), "LMP gives gestational age and the EDD");
  ok(await until(`var b=document.querySelector('.tcl-duebtn'); return !!b && /First contact/.test(b.textContent) && !!document.querySelector('.sp-rows .tcl-due');`), "at 10 weeks the first contact is due now, on the dates box and in the visit list");
  await ev(`document.querySelector('.tcl-duebtn').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('.tcl-items li').length >= 6 && !!document.querySelector('.tcl-due-b') && document.querySelectorAll('.sp-sources a[target=_blank]').length >= 2;`), "the visit card lists what is due, marked due, with its references");
  await ev(`document.querySelector('[data-act=tclevery]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('.tcl-tick input[type=checkbox]').length >= 8;`), "the every-visit checklist opens with tick boxes");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(`return document.querySelectorAll('[data-act=tclprob]').length >= 15 && !!document.querySelector('[data-act=tclmec]');`, 10000), "back on Clinic: the by-problem list and the contraception table are listed");
  await ev(`document.querySelector('[data-act=tclmec]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('.tcl-mec tr').length === 6;`), "contraception by condition shows all six methods");
  await ev(`var s=document.getElementById('tclMec'); s.value='htn_severe'; s.dispatchEvent(new Event('change')); return 1;`);
  ok(await until(`var r=document.querySelectorAll('.tcl-mec tr'); return r.length === 6 && r[5].className === 'tcl-b-danger' && /4/.test(r[5].textContent) && r[0].className === 'tcl-b-normal';`), "severe hypertension: copper IUD 1, combined methods 4");
  ok(await ev(`var h=document.documentElement.scrollWidth; return h <= 390;`) === true, "the contraception table has no sideways scroll at 390 px");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(HOME, 10000), "back on Clinic");
  await ev(`document.querySelector('[data-act=tclsos]').click(); return 1;`);
  await until(EMLIST, 10000);
  await ev(`document.querySelector('.tcl-sosgrid [data-act=tclem][data-t=arrest]').click(); return 1;`);
  ok(await until(`return /uterine displacement/.test(document.getElementById('smdTokos').textContent) && !!document.querySelector('[data-act=tcldrill][data-t=collapse]');`), "maternal cardiac arrest card, linked to the collapse drill");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(EMLIST, 10000), "back from the arrest card to the Emergency list");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(HOME, 10000), "back from the Emergency list to Clinic");
  await ev(`var q=document.getElementById('tclQ'); q.value='carboprost'; q.dispatchEvent(new Event('input')); return 1;`);
  ok(await ev(`var v=[].filter.call(document.querySelectorAll('.tcl [data-k]'),function(x){return !x.hidden}); return v.length >= 1 && !!document.querySelector('[data-act=tclem][data-t=pph]') && !document.querySelector('[data-act=tclem][data-t=pph]').closest('[hidden]') && v.every(function(x){return /carboprost/i.test(x.getAttribute('data-k'))});`) === true, "searching a drug finds the emergency that uses it");
  // Every emergency is found by its own title, as a card the user can see and tap (they are no longer listed on the home).
  ok(await ev(SEEN + `var miss=${JSON.stringify(CLINIC.emergencies.map((e) => [e.id, e.title]))}.filter(function(e){var q=document.getElementById('tclQ'); q.value=e[1]; q.dispatchEvent(new Event('input')); return seen('.tcl-grid [data-act=tclem][data-t="'+e[0]+'"]').length !== 1 || !document.getElementById('tclNone').hidden}); return miss.map(String).join(' | ');`) === "", "searching any emergency by name shows its card");
  await ev(`var q=document.getElementById('tclQ'); q.value='zzzqqq'; q.dispatchEvent(new Event('input')); return 1;`);
  ok(await ev(`return !document.getElementById('tclNone').hidden;`) === true, "a search with no hits says so");
  await ev(`var q=document.getElementById('tclQ'); q.value=''; q.dispatchEvent(new Event('input')); return 1;`);
  ok(await ev(SEEN + `return seen('[data-act=tclem]').length;`) === 0 && await ev(HOME) === true, "clearing the search puts the emergency cards away again");
  await ev(`var q=document.getElementById('tclQ'); q.value='carboprost'; q.dispatchEvent(new Event('input')); document.querySelector('.tcl-grid [data-act=tclem][data-t=pph]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('.tcl-steps li').length >= 4 && document.querySelectorAll('.tcl-drug').length >= 5 && document.querySelectorAll('.sp-sources a[target=_blank]').length >= 2;`), "PPH card shows steps, doses and its references");
  ok(await ev(`return !/\bSources?\b/.test(document.getElementById('smdTokos').textContent);`) === true, "the card says Reference, never Source");
  ok(await ev(`return document.querySelectorAll('.tcl-drug [data-act=tclcopy]').length === document.querySelectorAll('.tcl-drug').length;`) === true, "every dose has a copy button");
  await ev(`document.querySelector('[data-act=tcldrill][data-t=pph]').click(); return 1;`);
  ok(await until(`return TOKOS._st.view === 'drill';`, 10000), "Practise the drill opens the PPH drill");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(`return !!document.querySelector('.tcl-steps');`, 10000), "back from the drill returns to the PPH card");
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(HOME, 10000) && await ev(SEEN + `return document.getElementById('tclQ').value === 'carboprost' && seen('.tcl-grid [data-act=tclem][data-t=pph]').length === 1;`) === true, "back from the card returns to Clinic, with the search still there");
  await ev(`var q=document.getElementById('tclQ'); q.value=''; q.dispatchEvent(new Event('input')); return 1;`);
  await ev(`document.querySelector('[data-act=tclref][data-t=gdm]').click(); return 1;`);
  ok(await until(`return document.querySelectorAll('.tcl-table tr').length >= 5;`), "a quick reference opens as a table");
  // Drug finder on the app's drug database, and the patient board kept on this phone only.
  await ev(`TOKOS.back(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=tcldrugs]') && !!document.querySelector('[data-act=tclboard]');`, 10000), "Clinic lists the drug finder and the patient board");
  await ev(`document.querySelector('[data-act=tcldrugs]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('tclDq') && document.querySelectorAll('.tcl-chips .tcl-chip').length >= 20;`), "the drug finder opens with a search box and common pregnancy drugs");
  await ev(`TOKOS.back(); return 1;`);
  await until(`return !!document.querySelector('[data-act=tclboard]');`, 10000);
  await ev(`try{localStorage.removeItem('smd_tokos_board');}catch(e){} document.querySelector('[data-act=tclboard]').click(); return 1;`);
  ok(await until(`return !!document.getElementById('tclBform');`), "the patient board opens with its form");
  await ev(`function f(x){return x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)+'-'+('0'+x.getDate()).slice(-2)} var n=new Date(); document.getElementById('tclBl').value='Bed 4'; document.getElementById('tclBd').value=f(new Date(n.getFullYear(),n.getMonth(),n.getDate()-252)); document.getElementById('tclBform').dispatchEvent(new Event('submit',{cancelable:true})); return 1;`);
  ok(await until(`var t=document.getElementById('smdTokos').textContent; return /Bed 4/.test(t) && /36 weeks/.test(t) && JSON.parse(localStorage.getItem('smd_tokos_board')).items.length === 1;`), "a board entry shows its gestational age and stays on this phone");
  ok(await ev(`return document.documentElement.scrollWidth <= 390;`) === true, "the board has no sideways scroll at 390 px");
  await ev(`document.querySelector('[data-act=tclbclear]').click(); return 1;`);
  ok(await until(`return JSON.parse(localStorage.getItem('smd_tokos_board')).items.length === 0;`), "Clear empties the board");
  await ev(`TOKOS.back(); TOKOS.close(); document.body.innerHTML='<div id="smdTokos"></div>'; TOKOS.open(); return 1;`);
  ok(await until(HOME, 10000), "Clinic is remembered as the last tab");
  // With the fourth round switched off there is no Emergency button: the cards must be on the home itself.
  await ev(`TOKOS.close(); localStorage.setItem("smd_tokos_clinic_x","0"); document.body.innerHTML='<div id="smdTokos"></div>'; TOKOS.open(); return 1;`);
  ok(await until(SEEN + `var n=seen('.tcl-grid [data-act=tclem]').length; return n > 0 && n === document.querySelectorAll('.tcl-grid [data-act=tclem]').length && !document.querySelector('[data-act=tclsos]');`, 10000), "without the Emergency button, the emergency cards are on the Clinic home");
  await ev(`localStorage.removeItem("smd_tokos_clinic_x"); return 1;`);
  await ev(`TOKOS.close(); localStorage.setItem("smd_tokos_clinic","0"); document.body.innerHTML='<div id="smdTokos"></div>'; TOKOS.open(); return 1;`);
  ok(await until(`return !!document.querySelector('[data-act=tab][data-t=test][aria-pressed=true]') && !document.querySelector('[data-t=clinic]');`, 10000), "switched off, Clinic is gone and the hub falls back to Test");
  await ev(`TOKOS.close(); localStorage.removeItem("smd_tokos_clinic"); return 1;`);

  ok(errors.length === 0, "no uncaught Tokós errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails === 0 ? "\nALL GREEN" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
