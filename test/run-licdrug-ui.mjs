/* Headless Chrome UI test for licdrug (NPPA ceiling price & CDSCO fields on drug detail).
 *
 * Stubs https://api.stewardmd.in/composition in-page and verifies against real index.html + api.js:
 *   1. Matched composition renders "NPPA ceiling price" with rupee price, unit, notification date, and S.O. number.
 *   2. Unmatched near-miss composition renders no NPPA ceiling price line and still shows drug detail cleanly.
 *   3. No em-dash/en-dash in the NPPA ceiling line, no horizontal overflow on 390x844 phone viewport, light + dark mode.
 *   4. Zero runtime JS pageerrors.
 *
 * USAGE:
 *   node test/run-licdrug-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8998/").replace(/\/?$/, "/");
const PORT = 9398;
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/licdrug-ui-chrome-" + process.pid;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8998"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) {
    try { await fetch(BASE); return; } catch { await sleep(200); }
  }
  throw new Error("test/serve.mjs did not start");
}

await ensureServer();
const chrome = spawn(
  CHROME,
  [
    ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDir}`,
    "--no-first-run",
    "--disable-gpu",
    "--mute-audio",
  ],
  { stdio: "ignore" }
);

let msgId = 1;
const pending = new Map();
let ws;
let sessionId;
const pageErrors = [];

const call = (method, params) => {
  const id = msgId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params: params || {}, sessionId }));
  });
};

const ev = async (expr) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${expr}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`,
    returnByValue: true,
  });
  return r.result && r.result.result ? r.result.result.value : null;
};

let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? "PASS " : "FAIL ") + msg);
  if (!cond) fails++;
};

const STUB = `
  window.__licdrugCalls = [];
  var realFetch = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var s = String(u);
    if (s.indexOf("api.stewardmd.in") < 0) return realFetch(u, o);
    window.__licdrugCalls.push(s);
    var J = function (obj, status) {
      return Promise.resolve({
        ok: !status || status < 400,
        status: status || 200,
        json: function () { return Promise.resolve(obj); }
      });
    };
    if (s.indexOf("/composition?") >= 0) {
      var m = s.match(/[?&]name=([^&]+)/);
      var name = m ? decodeURIComponent(m[1]) : "";
      if (name === "Amoxycillin (500mg) + Clavulanic Acid (125mg)") {
        return J({
          composition: name,
          sort: "relevance",
          tier: "all",
          class: "Anti-Infectives",
          chem_class: "Penicillins",
          action_class: "Beta-lactamase inhibitor combo",
          habit_forming: "",
          total: 2,
          brands: [
            { id: 1, brand: "Augmentin 625 Duo", manufacturer: "GSK", mrp: 223.0, form: "Tablet", pack: "10 Tablets", discontinued: false },
            { id: 2, brand: "Moxikind-CV 625", manufacturer: "Mankind", mrp: 190.0, form: "Tablet", pack: "10 Tablets", discontinued: false }
          ],
          ceilingPrice: {
            price: 18.74,
            unit: "1 Tablet",
            soNo: "1575(E)",
            date: "2026-03-25",
            source: "https://nppaipdms.gov.in/compendium"
          },
          cdsco: {
            approved: true,
            year: 2002,
            source: "https://cdsco.gov.in/fdc-2002.pdf"
          }
        });
      }
      if (name === "Paracetamol (650mg)") {
        return J({
          composition: name,
          sort: "relevance",
          tier: "all",
          class: "Analgesic",
          chem_class: "Anilide",
          action_class: "Antipyretic",
          habit_forming: "",
          total: 1,
          brands: [
            { id: 3, brand: "Dolo 650", manufacturer: "Micro Labs", mrp: 33.0, form: "Tablet", pack: "15 Tablets", discontinued: false }
          ]
        });
      }
      return J({ composition: name, brands: [], total: 0 });
    }
    if (s.indexOf("/structured?") >= 0 || s.indexOf("/monograph?") >= 0) {
      return J({ found: false });
    }
    if (s.indexOf("/health") >= 0) return J({ ok: true, rows: 412224 });
    return J({ results: [] });
  };
`;

try {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  if (!ver) throw new Error("Chrome DevTools did not start");

  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method === "Runtime.exceptionThrown") {
      pageErrors.push(m.params?.exceptionDetails?.text || "exception");
    }
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;

  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: STUB });
  await call("Page.navigate", { url: BASE });

  let ready = false;
  for (let i = 0; i < 80; i++) {
    await sleep(300);
    if (await ev("return !!(window.MEDDB && MEDDB.openComposition)") === true) { ready = true; break; }
  }
  if (!ready) throw new Error("MEDDB did not load");

  await ev(`["smdBootSplash","introPoster","splash","accountGate","introOverlay"].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();});return 1;`);

  // 1) Matched composition shows NPPA ceiling price with notification date (light mode)
  await ev(`MEDDB.openComposition("Amoxycillin (500mg) + Clavulanic Acid (125mg)"); return 1;`);
  await sleep(700);
  const matched = JSON.parse(await ev(`
    var n = document.getElementById("dbNppaCeiling");
    var gen = document.querySelector(".db-gen");
    var bb = document.getElementById("dbBrandBtn");
    var r = n ? n.getBoundingClientRect() : null;
    return JSON.stringify({
      title: gen ? gen.textContent.trim() : "",
      text: n ? n.textContent.trim() : "",
      brandsText: bb ? bb.textContent.trim() : "",
      scrollOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      rectOk: !!(r && r.width > 0 && r.right <= window.innerWidth + 1)
    });
  `));

  ok(/Amoxycillin \(500mg\) \+ Clavulanic Acid \(125mg\)/.test(matched.title), "matched composition title rendered");
  ok(/NPPA ceiling price/.test(matched.text), "NPPA ceiling price label rendered: " + matched.text);
  ok(/₹18\.74/.test(matched.text) && /1 Tablet/.test(matched.text), "NPPA ceiling price value and unit rendered");
  ok(/Notified 2026-03-25/.test(matched.text) && /1575\(E\)/.test(matched.text), "NPPA notification date and S.O. number rendered");
  ok(!/[—–]/.test(matched.text), "no em-dash or en-dash in NPPA ceiling line");
  ok(!matched.scrollOverflow && matched.rectOk, "fits 390px mobile viewport without horizontal overflow");
  ok(/2\s*brands/i.test(matched.brandsText), "brands pill still shows brand count: " + matched.brandsText);

  // 2) Dark mode check on matched composition
  const darkOk = JSON.parse(await ev(`
    document.body.classList.add("dark");
    var n = document.getElementById("dbNppaCeiling");
    var cs = n ? getComputedStyle(n) : null;
    var b = n ? n.querySelector("b") : null;
    var bcs = b ? getComputedStyle(b) : null;
    return JSON.stringify({
      visible: !!(n && cs && cs.display !== "none" && cs.opacity !== "0"),
      color: cs ? cs.color : "",
      priceColor: bcs ? bcs.color : ""
    });
  `));
  ok(darkOk.visible && darkOk.color !== darkOk.priceColor, "dark mode renders readable NPPA ceiling price line");
  await ev(`document.body.classList.remove("dark"); return 1;`);

  // 3) Unmatched near-miss composition shows NO NPPA ceiling price line
  await ev(`MEDDB.openComposition("Paracetamol (650mg)"); return 1;`);
  await sleep(700);
  const unmatched = JSON.parse(await ev(`
    var n = document.getElementById("dbNppaCeiling");
    var gen = document.querySelector(".db-gen");
    return JSON.stringify({
      title: gen ? gen.textContent.trim() : "",
      hasNppa: !!n,
      scrollOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
    });
  `));
  ok(/Paracetamol \(650mg\)/.test(unmatched.title), "unmatched composition title rendered");
  ok(unmatched.hasNppa === false, "unmatched near-miss does not show NPPA ceiling price line");
  ok(!unmatched.scrollOverflow, "unmatched composition does not overflow 390px viewport");

  ok(pageErrors.length === 0, "zero runtime JS exceptions (" + pageErrors.join("; ") + ")");
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
  try { (await import("node:fs")).rmSync(userDir, { recursive: true, force: true }); } catch {}
}

if (fails > 0) process.exit(1);
console.log("ALL LICDRUG UI CHECKS PASSED");
