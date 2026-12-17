/* test/run-sidebar-classic-ui.mjs — Real-browser check of the classic sidebar (drawer) on phones and iPads.
 *
 * Owner 2026-12-16 (iPhone screenshot of the drawer, "Special / ty" circled): "Make it look less vibe coded and
 * more classic better UX and UI ... redesign it to match the app overall look".
 *
 * Every size, light and dark, signed in with a real-length Google name and email:
 *   - the drawer is 320 px on a phone (the screen less 56 px on small phones), the 360 px floating panel on iPad
 *   - no word is broken across two lines anywhere in the drawer (the "Special / ty" and "gmail.co / m" bug)
 *   - the email and the provider line are one line each; a row with a value keeps its label on one line
 *   - a long specialty is shortened with "..." on its row instead of wrapping
 *   - every entry is still there: profile, Specialty, Guidelines and protocols, Help and support, App tour,
 *     Settings, MaiK AI Online, the disclaimer with the support address and the version
 *   - rows are at least 48 px (52 px on iPad), the close button is 44 px, nothing is wider than the drawer
 *     (sizes in CSS px: Auto fit zooms the whole app to 0.95 under 400 px and 0.9 under 340 px, as on the phone)
 *   - the help badge sits on its row's single line
 * Kill switch: smd_sidebar_classic = "0" leaves the old look.
 *
 * Usage:
 *   CHROME=/path/to/chrome node test/run-sidebar-classic-ui.mjs
 *   SHOT_DIR=/path/to/out node test/run-sidebar-classic-ui.mjs
 *   BEFORE_ROOT=/path/to/old/checkout SHOT_DIR=/path/to/out node test/run-sidebar-classic-ui.mjs   (pictures of main, no checks)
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

const PORT = 9098;
const CDP = 9498;
const USER_DIR = `/tmp/sidebar-classic-chrome-${process.pid}`;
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
  { name: 'phone-393x852', width: 393, height: 852, tablet: false },
  { name: 'phone-320x568', width: 320, height: 568, tablet: false },
  { name: 'phone-375x667', width: 375, height: 667, tablet: false },
  { name: 'phone-430x932', width: 430, height: 932, tablet: false },
  { name: 'ipad-820x1180', width: 820, height: 1180, tablet: true },
  { name: 'ipad-1024x1366', width: 1024, height: 1366, tablet: true },
  { name: 'ipad-1366x1024', width: 1366, height: 1024, tablet: true }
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
async function openDrawer() {
  await ev(`(document.getElementById('smdApplock')?.remove(), 1)`);
  await ev(`(window.SMD_BUGS = Object.assign(window.SMD_BUGS || {}, { unread: () => 1 }), SB.open(), 1)`);
  await until(`!!document.querySelector('#sbDrawer.open') && !!document.querySelector('#sbMenu [data-sbr-act="settings"]') && !!document.querySelector('#smdSbAccount')`, 4000);
  await sleep(700);
  /* The signed-in test account can bring up the app-lock chooser over everything; it is not part of this check. */
  await ev(`(document.getElementById('smdApplock')?.remove(), 1)`);
}

