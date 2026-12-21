/* test/run-contact-email-ui.mjs — Real-browser check that the app shows Hello@MaiKnowledge.com, not the old address.
 *
 * Owner 2026-12-18 ("B, A": change the old support address in every app screen too).
 * On a phone, light and dark:
 *   - Help and support (contact sheet): every card and the "Direct contact" line mail Hello@MaiKnowledge.com
 *   - About: the MaiKnowledge "Contact:" line and the Credits tab's "Want your name here?" tags mail Hello@MaiKnowledge.com
 *   - no link anywhere in the loaded page mails the old address, and no visible text shows it
 *
 * Usage:
 *   CHROME=/path/to/chrome node test/run-contact-email-ui.mjs
 *   BEFORE_ROOT=/path/to/old/checkout SHOT_DIR=/path/to/out node test/run-contact-email-ui.mjs   (pictures of main, no checks)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const BEFORE = process.env.BEFORE_ROOT || '';
const repo = BEFORE ? (BEFORE.endsWith('/') ? BEFORE : BEFORE + '/') : fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
if (!CHROME) { console.error('No Chrome/Chromium binary found. Set CHROME=/path/to/chrome.'); process.exit(1); }

const PORT = 9131;
const CDP = 9531;
const USER_DIR = `/tmp/contact-email-chrome-${process.pid}`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const PREFIX = BEFORE ? 'before' : 'after';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

/* Hermetic: no /api calls leave the runner. */
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT);

