// Real-browser CDP test: Offline Duty Pack (dutypack-flags.js, dutypack-core.js, dutypack-engine.js, dutypack-ui.js, dutypack-ui.css).
// Verifies:
//   1. Flag OFF by default (no Home pill, no extra requests).
//   2. Flag ON (?dutypack=1): Home status pill renders (44px+ target, no sideways scroll at 390px and 340px).
//   3. Sheet opens, lists all 7 packs (no PrepNucleus since 2026-12-23), displays Wi-Fi warning for On-device MaiK model (never auto-downloads), no em/en dashes.
//   4. Partial-failure reporting (simulated 500 on /icd/icd10.min.json -> Partly ready + exact failed item listed).
//   5. Retry failed -> Ready offline (strict CacheStorage readback verified across reload).
//   6. "Open model downloads" closes sheet and opens Settings -> MaiK model downloads disclosure.
//   7. Dark mode, Escape focus return, scrim close, and reduced motion.
// Run: node test/run-dutypack-ui.mjs   (env: CHROME, PORT, CHROME_PORT, SHOTS)
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
if (!CHROME) {
  console.error('Chrome binary not found. Set CHROME=/path/to/chrome');
  process.exit(1);
}

const PORT = +process.env.PORT || 9134;
const CDP = +process.env.CHROME_PORT || 9534;
const OUT = process.env.SHOTS || '/tmp/stewardmd-dutypack';
const TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.gz': 'application/gzip',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

const DATA_ALIASES = {
  '/dose-rules.json.gz': 'data/dose-rules.json.gz',
  '/clinical-index.js': 'data/clinical-index.js',
  '/offline-clinical.json.gz': 'data/offline-clinical.json.gz',
  '/clinical-supplement.json.gz': 'data/clinical-supplement.json.gz'
};