/* Words split across two lines: one Range per word, a word drawn as two boxes was broken. */
const BROKEN = `(() => {
  const out = []; const d = document.querySelector('#sbDrawer');
  const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const el = n.parentElement; if (!el || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const re = /\\S+/g; let m;
    while ((m = re.exec(n.data))) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const rects = [...r.getClientRects()].filter(x => x.width > 0.5);
      const tops = new Set(rects.map(x => Math.round(x.top)));
      if (tops.size > 1) out.push(m[0]);
    }
  }
  return out;
})()`;
const lines = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return -1;
  const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter(x => x.width > 0.5).map(x => Math.round(x.top))).size; })()`;
const STATE = `(() => {
  const z = +document.documentElement.style.zoom || 1;
  const d = document.querySelector('#sbDrawer'); const r = d.getBoundingClientRect(); const cs = getComputedStyle(d);
  const rows = [...d.querySelectorAll('#sbMenu .sbr-list > .sbr-row')].map(b => ({ act: b.dataset.sbrAct, h: Math.round(b.getBoundingClientRect().height / z), txt: b.innerText.replace(/\\s+/g, ' ').trim() }));
  const x = d.querySelector('.sb-head .sb-x').getBoundingClientRect();
  const wide = [...d.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > r.right + 0.5 || b.left < r.left - 0.5) && getComputedStyle(e).position !== 'fixed'; }).map(e => e.className || e.tagName).slice(0, 5);
  const badge = d.querySelector('[data-sbr-act="help"] .sbr-badge'); const hb = badge && badge.getBoundingClientRect(); const hr = d.querySelector('[data-sbr-act="help"]').getBoundingClientRect();
  const head = ['.sb-logo', '.sb-head b', '.sb-ver', '.sb-x'].map(s => d.querySelector(s)?.getBoundingClientRect()).filter(Boolean);
  let headOverlap = false;
  for (let i = 0; i < head.length; i++) for (let j = i + 1; j < head.length; j++) { const a = head[i], b = head[j];
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) headOverlap = true; }
  return {
    classic: document.documentElement.classList.contains('sbr-classic'),
    zoom: z, l: Math.round(r.left / z), w: Math.round(r.width / z), radius: cs.borderTopRightRadius, bg: cs.backgroundColor,
    rows, closeW: Math.round(x.width / z), closeH: Math.round(x.height / z), wide, headOverlap,
    badgeIn: !!(hb && hb.top >= hr.top && hb.bottom <= hr.bottom && hb.right <= hr.right),
    status: (d.querySelector('.sbr-status')?.innerText || '').trim(),
    foot: (d.querySelector('.sb-foot')?.innerText || '').replace(/\\s+/g, ' ').trim(),
    ver: (d.querySelector('.sb-ver')?.innerText || '').trim(),
    name: (d.querySelector('.smd-sba-name')?.innerText || '').trim(),
    email: (d.querySelector('.smd-sba-email')?.innerText || '').trim(),
    font: getComputedStyle(d.querySelector('.sbr-list .sbr-lbl')).fontFamily
  };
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
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("stewardmd_account",${JSON.stringify(JSON.stringify(ACCOUNT))});localStorage.removeItem("smd_settings_v2");if(!/sbc=0/.test(location.search))localStorage.removeItem("smd_sidebar_classic")}catch(e){}` });

  for (const size of SIZES) {
    await boot(size);
    if (!BEFORE) ok(await ev(`document.documentElement.classList.contains('smd-tablet')`) === size.tablet, `${size.name}: runs as ${size.tablet ? 'a tablet' : 'a phone'}`);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      await openDrawer();
      if (!BEFORE) {
        const s = await ev(STATE);
        ok(s.classic, `${tag}: classic look is on`);
        if (size.tablet) ok(s.w === 360 && s.l >= 9 && s.radius === '24px', `${tag}: drawer is the 360 px floating panel (${JSON.stringify({ w: s.w, l: s.l, r: s.radius })})`);
        else ok(Math.abs(s.w - Math.min(320, size.width - 56)) <= 1 && s.l === 0, `${tag}: drawer is ${Math.min(320, size.width - 56)} CSS px from the left edge (${JSON.stringify({ w: s.w, l: s.l, zoom: s.zoom })})`);
        const acts = s.rows.map(r => r.act).join(',');
        ok(acts === 'workspace,guidelines,help,tour,settings', `${tag}: every entry is there (${acts})`);
        ok(/Specialty/.test(s.rows[0]?.txt) && /Internal Medicine/.test(s.rows[0]?.txt), `${tag}: Specialty row shows the specialty (${s.rows[0]?.txt})`);
        ok(/Guidelines and protocols/.test(s.rows[1]?.txt) && /Help and support/.test(s.rows[2]?.txt) && /App tour/.test(s.rows[3]?.txt) && /Settings/.test(s.rows[4]?.txt), `${tag}: row labels unchanged`);
        ok(s.status === 'MaiK AI Online', `${tag}: status line reads MaiK AI Online (${s.status})`);
        ok(/Verify against local protocol/.test(s.foot) && /Hello@MaiKnowledge\.com/.test(s.foot) && !/StewardMD\.in/.test(s.foot), `${tag}: disclaimer and Hello@MaiKnowledge.com are there`);
        ok(/^v/.test(s.ver), `${tag}: version is shown (${s.ver})`);
        ok(s.name === ACCOUNT.name && s.email === ACCOUNT.email, `${tag}: name and email are shown in full text (${s.name} / ${s.email})`);
        const min = size.tablet ? 52 : 48;
        const low = s.rows.filter(r => r.h < min);
        ok(low.length === 0, `${tag}: rows are at least ${min} px ${low.length ? JSON.stringify(low) : ''}`);
        ok(s.closeW >= 44 && s.closeH >= 44, `${tag}: close button is 44 px (${s.closeW}x${s.closeH})`);
        ok(s.wide.length === 0, `${tag}: nothing is wider than the drawer ${s.wide.length ? JSON.stringify(s.wide) : ''}`);
        ok(!s.headOverlap, `${tag}: logo, wordmark, version and close do not overlap`);
        ok(s.badgeIn, `${tag}: the help badge sits inside its row`);
        ok(/Manrope/.test(s.font), `${tag}: rows use the Home typeface (${s.font.slice(0, 40)})`);
        const broken = await ev(BROKEN);
        ok(broken.length === 0, `${tag}: no word is broken across two lines ${broken.length ? JSON.stringify(broken) : ''}`);
        ok(await ev(lines('#sbDrawer .smd-sba-email')) === 1, `${tag}: email is one line`);
        ok(await ev(lines('#sbDrawer .smd-sba-prov')) === 1, `${tag}: provider line is one line`);
        ok(await ev(lines('#sbDrawer [data-sbr-act="workspace"] .sbr-lbl')) === 1, `${tag}: "Specialty" is one line`);
        ok(await ev(lines('#sbDrawer [data-sbr-act="workspace"] .sbr-val')) === 1, `${tag}: specialty value is one line`);
        if (size.width >= 375) ok(await ev(lines('#sbDrawer [data-sbr-act="help"] .sbr-lbl')) === 1, `${tag}: "Help and support" is one line`);
        if (size.width >= 375) ok(await ev(lines('#sbDrawer [data-sbr-act="guidelines"] .sbr-lbl')) === 1, `${tag}: "Guidelines and protocols" is one line`);
      }
      await shot(`${tag}-sidebar`);
      if (!BEFORE && !dark) {
        /* A long specialty is cut with "..." on one line, the label stays whole. */
        const long = await ev(`(() => { const v = document.querySelector('[data-sbr-act="workspace"] .sbr-val'); v.textContent = 'Obstetrics & Gynaecology, Maternal-Fetal Medicine';
          const l = document.querySelector('[data-sbr-act="workspace"] .sbr-lbl'); const row = v.closest('.sbr-row').getBoundingClientRect(); const vb = v.getBoundingClientRect();
          return { cut: v.scrollWidth > v.clientWidth + 1, inRow: vb.right <= row.right + 0.5, lbl: l.clientWidth >= l.scrollWidth - 1 }; })()`);
        ok(long.cut && long.inRow && long.lbl, `${tag}: a long specialty is shortened inside the row, "Specialty" stays whole (${JSON.stringify(long)})`);
        ok(await ev(lines('#sbDrawer [data-sbr-act="workspace"] .sbr-val')) === 1, `${tag}: a long specialty stays one line`);
        await shot(`${tag}-sidebar-longspecialty`);
      }
      await ev(`(SB.close(), 1)`);
      await sleep(450);
    }
  }

  /* Kill switch: smd_sidebar_classic=0 keeps the old look. */
  if (!BEFORE) {
    await ev(`(localStorage.setItem('smd_sidebar_classic', '0'), 1)`);
    await boot(SIZES[0], '&sbc=0');
    ok(await ev(`!document.documentElement.classList.contains('sbr-classic')`), `kill switch smd_sidebar_classic=0 leaves the old look`);
    await ev(`(localStorage.removeItem('smd_sidebar_classic'), 1)`);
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
