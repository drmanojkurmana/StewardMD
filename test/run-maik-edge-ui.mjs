/* StewardMD Edge Wave 1 (flag smd_edge): MaiK's typed router with a MOCK on-device engine.
 * Asserts the five read-only workflows answer with a card and zero cloud calls, that every pass
 * (option 0, slow engine, flag off, "Ask MaiK anyway") continues on the normal path, and that the
 * model only ever picks among deterministic candidates. Real headless browser against the real app.
 * USAGE: BASE=http://localhost:8996/ CHROME=<chrome binary> node test/run-maik-edge-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8996/").replace(/\/?$/, "/");
const PORT = 9417, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/maik-edge-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8996"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };

const overlayOn = () => ev(`var o=document.getElementById("mcOverlay"); return !!(o && o.classList.contains("on"));`);
const overlayText = () => ev(`var o=document.getElementById("mcOverlay"); return o ? o.innerText : "";`);
const closeCalc = async () => { await ev(`var c=document.getElementById("mcClose"); if(c) c.click(); return 1;`); await sleep(300); };
const openMaik = async () => { await ev(`SMD_askMaik(""); return 1;`); await sleep(900); };

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: BASE });
  let ready = false;
  for (let i = 0; i < 75; i++) { await sleep(400); if (await ev(`return !!(window.SMD_askMaik && window.SMD_EDGE && window.SMD_EDGE_RUNTIME && window.MEDCALC && window.SMD_SEARCH)`) === true) { ready = true; break; } }
  ok(ready, "the app, MaiK and the Edge router load");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  // Cloud calls are counted and refused (offline), so a pass-through visibly reaches the normal path.
  await ev(`window.__aiCalls = 0; var _f = window.fetch; window.fetch = function (u, o) { if (/\/api\/ai\/(explain|refine|route|extract|research|summary|maik)/.test(String(u))) { window.__aiCalls++; return Promise.reject(new Error("offline in test")); } return _f.apply(this, arguments); }; return 1;`);
  // Mock engine: picks the option whose line matches window.__pick (a regex source), 0 if none.
  await ev(`window.__pick = null; window.__engineCalls = 0; window.__delay = 5;
    SMD_EDGE.setEngine({ available: function(){return true;}, load: function(){return Promise.resolve();}, reset: function(){return Promise.resolve();}, release: function(){return Promise.resolve();},
      complete: function (task) { window.__engineCalls++; window.__lastPrompt = task.prompt;
        var opt = 0; if (window.__pick) { var ls = task.prompt.split("\\n"); for (var i=0;i<ls.length;i++) if (new RegExp(window.__pick).test(ls[i])) { opt = parseInt(ls[i],10)||0; break; } }
        return new Promise(function (r) { setTimeout(function () { r({ type: "call", function_calls: [{ name: "choose_option", arguments: { option: opt } }], confidence: 0.9 }); }, window.__delay); }); } });
    return 1;`);
  // Each send starts with no live topic: a repeated question would otherwise be a follow-up on the
  // previous answer (MaiK continuity), which by design runs before Edge.
  const send = async (q, wait) => { await ev(`try { __MAIK_TEST.setTopic(null); } catch (e) {} var q=document.getElementById("maikQ"); q.value=${JSON.stringify(q)}; q.dispatchEvent(new Event("input",{bubbles:true})); document.getElementById("maikSend").click(); return 1;`); await sleep(wait || 1200); };
  const lastAi = () => ev(`var b=[].slice.call(document.querySelectorAll("#maikBody .maik-b.ai")).pop(); return b ? b.innerHTML : "";`);
  const countEdge = () => ev(`return document.querySelectorAll("#maikBody .maik-edge").length;`);
  const countAi = () => ev(`return document.querySelectorAll("#maikBody .maik-b.ai").length;`);
  const passed = () => ev(`var s=SMD_EDGE.stats(); return s.none + s.passed;`);

  // ── flag OFF: nothing changes ──
  await ev(`localStorage.setItem("smd_edge","0"); return 1;`);
  await openMaik();
  await ev(`window.__pick = "open: Antibiogram"; return 1;`);
  await send("show me on this phone the resistance patterns antibiogram we all use", 1500);
  ok(await countEdge() === 0 && await ev(`return window.__engineCalls;`) === 0, "flag OFF: no Edge card and the engine is never called");

  // ── flag ON: tool workflow ──
  await ev(`localStorage.setItem("smd_edge","1"); window.__aiCalls = 0; return 1;`);
  await openMaik();
  await send("show me on this phone the resistance patterns antibiogram we all use");
  const toolCard = String(await lastAi());
  ok(/data-maik-tool="antibiogram"/.test(toolCard), "Edge answers with an 'Open Antibiogram' card");
  ok(/data-maik-edgeask/.test(toolCard), "with an 'Ask MaiK anyway' escape");
  ok(await ev(`return window.__aiCalls;`) === 0, "ZERO cloud calls");
  ok(/Options:/.test(String(await ev(`return window.__lastPrompt;`))) && /0\. none of these/.test(String(await ev(`return window.__lastPrompt;`))), "the engine saw numbered deterministic options plus 'none'");

  // ── calculator with values: rules layer, no model call, prefilled ──
  const callsBefore = await ev(`return window.__engineCalls;`);
  await send("crcl 72F 58kg cr 1.4");
  // Owner 2026-12-20: MaiK asks before it opens anything; the doctor's tap opens it, filled in.
  ok(/Shall I open it/.test(String(await lastAi())) && !(await ev(`var e=document.getElementById("mc_crcl_scr"); return !!(e && e.offsetParent);`)), "every value was given: MaiK asks before opening the calculator");
  await ev(`var b=document.querySelectorAll("#maikBody .maik-tool[data-maik-calc]"); b[b.length-1].click(); return 1;`); await sleep(500);
  ok(await ev(`var e=document.getElementById("mc_crcl_scr"); return e && e.value;`) === "1.4", "the doctor's tap opens it, filled in");
  await ev(`MEDCALC.close && MEDCALC.close(); return 1;`); await openMaik();   // the chat empties on close and comes back with its card
  const calcCard = String(await lastAi());
  ok(/maik-calc-pf/.test(calcCard) && /33 mL\/min/.test(calcCard), "a calculator request is answered by the rules layer with prefill (CrCl 33)");
  ok(/Shall I open it/.test(calcCard), "the ask line is kept in the saved thread after MaiK reopens");
  ok(await ev(`return window.__engineCalls;`) === callsBefore, "and the model was not called for it");
  ok(!/maik-edge-sib/.test(calcCard), "CrCl has no confusable sibling: no version row");

  // ── score versions (edge-schemas.js): MELD 3.0 offers MELD and MELD-Na, each prefilled from the same words ──
  await send("meld 3.0 bili 3.2 inr 1.8 creat 2.1 na 128 alb 2.8");
  await openMaik();
  const meldCard = String(await lastAi());
  ok(/maik-edge-sib/.test(meldCard) && /Other versions/.test(meldCard) && /data-maik-calc="meld_na"/.test(meldCard) && /data-maik-calc="meld"/.test(meldCard),
    "a MELD 3.0 card offers the other MELD versions");
  // The chip closes MaiK and opens the calculator 180 ms later: keep the stub in place until it fires.
  await ev(`window.__opened = null; window.__realOpen = MEDCALC.open; MEDCALC.open = function (id, pf) { window.__opened = { id: id, pf: pf || null }; };
    var b = document.querySelectorAll('.maik-edge-sib [data-maik-calc="meld_na"]'); b = b[b.length - 1]; b.click(); return 1;`);
  await sleep(600);
  const op = JSON.parse((await ev(`MEDCALC.open = window.__realOpen; return JSON.stringify(window.__opened);`)) || "null");
  await openMaik();
  ok(op && op.id === "meld_na" && op.pf && Object.keys(op.pf).length >= 3, "tapping MELD-Na opens MELD-Na with the values re-read for its inputs (" + (op && op.pf ? Object.keys(op.pf).join(",") : "none") + ")");

  // ── ICD workflow ──
  await send("icd code for type 2 diabetes mellitus", 2500);
  const icdCard = String(await lastAi());
  ok(/ICD-10 codes for/.test(icdCard) && /data-maik-icd=/.test(icdCard) && /E11/.test(icdCard), "an ICD request lists real codes from the offline index (E11...)");

  // ── pass-through: engine says none ──
  await ev(`window.__pick = null; window.__aiCalls = 0; return 1;`);
  const edgeBefore = await countEdge(), aiBefore = await countAi(), passBefore = await passed();
  await send("what is the treatment of community acquired pneumonia", 2500);
  ok(await countEdge() === edgeBefore, "option 0: no Edge card");
  ok(await passed() > passBefore && await countAi() > aiBefore, "and the question continues to the normal MaiK path (an answer bubble appears)");

  // ── pass-through: slow engine (deadline) ──
  await ev(`window.__pick = "open: Antibiogram"; window.__delay = 4000; window.__aiCalls = 0; return 1;`);
  const aiB2 = await countAi(), edgeB2 = await countEdge(), passB2 = await passed();
  await send("show me on this phone the resistance patterns antibiogram we all use", 2200);
  ok(await passed() > passB2 && await countEdge() === edgeB2 && await countAi() > aiB2, "a stuck engine does not block: the normal path answers within the deadline (well before the 4 s engine)");
  await sleep(2500); await ev(`window.__delay = 5; return 1;`);

  // ── Ask MaiK anyway from an Edge card ──
  await openMaik();
  await ev(`window.__pick = "open: Antibiogram"; return 1;`);
  await send("show me on this phone the resistance patterns antibiogram we all use");
  const before2 = await countEdge(), aiB3 = await countAi(), modelB3 = await ev(`return SMD_EDGE.stats().model;`);
  const youB3 = await ev(`return document.querySelectorAll("#maikBody .maik-b.you").length;`);
  await ev(`[].slice.call(document.querySelectorAll("#maikBody [data-maik-edgeask]")).pop().click(); return 1;`); await sleep(5000);
  const ce = await countEdge(), ca = await countAi(), cm = await ev(`return SMD_EDGE.stats().model;`);
  ok(ce === before2 && ca > aiB3 && cm === modelB3, "'Ask MaiK anyway' skips Edge once (no model call) and reaches the normal path (" + [before2, ce, aiB3, ca, modelB3, cm].join(",") + ")");

  // ── the tool chip opens the module ──
  await openMaik();
  await send("show me on this phone the resistance patterns antibiogram we all use");
  await ev(`[].slice.call(document.querySelectorAll('#maikBody [data-maik-tool="antibiogram"]')).pop().click(); return 1;`); await sleep(900);
  ok(await ev(`var s=document.getElementById("maikSheet"); return !s || !s.classList.contains("on") || getComputedStyle(s).display==="none" || s.offsetParent===null;`) === true, "tapping the chip closes MaiK and hands off to the module");

  // A live topic must not swallow an exact tool name (owner, 2026-10-04: "antibiogram kholo" was
  // read as a follow-up on the earlier INR question and searched).
  await ev(`localStorage.setItem("smd_edge","1"); return 1;`);
  await openMaik();
  const e0 = await countEdge();
  await ev(`__MAIK_TEST.setTopic({ topic: "warfarin INR target", ts: Date.now() }); var q=document.getElementById("maikQ"); q.value="antibiogram kholo"; q.dispatchEvent(new Event("input",{bubbles:true})); document.getElementById("maikSend").click(); return 1;`);
  await sleep(1200);
  // "kholo" is an open verb: the follow-up logic must not swallow it. Since 2026-12-20 (owner) MaiK asks first:
  // "Shall I open Antibiogram?" with the open button, instead of opening by itself.
  await openMaik();
  ok(await countEdge() > e0 && /data-maik-tool="antibiogram"/.test(String(await lastAi())) && /Shall I open/.test(String(await lastAi())), "with a topic live, an exact tool name with an open verb still reaches the tool card, which asks first (" + String(await lastAi()).replace(/<[^>]+>/g, " ").slice(0, 120) + ")");

  // ── every option the router can offer draws a card that opens (iPhone 2026-10-04: FunctionGemma picked
  //    "Normal values" (neo:ref) for "what should an adult potassium normally be?", no card, MaiK answered) ──
  for (let i = 0; i < 30 && !(await ev(`return !!(window.SMD_NEO_HUB && SMD_NEO_HUB.tools().length);`)); i++) await sleep(200);
  await openMaik();
  const tp = await ev(`var p=SMD_SEARCH.providers().filter(function(x){return x.cat==="tools";})[0]; var it=p.items(); return JSON.stringify({ n: it.length, neo: it.filter(function(t){return /^neo:/.test(t.id);}).length, bad: it.filter(function(t){return !SMD_MAIK_TOOL_OPENABLE(t.id);}).map(function(t){return t.id;}) });`);
  const tpj = JSON.parse(tp || "{}");
  ok(tpj.n > 10 && tpj.neo > 0 && tpj.bad && tpj.bad.length === 0, "every tool the router can offer (incl. " + tpj.neo + " neonatal tools) has a card that opens (" + tp + ")");
  for (const [kind, q, pick, attr] of [
    ["tool (adult)", "what should an adult potassium normally be?", "open: Adult normal values", /data-maik-tool="adultref"/],
    ["drug", "is augmentin ok in pregnancy", "drug:", /data-maik-drug|maik-drug/],
    ["kb", "open pneumonia antibiotics", "reference:", /data-kb-more=/],
    ["calculator", "how sick is this pneumonia patient score", "calculator:", /data-maik-calc=/]
  ]) {
    await ev(`window.__pick = ${JSON.stringify(pick)}; window.__engineCalls = 0; return 1;`);
    const a1 = await countAi();
    await send(q, 1800);
    const html = String(await lastAi()), lp = String(await ev(`return window.__lastPrompt || "";`));
    const offered = new RegExp("^\\d+\\. " + pick, "m").test(lp);
    ok(!offered || ((await countAi()) > a1 && attr.test(html)), kind + ": the picked option draws its card (" + (offered ? "offered" : "not offered for this text") + ")");
    if (kind.startsWith("tool")) {
      ok(offered, "the adult potassium request offers Adult normal values to the engine (" + lp.replace(/\n/g, " | ") + ")");
      ok(!/Normal values|Reference values/.test(lp.replace(/Adult normal values/g, "")), "and not the neonatal page (" + lp.replace(/\n/g, " | ") + ")");
      await ev(`window.__arOpened = null; window.__arReal = SMD_ADULT_REF.open; SMD_ADULT_REF.open = function (o) { window.__arOpened = o; };
        var b = [].slice.call(document.querySelectorAll('#maikBody [data-maik-tool="adultref"]')).pop(); if (b) b.click(); return 1;`);
      await sleep(600);
      ok(await ev(`SMD_ADULT_REF.open = window.__arReal; return window.__arOpened && window.__arOpened.q;`) === q, "tapping it closes MaiK and opens Adult normal values on the question");
      await openMaik();
    }
  }

  // ── "Ask MaiK anyway" on EVERY card type skips Edge exactly once (rules() and route()), never re-fires
  //    auto-open, and reaches the normal answer; the next identical ask gets the card again. Before the
  //    fix the rules() pass (#1360) ignored the calculator card's skip and bounced back to the card. ──
  const cards = () => ev(`return document.querySelectorAll("#maikBody .maik-edge, #maikBody .maik-calc, #maikBody .maik-drugask").length;`);
  const sheetOn = () => ev(`var s=document.getElementById("maikSheet"); return !!(s && s.classList.contains("on"));`);
  await ev(`window.__pick = null; return 1;`);
  for (const [kind, q, esc] of [
    ["calculator", "open hacor score", "data-maik-calcask"],
    ["tool", "open antibiogram", "data-maik-edgeask"],
    ["drug", "dose of paracetamol", "data-maik-drugcont"],
    ["icd", "icd code for type 2 diabetes mellitus", "data-maik-edgeask"],
    ["kb", "open pneumonia", "data-maik-edgeask"],
    ["scheme", "aarogyasri code for pancreatitis", "data-maik-edgeask"]
  ]) {
    await openMaik();
    await send(q, 2500);
    if (!(await sheetOn())) await openMaik();       // an open verb auto-opened the module
    const k0 = await cards(), a0 = await countAi();
    const hasEsc = await ev(`return !!document.querySelector("#maikBody [${esc}]");`);
    await ev(`[].slice.call(document.querySelectorAll("#maikBody [${esc}]")).pop().click(); return 1;`); await sleep(3000);
    const k1 = await cards(), a1 = await countAi(), on = await sheetOn();
    ok(hasEsc && k1 === k0 && a1 > a0 && on, kind + ": 'Ask MaiK anyway' reaches the normal answer, no card, no auto-open (" + [hasEsc, k0, k1, a0, a1, on].join(",") + ")");
    await send(q, 2500);
    if (!(await sheetOn())) await openMaik();
    ok(await cards() > k1, kind + ": the skip was one-shot, the same ask draws the card again");
  }

  // ── Meaning picker (owner 2026-12-20): with no model engine, EmbeddingGemma picks a misspelt name and MaiK asks first.
  //    A trigram stub stands in for the on-device embedder (SMD_EDGE_EMBED). ──
  await ev(`SMD_EDGE.setEngine(null); window.SMD_EDGE_EMBED = function (t) { var v = []; for (var i = 0; i < 256; i++) v.push(0); var s = " " + String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
    for (var j = 0; j + 3 <= s.length; j++) { var h = 0; for (var k = j; k < j + 3; k++) h = (h * 31 + s.charCodeAt(k)) % 256; v[h]++; } var n = Math.sqrt(v.reduce(function (a, x) { return a + x * x; }, 0)) || 1; return Promise.resolve(v.map(function (x) { return x / n; })); }; return 1;`);
  await openMaik();
  const aiP0 = await ev(`return window.__aiCalls;`);
  await send("glasgow coma scle", 2500);
  if (!(await sheetOn())) await openMaik();
  const gcsCard = String(await lastAi());
  ok(/data-maik-calc="gcs"/.test(gcsCard) && /Shall I open it/.test(gcsCard) && /Answer here/.test(gcsCard), "a misspelt calculator name gets the Glasgow Coma Scale card, asking first");
  ok(await ev(`return window.__aiCalls;`) === aiP0, "no cloud call for it");
  await send("how to treat sepsis in adults", 2500);
  ok(!/Shall I open/.test(String(await lastAi())), "a clinical question is answered, never turned into a card");
  // A stuck embedder (pack still loading, MaiK busy) must not swallow the message: it goes on to MaiK.
  await ev(`window.SMD_EDGE_EMBED = function () { return new Promise(function () {}); }; return 1;`);
  const aiS0 = await ev(`return document.querySelectorAll("#maikBody .maik-b.ai").length;`);
  await send("glasgow coma scle", 4000);
  ok(await ev(`return document.querySelectorAll("#maikBody .maik-b.ai").length;`) > aiS0 && !/Shall I open/.test(String(await lastAi())), "a stuck embedder times out and the question still gets an answer");
  await ev(`delete window.SMD_EDGE_EMBED; return 1;`);

  // PrepNucleus: "10 mcqs on lymphoma" asks first; Start closes MaiK and opens the bank on the topic.
  await ev(`window.__prepOpen = null; window.__prepWas = window.PREP; window.PREP = Object.assign({}, window.PREP || {}, { open: function (o) { window.__prepOpen = o; return true; } }); localStorage.setItem("smd_prep","1"); return 1;`);
  await send("10 mcqs on lymphoma", 1500);
  const mcqCard = String(await lastAi());
  ok(/Shall I start/.test(mcqCard) && /data-maik-tool="__mcq"/.test(mcqCard) && (await ev(`return window.__prepOpen;`)) === null, "a quiz request asks before starting PrepNucleus");
  await ev(`var b=document.querySelectorAll("#maikBody [data-maik-tool=__mcq]"); b[b.length-1].click(); return 1;`); await sleep(700);
  const po = await ev(`return JSON.stringify(window.__prepOpen);`);
  ok(/lymphoma/.test(String(po)) && /"n":10/.test(String(po)), "Start opens the bank on that topic (" + po + ")");
  await ev(`window.PREP = window.__prepWas; localStorage.removeItem("smd_prep"); return 1;`);

  await ev(`localStorage.removeItem("smd_edge"); return 1;`);

  // ── Settings: no Edge engine picker since 2026-11-22 (Needle and FunctionGemma removed) ──
  await ev(`var h=document.createElement("div"); h.id="__edgeSet"; document.body.appendChild(h); h.innerHTML = SMD_MAIK_ENGINE.settingsHTML ? SMD_MAIK_ENGINE.settingsHTML() : ""; return 1;`);
  ok(await ev(`return !document.querySelector('#__edgeSet [aria-label="Edge engine"]') && !document.querySelector('[data-me-edge],[data-me-edgedl]');`),
     "no Edge engine picker or FunctionGemma download in Settings");
  ok(await ev(`return SMD_EDGE.engineChoice() === "rules" && !SMD_EDGE.needleAdapter && !SMD_EDGE.llamaAdapter;`), "Edge runs on rules only (no model adapters)");
  await ev(`document.getElementById("__edgeSet").remove(); return 1;`);

  await ev(`document.getElementById("__edgeSet").remove(); localStorage.removeItem("smd_edge_engine"); return 1;`);
  console.log(fails === 0 ? "\nALL GREEN — Edge routes typed requests on-device, and always lets the doctor continue" : `\n${fails} FAILED`);
} catch (e) { console.error("HARNESS ERROR:", e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); process.exit(fails === 0 ? 0 : 1); }
