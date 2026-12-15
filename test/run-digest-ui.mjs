/* Real-browser CDP UI test for Morning rounds and night-duty digest (digest-flags.js, digest.js, digest-ui.js, digest-ui.css).
 * Usage: node test/run-digest-ui.mjs   (env: CHROME, PORT, CHROME_PORT, SHOTS)
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium"
].find((p) => existsSync(p));
if (!CHROME) {
  console.error("Chrome binary not found");
  process.exit(1);
}

const PORT = +process.env.PORT || 9147;
const CDP = +process.env.CHROME_PORT || 9547;
const OUT = process.env.SHOTS || "/tmp/stewardmd-digest";
const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2"
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.startsWith("/api/")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end('{"error":"not_found"}');
    return;
  }
  const fp = join(repo, normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, ""));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(fp)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/digest-chrome-${process.pid}`,
  "--no-first-run",
  "--disable-gpu"
], { stdio: "ignore" });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const pageErrors = [];
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  return r.result?.result?.value;
};
const ok = (pass, label) => {
  console.log(`${pass ? "PASS" : "FAIL"} ${label}`);
  if (!pass) failures++;
};
const until = async (expr, ms = 12000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
async function shot(name) {
  await ev(`document.getElementById('smdApplock')?.remove();1`);
  await sleep(250);
  await mkdir(OUT, { recursive: true });
  const r = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64"));
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") {
      pageErrors.push(JSON.stringify(m.params?.exceptionDetails || m.params));
    }
    if (pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };

  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable");
  const size = (w, h) => call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await size(390, 844);

  async function boot(setupJs, qs = "") {
    await call("Page.navigate", { url: `http://localhost:${PORT}/` });
    await until(`document.readyState==='complete'`, 30000);
    await ev(`localStorage.clear();sessionStorage.clear();${setupJs || ""};1`);
    await call("Page.navigate", { url: `http://localhost:${PORT}/${qs}` });
    ok(await until(`!!window.SMD_openSettings && !!window.SMD_DIGEST_UI && !!window.SMD_openRoute`, 30000), "app booted " + (qs || "default"));
    await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash','ghisPanel','smdApplock'].forEach(k=>document.getElementById(k)?.remove());document.querySelectorAll('.smdonb').forEach(e=>e.remove());1`);
    await sleep(250);
  }

  // 1. Flag OFF (default): complete no-op in Settings and openRoute
  await boot("", "?digest=0");   // default is ON (owner 2026-12-09): test OFF explicitly
  await ev(`SMD_openSettings();1`);
  await sleep(300);
  ok(await ev(`!document.querySelector('[data-digest-card]')`), "[flag-off] Settings has no digest card");
  ok(await ev(`SMD_DIGEST_UI.on() === false && SMD_DIGEST_UI.settingsHTML() === "" && SMD_DIGEST_UI.openSheet() === false`), "[flag-off] SMD_DIGEST_UI is inert");
  await ev(`SMD_openRoute('digest', { slot: 'morning' });1`);
  await sleep(150);
  ok(await ev(`!document.getElementById('dgSheet')`), "[flag-off] SMD_openRoute('digest') does not open sheet");

  // 2. Flag ON (?digest=1): Settings controls, Today Digest sheet, PHI-free checks, light & dark modes
  const seedData = `
    localStorage.setItem('stewardmd_account', JSON.stringify({ type: 'google', name: 'Dr Asha Nair', email: 'asha@hospital.org' }));
    localStorage.setItem('stewardmd_icu_owner', 'u-doc');
    localStorage.setItem('smd_icu_unit:u-doc', JSON.stringify({ unit: { cat: 'icu', type: 'ICU' } }));
    localStorage.setItem('stewardmd_icu_patients:u-doc', JSON.stringify([{
      id: 'p1', name: 'Ramesh Kulkarni', dx: 'Septic shock', bed: '12A', mrn: 'MRN-44120',
      state: { patient: { _id: 'p1', name: 'Ramesh Kulkarni', diagnosis: 'Septic shock' }, tasks: [{ id: 't1', status: 'open' }] }
    }]));
    const todayNum = Math.floor((Date.now() - (new Date().getTimezoneOffset() * 60000)) / 86400000);
    localStorage.setItem('smd_prep_owner', 'u-doc');
    localStorage.setItem('smd_prep_v1', JSON.stringify({
      cards: {
        'p:medicine:c:c1': [5, 2, todayNum - 1, todayNum, 1, 0],
        'p:surgery:c:c2': [5, 2, todayNum - 2, todayNum - 1, 1, 0]
      }
    }));
  `;

  for (const dark of [false, true]) {
    const tag = dark ? "[dark] " : "[light] ";
    await boot(seedData, "?digest=1&applock=0");
    await ev(`
      document.body.classList.toggle('dark', ${dark});
      window.SMD_AUTH = { currentUser: { uid: 'u-doc' } };
      window.FollowCare = {
        enabled: () => true,
        _api: { episodes: async () => ({ status: 200, body: { episodes: [{ episodeId: 'e1', status: 'escalated', escalation: 'red', patientName: 'Ramesh Kulkarni' }] } }) }
      };
      window.SMD_SHARE = { on: () => true, handoversWaiting: async () => ({ ok: true, count: 1 }) };
      SMD_openSettings();
      const skip = document.querySelector('#smdApplock .smdal-ghost, #smdApplock [data-m="none"]');
      if (skip) skip.click();
      document.getElementById('smdApplock')?.remove();
      1;
    `);
    await sleep(350);
    await ev(`document.getElementById('smdApplock')?.remove();1`);

    ok(await ev(`!!document.querySelector('[data-digest-card]')`), tag + "Settings shows digest card under Preferences");
    ok(await ev(`document.querySelector('[data-dg-sw]').getAttribute('aria-checked') === 'false' && document.querySelector('[data-dg-cfg]').hidden === true`), tag + "Digest switch starts OFF with config hidden");

    // Search in Settings finds digest
    await ev(`{
      const inp = document.querySelector('#sbrSettings .settings-search input');
      inp.value = 'digest';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }1`);
    await sleep(150);
    ok(await ev(`!document.querySelector('[data-digest-card]').closest('.settings-group').hidden`), tag + "Settings search 'digest' keeps Preferences visible");
    await ev(`{
      const inp = document.querySelector('#sbrSettings .settings-search input');
      inp.value = '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }1`);

    // Turn digest ON
    await ev(`document.querySelector('[data-dg-sw]').click();1`);
    ok(await until(`document.querySelector('[data-dg-sw]').getAttribute('aria-checked') === 'true' && !document.querySelector('[data-dg-cfg]').hidden`, 4000), tag + "Master switch turns ON and reveals times + sections");

    // Tap targets & input sizing in Settings
    const setGeom = await ev(`(() => {
      const m = document.getElementById('dgMorningTime');
      const e = document.getElementById('dgEveningTime');
      const p = document.querySelector('[data-dg-preview]');
      const secs = [...document.querySelectorAll('[data-dg-sec]')].map(b => {
        const r = b.closest('.dg-sec-row').getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      return {
        mH: m.getBoundingClientRect().height,
        mFont: parseFloat(getComputedStyle(m).fontSize),
        eH: e.getBoundingClientRect().height,
        pH: p.getBoundingClientRect().height,
        secs,
        overflow: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    ok(setGeom.mH >= 44 && setGeom.eH >= 44 && setGeom.pH >= 44, tag + "Settings time inputs & preview button >= 44px (" + JSON.stringify(setGeom) + ")");
    ok(setGeom.mFont >= 16, tag + "Time input font-size >= 16px (prevents iOS zoom): " + setGeom.mFont);
    ok(setGeom.secs.length === 4 && setGeom.secs.every(s => s.h >= 44), tag + "All 4 section rows >= 44px");
    ok(!setGeom.overflow, tag + "No horizontal overflow in Settings");

    // Change morning and evening times
    await ev(`{
      const m = document.getElementById('dgMorningTime');
      m.value = '06:45';
      m.dispatchEvent(new Event('change', { bubbles: true }));
      const e = document.getElementById('dgEveningTime');
      e.value = '21:15';
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }1`);
    await sleep(150);
    const prefsAfter = await ev(`SMD_DIGEST.getPrefs()`);
    ok(prefsAfter.morning === "06:45" && prefsAfter.evening === "21:15", tag + "Custom times persisted: " + JSON.stringify(prefsAfter));
    await ev(`{ const d = document.querySelector('[data-digest-card]'); if (d) d.scrollIntoView({ block: 'center' }); }1`);
    await shot(dark ? "01-settings-dark" : "01-settings-light");

    // Open Today Digest sheet via Preview button
    await ev(`document.querySelector('[data-dg-preview]').click();1`);
    ok(await until(`document.getElementById('dgSheet')?.classList.contains('on') && !!document.querySelector('#dgSheet .dg-row')`, 5000), tag + "Preview button opens Today Digest sheet with rows");
    await sleep(300);
    await shot(dark ? "02-sheet-dark" : "02-sheet-light");

    const sheetCheck = await ev(`(() => {
      const sh = document.getElementById('dgSheet');
      const txt = sh.innerText;
      const btns = [...sh.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect();
        return { cls: b.className, w: Math.round(r.width), h: Math.round(r.height) };
      });
      return {
        role: sh.getAttribute('role'),
        modal: sh.getAttribute('aria-modal'),
        labelledBy: sh.getAttribute('aria-labelledby'),
        activeId: document.activeElement && document.activeElement.id,
        txt,
        rectW: Math.round(sh.getBoundingClientRect().width),
        winW: window.innerWidth,
        btns,
        hasDash: /[\u2013\u2014]/.test(txt)
      };
    })()`);
    ok(sheetCheck.role === "dialog" && sheetCheck.modal === "true" && sheetCheck.labelledBy === "dgTitle", tag + "Today Digest sheet has proper dialog ARIA");
    ok(sheetCheck.activeId === "dgTitle", tag + "Focus moves to #dgTitle on open");
    ok(sheetCheck.txt.includes("1 open patient") && sheetCheck.txt.includes("1 pending task"), tag + "ICU counts rendered");
    ok(sheetCheck.txt.includes("1 red-flag reply awaiting review"), tag + "FollowCare counts rendered");
    ok(sheetCheck.txt.includes("2 cards due today"), tag + "PrepNucleus counts rendered");
    ok(sheetCheck.txt.includes("1 handover waiting"), tag + "Colleagues counts rendered");
    ok(!/Ramesh Kulkarni|MRN-44120|Septic shock/i.test(sheetCheck.txt), tag + "Zero PHI rendered in Today Digest sheet");
    ok(!sheetCheck.hasDash, tag + "Zero em/en-dashes in Today Digest sheet");
    ok(sheetCheck.rectW <= sheetCheck.winW, tag + "Sheet fits within 390px viewport");
    ok(sheetCheck.btns.every(b => b.h >= 44 && b.w >= 44), tag + "All sheet buttons >= 44x44px: " + JSON.stringify(sheetCheck.btns));

    // Switch to Night duty slot
    await ev(`document.querySelector('#dgSheet [data-dg-slot="evening"]').click();1`);
    ok(await until(`document.getElementById('dgTitle').textContent === 'Night-duty digest'`, 3000), tag + "Segment toggle switches to Night-duty digest");

    // Escape closes sheet
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(300);
    ok(await ev(`!document.getElementById('dgSheet').classList.contains('on')`), tag + "Escape closes Today Digest sheet");
  }

  // 3. Deep-link route & module row navigation + small phone (375px) + all-sections-off state
  await size(375, 812);
  await ev(`
    window.__icuOpened = 0;
    window.ICU = Object.assign(window.ICU || {}, { open: () => { window.__icuOpened++; } });
    SMD_openRoute('digest', { slot: 'morning' });
    1;
  `);
  ok(await until(`document.getElementById('dgSheet').classList.contains('on') && !!document.querySelector('[data-dg-route="icu"]')`, 4000), "[375px] SMD_openRoute('digest') opens sheet");
  await ev(`document.querySelector('[data-dg-route="icu"]').click();1`);
  await sleep(250);
  ok(await ev(`!document.getElementById('dgSheet').classList.contains('on') && window.__icuOpened === 1`), "Tapping ICU row closes digest and opens ICU");

  // All sections disabled state
  await ev(`
    SMD_DIGEST.savePrefs({ sections: { icu: false, followcare: false, prep: false, colleagues: false } });
    SMD_openRoute('digest', { slot: 'morning' });
    1;
  `);
  ok(await until(`/All digest sections are turned off/.test(document.getElementById('dgBody').innerText)`, 4000), "All-sections-off empty state renders cleanly");

  // Landscape (667x375) check
  await size(667, 375);
  await sleep(150);
  ok(await ev(`document.getElementById('dgSheet').getBoundingClientRect().height <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth`), "[landscape 667x375] Sheet fits viewport height & width");

  // Reduced motion check
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const rmDur = await ev(`getComputedStyle(document.getElementById('dgSheet')).transitionDuration`);
  ok(rmDur === "0s", "Reduced motion disables sheet slide transition (" + rmDur + ")");

  ok(pageErrors.length === 0, "Zero uncaught page errors: " + JSON.stringify(pageErrors));
} finally {
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
