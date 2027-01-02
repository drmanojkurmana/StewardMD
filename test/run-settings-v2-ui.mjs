/* test/run-settings-v2-ui.mjs — Real-browser check of the Apple-style Settings (v2) and the new sidebar.
 *
 * Owner 2026-12-16: "Fix settings page and sidebar. Keep apple design like structure for settings",
 * plus "no UI mistakes": every size (small phone, large phone, iPad portrait + landscape), light and dark.
 *
 * Checks, at each size and theme:
 *   - Settings is fully opaque (no frosted glass, nothing from the screen behind prints through)
 *   - the search box sits at the top of the root page, not floating over the rows at the bottom
 *   - no row text is cut: titles, values and the profile name and email fit their boxes
 *   - every drill-down page opens, is opaque, has no cut text, and its back button returns to the root
 *   - a normal account sees no Admin group; an owner account sees one "Admin tools" row
 *   - turning a clinical-safety switch OFF asks first; Cancel leaves it on
 *   - the sidebar drawer is opaque, has no one-item sections, and the account card shows the whole name
 *
 * Usage:
 *   node test/run-settings-v2-ui.mjs
 *   SHOT_DIR=/path/to/out node test/run-settings-v2-ui.mjs
 *   BEFORE_ROOT=/path/to/old/checkout SHOT_DIR=/path/to/out node test/run-settings-v2-ui.mjs   (pictures of the old one)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/* BEFORE_ROOT=/path/to/older/checkout serves that app instead and only takes "before" pictures (no checks). */
const BEFORE = process.env.BEFORE_ROOT || '';
const repo = BEFORE ? (BEFORE.endsWith('/') ? BEFORE : BEFORE + '/') : fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));

if (!CHROME) {
  console.error('No Chrome/Chromium binary found. Set CHROME=/path/to/chrome.');
  process.exit(1);
}

const PORT = 9093;
const CDP = 9493;
const USER_DIR = `/tmp/settings-v2-chrome-${process.pid}`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":"not_found"}');
    return;
  }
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
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${USER_DIR}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--mute-audio'
], { stdio: ['ignore', 'ignore', 'pipe'] });

let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += d; });

let ws, sid, msgId = 0, failures = 0;
const pending = new Map();

const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++msgId;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});

const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {
    expression: `(() => { try { return (${expression}); } catch (e) { return { __evalErr: String(e) }; } })()`,
    returnByValue: true,
    awaitPromise: true
  });
  if (r.result?.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  const val = r.result?.result?.value;
  if (val && typeof val === 'object' && val.__evalErr) {
    throw new Error(val.__evalErr);
  }
  return val;
};

const ok = (pass, label) => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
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
  if (!SHOT_DIR) return;
  await sleep(250);
  await mkdir(SHOT_DIR, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(SHOT_DIR, `${name}.png`), Buffer.from(r.result.data, 'base64'));
}

const SIZES = [
  { name: 'phone-small', width: 320, height: 568, mobile: true },
  { name: 'phone-large', width: 430, height: 932, mobile: true },
  { name: 'ipad-portrait', width: 768, height: 1024, mobile: true },
  { name: 'ipad-landscape', width: 1180, height: 820, mobile: true }
];

/* Text that does not fit: an element whose content is wider than its box, or that is clipped by an ellipsis. */
const CUT = `(() => {
  const root = [...document.querySelectorAll('#sbrSettings .sv2-page')].pop() || document.querySelector('#sbrSettings');
  const bad = [];
  root.querySelectorAll('.sv2-title,.sv2-val,.sv2-pname,.sv2-pmail,.sv2-gh,.sv2-nav-t,.sv2-badge').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    if (el.scrollWidth > el.clientWidth + 1) bad.push((el.className || el.tagName) + ': ' + el.textContent.trim().slice(0, 40));
    if (r.right > innerWidth + 0.5 || r.left < -0.5) bad.push('off screen: ' + el.textContent.trim().slice(0, 40));
  });
  root.querySelectorAll('.sv2-row').forEach((row) => {
    const t = row.querySelector('.sv2-text'), v = row.querySelector('.sv2-val');
    if (t && v) { const a = t.getBoundingClientRect(), b = v.getBoundingClientRect(); if (b.width && a.right > b.left + 0.5) bad.push('title runs into value: ' + row.textContent.trim().slice(0, 40)); }
  });
  return bad;
})()`;

