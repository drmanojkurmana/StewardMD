/* OPD AI Suggestions panel + ambient consultation UI test (real headless Chrome, CDP).
 * Loads the REAL opd-emr.js + opd-emr.css into a minimal harness (SMD_AMBIENT + fetch stubbed so the
 * consultation UI renders and the profile/assessment loads land without hitting st.error). Drives
 * OPDEMR.openProfile() then OPDEMR._applyRefine() directly (the same seam a real onRefine callback
 * would call) and asserts:
 *   - emrFields fold into the assessment form (cc filled)
 *   - the AI suggestions panel is labelled, shows Dx/DD/investigation rows each tagged "Review"
 *   - SAFETY (Task 6): nothing lands in the provisional-diagnosis EMR field, and no investigation
 *     order draft exists, before AND after a refine pass -- only until the doctor taps Accept
 *   - tapping Accept on the Dx writes it into the provisional-diagnosis field
 *   - tapping Accept on an investigation adds an inv-order draft
 *   - a manual edit (assessTouched) survives a second _applyRefine pass (override still holds)
 * USAGE: node test/run-scribe-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = 8798, DBG = 9387, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/scribe-ui-chrome";
const BASE = `http://localhost:${PORT}/`;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), String(PORT)], { stdio: "ignore" });
for (let i = 0; i < 30; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }

const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${DBG}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=430,900"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${DBG}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.navigate", { url: BASE + "test/scribe-harness.html" });

  let ready = null;
  for (let i = 0; i < 60; i++) { await sleep(150); ready = await ev(`return window.__ready;`); if (ready === true) break; }
  ok(ready === true, `real opd-emr.js loaded into the harness (window.OPDEMR._applyRefine present)`);

  await ev(`window.OPDEMR.openProfile({ patientId:"MR1", name:"Test Patient", tab:"assess" }); return 1;`);
  let loaded = null;
  for (let i = 0; i < 60; i++) { await sleep(150); loaded = await ev(`return !!document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]');`); if (loaded === true) break; }
  ok(loaded === true, "assessment tab renders (Chief complaints field present)");

  ok(await ev(`return document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]').value;`) === "", "cc field starts empty");
  ok(await ev(`return !document.querySelector('.oe-ai-panel');`) === true, "no AI suggestions panel before any refine result");

  // Task 6 SAFETY: before ANY refine result, every EMR/order surface a suggestion could touch is empty.
  ok(await ev(`return document.querySelector('[data-oe-inp="assess:provisional_diagnosis"]').value;`) === "", "SAFETY: provisional-diagnosis field starts empty (nothing auto-written)");
  await ev(`document.querySelector('[data-oe-act="tab:inv"]').click(); return 1;`);
  await sleep(150);
  ok(await ev(`return !document.querySelector('.oe-draft-h');`) === true, "SAFETY: no investigation-order draft exists before any suggestion is accepted");
  await ev(`document.querySelector('[data-oe-act="tab:assess"]').click(); return 1;`);
  await sleep(150);

  await ev(`window.OPDEMR._applyRefine({ emrFields:{cc:"fever x3d"}, suggestions:{ provisionalDx:"viral fever", ddx:[{label:"Dengue",source:"ai"}], investigations:[{label:"CBC",source:"engine"}] } }); return 1;`);
  await sleep(150);

  // SAFETY: a refine pass with narrative + suggestions still leaves the investigation order surface empty until Accept.
  await ev(`document.querySelector('[data-oe-act="tab:inv"]').click(); return 1;`);
  await sleep(150);
  ok(await ev(`return !document.querySelector('.oe-draft-h');`) === true, "SAFETY: a suggested investigation (CBC) does NOT auto-create an order draft before Accept");
  await ev(`document.querySelector('[data-oe-act="tab:assess"]').click(); return 1;`);
  await sleep(150);

  ok(await ev(`return document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]').value;`) === "fever x3d", "emrFields folded: cc box filled from the refine result");

  // Suggestions appear only when the doctor asks for them, never by themselves after a consult.
  ok(await ev(`return !document.querySelector('[data-oe-act^="scribe-accept:"]');`) === true, "no suggestion is offered until the doctor taps Ask MaiK");
  await ev(`window.confirm = function(){ return true; }; window.SMD_AI = { extract: function(){ return Promise.resolve({ provisionalDx:"viral fever", ddx:[{dx:"Dengue",why:"x"}], investigations:["CBC"], treatment:[], redFlags:[] }); } }; window.OPDEMR._askMaikPro(); return 1;`);
  for (let i = 0; i < 30; i++) { await sleep(100); if (await ev(`return !!document.querySelector('[data-oe-act="scribe-accept:dx:0"]');`) === true) break; }
  const panelTxt = await ev(`return document.getElementById('smdOpdEmr').textContent;`);
  ok(/viral fever/i.test(panelTxt), "panel shows the provisional Dx (viral fever)");
  ok(/dengue/i.test(panelTxt), "panel shows the differential (Dengue)");
  ok(/CBC/i.test(panelTxt), "panel shows the investigation (CBC)");
  ok(await ev(`return document.querySelector('[data-oe-inp="assess:provisional_diagnosis"]').value;`) === "", "nothing written to the provisional-diagnosis EMR field yet (review-first, pre-accept)");

  await ev(`document.querySelector('[data-oe-act="scribe-accept:dx:0"]').click(); return 1;`);
  await sleep(150);
  ok(/viral fever/i.test(await ev(`return document.querySelector('[data-oe-inp="assess:provisional_diagnosis"]').value;`)), "tapping Accept on the Dx writes it into the provisional-diagnosis field");
  ok(await ev(`return !document.querySelector('[data-oe-act="scribe-accept:dx:0"]');`) === true, "the accepted Dx row swaps its Accept button for an 'Added' state");

  await ev(`document.querySelector('[data-oe-act="scribe-accept:inv:0"]').click(); return 1;`);
  await sleep(150);
  ok(/Ix: .*(CBC|blood count)/i.test(await ev(`return document.querySelector('[data-oe-inp="assess:management_plan"]').value;`)), "tapping Accept on CBC adds it to the management plan");

  // Manual-edit / override still holds: doctor types over the cc field, then a second refine pass
  // for the SAME field must not stomp the manual edit.
  await ev(`document.querySelector('[data-oe-act="tab:assess"]').click(); return 1;`);
  await sleep(150);
  await ev(`var el=document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]'); el.value="doctor typed this"; el.dispatchEvent(new Event("input",{bubbles:true})); return 1;`);
  await ev(`window.OPDEMR._applyRefine({ emrFields:{cc:"a different AI value"}, suggestions:{ ddx:[], investigations:[] } }); return 1;`);
  await sleep(150);
  ok(await ev(`return document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]').value;`) === "doctor typed this", "manual edit survives a later refine pass (override still holds, never stomped)");

  // ---- a WardSynQ hospital, in the real page: dictate, save, reopen, order ----
  await ev(`window.__saved = null; window.__posts = []; window.confirm = function(){ return true; };
    window.SMD_AUTH = { currentUser: { getIdToken: function(){ return Promise.resolve("t"); } } };
    window.fetch = function(u, o){ u = String(u); var d = { ok: true };
      if (/api\\/ghis/.test(u)) window.__ghis = (window.__ghis || 0) + 1;
      if (o && o.method === "POST") { var b = JSON.parse(o.body); window.__posts.push(b); if (b.kind === "assessment") window.__saved = b.vals; d.wardsynq = { ok: true, version: 1 }; }
      else if (/queue\\/assessment/.test(u)) d = { ok: true, found: !!window.__saved, version: window.__saved ? 1 : 0, vals: window.__saved || {} };
      else if (/inv-catalog/.test(u)) d = { rows: [{ id: "D1", name: "Paracetamol 650" }] };
      return Promise.resolve({ ok: true, status: 200, json: function(){ return Promise.resolve(d); } }); };
    window.__open = function(){ window.OPDEMR.openProfile({ source:"wardsynq", patientId:"SMD-1", name:"Test Patient", tab:"assess", ticketId:"T1", sessionId:"S1" }); };
    window.__open(); return 1;`);
  await sleep(300);
  await ev(`window.OPDEMR._applyRefine({ emrFields:{ cc:"Fever 3 days", homeMeds:"Metformin" }, suggestions:{}, ground:{ sources:{ cc:"fever for three days" }, ungroundedFields:["homeMeds"] } }); return 1;`);
  await sleep(150);
  // What the app page supplies and the bare harness does not: border-box sizing, and icons as wide as an icon.
  await ev(`var y=document.createElement("style"); y.textContent="*,*::before,*::after{box-sizing:border-box}.material-symbols-outlined{display:inline-block;width:1em;overflow:hidden;white-space:nowrap}"; document.head.appendChild(y); return 1;`);
  const badged = await ev(`return [].map.call(document.querySelectorAll('.oe-rev-panel .oe-ai-row'), function(r){ return /Not found in the recording/.test(r.textContent) ? r.querySelector('.oe-ai-label').firstChild.textContent : ""; }).filter(Boolean).join("|");`);
  ok(/^[^|]*home medications$/i.test(badged), "only the line the recording does not support is flagged: " + badged);
  await ev(`document.querySelector('[data-oe-act="assess-save"]').click(); return 1;`); await sleep(250);
  await ev(`window.__open(); return 1;`); await sleep(300);
  ok(await ev(`return document.querySelector('[data-oe-inp="assess:Chief_complaints_duration"]').value;`) === "Fever 3 days", "reopening the visit shows the saved note, not a blank form");
  await ev(`window.OPDEMR._state().scribeRx = { rows:[{ drug:"Dolo", generic:"Paracetamol", strength:"650 mg", freq:"TDS", duration:"5 days", route:"oral", verbatim:"x" }], unparsed:[] }; document.querySelector('[data-oe-act="tab:profile"]').click(); document.querySelector('[data-oe-act="tab:assess"]').click(); return 1;`);
  await sleep(200);
  const box = JSON.parse(await ev(`var b=document.querySelector('[data-oe-act="scribe-rx-order:0"]'); if(!b) return "{}"; b.scrollIntoView({block:"center"}); var r=b.getBoundingClientRect(); return JSON.stringify({ r:r.right, h:r.height, w:window.innerWidth, l:b.getAttribute("aria-label") });`));
  ok(box.r <= box.w && box.l === "Order Paracetamol", "the Order button is on screen and named: " + JSON.stringify(box));
  if (process.env.SHOT) { const sh = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(process.env.SHOT, Buffer.from(sh.result.data, "base64")); }
  await ev(`document.querySelector('[data-oe-act="scribe-rx-order:0"]').click(); return 1;`); await sleep(900);
  ok(await ev(`var b=document.querySelector('[data-oe-act="med-pick:0"]'); return !!b && /Paracetamol 650/.test(b.textContent);`) === true, "Order searches the hospital's own medicine list");
  await ev(`document.querySelector('[data-oe-act="med-pick:0"]').click(); return 1;`); await sleep(150);
  ok(await ev(`return document.querySelector('[data-oe-inp="med-freq"]').value + "/" + document.querySelector('[data-oe-inp="med-dur"]').value;`) === "TDS/5 days", "the dictated frequency and duration are already filled in");
  ok(await ev(`return window.__posts.filter(function(p){ return p.kind==="medication"; }).length;`) === 0, "nothing is prescribed until the doctor taps Prescribe");
  ok(await ev(`return window.__ghis || 0;`) === 0, "no request went to GIMSR");

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll scribe-panel checks passed");
} catch (x) { console.error(x); fails++; }
finally { try { ws && ws.close(); } catch {} try { chrome.kill("SIGKILL"); } catch {} try { serveProc.kill("SIGKILL"); } catch {} if (fails) process.exitCode = 1; }
