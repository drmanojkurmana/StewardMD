/* test/run-endovision-ui.mjs — EndoVision (Endoscopy Lab) home and sub-screens in a real headless Chrome, light and dark.
 *
 * Owner 2026-12-18 (his phone screenshot of the EndoVision home, light mode): "Fix ui dark and light modes just like whole
 * app and cut uppergi and colon images perfectly to show them like 3D models in both modes" and "Fix line spacing and all
 * UI buggs too". His screenshot showed the EndoVision and EndoSim titles white on the light page, the Upper GI picture in a
 * faint box, no Colonoscopy picture, an emoji play icon and an emoji tick.
 *
 * Checks, phone and iPad, light and dark:
 *   - dark mode follows the app (body.dark): the page is the app's dark background, not the light one;
 *   - every piece of text on the home, the classify drill and EndoScribe reads at least 4.5:1 (3:1 for large text)
 *     against what is behind it, the titles included;
 *   - the Upper GI and Colonoscopy tiles show their cut-out pictures (transparent WebP, loaded, no blend mode);
 *   - no emoji play, tick or arrow characters on the home; real icons instead;
 *   - nothing on the home is wider than the screen.
 *
 * Usage:
 *   node test/run-endovision-ui.mjs
 *   SMALL_SHOTS=1 SHOT_DIR=/path/to/out node test/run-endovision-ui.mjs
 *   BEFORE_ROOT=/path/to/main SHOT_DIR=/path/to/out node test/run-endovision-ui.mjs   (pictures of main, no checks)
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

const PORT = 9118;
const CDP = 9518;
const USER_DIR = `/tmp/endovision-chrome-${process.pid}`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const PREFIX = BEFORE ? 'before' : 'after';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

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
  '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--mute-audio'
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
const ok = (pass, label) => { if (BEFORE) return; console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); }
  return false;
};
async function shot(name, full) {
  if (!SHOT_DIR) return;
  await sleep(400);
  await mkdir(SHOT_DIR, { recursive: true });
  const m = await ev(`({ w: innerWidth, h: innerHeight })`);
  const r = await call('Page.captureScreenshot', { format: 'png' });
  if (r.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.png`), Buffer.from(r.result.data, 'base64'));
  if (process.env.SMALL_SHOTS) {
    /* a small JPEG copy, for reviewers who can only read the job log (test/print-shots.mjs) */
    const j = await call('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: m.w, height: m.h, scale: m.w > 700 ? 0.5 : 0.75 } });
    if (j.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.jpg`), Buffer.from(j.result.data, 'base64'));
  }
}

const SIZES = [
  { name: 'phone-393x852', width: 393, height: 852, mobile: true },
  { name: 'ipad-820x1180', width: 820, height: 1180, mobile: true },
  { name: 'ipad-1180x820', width: 1180, height: 820, mobile: true }
];

async function boot(size) {
  await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: size.mobile, screenWidth: size.width, screenHeight: size.height });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?tour=0&endoreport=1` });
  await until(`!!window.ENDOLAB && !!window.ENDOLAB_LOADER`, 30000);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdOb2Pre'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await sleep(800);
}
async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
  await sleep(200);
}
async function openHub() {
  await ev(`(window.ENDOREPORT && window.ENDOREPORT.close && window.ENDOREPORT.close(), window.ENDOLAB.isOpen && window.ENDOLAB.isOpen() && window.ENDOLAB.close(), 1)`);
  await sleep(300);
  await ev(`(window.ENDOLAB.open(), 1)`);
  const up = await until(`!!document.querySelector('.edl-overlay.on .ev-home [data-act="simulate"]')`, 25000);
  await ev(`(document.fonts && document.fonts.ready ? document.fonts.ready.then(() => 1) : 1)`);
  await sleep(700);
  return up;
}
const click = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);

/* Text contrast against what is really behind each text node (opaque backgrounds stacked up the tree). */
const CONTRAST = (rootSel) => `(() => {
  const root = document.querySelector(${JSON.stringify(rootSel)}); if (!root) return ['no ' + ${JSON.stringify(rootSel)}];
  const parse = (c) => { const m = c.match(/[\\d.]+/g); if (!m) return null; return { r: +m[0], g: +m[1], b: +m[2], a: m[3] == null ? 1 : +m[3] }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const stack = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && !/gradient/.test(cs.backgroundImage)) return null; /* text over a picture: skip */
      const c = parse(cs.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
    return base;
  };
  const bad = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; const el = t.parentElement;
    if (!el || seen.has(el) || !t.textContent.trim()) continue; seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.5 || !el.getClientRects().length) continue;
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;
    if (el.closest('.edl-ic,.edl-stage,.edl-monitor,.erp-stage,canvas,option,select:not(#evCase)')) continue;
    const bg = bgOf(el); if (!bg) continue;
    const fg = parse(cs.color); if (!fg) continue;
    const f = over(fg, bg);
    const L1 = lum(f), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), w = parseInt(cs.fontWeight, 10) || 400;
    const need = (px >= 24 || (px >= 18.66 && w >= 700)) ? 3 : 4.5;
    if (ratio < need) bad.push(t.textContent.trim().slice(0, 30) + ' ' + ratio.toFixed(2) + ':1');
  }
  return bad;
})()`;