const OPAQUE = (sel) => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return 'missing';
  const cs = getComputedStyle(el);
  const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
  const a = m ? (m[1].split(',')[3] === undefined ? 1 : parseFloat(m[1].split(',')[3])) : 0;
  const bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
  return a >= 0.999 && (bf === 'none' || bf === '') ? 'ok' : (cs.backgroundColor + ' / ' + bf);
})()`;

async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
}

async function openSettings() {
  await ev(`(window.SMD_closeSettings && SMD_closeSettings(), document.getElementById('sbrSettings')?.remove(), window.SMD_openSettings(), 1)`);
  return until(`!!document.querySelector('#sbrSettings.sv2 .sv2-page')`, 4000);
}

try {
  let version;
  for (let i = 0; i < 300; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  if (!version) throw new Error('Chrome did not start within 60 s: ' + chromeErr.slice(-600));
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Page.navigate', { url: `http://localhost:${PORT}/` });
  ok(await until('!!(window.SMD_openSettings && window.SB)', 30000), 'app loaded');
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await ev(`(localStorage.removeItem('smd_settings_v2'), 1)`);

  if (BEFORE) {
    /* Pictures of the older Settings and sidebar for the before/after comparison. No checks. */
    for (const size of [SIZES[0], SIZES[1], SIZES[2]]) {
      await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true });
      for (const dark of [false, true]) {
        const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
        await setTheme(dark);
        await ev(`(document.getElementById('sbrSettings')?.remove(), window.SMD_openSettings(), 1)`);
        await sleep(900);
        await shot(`before-${tag}-settings`);
        await ev(`(() => { const el = document.querySelector('#sbrSettings .sbr-set-body, #sbrSettings'); if (el) el.scrollTop = el.scrollHeight / 2; return 1; })()`);
        await sleep(400);
        await shot(`before-${tag}-settings-scrolled`);
        await ev(`(document.getElementById('sbrSettings')?.remove(), 1)`);
        await ev(`(SB.open(), 1)`);
        await sleep(900);
        await shot(`before-${tag}-sidebar`);
        await ev(`(SB.close(), 1)`);
        await sleep(400);
      }
    }
    throw { before: true };
  }

  /* A doctor's account with a long name, as on the owner's phone ("Manoj Kuma..." was cut). */
  await ev(`(window.__ownerStub = false, window.SMD_isOwner = function () { return window.__ownerStub; }, 1)`);

  for (const size of SIZES) {
    await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: size.mobile });
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      ok(await openSettings(), `${tag}: Settings opens as the v2 page`);
      await sleep(450);
      ok((await ev(OPAQUE('#sbrSettings'))) === 'ok', `${tag}: Settings shell is opaque (${await ev(OPAQUE('#sbrSettings'))})`);
      ok((await ev(OPAQUE('#sbrSettings .sv2-head'))) === 'ok', `${tag}: header is opaque (${await ev(OPAQUE('#sbrSettings .sv2-head'))})`);
      const headers = await ev(`[...document.querySelectorAll('#sbrSettings .sv2-page')].filter(p => !p.classList.contains('sv2-under')).length`);
      ok(headers === 1, `${tag}: only one page (one "Settings" header) is showing (${headers})`);
      const q = await ev(`(() => { const r = document.querySelector('#sbrSettings [data-sv2-q]')?.getBoundingClientRect(); return r ? { top: r.top, h: r.height } : null; })()`);
      ok(q && q.top < 160 && q.h >= 36, `${tag}: search box is at the top (${JSON.stringify(q)})`);
      await ev(`(document.querySelector('#sbrSettings .sv2-page').scrollTop = 99999, 1)`);
      await sleep(120);
      // Owner 2026-12-17 ("A and when scrolled bring it down"): once the list scrolls, the search floats at the
      // bottom of the screen like the iPhone's, and goes back under the title when the list is at the top.
      const q2 = await ev(`(() => { const r = document.querySelector('#sbrSettings [data-sv2-q]').getBoundingClientRect(); return { top: Math.round(r.top), gap: Math.round(innerHeight - r.bottom) }; })()`);
      ok(q2.gap >= 0 && q2.gap <= 60, `${tag}: search box floats at the bottom when the list is scrolled (${JSON.stringify(q2)})`);
      await ev(`(document.querySelector('#sbrSettings .sv2-page').scrollTop = 0, 1)`);
      await sleep(200);
      const q3 = await ev(`document.querySelector('#sbrSettings [data-sv2-q]').getBoundingClientRect().top`);
      ok(q3 < 160, `${tag}: search box is back at the top when the list is at the top (${q3})`);
      await ev(`(document.querySelector('#sbrSettings .sv2-page').scrollTop = 0, 1)`);
      const cut = await ev(CUT);
      ok(cut.length === 0, `${tag}: no cut text on the root page ${cut.length ? JSON.stringify(cut) : ''}`);
      ok(await ev(`!document.querySelector('#sbrSettings [data-sv2-go="admin"]')`), `${tag}: a normal account sees no Admin tools row`);
      await shot(`after-${tag}-root`);

      const pages = await ev(`[...document.querySelectorAll('#sbrSettings [data-sv2-go]')].map(b => b.getAttribute('data-sv2-go'))`);
      for (const pg of pages) {
        await ev(`(document.querySelector('#sbrSettings [data-sv2-go="${pg}"]').click(), 1)`);
        const opened = await until(`document.querySelectorAll('#sbrSettings .sv2-page').length === 2`, 3000);
        ok(opened, `${tag}: ${pg} page opens`);
        if (!opened) continue;
        await sleep(400);
        await ev(`(document.getElementById('__sv2top')?.removeAttribute('id'), [...document.querySelectorAll('#sbrSettings .sv2-page')].pop().id = '__sv2top', 1)`);
        ok((await ev(OPAQUE('#__sv2top'))) === 'ok', `${tag}: ${pg} page is opaque`);
        const c = await ev(CUT);
        ok(c.length === 0, `${tag}: ${pg} page has no cut text ${c.length ? JSON.stringify(c) : ''}`);
        if (size.name === 'phone-large' || size.name === 'phone-small') await shot(`after-${tag}-${pg}`);
        await ev(`([...document.querySelectorAll('#sbrSettings .sv2-page')].pop().querySelector('[data-sv2-back]').click(), 1)`);
        ok(await until(`document.querySelectorAll('#sbrSettings .sv2-page').length === 1`, 3000), `${tag}: back from ${pg} returns to Settings`);
        await sleep(250);
      }
    }
  }

  /* Admin: owner accounts only, tucked into its own group at the bottom. */
  await call('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await setTheme(false);
  await ev(`(window.__ownerStub = true, 1)`);
  await openSettings();
  ok(await ev(`document.querySelectorAll('#sbrSettings [data-sv2-go="admin"]').length === 1`), 'an owner account sees one Admin tools row');
  await ev(`(document.querySelector('#sbrSettings [data-sv2-go="admin"]').click(), 1)`);
  ok(await until(`/AI Control Center/.test([...document.querySelectorAll('#sbrSettings .sv2-page')].pop()?.textContent || '')`, 3000), 'Admin tools holds the AI Control Center');
  await shot('after-admin-owner');
  await ev(`(window.__ownerStub = false, 1)`);

  /* Clinical safety: turning a switch off asks first, and Cancel keeps it on. */
  await openSettings();
  await ev(`(document.querySelector('#sbrSettings [data-sv2-go="safety"]').click(), 1)`);
  await until(`!!document.querySelector('#sbrSettings .sv2-risk [data-sbr-tg]')`, 3000);
  const riskId = await ev(`(() => { const s = document.querySelector('#sbrSettings .sv2-risk .sbr-sw.on'); return s ? s.getAttribute('data-sbr-tg') : null; })()`);
  if (riskId) {
    await ev(`(document.querySelector('#sbrSettings .sv2-risk [data-sbr-tg="${riskId}"]').click(), 1)`);
    ok(await until(`!!document.querySelector('#sbrSettings .sv2-cf')`, 2000), `turning off ${riskId} asks first`);
    await shot('after-safety-confirm');
    await ev(`(document.querySelector('#sbrSettings .sv2-cf-cancel').click(), 1)`);
    await sleep(300);
    ok(await ev(`document.querySelector('#sbrSettings [data-sbr-tg="${riskId}"]').classList.contains('on')`), `Cancel leaves ${riskId} on`);
  } else {
    ok(false, 'no clinical-safety switch is on by default to test');
  }
  await ev(`(window.SMD_closeSettings && SMD_closeSettings(), document.getElementById('sbrSettings')?.remove(), 1)`);

  /* Sidebar: opaque, one clean list, the whole name shows. */
  for (const dark of [false, true]) {
    await setTheme(dark);
    await ev(`(SB.open(), 1)`);
    await until(`!!document.querySelector('#sbDrawer .sbr-list')`, 3000);
    await sleep(500);
    ok((await ev(OPAQUE('#sbDrawer'))) === 'ok', `sidebar (${dark ? 'dark' : 'light'}) is opaque (${await ev(OPAQUE('#sbDrawer'))})`);
    ok(await ev(`document.querySelectorAll('#sbDrawer .sbr-sec').length === 0`), `sidebar (${dark ? 'dark' : 'light'}) has no one-item section headings`);
    ok(await ev(`!document.querySelector('#sbDrawer [data-sbr-act="aictl"], #sbDrawer [data-sbr-act="aiusage"], #sbDrawer [data-sbr-act="mail"]')`), 'sidebar no longer repeats Settings rows');
    ok(await ev(`!document.getElementById('smdSbSignOut')`), 'the account card has no Sign out button eating the width');
    const nm = await ev(`(() => { const n = document.querySelector('#smdSbAccount .smd-sba-name, #smdSbProfile [class*="name"]'); return n ? { cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1, t: n.textContent } : null; })()`);
    ok(!nm || !nm.cut, `account card shows the whole name (${JSON.stringify(nm)})`);
    await shot(`after-sidebar-${dark ? 'dark' : 'light'}`);
    await ev(`(SB.close(), 1)`);
    await sleep(400);
  }
} catch (e) {
  if (!(e && e.before)) { console.error(e); failures++; }
} finally {
  try { await call('Browser.close'); } catch {}
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