try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean),
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`, `--user-data-dir=${USER_DIR}`,
  '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--disable-gpu', '--mute-audio'
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += d; });

let ws, sid, msgId = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++msgId; pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression: `(() => { try { return (${expression}); } catch (e) { return { __evalErr: String(e) }; } })()`, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  const val = r.result?.result?.value;
  if (val && typeof val === 'object' && val.__evalErr) throw new Error(val.__evalErr);
  return val;
};
const ok = (pass, label) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 12000) => {
  for (let t = 0; t < ms; t += 100) { try { if (await ev(expr)) return true; } catch {} await sleep(100); }
  return false;
};
async function shot(name, clip) {
  if (!SHOT_DIR) return;
  await sleep(300);
  await mkdir(SHOT_DIR, { recursive: true });
  const r = await call('Page.captureScreenshot', clip ? { format: 'png', clip: { ...clip, scale: 1 } } : { format: 'png' });
  if (r.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.png`), Buffer.from(r.result.data, 'base64'));
  if (process.env.SMALL_SHOTS) {
    /* a small JPEG copy, for reviewers who can only read the job log (test/print-shots.mjs) */
    const m = await ev(`({ w: innerWidth, h: innerHeight })`);
    const c = clip || { x: 0, y: 0, width: m.w, height: m.h };
    const j = await call('Page.captureScreenshot', { format: 'jpeg', quality: 62, clip: { ...c, scale: 0.5 } });
    if (j.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.jpg`), Buffer.from(j.result.data, 'base64'));
  }
}


const SIZES = [
  { name: 'phone-393x852', width: 393, height: 852 },
  { name: 'phone-320x568', width: 320, height: 568 }
];
const ACCOUNT = { type: 'google', name: 'Manoj Kumar Kurmana', email: 'drmanojkurmana@gmail.com' };
async function boot(size, extra = '') {
  await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true, screenWidth: size.width, screenHeight: size.height });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?tour=0${extra}` });
  await until(`!!document.querySelector('#homeV2') && !!window.SB && !!window.SMD_openSettings`, 30000);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdOb2Pre'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await sleep(900);
}
async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
  await sleep(150);
}
const NEW = 'Hello@MaiKnowledge.com';
const OLD = /support@stewardmd\.in/i;
const mails = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)} + ' a[href^="mailto:"]')].map(a => a.getAttribute('href').slice(7).split('?')[0])`;
const vis = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText : ''; })()`;
async function closeAll() { await ev(`(typeof closeModal === 'function' && closeModal(), window.SB && SB.closeModal && SB.closeModal(), document.getElementById('smdApplock')?.remove(), 1)`); await sleep(300); }
async function clean() { await ev(`(document.getElementById('smdApplock')?.remove(), document.querySelectorAll('.smd-applock, [id^="smdApplock"]').forEach(e => e.remove()), 1)`); await sleep(200); }
async function into(sel) { await ev(`(document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' }), 1)`); await sleep(400); }
try {
  let version;
  for (let i = 0; i < 300; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!version) throw new Error('Chrome did not start within 60 s: ' + chromeErr.slice(-600));
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("stewardmd_account",${JSON.stringify(JSON.stringify(ACCOUNT))});localStorage.removeItem("smd_settings_v2");if(!/sbc=0/.test(location.search))localStorage.removeItem("smd_sidebar_classic")}catch(e){}` });

  for (const size of SIZES) {
    await boot(size, "&applock=0");
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      /* Help and support */
      await ev(`(document.getElementById('smdApplock')?.remove(), openModal('contactModal'), 1)`);
      await until(`!document.getElementById('contactModal').classList.contains('hidden')`, 4000);
      await sleep(500);
      if (!BEFORE) {
        const m = await ev(mails('#contactModal'));
        ok(m.length >= 5 && m.every(x => x === NEW), `${tag}: Help and support mails ${NEW} (${m.join(', ')})`);
        const t = await ev(vis('#contactModal'));
        ok(t.includes(NEW) && !OLD.test(t), `${tag}: Help and support shows ${NEW} and not the old address`);
      }
      await clean(); await shot(`${tag}-contact-top`);
      await into('#contactModal .smd-modal-body a[href^="mailto:"]:not(.smd-contact-card)');
      await clean(); await shot(`${tag}-contact-direct`);
      await closeAll();
      /* About, MaiKnowledge contact line */
      await ev(`(document.getElementById('smdApplock')?.remove(), window.openAbout ? openAbout() : openModal('aboutModal'), 1)`);
      await until(`!document.getElementById('aboutModal').classList.contains('hidden')`, 4000);
      await ev(`(document.querySelector('#aboutModal .smd-ab-tab[data-t="about"]')?.click(), 1)`);
      await sleep(500);
      if (!BEFORE) {
        const t = await ev(vis('#aboutModal'));
        ok(t.includes('Contact: ' + NEW) && !OLD.test(t), `${tag}: About shows "Contact: ${NEW}"`);
      }
      await into('#aboutModal a[href^="mailto:"]');
      await clean(); await shot(`${tag}-about-contact`);
      /* About, Credits tab: "Want your name here?" */
      await ev(`(document.querySelector('#aboutModal .smd-ab-tab[data-t="ack"]')?.click(), 1)`);
      await sleep(500);
      if (!BEFORE) {
        const m = await ev(mails('#aboutModal .smd-ab-panel[data-tab="ack"] .ack-contribute'));
        ok(m.length === 4 && m.every(x => x === NEW), `${tag}: Credits "Want your name here?" tags mail ${NEW} (${m.join(', ')})`);
      }
      await into('#aboutModal .smd-ab-panel[data-tab="ack"] .ack-contribute');
      await clean(); await shot(`${tag}-about-credits`);
      await closeAll();
    }
    if (!BEFORE) {
      const all = await ev(`[...document.querySelectorAll('a[href^="mailto:"]')].map(a => a.getAttribute('href')).filter(h => /support@stewardmd\.in/i.test(h))`);
      ok(all.length === 0, `${size.name}: no link in the page mails the old address ${all.length ? JSON.stringify(all) : ''}`);
      const txt = await ev(`/support@stewardmd\.in/i.test(document.body.innerText)`);
      ok(!txt, `${size.name}: no visible text shows the old address`);
    }
  }
} catch (e) {
  console.error('ERROR', e && e.stack || e); failures++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
console.log(failures ? `${failures} check(s) failed` : (BEFORE ? 'before pictures taken' : 'all checks passed'));
process.exit(BEFORE ? 0 : (failures ? 1 : 0));
