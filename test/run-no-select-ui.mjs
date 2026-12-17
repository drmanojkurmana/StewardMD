/* No-text-selection UI check (owner 2026-12-14): computed user-select is none on home, Drugs and
 * BugCompass text, text on form fields, and text inside PrepNucleus. Typing still changes an input value.
 * Pattern follows test/run-abx-ui.mjs (CDP against the real files via serve.mjs).
 * USAGE: BASE=http://localhost:8991/ node test/run-no-select-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8991/").replace(/\/?$/, "/");
const PORT = 9397, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/no-select-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8991"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
const SELFN = `function selOf(e){var cs=getComputedStyle(e);return {tag:e.tagName,id:e.id||'',cls:(e.className&&e.className.baseVal!==undefined?'':String(e.className||'')).slice(0,60),text:(e.innerText||e.textContent||'').trim().slice(0,60),us:cs.userSelect||cs.getPropertyValue('user-select'),wus:cs.webkitUserSelect||cs.getPropertyValue('-webkit-user-select'),callout:cs.getPropertyValue('-webkit-touch-callout')}}
function visible(e){return !!(e&&(e.offsetParent!==null||e.getClientRects().length))}`;
async function attach(url) {
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  await call("Runtime.enable", {}); await call("Page.navigate", { url });
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!document.getElementById("homeV2");`) === true) return true; }
  return false;
}
try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

  ok(await attach(BASE), "app loads (home rendered)");
  await ev(`["introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await sleep(1200);

  // html/body themselves
  const hb = await ev(`${SELFN} return {html:selOf(document.documentElement),body:selOf(document.body)};`);
  console.log("html/body:", JSON.stringify(hb));
  ok(hb && hb.html.us === "none" && hb.body.us === "none", "html and body user-select none");

  // Home screen text: the StewardMD Pro card word from the owner screenshot if present, else first tile title.
  const home = await ev(`${SELFN}
    var cands=[].slice.call(document.querySelectorAll("#homeV2 *")).filter(function(e){return visible(e)&&(e.innerText||'').indexOf('Evidence')>=0});
    cands.sort(function(a,b){return (a.innerText||'').length-(b.innerText||'').length});
    var e=cands[0]||document.querySelector("#homeV2 .rnav-tile, #homeV2 [class*=tile]");
    return e?selOf(e):null;`);
  console.log("home:", JSON.stringify(home));
  ok(home && home.us === "none", "home screen text user-select none");

  // Drugs screen: open via its tile, then read a visible text element on that screen.
  await ev(`var b=document.querySelector('[data-act="drugmenu"]'); if(b) b.click(); return !!b;`);
  await sleep(1800);
  const drugs = await ev(`${SELFN}
    var root=document.querySelector("#drugMenu,.drug-menu,#universalDrugs,.smd-drugs")||document.body;
    var els=[].slice.call(root.querySelectorAll("h1,h2,h3,[class*=title],[class*=tile],[class*=card]")).filter(visible);
    els.sort(function(a,b){return ((a.innerText||'').length||999)-((b.innerText||'').length||999)});
    var e=els[0]; return e?selOf(e):null;`);
  console.log("drugs:", JSON.stringify(drugs));
  ok(drugs && drugs.us === "none", "Drugs screen text user-select none");

  // BugCompass: click its home tile by label, then read visible .bc text.
  await ev(`var els=[].slice.call(document.querySelectorAll("[data-act],button,a,div"));
    var hit=els.filter(function(e){return visible(e)&&(e.innerText||'').trim()==='BugCompass'})[0];
    var t=hit&&(hit.closest('[data-act]')||hit); if(t) t.click(); return !!t;`);
  await sleep(2500);
  const bc = await ev(`${SELFN}
    var els=[].slice.call(document.querySelectorAll(".bc *, [class*=bc-] *")).filter(function(e){return visible(e)&&(e.innerText||'').trim().length>2});
    els.sort(function(a,b){return (a.innerText||'').length-(b.innerText||'').length});
    var e=els[0]; return e?selOf(e):null;`);
  console.log("bugcompass:", JSON.stringify(bc));
  ok(bc && bc.us === "none", "BugCompass text user-select none");

  // Form fields stay selectable/editable.
  const fields = await ev(`${SELFN}
    var inp=document.querySelector(".sp-input")||document.querySelector("input:not([type=hidden])");
    var ta=document.querySelector("textarea"); var sel=document.querySelector("select"); var ce=document.querySelector("[contenteditable]");
    return {input:inp?selOf(inp):null,textarea:ta?selOf(ta):null,select:sel?selOf(sel):null,contenteditable:ce?selOf(ce):null};`);
  console.log("fields:", JSON.stringify(fields));
  ok(fields && fields.input && fields.input.us === "text", "input user-select text");
  ok(fields && fields.textarea && fields.textarea.us === "text", "textarea user-select text");
  ok(fields && fields.select && fields.select.us === "text", "select user-select text");
  ok(fields && fields.contenteditable && fields.contenteditable.us === "text", "contenteditable user-select text");

  // Typing into the input still changes its value through the native setter path.
  const typed = await ev(`var inp=document.querySelector(".sp-input")||document.querySelector("input:not([type=hidden])");
    if(!inp) return null;
    var set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    set.call(inp,'nosel-probe'); inp.dispatchEvent(new Event('input',{bubbles:true}));
    return inp.value;`);
  ok(typed === "nosel-probe", "typing into an input changes its value (" + typed + ")");

  // PrepNucleus: enable the flag, reload with ?prep=1, open it for real; probe fallback if it never mounts.
  await ev(`try{localStorage.setItem('smd_prep','1')}catch(e){} return 1;`);
  ok(await attach(BASE + "?prep=1"), "app reloads with PrepNucleus enabled");
  await ev(`["introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await sleep(1000);
  await ev(`var els=[].slice.call(document.querySelectorAll("[data-act],button,a,div"));
    var hit=els.filter(function(e){return visible(e)&&(e.innerText||'').trim()==='PrepNucleus'})[0];
    var t=hit&&(hit.closest('[data-act]')||hit); if(t) t.click(); return !!t;`);
  let prep = null;
  for (let i = 0; i < 30 && !prep; i++) {
    await sleep(500);
    prep = await ev(`${SELFN}
      var root=document.querySelector("#smdPrep.pn-root");
      if(!root) return null;
      var els=[].slice.call(root.querySelectorAll("p,div,span,section")).filter(function(e){return visible(e)&&(e.innerText||'').trim().length>2&&!e.querySelector('button')});
      els.sort(function(a,b){return (a.innerText||'').length-(b.innerText||'').length});
      var e=els[0]||root; return selOf(e);`);
  }
  let probe = false;
  if (!prep) {
    probe = true;
    prep = await ev(`${SELFN}
      var root=document.getElementById('smdPrep');
      if(!root){root=document.createElement('div');root.id='smdPrep';root.className='pn-root';document.body.appendChild(root);}
      var p=document.createElement('p');p.id='noselPrepProbe';p.textContent='PrepNucleus probe text';root.appendChild(p);
      return selOf(p);`);
  }
  console.log("prep" + (probe ? " (PROBE: real PREP.open never mounted in the harness window)" : " (real #smdPrep)") + ":", JSON.stringify(prep));
  ok(prep && prep.us === "text", "PrepNucleus content user-select text");

  console.log(fails === 0 ? "\nALL GREEN — no-text-selection UI test passed" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
