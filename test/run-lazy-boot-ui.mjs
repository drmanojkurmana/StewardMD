/* Headless Chrome UI test for smd_lazy_boot (Phase 3):
 *   1. Flag OFF (?lazyboot=0): all scripts load eagerly at boot, no stubs, zero uncaught errors.
 *   2. Flag ON (?lazyboot=1): module scripts deferred at boot, every Home tile + lazy module opens
 *      on first use without uncaught errors, second open adds nothing.
 *
 * USAGE: node test/run-lazy-boot-ui.mjs   (CHROME=/path/to/chrome)
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));

const PORT = Number(process.env.PORT || 9073);
const CDP = Number(process.env.CDP_PORT || 9473);
const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".gz": "application/gzip",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4"
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  if (p.startsWith("/api/")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end('{"error":"not_found"}');
    return;
  }
  let fp = join(repo, normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, ""));
  if (!existsSync(fp) && extname(p) && existsSync(join(repo, "data", p.replace(/^\//, "")))) {
    fp = join(repo, "data", p.replace(/^\//, ""));
  }
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, {
      "content-type": TYPES[extname(fp)] || "application/octet-stream",
      "cache-control": "no-store, must-revalidate"
    });
    res.end(data);
  });
}).listen(PORT);

const flags = [
  "--headless=new",
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/lazy-boot-ui-${process.pid}`,
  "--no-first-run",
  "--disable-gpu",
  "--mute-audio"
];
if (process.getuid && process.getuid() === 0) flags.push("--no-sandbox");
const chrome = spawn(CHROME, flags, { stdio: "ignore" });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const uncaught = [];

const call = (method, params = {}, withSession = true) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  const msg = { id: n, method, params };
  if (withSession && sid) msg.sessionId = sid;
  ws.send(JSON.stringify(msg));
});

const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  }
  return r.result?.result?.value;
};

const ok = (pass, label) => {
  console.log(`${pass ? "PASS" : "FAIL"} ${label}`);
  if (!pass) failures++;
};

const until = async (expr, ms = 25000) => {
  for (let t = 0; t < ms; t += 150) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(150);
  }
  return false;
};

const CLEAR_GATES = `['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`;
const ERROR_PROBE = `(() => {
  window.__lbErrors = [];
  window.addEventListener('error', (e) => {
    window.__lbErrors.push((e.message || 'error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    window.__lbErrors.push('rejection: ' + (r && r.message ? r.message : String(r)));
  });
})();`;

async function freshContext() {
  const ctx = (await call("Target.createBrowserContext", {}, false)).result.browserContextId;
  const tgt = (await call("Target.createTarget", { url: "about:blank", browserContextId: ctx }, false)).result.targetId;
  sid = (await call("Target.attachToTarget", { targetId: tgt, flatten: true }, false)).result.sessionId;
  await call("Page.enable", {}, sid);
  await call("Runtime.enable", {}, sid);
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: ERROR_PROBE });
  return ctx;
}

async function dismissBetaAndModals() {
  await ev(`(() => {
    document.querySelectorAll('.smd-beta-ov .smd-beta-b').forEach(b => b.click());
  })();1`);
  await sleep(150);
  await ev(`(() => {
    try { if (window.closeAllModules) closeAllModules(); } catch (e) {}
    try { if (window.SB && SB.closeRef) SB.closeRef(); } catch (e) {}
    try { if (window.SB && SB.close) SB.close(); } catch (e) {}
    try { const sc = document.getElementById('hvScrim'); if (sc && document.getElementById('hvSheet')?.classList.contains('on')) sc.click(); } catch (e) {}
    document.querySelectorAll('.smd-beta-ov, .smd-xa-ov, #smdModal, .smd-modal-ov, #smdConnectOverlay').forEach(el => {
      try { el.remove(); } catch (e) {}
    });
    ['CLINIX','SURGX','PGLOG','CME','FUNDX','KARDIOX','THOREX','SKNX','ATLAS','OPHTHALMOS','TOKOS','PREP','NARKE',
     'ICU','WARD','OPDEMR','MEDCALC','MEDDRUGS','MEDLIST','SMD_RX','SMD_VOICE','SMD_WS','SMD_KITS','SMD_DOCS',
     'SMD_REVIEW','SMD_MAIL','SMD_SHARE','SMD_DOSECALC','SMD_ADULT_REF','SMD_GOVSCHEMES','ELYTE','SMD_IPATHWAY',
     'SMD_ICD','ABG','SMD_RESEARCH','SMD_NEO_HUB','INSULIN','CodeBlueLive','SMD_ONCOHOME','SMD_ONCOTREE',
     'SMD_ONCOSTAGING','SMD_CLINIC','SMD_SHARED','FollowCare','QUEUE'].forEach(g => {
      try { if (window[g] && !window[g].__lazyBoot && typeof window[g].close === 'function') window[g].close(); } catch (e) {}
    });
    document.body.style.overflow = '';
  })();1`);
  await sleep(120);
}

try {
  let v;
  for (let i = 0; i < 80; i++) {
    try { v = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(250); }
  }
  if (!v) throw new Error("Chrome did not start");
  ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params?.exceptionDetails;
      uncaught.push((d?.text || "exception") + " " + (d?.exception?.description || d?.url || ""));
    }
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };

  // ---- 1. Flag OFF baseline ----
  const offCtx = await freshContext();
  await call("Page.navigate", { url: `http://localhost:${PORT}/index.html?lazyboot=0` });
  ok(await until("document.readyState === 'complete' && !!window.SMD_LAZY_BOOT && !!document.querySelector('#rnavToolsGrid .rnav-tile')", 30000), "flag off: page + Home grid booted");
  await sleep(600);
  await ev(CLEAR_GATES);
  const offScripts = await ev("document.querySelectorAll('script[src]').length");
  const offStats = await ev("SMD_LAZY_BOOT.stats()");
  const offStubs = await ev("[window.FUNDX,window.ICU,window.MEDCALC,window.SURGX,window.OPDEMR].some(x => x && x.__lazyBoot)");
  const offErrs = await ev("window.__lbErrors.slice()");
  ok(!offStats.on && offStats.deferredFiles === 0, `flag off: SMD_LAZY_BOOT off, 0 deferred files (scripts=${offScripts})`);
  ok(!offStubs, "flag off: real modules loaded directly, no lazy-boot stubs");
  ok(offErrs.length === 0 && uncaught.length === 0, "flag off: zero uncaught errors" + (offErrs.length ? " " + JSON.stringify(offErrs) : ""));
  await call("Target.disposeBrowserContext", { browserContextId: offCtx }, false);
  uncaught.length = 0;

  // ---- 2. Flag ON: returning clinician with modules enabled ----
  const onCtx = await freshContext();
  await call("Page.navigate", { url: `http://localhost:${PORT}/index.html?lazyboot=1` });
  await until("document.readyState === 'complete'", 20000);
  await ev(`(() => {
    localStorage.setItem('smd_lazy_boot', '1');
    localStorage.setItem('stewardmd_account', JSON.stringify({ uid: 'test-u1', email: 'drmanojkurmana@gmail.com', name: 'Dr Test' }));
    localStorage.setItem('smd_xa_dev', '1');
    localStorage.setItem('smd_cme', '1');
    localStorage.setItem('smd_opd_queue', '1');
    localStorage.setItem('smd_review_desk', '1');
    localStorage.setItem('smd_kits_share', '1');
    localStorage.setItem('smd_mail', '1');
    localStorage.setItem('smd_kb_bulletins', '1');
    localStorage.setItem('smd_onco_home', '1');
    localStorage.setItem('smd_wa_share', '1');
    localStorage.setItem('smd_ob2_pre_done', '1');
    localStorage.setItem('smd_tour_done', '1');
  })();1`);
  await call("Page.navigate", { url: `http://localhost:${PORT}/index.html?lazyboot=1&xadev=1` });
  ok(await until("document.readyState === 'complete' && !!window.SMD_LAZY_BOOT && !!document.querySelector('#rnavToolsGrid .rnav-tile')", 30000), "flag on: page + Home grid booted");
  await sleep(700);
  await ev(CLEAR_GATES);

  const onScripts = await ev("document.querySelectorAll('script[src]').length");
  const onStats = await ev("SMD_LAZY_BOOT.stats()");
  const bootErrs = await ev("window.__lbErrors.slice()");
  ok(onStats.on === true && onStats.lazyCount >= 38, `flag on: ${onStats.lazyCount} lazy modules registered, ${onStats.deferredFiles} files deferred`);
  ok(onScripts < offScripts - 200, `flag on: boot script tags dropped (${offScripts} -> ${onScripts})`);
  ok(bootErrs.length === 0 && uncaught.length === 0, "flag on: zero uncaught errors at boot" + (bootErrs.length ? " " + JSON.stringify(bootErrs) : ""));

  // 2a. Open every rendered Home tile on the Home grid
  const homeTiles = await ev(`[...document.querySelectorAll('#rnavToolsGrid .rnav-tile:not(.addtool)')].map(t => t.dataset.act)`);
  console.log(`  Opening ${homeTiles.length} rendered Home tiles: ${homeTiles.join(", ")}`);
  for (const act of homeTiles) {
    const beforeErrs = await ev("window.__lbErrors.length") + uncaught.length;
    await ev(`(() => { const el = document.querySelector('#rnavToolsGrid .rnav-tile[data-act="' + ${JSON.stringify(act)} + '"]'); if (el) el.click(); })();1`);
    await sleep(900);
    await ev(`document.querySelectorAll('.smd-beta-ov .smd-beta-b').forEach(b => b.click());1`);
    await sleep(600);
    const afterErrs = await ev("window.__lbErrors.length") + uncaught.length;
    ok(afterErrs === beforeErrs, `Home tile "${act}" opened with 0 uncaught errors`);
    await dismissBetaAndModals();
  }

  // 2b. Exercise every lazy module & every tool action through SMD_openRoute / module entry
  const moduleChecks = [
    { label: "fundx", mod: "fundx", fn: "SMD_openRoute('retinalscan')" },
    { label: "kardiox", mod: "kardiox", fn: "SMD_openRoute('kardiox')" },
    { label: "thorex", mod: "thorex", fn: "SMD_openRoute('thorex')" },
    { label: "sknx", mod: "sknx", fn: "SMD_openRoute('sknx')" },
    { label: "clinix", mod: "clinix", fn: "SMD_openRoute('clinix')" },
    { label: "surgx", mod: "surgx", fn: "SMD_openRoute('surgx')" },
    { label: "pglog", mod: "pglog", fn: "SMD_openRoute('pglog')" },
    { label: "cme", mod: "cme", fn: "SMD_openRoute('cme')" },
    { label: "followcare", mod: "followcare", fn: "SMD_openRoute('followcare')" },
    { label: "queue", mod: "queue", fn: "SMD_openRoute('queue')" },
    { label: "clinic (SMD_CLINIC)", mod: "clinic", fn: "SMD_CLINIC.open()" },
    { label: "atlas", mod: "atlas", fn: "SMD_openRoute('atlas')" },
    { label: "ophthalmos", mod: "ophthalmos", fn: "SMD_openRoute('ophthalmos')" },
    { label: "ward", mod: "ward", fn: "SMD_openRoute('wardsynq')" },
    { label: "icu", mod: "icu", fn: "SMD_openRoute('icu')" },
    { label: "onco (ONCQIS)", mod: "onco", fn: "SMD_openRoute('oncohome')" },
    { label: "calculators", mod: "calculators", fn: "SMD_openRoute('calculators')" },
    { label: "drugs_ddi (interactions)", mod: "drugs_ddi", fn: "SMD_openRoute('interactions')" },
    { label: "rx (prescription)", mod: "rx", fn: "SMD_openRoute('prescription')" },
    { label: "voice", mod: "voice", fn: "SMD_VOICE.openDialog({target:'text'})" },
    { label: "workspaces", mod: "workspaces", fn: "SMD_WS.open()" },
    { label: "specialty_kits", mod: "specialty_kits", fn: "SMD_openRoute('speckit')" },
    { label: "clinical_docs", mod: "clinical_docs", fn: "SMD_openRoute('docs')" },
    { label: "review_desk", mod: "review_desk", fn: "SMD_openRoute('review')" },
    { label: "bulletins", mod: "bulletins", fn: "SMD_REVIEW.openBulletins()" },
    { label: "mail", mod: "mail", fn: "SMD_MAIL.open()" },
    { label: "kits_share", mod: "kits_share", fn: "SMD_openRoute('kxinbox')" },
    { label: "dose_calc", mod: "dose_calc", fn: "SMD_openRoute('dosecalc')" },
    { label: "adult_ref", mod: "adult_ref", fn: "SMD_openRoute('adultref')" },
    { label: "govschemes", mod: "govschemes", fn: "SMD_openRoute('govschemes')" },
    { label: "electrolytes", mod: "electrolytes", fn: "SMD_openRoute('electrolytes')" },
    { label: "ipathway", mod: "ipathway", fn: "SMD_IPATHWAY.open()" },
    { label: "kb_protocols", mod: "kb_protocols", fn: "SMD_openRoute('guidelines')" },
    { label: "fig_viewer", mod: "fig_viewer", fn: "SMD_IMGLIB.open()" },
    { label: "icd", mod: "icd", fn: "SMD_openRoute('icdsearch')" },
    { label: "antibiogram", mod: "antibiogram", fn: "SMD_openRoute('antibiogram')" },
    { label: "opd_emr", mod: "opd_emr", fn: "OPDEMR.openProfile({name:'Test Patient'})" },
    { label: "onco_dose", mod: "onco_dose", fn: "SMD_LAZY_BOOT.load('onco_dose')" },
    { label: "onboard", mod: "onboard", fn: "SMD_TOUR.app()" },
    // Non-lazy-boot tiles / loaders on Home
    { label: "tokos (tokos-loader)", mod: null, fn: "SMD_openRoute('tokos')" },
    { label: "prep (prep-loader)", mod: null, fn: "SMD_openRoute('prep')" },
    { label: "narke (narke-loader)", mod: null, fn: "SMD_openRoute('narke')" },
    { label: "research (fastup-lazy)", mod: null, fn: "SMD_openRoute('research')" },
    { label: "neo", mod: null, fn: "SMD_openRoute('neo')" },
    { label: "insulin", mod: null, fn: "SMD_openRoute('insulin')" },
    { label: "codeblue", mod: null, fn: "SMD_openRoute('codeblue')" },
    { label: "syndromes", mod: null, fn: "SMD_openRoute('syndromes')" },
    { label: "drugs", mod: null, fn: "SMD_openRoute('drugs')" },
    { label: "askai", mod: null, fn: "SMD_openRoute('askai')" },
    { label: "search", mod: null, fn: "SMD_openRoute('search')" },
    { label: "hospital", mod: null, fn: "SMD_openRoute('hospital')" },
    { label: "drugmenu", mod: null, fn: "SMD_openRoute('drugmenu')" },
    { label: "dosing", mod: null, fn: "SMD_openRoute('dosing')" }
  ];

  for (const item of moduleChecks) {
    const beforeErrs = await ev("window.__lbErrors.length") + uncaught.length;
    await ev(`(() => { try { ${item.fn}; } catch (e) { window.__lbErrors.push('call ' + ${JSON.stringify(item.label)} + ': ' + e.message); } })();1`);
    if (item.mod) {
      const loaded = await until(`SMD_LAZY_BOOT.loaded(${JSON.stringify(item.mod)})`, 25000);
      ok(loaded, `lazy module "${item.label}" loaded via ${item.fn}`);
    } else {
      await sleep(700);
    }
    await ev(`document.querySelectorAll('.smd-beta-ov .smd-beta-b').forEach(b => b.click());1`);
    await sleep(300);
    const afterErrs = await ev("window.__lbErrors.length") + uncaught.length;
    ok(afterErrs === beforeErrs, `${item.label}: 0 uncaught errors`);
    await dismissBetaAndModals();
  }

  // 2c. Verify every registered lazy module is now loaded, and second open adds 0 scripts
  const finalStats = await ev("SMD_LAZY_BOOT.stats()");
  const unloaded = await ev("SMD_LAZY_BOOT.stats().modules.filter(m => !SMD_LAZY_BOOT.loaded(m))");
  ok(unloaded.length === 0, `all ${finalStats.lazyCount} lazy modules loaded on demand` + (unloaded.length ? ` (missing: ${unloaded.join(",")})` : ""));

  const scriptsBeforeRepeat = await ev("document.querySelectorAll('script[src]').length");
  await ev("MEDCALC.openList(); ATLAS.open(); ICU.open();1");
  await sleep(400);
  const scriptsAfterRepeat = await ev("document.querySelectorAll('script[src]').length");
  ok(scriptsAfterRepeat === scriptsBeforeRepeat, `reopening lazy modules adds 0 scripts (${scriptsBeforeRepeat})`);
  await dismissBetaAndModals();

  // 2d. Verify search works after lazy preload
  await ev("SMD_openRoute('search');1");
  await sleep(600);
  const searchOpen = await ev("!!document.querySelector('#usOverlay.on, #usInput')");
  ok(searchOpen, "Universal Search opens cleanly with lazy boot");
  await dismissBetaAndModals();

  const totalErrs = await ev("window.__lbErrors.slice()");
  if (totalErrs.length || uncaught.length) {
    console.log("  Errors captured:", JSON.stringify({ pageErrors: totalErrs, cdpExceptions: uncaught }));
  }
  ok(totalErrs.length === 0 && uncaught.length === 0, "entire session had 0 uncaught errors");

  await call("Target.disposeBrowserContext", { browserContextId: onCtx }, false);
} catch (e) {
  console.log("ERROR", e.stack || e.message);
  failures++;
} finally {
  console.log(failures ? `${failures} FAILURE(S)` : "ALL PASS");
  try { ws && ws.close(); } catch {}
  chrome.kill();
  server.close();
  process.exit(failures ? 1 : 0);
}
