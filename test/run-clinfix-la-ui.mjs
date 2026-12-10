/* Headless Chrome end-to-end UI verification for ClinFix Phase 2 (Reconciled Local Anaesthetic Maximum Doses).
 * Boots full index.html and drives Specialty Kits la-dose, Anaesthetica (Narkē) la-maxdose, Calculators la_maxdose
 * (+ How? trace), and Knowledge Library LAST protocol in real DOM at 50, 70, and 90 kg for every agent.
 * USAGE: node test/run-clinfix-la-ui.mjs
 */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8822);
const CDP_PORT = Number(process.env.CDP_PORT || 9522);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const USER_DIR = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/clinfix-la-chrome-" + process.pid;
rmSync(USER_DIR, { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn("node", [join(ROOT, "test", "serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
for (let i = 0; i < 40; i++) {
  try { await fetch(`http://localhost:${PORT}/`); break; } catch { await sleep(150); }
}

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${USER_DIR}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "about:blank"
], { stdio: "ignore" });

let ws = null;
let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log("PASS:", msg);
  else { console.error("FAIL:", msg); failures++; }
};

let msgId = 0;
const pending = new Map();
let sid = "";
const call = (method, params = {}) => new Promise((res, rej) => {
  const id = ++msgId;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${expr}}catch(e){return {__err:String(e&&e.message||e)}}})()`, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  const v = r.result?.result?.value;
  if (v && typeof v === "object" && v.__err) throw new Error(v.__err);
  return v;
};
const until = async (expr, ms = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(expr) === true) return true;
    await sleep(100);
  }
  return false;
};

const MATRIX = [
  { key: "lido",     label: "Lidocaine (lignocaine)", adr: "Plain",           pct: "1",    doses: { 50: [150, 15],   70: [200, 20],   90: [200, 20] } },
  { key: "lidoadr",  label: "Lidocaine (lignocaine)", adr: "With adrenaline", pct: "1",    doses: { 50: [350, 35],   70: [490, 49],   90: [500, 50] } },
  { key: "bupi",     label: "Bupivacaine",            adr: "Plain",           pct: "0.5",  doses: { 50: [100, 20],   70: [140, 28],   90: [150, 30] } },
  { key: "bupiadr",  label: "Bupivacaine",            adr: "With adrenaline", pct: "0.5",  doses: { 50: [100, 20],   70: [140, 28],   90: [150, 30] } },
  { key: "levo",     label: "Levobupivacaine",        adr: "Plain",           pct: "0.5",  doses: { 50: [100, 20],   70: [140, 28],   90: [150, 30] } },
  { key: "ropi",     label: "Ropivacaine",            adr: "Plain",           pct: "0.75", doses: { 50: [150, 20],   70: [200, 26.7], 90: [200, 26.7] } },
  { key: "ropiadr",  label: "Ropivacaine",            adr: "With adrenaline", pct: "0.75", doses: { 50: [150, 20],   70: [200, 26.7], 90: [200, 26.7] } },
  { key: "prilo",    label: "Prilocaine",             adr: "Plain",           pct: "1",    doses: { 50: [300, 30],   70: [400, 40],   90: [400, 40] } },
  { key: "priloadr", label: "Prilocaine",             adr: "With adrenaline", pct: "2",    doses: { 50: [400, 20],   70: [560, 28],   90: [600, 30] } }
];

try {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://localhost:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  if (!ver) throw new Error("Chrome did not start");
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/` });

  ok(await until(`return !!(window.SMD_LA_DOSES && window.SMD_KITS && window.NARKE && window.MEDCALC && window.SMD_KBPROTO);`, 25000),
    "app boots with SMD_LA_DOSES, SMD_KITS, NARKE, MEDCALC, SMD_KBPROTO");
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();}); return 1;`);
  ok(await ev(`return window.SMD_LA_DOSES.table.review.status === "pending_owner_review" && window.NARKE_LOADER.V === "nrk14";`),
    "shared table marked pending_owner_review and Narkē loader at nrk14");

  // 1. Specialty Kits la-dose in standalone kit sheet DOM for all 9 agents x {50, 70, 90} kg
  await ev(`SMD_KITS.open(); return 1;`);
  ok(await until(`return !!document.querySelector('#smdKit.on [data-kit-act="picker"]') || !!document.querySelector('#smdKit.on [data-kit-act="kit:anaesthesia"]');`, 10000),
    "Specialty Kits sheet opens");
  await ev(`
    if (!document.querySelector('#smdKit .kit-chips [data-kit-act="kit:anaesthesia"]')) {
      var pk = document.querySelector('#smdKit [data-kit-act="picker"]');
      if (pk) pk.click();
    }
    return 1;
  `);
  await until(`return !!document.querySelector('#smdKit [data-kit-act="kit:anaesthesia"]');`, 5000);
  await ev(`document.querySelector('#smdKit [data-kit-act="kit:anaesthesia"]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('#smdKit.on [data-kit-f="la:drug"]');`, 10000),
    "Specialty Kits Anaesthesia la-dose opens");
  for (const item of MATRIX) {
    await ev(`
      var el = document.querySelector('#smdKit [data-kit-f="la:drug"]');
      el.value = ${JSON.stringify(item.label)};
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return 1;
    `);
    await until(`return !!document.querySelector('#smdKit [data-kit-f="la:strength"] option[value="${item.pct}%"]');`, 3000);
    await ev(`
      var a = document.querySelector('#smdKit [data-kit-f="la:adr"]');
      a.value = ${JSON.stringify(item.adr)};
      a.dispatchEvent(new Event("change", { bubbles: true }));
      var st = document.querySelector('#smdKit [data-kit-f="la:strength"]');
      st.value = ${JSON.stringify(item.pct + "%")};
      st.dispatchEvent(new Event("change", { bubbles: true }));
      return 1;
    `);
    for (const wt of [50, 70, 90]) {
      const [expMg, expMl] = item.doses[wt];
      await ev(`
        var w = document.querySelector('#smdKit [data-kit-f="la:weight"]');
        w.value = ${JSON.stringify(String(wt))};
        w.dispatchEvent(new Event("input", { bubbles: true }));
        return 1;
      `);
      const matched = await until(`
        var txt = (document.querySelector('#smdKit [data-kit-out="la-dose"]') || {}).textContent || "";
        return txt.indexOf("${expMg} mg") >= 0 && txt.indexOf("${expMl} mL") >= 0 && !/capped at 70|count nobody above 70/i.test(txt);
      `, 3000);
      ok(matched, `Kit la-dose DOM [${item.label} / ${item.adr} / ${item.pct}% @ ${wt}kg] => ${expMg} mg, ${expMl} mL`);
    }
  }
  ok(!await ev(`return /[\\u2013\\u2014]/.test((document.querySelector('#smdKit [data-kit-out="la-dose"]') || {}).innerText || "");`),
    "Kit la-dose DOM has no em or en dashes");
  await ev(`document.querySelector('#smdKit [data-kit-act="close"]').click(); return 1;`);
  await until(`return !document.querySelector('#smdKit.on');`, 5000);

  // 2. Anaesthetica (Narkē) tool-la-maxdose in #smdNarke DOM for all 9 agents x {50, 70, 90} kg
  await ev(`NARKE.open(); return 1;`);
  ok(await until(`return !!(NARKE._tools && NARKE._tools.length >= 12 && document.querySelector('#smdNarke [data-act=pick][data-t=learn]'));`, 20000),
    "Narkē opens and loads lazy bundle and tools");
  await ev(`document.querySelector('#smdNarke [data-act=pick][data-t=learn]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('#smdNarke [data-act="tools"]');`, 10000),
    "Narkē Learn lists calculators row");
  await ev(`document.querySelector('#smdNarke [data-act="tools"]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('#smdNarke [data-act="tool"][data-s="la-maxdose"]');`, 10000),
    "Narkē Calculators lists la-maxdose tool");
  await ev(`document.querySelector('#smdNarke [data-act="tool"][data-s="la-maxdose"]').click(); return 1;`);
  ok(await until(`return !!document.querySelector('#smdNarke #tlSum') && !!document.querySelector('#smdNarke #tl-weight');`, 5000),
    "Narkē la-maxdose opens in DOM");
  for (const item of MATRIX) {
    for (const wt of [50, 70, 90]) {
      const [expMg, expMl] = item.doses[wt];
      await ev(`
        var btn = document.querySelector('#smdNarke button[data-act="tset"][data-k="drug"][data-v="' + ${JSON.stringify(item.key)} + '"]');
        btn.click();
        var w = document.getElementById("tl-weight");
        w.value = ${JSON.stringify(String(wt))};
        w.dispatchEvent(new Event("input", { bubbles: true }));
        var c = document.getElementById("tl-conc");
        c.value = ${JSON.stringify(item.pct)};
        c.dispatchEvent(new Event("input", { bubbles: true }));
        return 1;
      `);
      const matched = await until(`
        var sum = (document.querySelector('#smdNarke #tlSum') || {}).textContent || "";
        return sum.indexOf("${expMg} mg") >= 0 && sum.indexOf("${expMl} mL") >= 0;
      `, 3000);
      ok(matched, `Narkē la-maxdose DOM [${item.key} / ${item.pct}% @ ${wt}kg] => ${expMg} mg, ${expMl} mL`);
    }
  }
  const narkeFooter = await ev(`return (document.querySelector('#smdNarke .tl-src') || {}).textContent || "";`);
  ok(/pending specialist review/i.test(narkeFooter) && /for learning/i.test(narkeFooter),
    "Narkē la-maxdose shows pending specialist review footer");
  ok(!await ev(`return /[\\u2013\\u2014]/.test((document.getElementById('smdNarke') || {}).innerText || "");`),
    "Narkē la-maxdose screen has no em/en dashes");
  await ev(`NARKE.close(); return 1;`);

  // 3. Calculators la_maxdose + How? trace in DOM at 90 kg for every agent
  await ev(`MEDCALC.openList(); return 1;`);
  await until(`return !!document.getElementById("mcList");`, 5000);
  await ev(`MEDCALC.open("la_maxdose"); return 1;`);
  ok(await until(`return !!document.getElementById("mc_la_maxdose_drug") && !!document.getElementById("mcCalc_la_maxdose");`, 5000),
    "Calculators la_maxdose opens in DOM");
  for (const item of MATRIX) {
    const [expMg, expMl] = item.doses[90];
    await ev(`
      var sel = document.getElementById("mc_la_maxdose_drug");
      sel.value = ${JSON.stringify(item.key)};
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      var w = document.getElementById("mc_la_maxdose_weight");
      w.value = "90";
      w.dispatchEvent(new Event("input", { bubbles: true }));
      var c = document.getElementById("mc_la_maxdose_conc");
      c.value = ${JSON.stringify(item.pct)};
      c.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("mcCalc_la_maxdose").click();
      return 1;
    `);
    const matched = await until(`
      var sc = (document.getElementById("mcScore_la_maxdose") || {}).textContent || "";
      var rs = (document.getElementById("mcRes_la_maxdose") || {}).textContent || "";
      var txt = sc + " " + rs;
      return txt.indexOf("${expMg}") >= 0 && txt.indexOf("${expMl} mL") >= 0;
    `, 4000);
    ok(matched, `Calculators la_maxdose DOM [${item.key} @ 90kg] => ${expMg} mg, ${expMl} mL`);
  }
  await ev(`var bar = document.getElementById("mcScoreBar_la_maxdose"); if (bar) bar.click(); return 1;`);
  ok(await until(`
    var det = document.querySelector("#mcScore_la_maxdose .mc-score-detail");
    return !!(det && !det.hidden && /Citanest Forte/.test(det.textContent) && /UK MHRA/.test(det.textContent));
  `, 6000), "Calculators la_maxdose How? & source detail renders in DOM");
  await ev(`var cl = document.getElementById("mcClose"); if (cl) cl.click(); return 1;`);
  await sleep(200);

  // 4. Knowledge Library Protocols: local-anaesthetic-systemic-toxicity agrees in DOM
  await ev(`SMD_KBPROTO.open({ id: "local-anaesthetic-systemic-toxicity" }); return 1;`);
  ok(await until(`
    var o = (document.getElementById("sbrefOverlay") || {}).textContent || "";
    return o.indexOf("lidocaine plain 3 mg/kg, max 200 mg") >= 0 && o.indexOf("8 mg/kg") >= 0 && o.indexOf("600 mg") >= 0;
  `, 8000), "LAST clinical protocol opens in DOM with reconciled UK/DailyMed dose limits");
  ok(!await ev(`return /[\\u2013\\u2014]/.test((document.getElementById("sbrefOverlay") || {}).innerText || "");`),
    "LAST clinical protocol DOM has no em or en dashes");

  console.log(failures === 0 ? "\nALL CLINFIX PHASE 2 UI CHECKS PASSED" : `\n${failures} FAILED`);
} catch (e) {
  console.error("HARNESS ERROR:", e);
  failures++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(300);
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
  process.exit(failures === 0 ? 0 : 1);
}
