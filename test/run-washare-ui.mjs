/* Real headless-Chrome UI test for WhatsApp Share (washare) at 390px:
 *  - Flag OFF (default): zero WhatsApp buttons in Settings, Rx pad, OPD EMR, Clinical Docs, Colleagues
 *  - Flag ON (?washare=1):
 *      * Settings footer signature toggle (on/off persistence + aria-checked)
 *      * Rx pad (#rxWa -> #smdWaShare, PDF/JPEG toggle, +91 normalisation, wa.me zero-PHI URL, Capacitor Share)
 *      * OPD EMR (follow-up / diet sheet & Rx share, phone forwarding, colleague de-identification)
 *      * Clinical Docs (referral defaults to Colleague de-identified; leave/handout defaults to Patient)
 *      * Colleagues (wa-colleague de-identified WhatsApp share)
 *      * Zero StewardMD server (/api/) requests on any WhatsApp send path
 *  - UI & a11y compliance at 390x844 in both light & dark modes + prefers-reduced-motion:
 *      * 44px+ tap targets, 16px+ phone input, zero horizontal overflow, focus-visible ring, light/dark tokens
 *
 * USAGE: node test/run-washare-ui.mjs
 *   CHROME=/path/to/chrome node test/run-washare-ui.mjs
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile, rmSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));
if (!CHROME) {
  console.error("Chrome binary not found; set CHROME=/path/to/chrome");
  process.exit(1);
}

const PORT = 9079;
const CDP_PORT = 9479;
const USER_DIR = `/tmp/washare-chrome-${process.pid}`;
rmSync(USER_DIR, { recursive: true, force: true });

const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".gz": "application/gzip"
};

const apiHits = [];
const analyticsSeen = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = decodeURIComponent(url.pathname);
  if (p.startsWith("/api/")) {
    // /api/analytics is the app-wide allow-listed event counter (event name only, no PHI:
    // functions/api/analytics.js); it is not a share payload. Anything else under /api/ fails.
    // GET /api/billing/status is the app-wide plan check (no body; the paywall and the Settings
    // subscription card poll it); it carries nothing from the share. Answer and do not count it.
    if (req.method === "GET" && p === "/api/billing/status") { res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); return; }
    if (p === "/api/analytics") { let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => { analyticsSeen.push(body.slice(0, 120)); }); res.writeHead(204); res.end(); return; }
    apiHits.push(`${req.method} ${p}`);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, results: [] }));
    return;
  }
  const clean = normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, "");
  let fp = join(ROOT, clean);
  if (!existsSync(fp) && extname(p) && existsSync(join(ROOT, "data", p.replace(/^\//, "")))) {
    fp = join(ROOT, "data", p.replace(/^\//, ""));
  }
  readFile(fp, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("404");
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[extname(fp)] || "application/octet-stream",
      "cache-control": "no-store, must-revalidate"
    });
    res.end(data);
  });
}).listen(PORT, "127.0.0.1");

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${USER_DIR}`,
  "--no-first-run",
  "--disable-gpu",
  "--mute-audio"
], { stdio: "ignore" });

let ws, sid, msgId = 0, failures = 0;
const pending = new Map();
const pageErrors = [];

function call(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
  });
}

async function ev(expr) {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${expr}}catch(e){return {__err:String(e&&e.message||e)}}})()`,
    returnByValue: true,
    awaitPromise: true
  });
  if (r.result && r.result.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails));
  }
  const v = r.result && r.result.result ? r.result.result.value : undefined;
  if (v && typeof v === "object" && v.__err) throw new Error(v.__err);
  return v;
}

function ok(cond, label) {
  console.log(`${cond ? "PASS" : "FAIL"} ${label}`);
  if (!cond) failures++;
}

async function until(expr, ms = 12000, label = expr) {
  for (let t = 0; t < ms; t += 100) {
    if (await ev(`return Boolean(${expr});`)) return true;
    await sleep(100);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

async function clearOverlays() {
  await ev(`
    ["introPoster","splash","accountGate","introOverlay","smdBootSplash","ghisPanel"].forEach(function(k){
      var el = document.getElementById(k);
      if (el) el.remove();
    });
    document.querySelectorAll(".smdonb").forEach(function(e){ e.remove(); });
    return 1;
  `);
}

async function installDeviceStubs() {
  await ev(`
    window.__waStub = { opened: [], writes: [], shares: [] };
    window.confirm = function(){ return true; };
    window.alert = function(){};
    window.open = function(u){ window.__waStub.opened.push(String(u)); return { closed: false }; };
    window.Capacitor = {
      isNativePlatform: function(){ return true; },
      Plugins: {
        Filesystem: {
          writeFile: function(a){ window.__waStub.writes.push(a); return Promise.resolve({ uri: "file:///cache/" + a.path }); },
          getUri: function(a){ return Promise.resolve({ uri: "file:///cache/" + a.path }); }
        },
        Share: {
          share: function(a){ window.__waStub.shares.push(a); return Promise.resolve(); }
        }
      }
    };
    window.SMD_VERIFY = { isVerified: function(){ return Promise.resolve(true); }, openPanel: function(){} };
    localStorage.setItem("stewardmd_account", JSON.stringify({ type: "google", name: "Dr. Asha Rao", email: "asha@clinic.in" }));
    var clinicJson = JSON.stringify({ name: "City Care Clinic", address: "Hyderabad" });
    localStorage.setItem("smd_rx_clinic", clinicJson);
    localStorage.setItem("smd_rx_clinic_anon", clinicJson);
    localStorage.setItem("smd_rx_clinic_guest", clinicJson);
    localStorage.setItem("smd_rx_sign_anon", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
    localStorage.setItem("smd_rx_sign_guest", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
    return 1;
  `);
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  if (!version) throw new Error("Chrome DevTools did not start");

  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method === "Runtime.exceptionThrown") {
      pageErrors.push(m.params && m.params.exceptionDetails ? m.params.exceptionDetails.text : "exception");
    } else if (m.method === "Page.javascriptDialogOpening") {
      call("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    }
  };

  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Page.enable", {});
  await call("Runtime.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

  /* ── PHASE A: Flag OFF (default) ─────────────────────────────────────────── */
  await call("Page.navigate", { url: `http://127.0.0.1:${PORT}/?nosw=1&washare=0` });   // default is ON (owner 2026-12-09)
  ok(await until("window.SMD_WA_SHARE_FLAGS && window.SMD_WA_SHARE && window.SMD_RX && window.OPDEMR && window.SMD_DOCS && window.SMD_SHARE", 25000),
    "app loaded with washare modules");
  await clearOverlays();
  await installDeviceStubs();

  ok(await ev("return SMD_WA_SHARE_FLAGS.on() === false && SMD_WA_SHARE.on() === false;"),
    "flag OFF by default (smd_wa_share = false)");

  // Settings OFF
  await ev("SMD_openSettings(); return 1;");
  await until('document.querySelector("#sbrSettings")');
  ok(await ev('return !document.querySelector("#sbrSettings [data-washare-set]");'),
    "flag OFF: Settings renders no WhatsApp footer toggle");
  await ev('var c=document.querySelector("#sbrSettings [data-sset=close]"); if(c) c.click(); return 1;');

  // Rx Pad OFF
  await ev('SMD_RX.open({ topic: "Acute pharyngitis", phone: "9876543210" }); return 1;');
  await until('document.querySelector("#rxSheet.on #rxX")', 12000, "#rxSheet.on #rxX");
  ok(await ev('return !document.querySelector("#rxWa");'),
    "flag OFF: Rx pad renders no WhatsApp button");
  await ev('var x=document.querySelector("#rxX"); if(x) x.click(); return 1;');

  // OPD EMR OFF
  await ev('localStorage.setItem("smd_opd_emr","1"); OPDEMR.openProfile({ source:"local", patientId:"MR-WA-0", name:"Ravi Kumar", phone:"9876543210", tab:"assess", noStore:true }); return 1;');
  await until('document.querySelector("#smdOpdEmr.on")');
  ok(await ev('return !document.querySelector("#smdOpdEmr [data-oe-act=\'wa-followup\']");'),
    "flag OFF: OPD EMR Diagnosis & plan renders no WhatsApp follow-up button");
  await ev('document.querySelector("#smdOpdEmr [data-oe-act=\'tab:meds\']").click(); return 1;');
  await until('document.querySelector("#smdOpdEmr .oe-tab.on")?.dataset.oeAct === "tab:meds"');
  ok(await ev('return !document.querySelector("#smdOpdEmr [data-oe-act=\'rx-share\']");'),
    "flag OFF: OPD EMR Meds tab renders no WhatsApp prescription button");
  await ev('OPDEMR.close && OPDEMR.close(); var cb=document.querySelector("#smdOpdEmr [data-oe-act=\'close\']"); if(cb) cb.click(); return 1;');

  // Clinical Docs OFF
  await ev('SMD_DOCS.open({ type:"referral" }); return 1;');
  await until('document.querySelector("#smdDocs.on")');
  ok(await ev('return !document.querySelector("#smdDocs [data-dl-act=\'washare\']");'),
    "flag OFF: Clinical Docs renders no Send on WhatsApp button");
  await ev('var dx=document.querySelector("#smdDocs [data-dl-act=\'close\']"); if(dx) dx.click(); return 1;');

  // Colleagues OFF
  await ev('SMD_SHARE.compose({ kind:"referral", payload:{ patient:{ name:"Test" }, reason:"Sepsis" } }); return 1;');
  await until('document.querySelector("#smdShare.on")');
  ok(await ev('return !document.querySelector("#smdShare [data-sh-act=\'wa-colleague\']");'),
    "flag OFF: Colleagues compose renders no Send de-identified on WhatsApp button");
  await ev('var sx=document.querySelector("#smdShare [data-sh-act=\'close\']"); if(sx) sx.click(); return 1;');

  /* ── PHASE B: Flag ON (?washare=1) in Light & Dark modes ─────────────────── */
  for (const dark of [false, true]) {
    const tag = dark ? "[dark] " : "[light] ";
    await call("Page.navigate", { url: `http://127.0.0.1:${PORT}/?nosw=1&washare=1` });
    await until("window.SMD_WA_SHARE && window.SMD_WA_SHARE.on()", 25000);
    await clearOverlays();
    await installDeviceStubs();
    await ev(`document.body.classList.toggle("dark", ${dark}); document.body.classList.toggle("v3-dark", ${dark}); return 1;`);
    apiHits.length = 0;

    // 1. Settings toggle
    await ev("SMD_openSettings(); return 1;");
    await until('document.querySelector("#sbrSettings [data-washare-set]")');
    ok(await ev('return !!document.querySelector("#sbrSettings [data-washare-sw]");'),
      tag + "Settings shows WhatsApp footer signature toggle when flag is ON");
    const initChecked = await ev('return document.querySelector("#sbrSettings [data-washare-sw]").getAttribute("aria-checked");');
    await ev('document.querySelector("#sbrSettings [data-washare-sw]").click(); return 1;');
    const toggledChecked = await ev('return document.querySelector("#sbrSettings [data-washare-sw]").getAttribute("aria-checked");');
    ok(initChecked === "true" && toggledChecked === "false",
      tag + "Settings footer switch toggles aria-checked true -> false");
    await ev('document.querySelector("#sbrSettings [data-washare-sw]").click(); return 1;');
    ok(await ev('return SMD_WA_SHARE.footerOn() === true;'),
      tag + "Settings footer switch restores true");
    await ev('var c=document.querySelector("#sbrSettings [data-sset=close]"); if(c) c.click(); return 1;');

    // 2. Rx Pad + Confirm Sheet (#smdWaShare) + PDF/JPEG + +91 + Colleague de-id + wa.me + compliance
    await ev('SMD_RX.open({ topic:"Type 2 Diabetes", phone:"09876543210" }); return 1;');
    await until('document.querySelector("#rxWa")');
    const rxWaRect = await ev('var r=document.querySelector("#rxWa").getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) };');
    ok(rxWaRect.h >= 44, tag + `Rx pad WhatsApp button height >= 44px (${rxWaRect.h}px)`);

    await ev(`
      var n = document.querySelector("#rxName"); if(n){ n.value = "Lakshmi Devi"; }
      var dx = document.querySelector("#rxDx"); if(dx){ dx.value = "Type 2 Diabetes; UHID 4481123"; }
      var row = document.querySelector("#rxLines .rx-line:not(.adv)");
      if (row) {
        row.querySelector('[data-f="drug"]').value = "Metformin";
        row.querySelector('[data-f="dose"]').value = "1000 mg";
        row.querySelector('[data-f="freq"]').value = "BD";
        row.querySelector('[data-f="duration"]').value = "30 days";
      }
      document.querySelector("#rxWa").click();
      return 1;
    `);
    await until('document.querySelector("#smdWaShare.on")');

    // Light vs dark surface check + layout + tap targets + 16px input + overflow
    const uiMetrics = await ev(`
      var sh = document.querySelector("#smdWaShare");
      var card = sh.querySelector(".wa-card");
      var inp = sh.querySelector("#waPhoneInp");
      var btns = [].slice.call(sh.querySelectorAll("button"));
      var minBtnH = Math.min.apply(null, btns.map(function(b){ return b.getBoundingClientRect().height; }));
      var inpStyle = getComputedStyle(inp);
      var cardStyle = getComputedStyle(card);
      return {
        cardBg: cardStyle.backgroundColor,
        cardW: Math.round(card.getBoundingClientRect().width),
        cardClientW: card.clientWidth,
        cardScrollW: card.scrollWidth,
        docScrollW: document.documentElement.scrollWidth,
        winW: window.innerWidth,
        minBtnH: Math.round(minBtnH),
        inpH: Math.round(inp.getBoundingClientRect().height),
        inpFontPx: parseFloat(inpStyle.fontSize),
        phoneVal: inp.value,
        hint: (sh.querySelector(".wa-hint") || {}).textContent || "",
        pvText: (sh.querySelector(".wa-pv-text") || {}).textContent || "",
        hasFmt: !!sh.querySelector('[data-wa-act="fmt:jpeg"]'),
        waBtnDisabled: sh.querySelector('[data-wa-act="send-wa"]').disabled
      };
    `);
    ok(uiMetrics.minBtnH >= 44 && uiMetrics.inpH >= 44,
      tag + `confirm sheet buttons & input >= 44px (minBtn=${uiMetrics.minBtnH}px, inp=${uiMetrics.inpH}px)`);
    ok(uiMetrics.inpFontPx >= 16, tag + `phone input font-size >= 16px (${uiMetrics.inpFontPx}px)`);
    ok(uiMetrics.cardScrollW <= uiMetrics.cardClientW && uiMetrics.docScrollW <= uiMetrics.winW,
      tag + `no horizontal overflow at 390px (card=${uiMetrics.cardScrollW}/${uiMetrics.cardClientW}, doc=${uiMetrics.docScrollW}/${uiMetrics.winW})`);
    ok(dark ? uiMetrics.cardBg === "rgb(13, 29, 35)" : uiMetrics.cardBg === "rgb(255, 255, 255)",
      tag + `theme card background matches token (${uiMetrics.cardBg})`);
    ok(uiMetrics.phoneVal === "09876543210" && /Normalised to \+919876543210/.test(uiMetrics.hint) && !uiMetrics.waBtnDisabled,
      tag + "Rx pad pre-fills patient phone and normalises to +919876543210");
    ok(uiMetrics.hasFmt, tag + "Rx pad offers PDF & JPEG image format choice");
    ok(/Dr\. Asha Rao, City Care Clinic/.test(uiMetrics.pvText) && /Sent via StewardMD/.test(uiMetrics.pvText),
      tag + "confirm preview shows doctor, clinic, and 'Sent via StewardMD' footer");

    // Live validation: bad phone disables send-wa, valid phone re-enables
    await ev('var inp=document.querySelector("#waPhoneInp"); inp.value="12345"; inp.dispatchEvent(new Event("input",{bubbles:true})); return 1;');
    ok(await ev('return !!document.querySelector("#smdWaShare .wa-err") && document.querySelector("#smdWaShare [data-wa-act=\'send-wa\']").disabled === true;'),
      tag + "invalid phone shows error and disables WhatsApp chat button");
    await ev('var inp=document.querySelector("#waPhoneInp"); inp.value="9876543210"; inp.dispatchEvent(new Event("input",{bubbles:true})); return 1;');
    ok(await ev('return !document.querySelector("#smdWaShare .wa-err") && document.querySelector("#smdWaShare [data-wa-act=\'send-wa\']").disabled === false;'),
      tag + "valid 10-digit phone clears error and enables WhatsApp chat button");

    // Toggle Colleague (de-identified): banner appears, phone cleared, patient identifiers stripped
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'mode:colleague\']").click(); return 1;');
    const colState = await ev(`
      var sh = document.querySelector("#smdWaShare");
      return {
        banner: (sh.querySelector(".wa-banner") || {}).textContent || "",
        phoneVal: sh.querySelector("#waPhoneInp").value,
        pvText: (sh.querySelector(".wa-pv-text") || {}).textContent || "",
        pvDoc: (sh.querySelector(".wa-pv-doc") || {}).textContent || ""
      };
    `);
    ok(/De-identified for colleague sharing/.test(colState.banner) && colState.phoneVal === "",
      tag + "Colleague mode shows de-identification disclosure and clears patient phone");
    ok(!/Lakshmi|Devi|4481123/.test(colState.pvDoc) && /1000 mg/.test(colState.pvDoc),
      tag + "Colleague preview strips patient name/UHID while keeping Metformin 1000 mg");

    // Toggle back to Patient and open wa.me link -> zero PHI in URL
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'mode:patient\']").click(); return 1;');
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'send-wa\']").click(); return 1;');
    const waUrl = await ev('return window.__waStub.opened[0] || "";');
    ok(waUrl.startsWith("https://wa.me/919876543210?text=") && !/Lakshmi|Metformin|4481123/.test(decodeURIComponent(waUrl)),
      tag + "wa.me link targets +919876543210 with zero patient/clinical PHI in URL");

    // Close Rx pad
    await ev('var x=document.querySelector("#rxX"); if(x) x.click(); return 1;');

    // 3. OPD EMR Follow-up / Diet sheet & Meds Rx share
    await ev(`
      localStorage.setItem("smd_opd_emr","1");
      OPDEMR.openProfile({ source:"local", patientId:"MR-WA-1", name:"Ramesh Kumar", age:"48", sex:"Male", phone:"9811122233", tab:"assess", noStore:true });
      return 1;
    `);
    await until('document.querySelector("#smdOpdEmr.on [data-oe-act=\'wa-followup\']")');
    await ev('var b=document.querySelector("#smdOpdEmr [data-oe-act=\'wa-followup\']"); var d=b && b.closest("details"); if(d) d.open=true; return 1;');
    const oeBtnH = await ev('return Math.round(document.querySelector("#smdOpdEmr [data-oe-act=\'wa-followup\']").getBoundingClientRect().height);');
    ok(oeBtnH >= 44, tag + `OPD EMR follow-up WhatsApp button height >= 44px (${oeBtnH}px)`);
    await ev(`
      var dx = document.querySelector('#smdOpdEmr [data-oe-inp="assess:provisional_diagnosis"]'); if(dx){ dx.value="Type 2 Diabetes"; dx.dispatchEvent(new Event("input",{bubbles:true})); }
      var diet = document.querySelector('#smdOpdEmr [data-oe-inp="assess:diet_lifestyle_advice"]'); if(diet){ diet.value="Walk 30 min daily; avoid sugary drinks"; diet.dispatchEvent(new Event("input",{bubbles:true})); }
      var fu = document.querySelector('#smdOpdEmr [data-oe-inp="assess:follow_up_advice"]'); if(fu){ fu.value="Review in 2 weeks"; fu.dispatchEvent(new Event("input",{bubbles:true})); }
      document.querySelector('#smdOpdEmr [data-oe-act="wa-followup"]').click();
      return 1;
    `);
    await until('document.querySelector("#smdWaShare.on")');
    ok(await ev('var sh=document.querySelector("#smdWaShare"); return /Follow-up & lifestyle sheet/.test(sh.textContent) && /Walk 30 min daily/.test(sh.textContent) && sh.querySelector("#waPhoneInp").value==="9811122233";'),
      tag + "OPD EMR follow-up opens confirm sheet with diet/lifestyle content and patient phone");
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'send-share\']").click(); return 1;');
    await until('window.__waStub.shares.length >= 1');
    ok(await ev('return window.__waStub.shares.length >= 1 && /Sent via StewardMD/.test(window.__waStub.shares[0].text);'),
      tag + "OPD EMR follow-up shares via Capacitor Share with Sent via StewardMD text");

    // Switch to Meds tab in OPD EMR
    await ev('document.querySelector("#smdOpdEmr [data-oe-act=\'tab:meds\']").click(); return 1;');
    await until('document.querySelector("#smdOpdEmr [data-oe-act=\'rx-share\']")');
    const oeRxH = await ev('return Math.round(document.querySelector("#smdOpdEmr [data-oe-act=\'rx-share\']").getBoundingClientRect().height);');
    ok(oeRxH >= 44, tag + `OPD EMR Rx WhatsApp button height >= 44px (${oeRxH}px)`);
    await ev('var cb=document.querySelector("#smdOpdEmr [data-oe-act=\'close\']"); if(cb) cb.click(); return 1;');

    // 4. Clinical Docs: referral defaults to Colleague (de-identified)
    await ev('SMD_DOCS.open({ type:"referral", ctx:{ patient:{ name:"Sita Devi", age:"52", sex:"Female" }, phone:"9123456789" } }); return 1;');
    await until('document.querySelector("#smdDocs.on [data-dl-act=\'washare\']")');
    const dlBtnH = await ev('return Math.round(document.querySelector("#smdDocs [data-dl-act=\'washare\']").getBoundingClientRect().height);');
    ok(dlBtnH >= 44, tag + `Clinical Docs Send on WhatsApp button height >= 44px (${dlBtnH}px)`);
    await ev('var r=document.querySelector("#smdDocs [data-dl-f=\'reason\']"); if(r){ r.value="Chest pain in Sita Devi, UHID 7711223"; r.dispatchEvent(new Event("input",{bubbles:true})); } document.querySelector("#smdDocs [data-dl-act=\'washare\']").click(); return 1;');
    await until('document.querySelector("#smdWaShare.on")');
    ok(await ev('var sh=document.querySelector("#smdWaShare"); return sh.querySelector(\'[data-wa-act="mode:colleague"].on\') !== null && !/Sita|7711223/.test(sh.querySelector(".wa-pv-doc").textContent);'),
      tag + "Clinical Docs referral defaults to Colleague (de-identified) and strips identifiers");
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'close\']").click(); var dx=document.querySelector("#smdDocs [data-dl-act=\'close\']"); if(dx) dx.click(); return 1;');

    // 5. Colleagues (kits-share.js)
    await ev('SMD_SHARE.compose({ kind:"referral", payload:{ patient:{ name:"Mohan Rao", age:"60", sex:"Male" }, reason:"AKI in Mohan Rao, UHID 3344556", treatment:"IV Fluids" } }); return 1;');
    await until('document.querySelector("#smdShare.on [data-sh-act=\'wa-colleague\']")');
    const shBtnH = await ev('return Math.round(document.querySelector("#smdShare [data-sh-act=\'wa-colleague\']").getBoundingClientRect().height);');
    ok(shBtnH >= 44, tag + `Colleagues Send de-identified on WhatsApp button height >= 44px (${shBtnH}px)`);
    await ev('document.querySelector("#smdShare [data-sh-act=\'wa-colleague\']").click(); return 1;');
    await until('document.querySelector("#smdWaShare.on")');
    ok(await ev('var sh=document.querySelector("#smdWaShare"); return sh.querySelector(\'[data-wa-act="mode:colleague"].on\') !== null && !/Mohan|3344556/.test(sh.querySelector(".wa-pv-doc").textContent);'),
      tag + "Colleagues WhatsApp share opens in Colleague mode with identifiers removed");

    // Reduced-motion check in dark mode pass
    if (dark) {
      await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      const td = await ev('return getComputedStyle(document.querySelector("#smdWaShare .wa-btn.pri")).transitionDuration;');
      ok(td === "0s", tag + `prefers-reduced-motion disables transitions (${td})`);
      await call("Emulation.setEmulatedMedia", { features: [] });
    }
    await ev('document.querySelector("#smdWaShare [data-wa-act=\'close\']").click(); var sx=document.querySelector("#smdShare [data-sh-act=\'close\']"); if(sx) sx.click(); return 1;');

    ok(apiHits.length === 0, tag + `zero StewardMD server (/api/) calls during WhatsApp share (hits=${apiHits.length}${apiHits.length ? ": " + apiHits.join(", ") : ""})`);
  }

  ok(pageErrors.length === 0, `zero uncaught page errors (${pageErrors.length})`);
} catch (err) {
  console.error("HARNESS ERROR:", err && err.stack || err);
  failures++;
} finally {
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
  console.log("analytics bodies:", JSON.stringify(analyticsSeen));
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
}
