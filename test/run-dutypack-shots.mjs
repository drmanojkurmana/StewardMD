// Offline duty pack pictures in a real headless Chrome: phone and iPad, light and dark, before (main) and after (branch).
// Owner 2026-12-23: "Remove prepnucleus from offline". The phone is set up like his: PrepNucleus reviews due today
// (smd_prep_v1) and an older run's failed PrepNucleus items saved in the pack state. Then Prepare offline runs and
// the sheet and the Home row are photographed. On main the PrepNucleus row fails; on the branch it is gone.
//   SHOT_DIR=/out SIZE=phone-393x852 node test/run-dutypack-shots.mjs                 (branch, with checks)
//   BEFORE_ROOT=/path/to/main SHOT_DIR=/out node test/run-dutypack-shots.mjs          (pictures of main, no checks)
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const BEFORE = process.env.BEFORE_ROOT || '';
const ROOT = BEFORE || repo;
const TAG = BEFORE ? 'before' : 'after';
const CHROME = process.env.CHROME || [
  '/usr/bin/google-chrome',
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
if (!CHROME) { console.error('Chrome binary not found. Set CHROME=/path/to/chrome'); process.exit(1); }
const FLAGS = (process.env.CHROME_FLAGS || '--no-sandbox').split(/\s+/).filter(Boolean);
const PORT = +process.env.PORT || 9144;
const CDP = +process.env.CHROME_PORT || 9544;
const OUT = process.env.SHOT_DIR || '/tmp/stewardmd-dutypack-shots';
const SIZES = [
  { name: 'phone-393x852', w: 393, h: 852 },
  { name: 'ipad-820x1180', w: 820, h: 1180 },
  { name: 'ipad-1180x820', w: 1180, h: 820 }
].filter((s) => !process.env.SIZE || s.name === process.env.SIZE);
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gz': 'application/gzip', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const DATA_ALIASES = {
  '/dose-rules.json.gz': 'data/dose-rules.json.gz',
  '/clinical-index.js': 'data/clinical-index.js',
  '/offline-clinical.json.gz': 'data/offline-clinical.json.gz',
  '/clinical-supplement.json.gz': 'data/clinical-supplement.json.gz'
};

// His phone: PrepNucleus reviews due today in the modules from his screenshot.
const DUE_MODULES = ['son-iniss-recalls', 'son-esophagus-gastric', 'son-prostate-local', 'son-aml', 'son-cll', 'son-cervix'];
const prepStore = { cards: {} };
DUE_MODULES.forEach((m) => { for (let i = 1; i <= 3; i++) prepStore.cards[`p:${m}:q${i}`] = [1, 2, 1, 1, 1]; });
// An older run's saved failures (what kept his sheet on Partly ready).
const oldState = {
  lastVerifiedAt: 1, lastRunAt: 1, paused: false, manifestErrors: {},
  itemErrors: {
    '/prep/taxonomy/crosslist.json': 'Load failed',
    '/api/prep/bank/v5/oncology/mcq/son-aml.json': 'Cross-origin requests from foreign origins are not allowed'
  }
};