const HUB_STATE = `(() => {
  const home = document.querySelector('.edl-overlay.on .ev-home');
  const art = (k) => { const s = document.querySelector('.ev-routes .ev-' + k); if (!s) return {}; const cs = getComputedStyle(s); const r = s.getBoundingClientRect(); return { img: cs.backgroundImage, blend: cs.mixBlendMode, w: Math.round(r.width), h: Math.round(r.height) }; };
  const wide = [...home.querySelectorAll('*')].filter((n) => { const r = n.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5) && !n.closest('.ev-scope'); }).map((n) => n.className || n.tagName).slice(0, 4);
  return { bg: getComputedStyle(document.querySelector('.edl-overlay.on')).backgroundColor, text: home.textContent, ogd: art('ogd'), colon: art('colon'), wide, over: home.scrollWidth - home.clientWidth,
    startIcon: !!home.querySelector('.ev-start .edl-ic'), tick: getComputedStyle(home.querySelector('.ev-routes [aria-pressed=true]'), '::after').content };
})()`;
const IMG_OK = (k) => `new Promise((res) => { const s = document.querySelector('.ev-routes .ev-${k}'); const m = s && getComputedStyle(s).backgroundImage.match(/url\\("?([^")]+)"?\\)/); if (!m) return res(false); const i = new Image(); i.onload = () => res(i.naturalWidth > 100); i.onerror = () => res(false); i.src = m[1]; })`;

