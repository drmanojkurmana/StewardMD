/* test/run-ipad-shell-ui.mjs — Real-browser check of the home header, the sidebar and Settings on iPad and phone.
 *
 * Owner 2026-12-16 (iPad screenshot of the home header showing "DarkNotifications mode" printed over the moon and
 * bell): "Fix this. And side bar & settings should be optimised for ipad too".
 *
 * A real tablet is emulated (touch on, screen 600 px or wider) so index.html sets html.smd-tablet as on an iPad.
 *
 * iPad, every size, light and dark:
 *   - the header's theme, notifications and privacy buttons show icons only: no text label drawn over them
 *   - those buttons do not overlap each other and are at least 44 px
 *   - Settings is a split view: the list on the left, the chosen page on the right, no back button,
 *     tapping a row swaps the right pane (never stacks) and marks the row as selected; no cut text on any page
 *   - the sidebar is a floating rounded panel, opaque, wider than on the phone, with 52 px rows
 * Phone, light and dark (nothing changes there):
 *   - the "..." menu still names Dark mode and Notifications
 *   - Settings drills down with a back button; the sidebar is the plain edge drawer (320 px at most, see run-sidebar-classic-ui.mjs)
 *
 * Usage:
 *   node test/run-ipad-shell-ui.mjs
 *   SHOT_DIR=/path/to/out node test/run-ipad-shell-ui.mjs
 *   BEFORE_ROOT=/path/to/old/checkout SHOT_DIR=/path/to/out node test/run-ipad-shell-ui.mjs   (pictures of main, no checks)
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

const PORT = 9097;
const CDP = 9497;
const USER_DIR = `/tmp/ipad-shell-chrome-${process.pid}`;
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

const TABLETS = [
  { name: 'ipad-1024x1366', width: 1024, height: 1366 },
  { name: 'ipad-1366x1024', width: 1366, height: 1024 },
  { name: 'ipad-820x1180', width: 820, height: 1180 },
  { name: 'ipad-1180x820', width: 1180, height: 820 },
  { name: 'ipad-768x1024', width: 768, height: 1024 }
];
const PHONES = [
  { name: 'phone-393x852', width: 393, height: 852 },
  { name: 'phone-320x568', width: 320, height: 568 }
];

async function boot(size) {
  /* screen size and touch decide html.smd-tablet before first paint, exactly as on the device */
  await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true, screenWidth: size.width, screenHeight: size.height });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?tour=0` });
  await until(`!!document.querySelector('#homeV2 .hrf-head') && !!window.SMD_openSettings && !!window.SB`, 30000);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdOb2Pre'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await sleep(900);
}
async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
  await sleep(150);
}
async function openSettings() {
  await ev(`(window.SMD_closeSettings && SMD_closeSettings(), document.getElementById('sbrSettings')?.remove(), window.SMD_openSettings(), 1)`);
  const opened = await until(`!!document.querySelector('#sbrSettings .sv2-page')`, 4000);
  await sleep(500);
  return opened;
}
async function closeSettings() {
  await ev(`(window.SMD_closeSettings && SMD_closeSettings(), document.getElementById('sbrSettings')?.remove(), 1)`);
  await sleep(250);
}

/* The header's icon buttons: what each draws in ::before / ::after, and where it sits. */
const HEADER = `(() => {
  const menu = document.querySelector('#homeV2 #hrfMenu');
  const more = document.querySelector('#homeV2 #hrfMore');
  const btns = menu ? [...menu.querySelectorAll('button')].filter(b => b.getClientRects().length) : [];
  const lab = (el, ps) => { const c = getComputedStyle(el, ps).content; return c === 'none' || c === 'normal' ? '' : c.replace(/^"|"$/g, ''); };
  return {
    inline: !!menu && menu.classList.contains('hrf-inline'),
    moreShown: !!more && !more.hidden && more.getClientRects().length > 0,
    btns: btns.map(b => {
      const r = b.getBoundingClientRect(), pb = getComputedStyle(b, '::before');
      /* the 38 px icon carries an invisible ::before that reaches 3 px past each side: that is the touch area */
      const grow = pb.position === 'absolute' ? Math.max(0, -parseFloat(pb.left) || 0) + Math.max(0, -parseFloat(pb.right) || 0) : 0;
      const growY = pb.position === 'absolute' ? Math.max(0, -parseFloat(pb.top) || 0) + Math.max(0, -parseFloat(pb.bottom) || 0) : 0;
      return { id: b.id || b.className.split(' ')[0], before: lab(b, '::before'), after: lab(b, '::after'), x: r.left, y: r.top, w: r.width, h: r.height, hitW: r.width + grow, hitH: r.height + growY };
    })
  };
})()`;
const overlaps = (bs) => {
  const bad = [];
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j];
    if (a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5) bad.push(`${a.id}/${b.id}`);
  }
  return bad;
};

/* Text in the open Settings page(s) that does not fit its box, or runs off the pane. */
const CUT = `(() => {
  const ov = document.querySelector('#sbrSettings'); const bad = [];
  ov.querySelectorAll('.sv2-page:not(.sv2-under)').forEach((pg) => {
    const pr = pg.getBoundingClientRect();
    pg.querySelectorAll('.sv2-title,.sv2-val,.sv2-pname,.sv2-pmail,.sv2-gh,.sv2-nav-t,.sv2-badge').forEach((el) => {
      const r = el.getBoundingClientRect(); if (!r.width) return;
      if (el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + el.textContent.trim().slice(0, 40));
      if (r.right > pr.right + 0.5 || r.left < pr.left - 0.5) bad.push('off pane: ' + el.textContent.trim().slice(0, 40));
    });
  });
  return bad;
})()`;
const OPAQUE = (sel) => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing';
  const cs = getComputedStyle(el); const m = cs.backgroundColor.match(/rgba?\\(([^)]+)\\)/);
  const a = m ? (m[1].split(',')[3] === undefined ? 1 : parseFloat(m[1].split(',')[3])) : 0;
  const bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
  return a >= 0.999 && (bf === 'none' || bf === '') ? 'ok' : (cs.backgroundColor + ' / ' + bf);
})()`;
const PANES = `(() => {
  const ov = document.querySelector('#sbrSettings');
  const pages = [...ov.querySelectorAll('.sv2-page')];
  const vis = pages.filter(p => !p.classList.contains('sv2-under') && p.getAttribute('aria-hidden') !== 'true');
  const box = (p) => { const r = p.getBoundingClientRect(); return { id: p.getAttribute('data-sv2-page') || 'root', l: Math.round(r.left), w: Math.round(r.width) }; };
  const top = pages[pages.length - 1];
  const back = top && top.querySelector('[data-sv2-back]');
  return {
    split: ov.classList.contains('sv2-split'), n: pages.length, vis: vis.map(box),
    back: !!back && back.getClientRects().length > 0 && getComputedStyle(back).visibility !== 'hidden',
    sel: [...ov.querySelectorAll('.sv2-root [data-sv2-go].sv2-sel')].map(b => b.getAttribute('data-sv2-go'))
  };
})()`;
/* What the finger would hit at the middle of an element: it must be inside the expected owner, not a cover. */
const SEEN = (sel, owner) => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing';
  const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 30);
  const hit = document.elementFromPoint(x, y); if (!hit) return 'nothing at ' + Math.round(x) + ',' + Math.round(y);
  if (hit.closest(${JSON.stringify(owner)})) return 'ok';
  const c = hit.closest('[id]'); return 'covered by ' + hit.tagName + '.' + String(hit.className).slice(0, 40) + (c ? ' in #' + c.id : '');
})()`;
const DRAWER = `(() => {
  const d = document.querySelector('#sbDrawer'); const r = d.getBoundingClientRect(); const cs = getComputedStyle(d);
  const row = d.querySelector('.sbr-list > .sbr-row'); const rr = row ? row.getBoundingClientRect() : null;
  return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), radius: cs.borderTopRightRadius, row: rr ? Math.round(rr.height) : 0 };
})()`;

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
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",name:"Dr Test Tablet",email:"qa@example.test"}));localStorage.removeItem("smd_settings_v2");localStorage.removeItem("smd_settings_split")}catch(e){}` });

  /* ---------- iPad ---------- */
  for (const size of TABLETS) {
    await boot(size);
    ok(await ev(`document.documentElement.classList.contains('smd-tablet')`), `${size.name}: runs as a tablet (html.smd-tablet)`);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      await ev(`(document.querySelector('#homeV2')?.scrollTo?.(0, 0), scrollTo(0, 0), 1)`);

      /* Header */
      const h = await ev(HEADER);
      if (!BEFORE) {
        const seen = await ev(SEEN('#homeV2 .hrf-head', '#homeV2'));
        ok(seen === 'ok', `${tag}: the home header is on screen, nothing covers it (${seen})`);
        ok(h.inline && !h.moreShown, `${tag}: header buttons sit in the header, no "..." (${JSON.stringify({ inline: h.inline, more: h.moreShown })})`);
        ok(h.btns.length >= 2, `${tag}: header shows the theme and notifications buttons (${h.btns.length})`);
        const words = h.btns.filter(b => /[A-Za-z]/.test(b.before + b.after)).map(b => `${b.id}: "${b.before}${b.after}"`);
        ok(words.length === 0, `${tag}: no text label drawn over the header icons ${words.length ? JSON.stringify(words) : ''}`);
        const ov = overlaps(h.btns);
        ok(ov.length === 0, `${tag}: header buttons do not overlap ${ov.length ? JSON.stringify(ov) : ''}`);
        const small = h.btns.filter(b => b.hitW < 43.5 || b.hitH < 43.5).map(b => `${b.id} ${Math.round(b.hitW)}x${Math.round(b.hitH)}`);
        ok(small.length === 0, `${tag}: header buttons have a 44 px touch area ${small.length ? JSON.stringify(small) : ''}`);
      }
      await shot(`${tag}-home`);
      await shot(`${tag}-header`, { x: 0, y: 0, width: size.width, height: 150 });

      /* Settings */
      ok(await openSettings(), `${tag}: Settings opens`);
      let p = await ev(PANES);
      if (!BEFORE) {
        ok(p.split, `${tag}: Settings is a split view`);
        const root = p.vis.find(v => v.id === 'root'), det = p.vis.find(v => v.id !== 'root');
        const side = size.width >= 1000 ? 375 : 340;
        ok(root && root.l === 0 && Math.abs(root.w - side) <= 1, `${tag}: the list is a ${side} px column on the left (${JSON.stringify(root)})`);
        ok(det && Math.abs(det.l - side) <= 1 && Math.abs(det.l + det.w - size.width) <= 1, `${tag}: the page fills the right pane (${JSON.stringify(det)})`);
        ok(!p.back, `${tag}: the right pane has no back button`);
        ok(p.sel.length === 1 && det && p.sel[0] === det.id, `${tag}: the open page's row is marked (${JSON.stringify(p.sel)})`);
        ok((await ev(OPAQUE('#sbrSettings'))) === 'ok', `${tag}: Settings is opaque`);
      }
      await shot(`${tag}-settings`);
      const rows = await ev(`[...document.querySelectorAll('#sbrSettings .sv2-root [data-sv2-go]')].map(b => b.getAttribute('data-sv2-go'))`);
      for (const id of BEFORE ? [] : rows) {
        await ev(`(document.querySelector('#sbrSettings .sv2-root [data-sv2-go="${id}"]').click(), 1)`);
        const swapped = await until(`(() => { const ps = document.querySelectorAll('#sbrSettings .sv2-page'); return ps.length === 2 && ps[1].getAttribute('data-sv2-page') === '${id}'; })()`, 3000);
        ok(swapped, `${tag}: tapping ${id} swaps the right pane (no stacking)`);
        await sleep(200);
        p = await ev(PANES);
        ok(p.sel.length === 1 && p.sel[0] === id && !p.back, `${tag}: ${id} is the one marked row, no back button`);
        const cut = await ev(CUT);
        ok(cut.length === 0, `${tag}: ${id} has no cut text ${cut.length ? JSON.stringify(cut) : ''}`);
        if (id === 'safety' || id === 'about') await shot(`${tag}-settings-${id}`);
      }
      if (!BEFORE && size.name === 'ipad-1024x1366' && !dark) {
        /* Escape closes Settings in split view (it does not just empty the right pane). */
        await ev(`(document.querySelector('#sbrSettings .sv2-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`);
        ok(await until(`!document.querySelector('#sbrSettings')`, 2000), `${tag}: Escape closes Settings`);
      }
      if (BEFORE && rows.length) {
        await ev(`(document.querySelector('#sbrSettings [data-sv2-go="safety"]')?.click(), 1)`);
        await sleep(700);
        await shot(`${tag}-settings-safety`);
      }
      await closeSettings();

      /* Sidebar */
      await ev(`(SB.open(), 1)`);
      await until(`!!document.querySelector('#sbDrawer.open')`, 3000);
      await sleep(600);
      if (!BEFORE) {
        const seenD = await ev(SEEN('#sbDrawer', '#sbDrawer'));
        ok(seenD === 'ok', `${tag}: the sidebar is on screen, nothing covers it (${seenD})`);
        const d = await ev(DRAWER);
        ok(d.w === 360 && d.l >= 9 && d.radius === '24px', `${tag}: sidebar is a 360 px floating rounded panel (${JSON.stringify(d)})`);
        ok(d.row >= 52, `${tag}: sidebar rows are at least 52 px (${d.row})`);
        ok((await ev(OPAQUE('#sbDrawer'))) === 'ok', `${tag}: sidebar is opaque`);
      }
      await shot(`${tag}-sidebar`);
      await ev(`(SB.close(), 1)`);
      await sleep(450);
    }
  }

  /* ---------- Phone: nothing changes ---------- */
  for (const size of PHONES) {
    await boot(size);
    ok(await ev(`!document.documentElement.classList.contains('smd-tablet')`), `${size.name}: runs as a phone`);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      let h = await ev(HEADER);
      if (!BEFORE) ok(!h.inline && h.moreShown, `${tag}: header keeps the "..." menu`);
      if (!BEFORE) { const seen = await ev(SEEN('#homeV2 .hrf-head', '#homeV2')); ok(seen === 'ok', `${tag}: the home header is on screen (${seen})`); }
      await shot(`${tag}-home`);
      await ev(`(document.querySelector('#homeV2 #hrfMore')?.click(), 1)`);
      await sleep(350);
      h = await ev(HEADER);
      if (!BEFORE) {
        const txt = h.btns.map(b => b.before + b.after).join(' | ');
        ok(new RegExp(dark ? 'Light mode' : 'Dark mode').test(txt) && /Notifications/.test(txt), `${tag}: the "..." menu still names the theme and Notifications (${txt})`);
      }
      await shot(`${tag}-menu`);
      await ev(`(document.querySelector('#homeV2 #hrfMore')?.click(), 1)`);
      await sleep(250);

      ok(await openSettings(), `${tag}: Settings opens`);
      if (!BEFORE) {
        let p = await ev(PANES);
        ok(!p.split && p.n === 1 && p.vis[0]?.w === size.width, `${tag}: Settings is the full-width list (${JSON.stringify(p)})`);
        await ev(`(document.querySelector('#sbrSettings [data-sv2-go="general"]').click(), 1)`);
        await until(`document.querySelectorAll('#sbrSettings .sv2-page').length === 2`, 3000);
        await sleep(450);
        p = await ev(PANES);
        ok(p.n === 2 && p.back && p.sel.length === 0, `${tag}: a row drills down with a back button (${JSON.stringify(p)})`);
        await ev(`([...document.querySelectorAll('#sbrSettings .sv2-page')].pop().querySelector('[data-sv2-back]').click(), 1)`);
        ok(await until(`document.querySelectorAll('#sbrSettings .sv2-page').length === 1`, 3000), `${tag}: back returns to the list`);
      }
      await shot(`${tag}-settings`);
      await closeSettings();

      await ev(`(SB.open(), 1)`);
      await until(`!!document.querySelector('#sbDrawer.open')`, 3000);
      await sleep(600);
      if (!BEFORE) {
        const d = await ev(DRAWER);
        ok(d.l === 0 && d.t === 0 && d.radius === '0px' && d.w <= 320, `${tag}: sidebar is the plain phone drawer (${JSON.stringify(d)})`);
      }
      await shot(`${tag}-sidebar`);
      await ev(`(SB.close(), 1)`);
      await sleep(450);
    }
  }

  /* Kill switch: smd_settings_split=0 brings back the drill-down on iPad. */
  if (!BEFORE) {
    await boot(TABLETS[0]);
    await ev(`(localStorage.setItem('smd_settings_split', '0'), 1)`);
    await openSettings();
    const p = await ev(PANES);
    ok(!p.split && p.n === 1, `kill switch smd_settings_split=0 keeps the drill-down on iPad (${JSON.stringify({ split: p.split, n: p.n })})`);
    await ev(`(localStorage.removeItem('smd_settings_split'), 1)`);
  }
} catch (e) {
  console.error(e); failures++;
} finally {
  try { await call('Browser.close'); } catch {}
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
if (BEFORE) { console.log('\nbefore pictures taken'); process.exit(0); }
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