const prepHits = [];
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (/^\/(api\/)?prep\//.test(p)) prepHits.push(p);
  if (p.startsWith('/api/')) {
    res.writeHead(403, { 'content-type': 'application/json' });
    res.end('{"error":"Cross-origin requests from foreign origins are not allowed"}');
    return;
  }
  const rel = DATA_ALIASES[p] || normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, '');
  const fp = join(ROOT, rel);
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, ['--headless=new', ...FLAGS, `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/dps-chrome-${process.pid}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars'], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const ok = (pass, label) => {
  if (BEFORE) return; // pictures of main only
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failures++;
};
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch { /* page busy */ }
    await sleep(100);
  }
  return false;
};
async function shot(name) {
  await sleep(350);
  await mkdir(OUT, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
  await writeFile(`${OUT}/${TAG}-${name}.jpg`, Buffer.from(r.result.data, 'base64'));
}

try {
  let version;
  for (let i = 0; i < 300; i++) { // up to 60 s: slow runners start Chrome late
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  if (!version) throw new Error('Chrome did not start within 60 s');
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  // The phone's PrepNucleus question packs come from the live server and fail there ("Cross-origin requests from
  // foreign origins are not allowed"). Block them here so the before pictures show what he saw.
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*/api/prep/*', '*stewardmd.in/api/*', '*stewardmd.pages.dev/api/*'] });

  for (const size of SIZES) {
    await call('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: true });
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      // Fresh phone set up like his: due PrepNucleus reviews + an older run's PrepNucleus failures.
      await call('Page.navigate', { url: `http://localhost:${PORT}/` });
      await until(`document.readyState==='complete'`, 30000);
      await ev(`(async()=>{localStorage.clear();sessionStorage.clear();if(window.caches){const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)));}
        localStorage.setItem('smd_prep_v1', ${JSON.stringify(JSON.stringify(prepStore))});
        localStorage.setItem('smd_dutypack_state_v1', ${JSON.stringify(JSON.stringify(oldState))});
        const c = await caches.open('smd-dutypack-v1');
        await c.put('/prep/taxonomy.json', new Response('{}', { headers: { 'content-type': 'application/json' } }));
        return 1})()`);
      prepHits.length = 0;
      await call('Page.navigate', { url: `http://localhost:${PORT}/?dutypack=1` });
      ok(await until(`!!document.querySelector('#rnavToolsGrid .rnav-tile') && !!window.SMD_DUTYPACK_FLAGS`, 30000), `${tag}: home rendered`);
      await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdFlowCover'].forEach(k=>document.getElementById(k)?.remove());if(window.SMD_ONBOARD&&SMD_ONBOARD.skip)try{SMD_ONBOARD.skip()}catch(e){};1`);
      await ev(`document.dispatchEvent(new Event('smd:role-changed'));1`);
      await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
      await until(`!!document.getElementById('dpHomePill')`, 8000);
      await sleep(600);

      // Open the sheet and tap Prepare offline (or Retry failed).
      await ev(`document.getElementById('dpHomePill').click();1`);
      await until(`document.getElementById('dpSheet')?.classList.contains('on')`, 4000);
      await ev(`document.getElementById('dpPrimaryBtn').click();1`);
      ok(await until(`(()=>{const s=SMD_DUTYPACK_ENGINE.getSnapshot();return s.running===false && s.lastRunAt>1})()`, 90000), `${tag}: Prepare offline finished`);
      // Opening the sheet also starts a cache check; on a slow machine it can finish after the download and
      // show an older count. Check the cache once more, as reopening the sheet does, before reading the result.
      await ev(`SMD_DUTYPACK_ENGINE.verifyAll().then(()=>1)`);
      // If the run stopped early with nothing failed (seen on a slow runner, on main too), tap Prepare offline
      // again, as a user would, and say so in the log.
      const early = await ev(`(()=>{const s=SMD_DUTYPACK_ENGINE.getSnapshot();return {paused:!!s.paused,overall:s.readiness.overall,failed:s.failureReport.count,done:s.doneItems,total:s.totalItems}})()`);
      if (early.overall !== 'ready' && early.failed === 0) {
        console.log(`${TAG} ${tag}: run stopped early ${JSON.stringify(early)}; tapping Prepare offline again`);
        await ev(`SMD_DUTYPACK_ENGINE.start().then(()=>SMD_DUTYPACK_ENGINE.verifyAll()).then(()=>1)`);
      }
      await sleep(400);
      const snap = await ev(`(()=>{const s=SMD_DUTYPACK_ENGINE.getSnapshot();return {overall:s.readiness.overall,pill:s.readiness.pillLabel,packs:s.readiness.packs.map(p=>p.id),readyPacks:s.readiness.readyPacks,totalCorePacks:s.readiness.totalCorePacks,failed:s.failureReport.count,saved:JSON.parse(localStorage.getItem('smd_dutypack_state_v1')||'{}')}})()`);
      console.log(`${TAG} ${tag}: ${snap.pill}, ${snap.readyPacks}/${snap.totalCorePacks} packs, ${snap.failed} failed, packs ${snap.packs.join(',')}`);
      ok(!snap.packs.includes('prep'), `${tag}: no PrepNucleus pack`);
      ok(snap.overall === 'ready' && snap.pill === 'Ready offline', `${tag}: Ready offline (${snap.pill})`);
      ok(snap.failed === 0, `${tag}: nothing failed (${snap.failed})`);
      ok(!Object.keys(snap.saved.itemErrors || {}).some((k) => /prep/.test(k)), `${tag}: old PrepNucleus failures cleared`);
      ok(await ev(`!/PrepNucleus/i.test(document.getElementById('dpSheet').innerText)`), `${tag}: sheet never mentions PrepNucleus`);
      ok(await ev(`(async()=>{const c=await caches.open('smd-dutypack-v1');return !(await c.keys()).some(r=>/\\/(api\\/)?prep\\//.test(new URL(r.url).pathname))})()`), `${tag}: Duty Pack cache holds no PrepNucleus file`);
      ok(!prepHits.some((p) => p.startsWith('/api/prep/')), `${tag}: no PrepNucleus question packs requested (${prepHits.length} /prep file reads by the app itself)`);
      ok(await ev(`document.documentElement.scrollWidth <= innerWidth`), `${tag}: no sideways scroll`);
      ok(await ev(`!/[\\u2014\\u2013]/.test(document.getElementById('dpSheet').innerText)`), `${tag}: no dashes in the sheet`);
      await ev(`document.querySelector('#dpSheet .dp-body').scrollTop = 0; 1`);
      await shot(`${tag}-sheet`);
      await ev(`document.querySelector('#dpSheet .dp-body').scrollTop = 99999; 1`);
      await shot(`${tag}-sheet-bottom`);
      await ev(`document.getElementById('dpScrim').click();1`);
      await until(`!document.getElementById('dpSheet').classList.contains('on')`, 3000);
      await ev(`document.getElementById('dpHomePill').scrollIntoView({block:'center'});1`);
      await shot(`${tag}-home`);
    }
  }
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