try {
  let version, tries = 0;
  while (!version && tries++ < 80) { try { version = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json(); } catch { await sleep(250); } }
  if (!version) throw new Error('Chrome did not start: ' + chromeErr.slice(0, 400));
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
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",name:"Dr Test",email:"qa@example.test"}));localStorage.removeItem("smd_endolab")}catch(e){}` });

  for (const size of SIZES) {
    await boot(size);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      ok(await openHub(), `${tag}: EndoVision opens`);
      await ev(`(document.querySelector('.ev-routes [data-id="ogd"]')?.click(), 1)`); await sleep(500);
      await ev(`(document.querySelector('.edl-overlay.on .edl-scroll').scrollTop = 0, 1)`);
      const s = await ev(HUB_STATE);
      ok(dark ? s.bg === 'rgb(11, 22, 34)' : s.bg === 'rgb(245, 249, 253)', `${tag}: page colour follows the app's ${dark ? 'dark' : 'light'} mode (${s.bg})`);
      const bad = await ev(CONTRAST('.edl-overlay.on .ev-home'));
      ok(bad.length === 0, `${tag}: all home text readable, titles included (${bad.slice(0, 5).join(' | ')})`);
      ok(/ev-stomach\.webp/.test(s.ogd.img) && s.ogd.blend === 'normal' && s.ogd.w >= 60, `${tag}: Upper GI shows its cut-out picture (${JSON.stringify(s.ogd).slice(0, 140)})`);
      ok(/ev-colon\.webp/.test(s.colon.img) && s.colon.blend === 'normal' && s.colon.w >= 60, `${tag}: Colonoscopy shows its cut-out picture (${JSON.stringify(s.colon).slice(0, 140)})`);
      ok(await ev(IMG_OK('ogd')) && await ev(IMG_OK('colon')), `${tag}: both organ pictures load`);
      ok(!/[▶✓›]/.test(s.text) && s.startIcon && /check/.test(s.tick), `${tag}: real icons, no emoji play, tick or arrow (tick ${s.tick})`);
      ok(s.over <= 0 && s.wide.length === 0, `${tag}: nothing wider than the screen (${s.over} ${s.wide.join(',')})`);
      await shot(`${tag}-home`);
      await ev(`(document.querySelector('.ev-routes [data-id="colon"]')?.click(), 1)`); await sleep(600);
      await shot(`${tag}-home-colon`);
      await ev(`(document.querySelectorAll('.edl-overlay.on .ev-home details').forEach((d) => d.open = true), 1)`); await sleep(300);
      const bad2 = await ev(CONTRAST('.edl-overlay.on .ev-home'));
      ok(bad2.length === 0, `${tag}: settings and controls text readable (${bad2.slice(0, 5).join(' | ')})`);
      await ev(`(() => { const sc = document.querySelector('.edl-overlay.on .edl-scroll'); sc.scrollTop = sc.scrollHeight; return 1; })()`);
      await shot(`${tag}-home-bottom`);

      await openHub();
      await click('.edl-overlay.on [data-act="drill"]'); await sleep(1500);
      const bad3 = await ev(CONTRAST('.edl-overlay.on'));
      ok(bad3.length === 0, `${tag}: Quick classify text readable (${bad3.slice(0, 5).join(' | ')})`);
      await shot(`${tag}-classify`);

      await openHub();
      if (await click('.edl-overlay.on [data-act="atlas"]')) {
        await sleep(2500);
        const bad6 = await ev(CONTRAST('.edl-overlay.on'));
        ok(bad6.length === 0, `${tag}: Photo atlas text readable (${bad6.slice(0, 5).join(' | ')})`);
        await shot(`${tag}-atlas`);
        const cred = await ev(`(() => { const o = document.querySelector('.edl-overlay.on'); const b = o.querySelector('.smd-attrib');
          return { visible: /Borgli|CC BY|osf\\.io/.test(o.innerText.replace(b ? b.innerText : '', '')), btn: !!b }; })()`);
        ok(!cred.visible && cred.btn, `${tag}: atlas credit is behind the attribution line, not printed (${JSON.stringify(cred)})`);
        if (cred.btn) {
          await click('.edl-overlay.on .smd-attrib'); await sleep(600);
          ok(await ev(`(() => { const d = document.querySelector('.smd-attrib-sheet'); return !!d && /HyperKvasir|Borgli/.test(d.innerText) && /CC BY 4\\.0/.test(d.innerText); })()`), `${tag}: tapping it shows the HyperKvasir credit and licence`);
          await shot(`${tag}-atlas-credit`);
          await ev(`(document.querySelectorAll('.smd-attrib-sheet').forEach((d) => d.remove()), 1)`);
        }
      }

      await openHub();
      if (await click('.edl-overlay.on [data-act="snare"]')) {
        await sleep(2000);
        const bad7 = await ev(CONTRAST('.edl-overlay.on'));
        ok(bad7.length === 0, `${tag}: Cold snare practice text readable (${bad7.slice(0, 5).join(' | ')})`);
        const over7 = await ev(`document.querySelector('.edl-overlay.on .edl-scroll').scrollWidth - document.querySelector('.edl-overlay.on .edl-scroll').clientWidth`);
        ok(over7 <= 0, `${tag}: Cold snare practice fits the screen width (${over7})`);
        await shot(`${tag}-snare`);
      }

      await openHub();
      if (await click('.edl-overlay.on [data-act="therapy"]')) {
        await sleep(2000);
        const bad8 = await ev(CONTRAST('.edl-overlay.on'));
        ok(bad8.length === 0, `${tag}: Therapy lab text readable (${bad8.slice(0, 5).join(' | ')})`);
        const over8 = await ev(`document.querySelector('.edl-overlay.on .edl-scroll').scrollWidth - document.querySelector('.edl-overlay.on .edl-scroll').clientWidth`);
        ok(over8 <= 0, `${tag}: Therapy lab fits the screen width (${over8})`);
        await shot(`${tag}-therapy`);
      }

      await openHub();
      await click('.edl-overlay.on [data-act="simulate"]'); await sleep(2500);
      await shot(`${tag}-simulation`);
      const bad4 = await ev(CONTRAST('.edl-overlay.on'));
      ok(bad4.length === 0, `${tag}: simulation screen text readable (${bad4.slice(0, 5).join(' | ')})`);

      await openHub();
      if (await click('.edl-overlay.on [data-act="clinical"]')) {
        const up = await until(`!!document.querySelector('.erp-overlay.on')`, 20000);
        await sleep(1200);
        if (up) {
          const bad5 = await ev(CONTRAST('.erp-overlay.on'));
          ok(bad5.length === 0, `${tag}: EndoScribe text readable (${bad5.slice(0, 5).join(' | ')})`);
          if (!BEFORE) ok(await ev(`getComputedStyle(document.querySelector('.erp-overlay.on')).backgroundColor`) === (dark ? 'rgb(11, 22, 34)' : 'rgb(245, 249, 253)'), `${tag}: EndoScribe follows the app's mode`);
          await shot(`${tag}-endoscribe`);
        }
      }
    }
  }
} catch (e) {
  console.error('ERROR', e && e.stack || e);
  failures++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
if (BEFORE) { console.log('before pictures taken'); process.exit(0); }
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