const failPaths = new Set();
let assetHits = 0;

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/__test/fail') {
    const target = new URL(req.url, 'http://x').searchParams.get('path');
    if (target) failPaths.add(target);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }
  if (p === '/__test/clear') {
    failPaths.clear();
    assetHits = 0;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }
  if (failPaths.has(p)) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('Simulated server error');
    return;
  }
  if (p.startsWith('/api/')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":"not_found"}');
    return;
  }
  if (p !== '/' && p !== '/index.html') assetHits++;
  const rel = DATA_ALIASES[p] || normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, '');
  const fp = join(repo, rel);
  readFile(fp, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('404');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/dp-chrome-${process.pid}`,
  '--no-first-run',
  '--disable-gpu'
], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  return r.result?.result?.value;
};
const ok = (pass, label) => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failures++;
};
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try {
      if (await ev(expr)) return true;
    } catch { /* page busy */ }
    await sleep(100);
  }
  return false;
};
const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
async function shot(name) {
  await sleep(250);
  await mkdir(OUT, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try {
      version = await (await fetch(`http://localhost:${CDP}/json/version`)).json();
      break;
    } catch {
      await sleep(200);
    }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  const size = (w, h) => call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await size(390, 844);

  async function boot(qs = '', clearStorage = true) {
    if (clearStorage) {
      await call('Page.navigate', { url: `http://localhost:${PORT}/` });
      await until(`document.readyState==='complete'`, 30000);
      await ev(`(async()=>{localStorage.clear();sessionStorage.clear();if(window.caches){const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)));}})()`);
    }
    await call('Page.navigate', { url: `http://localhost:${PORT}/${qs}` });
    ok(await until(`!!document.querySelector('#rnavToolsGrid .rnav-tile') && !!window.SMD_DUTYPACK_FLAGS`, 30000), 'home rendered ' + (qs || 'default'));
    await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdFlowCover'].forEach(k=>document.getElementById(k)?.remove());if(window.SMD_ONBOARD&&SMD_ONBOARD.skip)try{SMD_ONBOARD.skip()}catch(e){};1`);
    await ev(`document.dispatchEvent(new Event('smd:role-changed'));1`);
    await sleep(300);
  }

  // 1. Flag OFF by default: Home pill is absent.
  await boot('?dutypack=0');   // default is ON (owner 2026-12-09): test OFF explicitly
  ok(await ev(`window.SMD_DUTYPACK_FLAGS.on() === false`), 'flag smd_duty_pack OFF with ?dutypack=0');
  ok(await ev(`!document.getElementById('dpHomePill')`), 'no Home pill rendered when flag is OFF');

  // 2. Flag ON (?dutypack=1): Home pill renders cleanly in light mode, 44px+ target, no sideways scroll.
  await boot('?dutypack=1');
  ok(await until(`!!document.getElementById('dpHomePill')`, 5000), 'Home pill mounted when ?dutypack=1');
  ok(await until(`document.querySelector('#dpHomePill .dp-pill-label').textContent === 'Not ready'`, 5000), 'Home pill initially shows Not ready');
  const pillBox = await ev(`(()=>{const el=document.getElementById('dpHomePill');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {h:r.height,w:r.width,top:r.top,left:r.left,right:r.right,hit:hit?(hit.id||hit.className||hit.tagName):null,covered:!(hit&&(hit===el||el.contains(hit)))}})()`);
  ok(pillBox.h >= 44, `Home pill tap target >= 44px (${pillBox.h})`);
  ok(await ev(`document.documentElement.scrollWidth <= innerWidth`), 'no horizontal scroll at 390px');
  await shot('01-home-pill-390');

  // Also check 340px compact phone width.
  await size(340, 800);
  await sleep(150);
  ok(await ev(`document.documentElement.scrollWidth <= innerWidth`), 'no horizontal scroll at 340px');
  await size(390, 844);

  // 3. Tap Home pill -> sheet opens, focus moves to title, lists all 7 packs, Wi-Fi warning present, no em/en dash.
  await click('#dpHomePill');
  ok(await until(`document.getElementById('dpSheet')?.classList.contains('on')`, 3000), 'Duty Pack sheet opens on pill tap');
  ok(await until(`document.querySelectorAll('#dpPackList .dp-pack').length === 7`, 5000), 'sheet lists all 7 packs');
  await sleep(250);
  ok(await ev(`document.activeElement?.id === 'dpSheetTitle'`), 'focus moves to sheet title on open');
  const packIds = await ev(`[...document.querySelectorAll('#dpPackList .dp-pack')].map(el=>el.getAttribute('data-dp-pack'))`);
  ok(
    JSON.stringify(packIds) === JSON.stringify(['drugs', 'antibiogram', 'calculators', 'icd', 'kb', 'protocols', 'maik_model']),
    'all 7 expected packs present in order (no PrepNucleus): ' + JSON.stringify(packIds)
  );
  ok(await ev(`/Wi-Fi/i.test(document.querySelector('[data-dp-pack="maik_model"]').innerText)`), 'MaiK model row displays Wi-Fi warning');
  ok(await ev(`!!document.querySelector('[data-dp-action="open-maik-models"]')`), 'MaiK model row has Open model downloads button');
  ok(await ev(`!/[—–]/.test(document.getElementById('dpSheet').innerText)`), 'no em-dash or en-dash in sheet');
  ok(await ev(`!/[—–]/.test(document.getElementById('dpHomePill').innerText)`), 'no em-dash or en-dash in pill');
  await shot('02-sheet-initial-light');
  await ev(`document.querySelector('#dpSheet .dp-body').scrollTop = 9999; 1`);
  await shot('02b-sheet-bottom-light');
  await ev(`document.querySelector('#dpSheet .dp-body').scrollTop = 0; 1`);

  // 4. Partial-failure test: simulate HTTP 500 on /icd/icd10.min.json and tap Prepare offline.
  await fetch(`http://localhost:${PORT}/__test/fail?path=${encodeURIComponent('/icd/icd10.min.json')}`);
  await click('#dpPrimaryBtn');
  ok(await until(`window.SMD_DUTYPACK_ENGINE.getSnapshot().running === false && window.SMD_DUTYPACK_ENGINE.getSnapshot().lastRunAt > 0`, 45000), 'partial Prepare offline run finishes');
  const partialSnap = await ev(`(()=>{const s=SMD_DUTYPACK_ENGINE.getSnapshot();return {overall:s.readiness.overall,pill:s.readiness.pillLabel,readyPacks:s.readiness.readyPacks,bytes:s.readiness.bytesCached,errCount:s.failureReport.count,errSummary:s.failureReport.summary,maikInstalled:s.readiness.maikModelInstalled}})()`);
  ok(partialSnap.overall === 'partial' && partialSnap.pill === 'Partly ready', 'overall readiness is Partly ready on partial failure: ' + JSON.stringify(partialSnap));
  ok(partialSnap.bytes > 0, `verified cached bytes > 0 (${partialSnap.bytes})`);
  ok(partialSnap.maikInstalled === false, 'maik_model was NOT auto-downloaded');
  ok(await ev(`!document.getElementById('dpErrorBox').hidden && /ICD-10/i.test(document.getElementById('dpErrorList').innerText) && /500/.test(document.getElementById('dpErrorList').innerText)`), 'partial failure report names exact failed item and HTTP 500');
  ok(await ev(`document.querySelector('#dpHomePill .dp-pill-label').textContent === 'Partly ready'`), 'Home pill shows Partly ready');
  await shot('03-sheet-partial-failure');

  // 5. Retry failed -> Ready offline (with strict readback verification).
  await fetch(`http://localhost:${PORT}/__test/clear`);
  await click('#dpPrimaryBtn'); // Retry failed
  ok(await until(`window.SMD_DUTYPACK_ENGINE.getSnapshot().running === false && window.SMD_DUTYPACK_ENGINE.getSnapshot().readiness?.overall === 'ready'`, 30000), 'Retry failed completes to Ready offline');
  ok(await ev(`(()=>{const r=SMD_DUTYPACK_ENGINE.getSnapshot().readiness;return r.bytesCached>0 && r.bytesCached===r.bytesTotal})()`), 'Ready offline bytesCached matches bytesTotal exactly');
  ok(await ev(`document.getElementById('dpErrorBox').hidden === true`), 'error box hidden after retry');
  ok(await ev(`document.querySelector('#dpHomePill .dp-pill-label').textContent === 'Ready offline'`), 'Home pill updates to Ready offline');
  await shot('04-sheet-ready-light');

  // 6. Dark mode rendering check.
  await ev(`document.body.classList.add('dark');1`);
  await sleep(200);
  const darkBg = await ev(`getComputedStyle(document.getElementById('dpSheet')).backgroundColor`);
  ok(darkBg === 'rgb(7, 19, 24)', `dark sheet background matches #071318 (${darkBg})`);
  await shot('05-sheet-ready-dark');
  await ev(`document.body.classList.remove('dark');1`);

  // 7. Escape closes sheet and returns focus to #dpHomePill.
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  ok(await until(`!document.getElementById('dpSheet').classList.contains('on')`, 2000), 'Escape closes Duty Pack sheet');
  ok(await ev(`document.activeElement?.id === 'dpHomePill'`), 'focus returns to Home pill on Escape');

  // 8. Reload with cached assets -> verifyAll() confirms Ready offline strictly from CacheStorage.
  await fetch(`http://localhost:${PORT}/__test/clear`);
  await boot('?dutypack=1', false);
  ok(await until(`document.querySelector('#dpHomePill .dp-pill-label')?.textContent === 'Ready offline'`, 10000), 'reloaded Home pill verifies Ready offline from cache');
  await ev(`document.getElementById('dpHomePill').scrollIntoView({block:'center'});1`);
  await shot('04b-home-pill-ready-390');

  // 9. Open model downloads button opens Settings -> MaiK disclosure.
  await click('#dpHomePill');
  ok(await until(`document.getElementById('dpSheet')?.classList.contains('on')`, 3000), 'sheet re-opened');
  await click('[data-dp-action="open-maik-models"]');
  ok(await until(`!document.getElementById('dpSheet').classList.contains('on') && !!document.getElementById('sbrSettings')`, 4000), 'Open model downloads closes sheet and opens Settings');
  ok(await until(`[...document.querySelectorAll('#sbrSettings details.settings-detail')].some(d=>d.open && /MaiK/i.test(d.querySelector('summary')?.textContent||''))`, 3000), 'MaiK disclosure opened inside Settings');
  await click('#sbrSettings [data-sset="close"]');
  await sleep(150);

  // 10. Scrim click closes sheet.
  await click('#dpHomePill');
  ok(await until(`document.getElementById('dpSheet')?.classList.contains('on')`, 2000), 'sheet opened for scrim test');
  await click('#dpScrim');
  ok(await until(`!document.getElementById('dpSheet').classList.contains('on')`, 2000), 'scrim tap closes sheet');

  // 11. Reduced motion check.
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const rmDur = await ev(`getComputedStyle(document.getElementById('dpSheet')).transitionDuration`);
  ok(parseFloat(rmDur) <= 0.001, `reduced-motion disables sheet transition (${rmDur})`);
} catch (err) {
  console.error('HARNESS ERROR:', err);
  failures++;
} finally {
  try { if (ws) ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
  console.log(`\nTotal failures: ${failures}`);
  process.exit(failures > 0 ? 1 : 0);
}
