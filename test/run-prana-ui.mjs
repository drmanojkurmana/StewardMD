/* PRANA gap batch (PIM3, basal insulin titration, decremental PEEP, volatile cost) in the real app: searchable,
 * open with source, compute live from the form, and the ICU scores panel suggests PEEP and PIM3 from bedside state.
 * USAGE: node test/run-prana-ui.mjs */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8926/").replace(/\/?$/, "/");
const PORT = 9471, userDir = (process.env.CLAUDE_JOB_DIR || process.env.TMPDIR || "/tmp") + "/prana-ui-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8926"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
const J = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 90; i++) { await sleep(400); if (await ev(`return !!(window.MEDCALC && MEDCALC.openList);`) === true) { ready = true; break; } }
  ok(ready, "app boots (calculators.js loaded, MEDCALC.openList present)");

  const reg = await J(`var L=MEDCALC.list(); var ids={}; L.forEach(function(c){ids[c.id]=c.cat;}); return JSON.stringify({ n:L.length, elts:!!ids.elts, oak:ids.oakland_lgib||"", aldrete:ids.aldrete||"", asa:ids.asa_status||"" });`);
  ok(reg.n >= 550, `Calculators lists core plus added (${reg.n})`);
  ok(reg.elts, "ELTS is in the list");
  ok(!!reg.oak && !!reg.aldrete && !!reg.asa, `added calculators are registered (Oakland ${reg.oak}, Aldrete ${reg.aldrete}, ASA ${reg.asa})`);

  const ids = await J(`var L=MEDCALC.list(),m={};L.forEach(function(c){m[c.id]=c.cat;});return JSON.stringify(m);`);
  for (const id of ["pim3", "basal_titration", "peep_decremental", "volatile_cost"]) ok(!!ids[id], `${id} registered (${ids[id]})`);
  await ev(`MEDCALC.openList(); return 1;`); await sleep(300);
  for (const [q, re] of [["pim3", /PIM3/], ["glargine", /basal insulin/i], ["best peep", /PEEP titration/], ["sevoflurane cost", /Volatile anaesthetic/]]) {
    const s = await J(`var si=document.getElementById("mcSearch"); si.value=${JSON.stringify(q)}; si.dispatchEvent(new Event("input",{bubbles:true})); return JSON.stringify(Array.prototype.map.call(document.querySelectorAll("#mcList .mc-card"),function(c){return c.textContent.trim().slice(0,70);}));`);
    ok(s.some((t) => re.test(t)), `search "${q}" finds it (${s.length} results)`);
  }
  async function fill(id, vals) {
    await ev(`MEDCALC.open(${JSON.stringify(id)}); return 1;`); await sleep(500);
    return J(`var V=${JSON.stringify(vals)}; Object.keys(V).forEach(function(k){ var el=document.getElementById("mc_${id}_"+k); if(!el) return; if(el.type==="checkbox"){ el.checked=!!V[k]; el.dispatchEvent(new Event("change",{bubbles:true})); } else { el.value=V[k]; el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true})); el.dispatchEvent(new Event("input",{bubbles:true})); } }); var b=document.querySelector("#mcCalcView .mc-calc-btn"); if(b) b.click(); var n=document.querySelector("#mcScore_${id} .mc-score-main"), i=document.querySelector("#mcScore_${id} .mc-score-detail"), cv=document.getElementById("mcCalcView"); return JSON.stringify({ num:n&&n.textContent.trim(), info:i&&i.textContent.trim().slice(0,160), src:(cv?cv.textContent:"").indexOf(${JSON.stringify(id === "pim3" ? "Straney" : id === "volatile_cost" ? "Dion" : id === "peep_decremental" ? "Cavalcanti" : "PMC13756361")})>=0 });`);
  }
  let r = await fill("pim3", { sbp: 60, pupils: 1, pao2: 60, fio2: 0.6, be: -10, mv: 1, rec: "0", dx: "vhigh" });
  ok(/97\.7/.test(r.num || "") && r.src, `PIM3 form computes 97.7 with source shown (${JSON.stringify(r)})`);
  r = await fill("basal_titration", { basal: 20, fbg: 160, pdg: 190 });
  ok(/22/.test(r.num || "") && /Increase 10/.test(r.num || ""), `basal titration form gives 22, increase 10 percent (${JSON.stringify(r)})`);
  r = await fill("peep_decremental", { vt: 420, p1: 16, q1: 30, p2: 14, q2: 27, p3: 12, q3: 24, p4: 10, q4: 24 });  // step 5 left blank on purpose
  ok(/12/.test(r.num || ""), `PEEP trial form picks PEEP 12 (${JSON.stringify(r)})`);
  r = await fill("pim3", { sbp: 120, rec: "0", dx: "0" });
  ok(/1\.1/.test(r.num || ""), `PIM3 with no blood gas still scores (1.1) (${JSON.stringify((r.num||"").slice(0,60))})`);
  r = await fill("mpm0_3", { age: 60, gib: 1, med: 1, fullcode: 1, sbp: 1 });
  ok(/10\.3/.test(r.num || ""), `MPM0-III form matches the paper's worked example, 10.3 (${JSON.stringify((r.num||"").slice(0,60))})`);
  r = await fill("volatile_cost", { agent: "sevo", pct: 2, fgf: 2, min: 60, price: 5000, bottle: 250 });
  ok(/262/.test(r.num || ""), `volatile cost form gives Rs 262 (${JSON.stringify(r)})`);
  const icu = await J(`var s=document.createElement("script"); return JSON.stringify({ links: !!window.CALC_LINKS, ards: window.CALC_LINKS ? CALC_LINKS.forText("ARDS on ventilator") : [] });`);
  ok(icu.ards && icu.ards.indexOf("peep_decremental") >= 0, `ICU diagnosis chips: ARDS suggests the PEEP trial (${JSON.stringify(icu.ards)})`);

  // ICU scores panel: suggestions from bedside state, no diagnosis needed
  for (let i = 0; i < 50; i++) { if (await ev(`return !!(window.ICU && ICU.open && ICU.ingestPatient)`) === true) break; await sleep(300); }
  await ev(`try{ if(window.MEDCALC&&MEDCALC.close) MEDCALC.close(); }catch(e){} ["introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); try{localStorage.setItem("smd_icu_groups","0");}catch(e){} return 1;`);
  await ev(`ICU.reset(); ICU.ingestPatient({name:"KIDPT",age:6,sex:"F",bed:"3",diagnosis:"Severe pneumonia"}); ICU.open('overview'); return 1;`); await sleep(1000);
  const kid = await J(`return JSON.stringify({ mpm: !!document.querySelector('[data-icu-act="calc:mpm0_3"]'), pim3: !!document.querySelector('[data-icu-act="calc:pim3"]'), peep: !!document.querySelector('[data-icu-act="calc:peep_decremental"]') });`);
  ok(kid.pim3 && !kid.peep, `ICU: a 6-year-old gets the PIM3 suggestion and no PEEP chip while not ventilated (${JSON.stringify(kid)})`);
  await ev(`ICU.reset(); ICU.ingestPatient({name:"VENTPT",age:58,sex:"M",bed:"4",diagnosis:"Type 2 diabetes mellitus, pneumonia"}); ICU.ingestVentilator({mode:"VC",peep:10,fio2:60}); ICU.open('overview'); return 1;`); await sleep(1000);
  const ad = await J(`var st=ICU.state&&ICU.state(); return JSON.stringify({ vent: st&&st.ventilator, peep: !!document.querySelector('[data-icu-act="calc:peep_decremental"]'), mpm: !!document.querySelector('[data-icu-act="calc:mpm0_3"]'), pim3: !!document.querySelector('[data-icu-act="calc:pim3"]'), basal: !!document.querySelector('[data-icu-act="calc:basal_titration"]') });`);
  ok(ad.vent && +ad.vent.peep === 10 && ad.peep && !ad.pim3, `ICU: a ventilated adult on PEEP 10 gets the PEEP trial and no PIM3 (${JSON.stringify(ad)})`);
  ok(ad.mpm && !kid.mpm, "ICU: an adult gets the MPM0-III suggestion, a child does not");
  ok(!ad.basal, "ICU: the ward glargine titration is not suggested in ICU even with diabetes in the diagnosis");

  console.log(fails === 0 ? "\nALL GREEN: PRANA gap calculators work in the app" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
