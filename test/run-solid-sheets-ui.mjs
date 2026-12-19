/* test/run-solid-sheets-ui.mjs - sheets and pop-up dialogs are solid where the phone cannot blur (owner 2026-12-19, pick B: glass where it can).
 *
 * Owner's Android phone: the Drugs & Interactions sheet opened over Home was see-through. The glass appearance
 * (default "Liquid") painted every sheet at 60% and relied on the blur; on his phone the blur did not hold, so the
 * Home screen's Clinical Tools heading, tabs, tiles and tab bar sat sharp under the sheet's own rows.
 *
 * In a real headless Chrome, at one size and theme (SHEET_SIZE phone|ipad, SHEET_THEME light|dark):
 *  1. Home scrolled so Clinical Tools sits low on the screen, then Drugs & Interactions opened.
 *  2. On html.smd-noblur (Android, set by fastup-blur.js) the sheet's own background is fully solid in every appearance
 *     (liquid, frosted, tinted3d, blend, standard); without it (iPhone, iPad) the sheet keeps its glass blur.
 *  3. Every row of the sheet is what a tap at its centre lands on (nothing from Home on top of it).
 *  4. The other floating sheets and dialogs (.rds-sheet, .rds-dialog, Settings sheet and confirm box) are solid too
 *     where the phone cannot blur.
 *  5. The greeting's small note keeps normal letter spacing (it inherited -0.48px from the big greeting).
 * Pictures (SHOTS dir): before = the old 60% glass with no blur (how the phone showed it), after = now (phone solid, iPad glass).
 * Exit 1 on any failure. */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => existsSync(p));
if (!CHROME) { console.error('No Chrome found. Set CHROME=/path/to/chrome.'); process.exit(1); }

const SIZES = { phone: { width: 393, height: 852 }, ipad: { width: 820, height: 1180 } };
const SIZE_NAME = process.env.SHEET_SIZE || 'phone';
const SIZE = SIZES[SIZE_NAME] || SIZES.phone;
const DARK = (process.env.SHEET_THEME || 'light') === 'dark';
const TAG = `${SIZE_NAME}-${DARK ? 'dark' : 'light'}`;
const SHOTS = process.env.SHOTS || '';
const PORT = 9100 + Math.floor(Math.random() * 400);
const CDP = PORT + 500;
const USER_DIR = `/tmp/solid-sheets-chrome-${process.pid}`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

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

let ws, sid, msgId = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++msgId;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression: `(() => { try { return (${expression}); } catch (e) { return { __evalErr: String(e) }; } })()`, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  const v = r.result?.result?.value;
  if (v && typeof v === 'object' && v.__evalErr) throw new Error(v.__evalErr);
  return v;
};
const until = async (expr, ms = 8000) => {
  for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); }
  return false;
};
async function shot(name) {
  if (!SHOTS) return;
  try {
    await mkdir(SHOTS, { recursive: true });
    await ev(`(document.getElementById('smdFlowCover')?.remove(), 1)`);   // onboarding's page cover, which a returning doctor never sees
    await sleep(150);
    const r = await call('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    if (r.result?.data) await writeFile(join(SHOTS, `sht-${TAG}-${name}.jpg`), Buffer.from(r.result.data, 'base64'));
  } catch {}
}

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) { passes++; console.log('PASS ' + msg); } else { fails++; console.log('FAIL ' + msg); } };

/* In the page: the alpha of an element's own background colour (color-mix comes back as color(srgb r g b / a)). */
const ALPHA = String.raw`window.__alpha = function (el) {
  var s = getComputedStyle(el).backgroundColor, k = s.match(/color\(srgb\s+([^)]+)\)/);
  if (k) { var q = k[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return q.length > 3 ? q[3] : 1; }
  var m = s.match(/rgba?\(([^)]+)\)/); if (!m) return 0; var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return p.length > 3 ? p[3] : 1;
}`;

try {
  let version;
  for (let i = 0; i < 300; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!version) throw new Error('Chrome did not start: ' + chromeErr.slice(-400));
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: SIZE.width, height: SIZE.height, deviceScaleFactor: 2, mobile: true });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: DARK ? 'dark' : 'light' }] });
  await call('Page.enable');
  await call('Runtime.enable');
  /* The app as it runs on his phone: a native Capacitor shell (Android), so the bundle draws as it does in the app. */
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.Capacitor = { isNativePlatform: function () { return true; }, getPlatform: function () { return ${JSON.stringify(SIZE_NAME === 'ipad' ? 'ios' : 'android')}; }, platform: ${JSON.stringify(SIZE_NAME === 'ipad' ? 'ios' : 'android')},
      Plugins: { App: { getInfo: function () { return Promise.resolve({ build: '7', version: '2.1' }); }, addListener: function () { return Promise.resolve({ remove: function () {} }); } } } };` });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try {
    localStorage.setItem('smd_onboarded', '1'); localStorage.setItem('smd_onboard_v2_done', '1'); localStorage.setItem('smd_intro_seen', '1');
    localStorage.removeItem('smd_resume_route'); localStorage.setItem('smd_theme', ${JSON.stringify(DARK ? 'dark' : 'light')});
  } catch (e) {}` });
  await call('Page.navigate', { url: `http://localhost:${PORT}/` });
  ok(await until('!!(window.SMD_openRoute && window.SB)', 40000), 'app loaded');
  await sleep(1500);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','frsSheet','smdFlowCover'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await ev(`(document.body.classList.toggle('dark', ${DARK}), document.documentElement.classList.toggle('dark', ${DARK}), 1)`);
  await ev(ALPHA);

  const appear = await ev(`document.documentElement.getAttribute('data-appearance') || 'standard'`);
  ok(appear === 'liquid', `the default appearance is the glass one this bug is about (got ${appear})`);

  /* 5. Greeting note letter spacing. */
  const note = await ev(`(function(){ var n = document.querySelector('#homeV2 .hrf-greet-note'); if (!n) return null; return getComputedStyle(n).letterSpacing; })()`);
  ok(note === null || note === 'normal' || note === '0px', `greeting note keeps normal letter spacing (got ${note})`);

  console.log('covers: ' + JSON.stringify(await ev(`[].slice.call(document.querySelectorAll('body *')).filter(function (e) { var c = getComputedStyle(e); if (c.position !== 'fixed' || c.display === 'none' || c.visibility === 'hidden') return false; var r = e.getBoundingClientRect(); return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9; }).map(function (e) { var c = getComputedStyle(e); return e.tagName + '#' + e.id + '.' + String(e.className).split(' ').slice(0, 2).join('.') + ' z' + c.zIndex + ' op' + c.opacity + ' pe' + c.pointerEvents + ' bg' + c.backgroundColor + ' img' + (c.backgroundImage !== 'none'); })`)));
  await shot('home');
  /* 1. Home scrolled so the Clinical Tools heading sits in the lower part of the screen, as in his picture. */
  await ev(`(function(){ var h = document.getElementById('rnavToolsH'); if (!h) return 0; var sc = null; for (var e = h.parentElement; e; e = e.parentElement) { var cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 20) { sc = e; break; } } var r = h.getBoundingClientRect(); var want = innerHeight * 0.72; if (sc) sc.scrollTop += r.top - want; else window.scrollBy(0, r.top - want); return 1; })()`);
  await sleep(500);
  await ev(`(window.SMD_openRoute('drugmenu'), 1)`);
  const open = await until(`!!document.querySelector('#hvSheet.on')`, 6000);
  ok(open, 'Drugs & Interactions sheet opened');
  await sleep(700);

  /* Before picture: the old 60% glass with the blur gone, the way his Android phone drew it. */
  await ev(`(function(){ var s = document.getElementById('hvSheet'); s.dataset.keep = s.getAttribute('style') || ''; s.style.setProperty('background', 'color-mix(in srgb, var(--panel, #ffffff) 60%, transparent)', 'important'); s.style.setProperty('backdrop-filter', 'none', 'important'); s.style.setProperty('-webkit-backdrop-filter', 'none', 'important'); return 1; })()`);
  await sleep(400);
  console.log('paint probe: ' + JSON.stringify(await ev(`(function(){ var b = getComputedStyle(document.body), h = document.getElementById('homeV2'); var s = document.getElementById('hvSheet'); return { bodyOp: b.opacity, bodyVis: b.visibility, home: h ? getComputedStyle(h).opacity + '/' + getComputedStyle(h).display : null, sheetOp: s && getComputedStyle(s).opacity, sheetTf: s && getComputedStyle(s).transform, mid: (document.elementFromPoint(innerWidth/2, innerHeight/3) || {}).className, sheetRect: s && JSON.stringify(s.getBoundingClientRect()), scrollY: scrollY, htmlTf: getComputedStyle(document.documentElement).transform + '|' + getComputedStyle(document.documentElement).zoom + '|' + getComputedStyle(document.body).transform, stack: document.elementsFromPoint(innerWidth/2, innerHeight*0.8).slice(0, 8).map(function (e) { var c = getComputedStyle(e); return e.tagName + '#' + e.id + '.' + String(e.className).split(' ')[0] + ' op' + c.opacity + ' bg' + c.backgroundColor + ' z' + c.zIndex; }) }; })()`)));
  await shot('before');
  await ev(`(function(){ var s = document.getElementById('hvSheet'); s.setAttribute('style', s.dataset.keep); return 1; })()`);
  await sleep(250);
  /* Owner's pick (2026-12-19, "B"): glass where the phone can blur, solid where it can't. fastup-blur.js marks
   * <html> with .smd-noblur on Android (and low-memory phones). The phone runs as his Android, the iPad as iOS. */
  const natural = await ev(`document.documentElement.classList.contains('smd-noblur')`);
  console.log('smd-noblur on load: ' + natural);
  if (SIZE_NAME !== 'ipad') ok(natural, 'Android: fastup-blur marks the page as one that cannot blur (smd-noblur)');
  const setNoBlur = (on) => ev(`(document.documentElement.classList.toggle('smd-noblur', ${on ? 'true' : 'false'}), 1)`);
  await setNoBlur(SIZE_NAME !== 'ipad');
  await sleep(250);
  await shot('after');

  /* 2. Where the phone cannot blur (smd-noblur): solid in every appearance. Where it can: the glass stays. */
  const BLUR = `(function(el){ var c = getComputedStyle(el); var b = c.backdropFilter || c.webkitBackdropFilter || 'none'; return b; })(document.getElementById('hvSheet'))`;
  for (const a of ['liquid', 'frosted', 'tinted3d', 'blend', 'standard']) {
    await ev(`(${a === 'standard'} ? document.documentElement.removeAttribute('data-appearance') : document.documentElement.setAttribute('data-appearance', ${JSON.stringify(a)}), 1)`);
    await setNoBlur(true);
    await sleep(120);
    const al = await ev(`window.__alpha(document.getElementById('hvSheet'))`);
    ok(al >= 0.999, `${a}, cannot blur: Drugs sheet background is solid (alpha ${al})`);
    await setNoBlur(false);
    await sleep(120);
    const bl = await ev(BLUR);
    ok(bl !== 'none', `${a}, can blur: the sheet keeps its glass (backdrop-filter ${bl})`);
  }
  await ev(`(document.documentElement.setAttribute('data-appearance', 'liquid'), 1)`);
  await setNoBlur(true);
  await sleep(150);

  /* 3. Each row is on top where it is drawn. */
  const rows = await ev(`(function(){
    var s = document.getElementById('hvSheet'), out = [];
    [].slice.call(s.querySelectorAll('button, [role=button]')).forEach(function (b) {
      var r = b.getBoundingClientRect(); if (r.width < 40 || r.height < 20 || r.bottom > innerHeight || r.top < 0) return;
      var h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push({ t: (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 30), mine: !!h && s.contains(h) });
    });
    return out;
  })()`);
  ok(rows.length >= 3, `sheet shows its rows (${rows.length})`);
  rows.forEach((r) => ok(r.mine, `row "${r.t}" is on top, nothing from Home over it`));

  /* 4. The other floating sheets and dialogs, built as plain elements so each rule is checked alone. */
  const others = await ev(`(function(){
    var out = {}, host = document.createElement('div'); document.body.appendChild(host); document.documentElement.classList.add('smd-noblur');
    host.innerHTML = '<div class="rds-sheet" id="t1"></div><div class="rds-dialog" id="t2"></div><div class="sw-sheet" id="t3"></div><div class="sw-confirm"><div class="box" id="t4"></div></div>';
    ['liquid','frosted','tinted3d','blend'].forEach(function (a) {
      document.documentElement.setAttribute('data-appearance', a);
      ['t1','t2','t3','t4'].forEach(function (id) { out[a + ' ' + document.getElementById(id).className + (id === 't4' ? ' box' : '')] = window.__alpha(document.getElementById(id)); });
    });
    host.remove(); document.documentElement.setAttribute('data-appearance', 'liquid');
    document.documentElement.classList.toggle('smd-noblur', ${SIZE_NAME !== 'ipad' ? 'true' : 'false'});
    return out;
  })()`);
  Object.entries(others).forEach(([k, al]) => ok(al >= 0.999, `${k} is solid (alpha ${al})`));

  /* 6. The StewardMD Pro banner (today-history.js) always ends flat (owner's iPhone, 2026-12-19: stuck squashed and
   *    tilted half way through a turn) and has no shine. */
  await ev(`(function(){ try { for (var k = 0; k < 4 && document.querySelector('#hvSheet.on') && window.SMD_SWIPE_BACK && SMD_SWIPE_BACK.goBack(); k++) {} } catch (e) {} var s = document.getElementById('hvSheet'); if (s) s.classList.remove('on'); var sc = document.getElementById('hvScrim'); if (sc) sc.classList.remove('on'); var b = document.getElementById('hrfBanner'); if (b) b.scrollIntoView({ block: 'center' }); return 1; })()`);
  await sleep(800);
  const hasBanner = await ev(`!!document.getElementById('hrfBanner')`);
  ok(hasBanner, 'the StewardMD Pro banner is on Home');
  if (hasBanner) {
    const flat = `(function(){ var b = document.getElementById('hrfBanner'); var t = getComputedStyle(b).transform; return { inline: b.style.transform, comp: t, cls: b.className, h: Math.round(b.getBoundingClientRect().height) }; })()`;
    const isFlat = (x) => !x.inline && (x.comp === 'none' || x.comp === 'matrix(1, 0, 0, 1, 0, 0)') && !/th-flip/.test(x.cls);
    // a. a tilt left behind with no turn running is flattened within the one-second guard
    await ev(`(function(){ var b = document.getElementById('hrfBanner'); b.style.transform = 'perspective(900px) rotateX(62deg) scale(.98)'; return 1; })()`);
    await sleep(1400);
    let x = await ev(flat); ok(isFlat(x), 'a banner left tilted is flattened by itself: ' + JSON.stringify(x));
    // b. a fold class left on (the app was sent to the background mid-turn) is removed
    await ev(`(document.getElementById('hrfBanner').classList.add('th-flipout'), 1)`);
    await sleep(1400);
    x = await ev(flat); ok(isFlat(x), 'a half-done fold is cleared by itself: ' + JSON.stringify(x));
    if (SHOTS) await shot('banner-flat-after');   // before the swipe checks: their 3D turns leave software-render tiles in headless pictures
    // c. a swipe in progress when the app leaves the screen ends flat at once
    const armed = await ev(`(function(){ var b = document.getElementById('hrfBanner'); if (!b.getAttribute('data-th-swipe')) return 'not armed'; var r = b.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + 20;
      function pe(t, y) { b.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x0, clientY: y, bubbles: true })); }
      pe('pointerdown', y0); pe('pointermove', y0 + 12); pe('pointermove', y0 + 70);
      return b.style.transform || 'no tilt'; })()`);
    if (/perspective/.test(armed)) {
      ok(true, 'a swipe tilts the banner under the finger: ' + armed);
      await ev(`(function(){ Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return window.__vis || 'visible'; } }); window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); return 1; })()`);
      await sleep(200);
      x = await ev(flat); ok(isFlat(x), 'leaving the app mid-swipe leaves the banner flat: ' + JSON.stringify(x));
      await ev(`(window.__vis = 'visible', document.dispatchEvent(new Event('visibilitychange')), 1)`);
      // d. the touch taken away with no pointerup (a system gesture)
      await sleep(400);
      const armed2 = await ev(`(function(){ var b = document.getElementById('hrfBanner'), r = b.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + 20;
        function pe(t, y) { b.dispatchEvent(new PointerEvent(t, { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: x0, clientY: y, bubbles: true })); }
        pe('pointerdown', y0); pe('pointermove', y0 + 12); pe('pointermove', y0 + 60); pe('lostpointercapture', y0 + 60); return b.style.transform || 'no tilt'; })()`);
      await sleep(900);
      x = await ev(flat); ok(isFlat(x), 'a touch taken away mid-swipe still ends flat: ' + JSON.stringify(x) + ' (was ' + armed2 + ')');
    } else {
      console.log('NOTE swipe not exercised here (' + armed + '): no event for today in the test data');
    }
    // e. no shine on the history face
    const shine = await ev(`(function(){ var b = document.getElementById('hrfBanner'), f = document.createElement('div'); f.className = 'th-face'; b.appendChild(f); b.classList.add('th-back'); var c = getComputedStyle(f, '::after'); var out = c.content + '/' + c.display; b.classList.remove('th-back'); f.remove(); return out; })()`);
    ok(/^none\/|\/none$/.test(shine), 'the history face has no shine sweep (' + shine + ')');
  }
} catch (e) {
  fails++;
  console.error('FAIL crashed: ' + String(e).slice(0, 400));
} finally {
  try { await call('Browser.close'); } catch {}
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
console.log(`${TAG}: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
