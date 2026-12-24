/* test/run-anatomotion-ui.mjs — AnatoMotion (anatomotion.mjs) in a real headless Chrome: phone and iPad, light and dark.
 *
 * Owner 2026-12-18: build AnatoMotion into the app as "a tab inside RadioAnatome AND its own module on the Home screen",
 * with real 3D muscles that contract and move the bones, a flat card per muscle, nerve and blood supply, Test me, the
 * clinical link and gym or daily movement; the look of the 3D preview he approved ("This is what I need. Excellent").
 *
 * Checks, phone and iPad, light and dark:
 *   - the Home tile and the RadioAnatome card both open AnatoMotion; back steps out the way it came;
 *   - the module home lists all 50 upper limb muscles, every text readable (4.5:1, 3:1 large), nothing wider than the screen;
 *   - the 3D arm loads (80 bones, 50 muscles), really draws on the canvas, and the movement plays;
 *   - Learn, Card and Test me render readable text; a Test me answer is marked;
 *   - supinator shows C6 as the main root with C5 and sometimes C7 (owner's answer);
 *   - dark and light viewer (am15): every control readable in both, also with the app's no-blur pass on, and the nearby
 *     muscles clearly different from the background;
 *   - no credit line printed unless the i button is tapped; no "Gemini"; no em-dash in the module's own text.
 *
 * Usage:
 *   node test/run-anatomotion-ui.mjs
 *   SMALL_SHOTS=1 SHOT_DIR=/path/to/out node test/run-anatomotion-ui.mjs
 *   BEFORE_ROOT=/path/to/main SHOT_DIR=/path/to/out node test/run-anatomotion-ui.mjs   (pictures of main, no checks)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
const NLIT = `(() => { const e = window.ANATOMOTION._test.engine; return e.nerves.filter((n) => n.userData.on && n.visible).map((n) => n.userData.key).sort().join(','); })()`;

const BEFORE = process.env.BEFORE_ROOT || '';
const repo = BEFORE ? (BEFORE.endsWith('/') ? BEFORE : BEFORE + '/') : fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
if (!CHROME) { console.error('No Chrome/Chromium binary found. Set CHROME=/path/to/chrome.'); process.exit(1); }

const PORT = 9121;
const CDP = 9521;
const USER_DIR = `/tmp/anatomotion-chrome-${process.pid}`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const PREFIX = BEFORE ? 'before' : 'after';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.gz': 'application/gzip' };

/* Hermetic: no /api calls leave the runner. */
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream', 'content-length': data.length });
    res.end(data);
  });
}).listen(PORT);

try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean),
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`, `--user-data-dir=${USER_DIR}`,
  '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--mute-audio',
  // WebGL without a GPU: software rendering (SwiftShader), as on a CI runner
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'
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
  for (let t = 0; t < ms; t += 200) { try { if (await ev(expr)) return true; } catch {} await sleep(200); }
  return false;
};
async function shot(name) {
  if (!SHOT_DIR) return;
  await sleep(300);
  await mkdir(SHOT_DIR, { recursive: true });
  const m = await ev(`({ w: innerWidth, h: innerHeight })`);
  const r = await call('Page.captureScreenshot', { format: 'png' });
  if (r.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.png`), Buffer.from(r.result.data, 'base64'));
  if (process.env.SMALL_SHOTS) {
    const j = await call('Page.captureScreenshot', { format: 'jpeg', quality: 72, clip: { x: 0, y: 0, width: m.w, height: m.h, scale: m.w > 700 ? 0.5 : 0.75 } });
    if (j.result) await writeFile(join(SHOT_DIR, `${PREFIX}-${name}.jpg`), Buffer.from(j.result.data, 'base64'));
  }
}

const ALL_SIZES = [
  { name: 'phone-393x852', width: 393, height: 852, mobile: true, full: true },
  { name: 'ipad-820x1180', width: 820, height: 1180, mobile: true },
  { name: 'ipad-1180x820', width: 1180, height: 820, mobile: true }
];
// SIZE=phone-393x852 (comma list) runs only those sizes: CI runs one job per size side by side (several 3D packs per pass).
const SIZES = process.env.SIZE ? ALL_SIZES.filter((z) => process.env.SIZE.split(',').includes(z.name)) : ALL_SIZES;

async function boot(size) {
  await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: size.mobile, screenWidth: size.width, screenHeight: size.height });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?tour=0` });
  await until(`document.readyState === 'complete' && !!document.getElementById('homeV2')`, 30000);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','smdOb2Pre'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await sleep(1200);
}
async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
  await sleep(250);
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
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; /* text over a picture or gradient: skip */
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
    if (el.closest('.am-ic,.am-stage-wrap,canvas')) continue;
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
const WIDE = (rootSel) => `(() => { const r = document.querySelector(${JSON.stringify(rootSel)}); if (!r) return ['none'];
  return [...r.querySelectorAll('*')].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.right > innerWidth + 0.5 || b.left < -0.5) && !n.closest('.am-stages,.am-labels'); }).map((n) => n.className || n.tagName).slice(0, 4); })()`;
/* The 3D canvas really draws: render one frame and, in the same task (WebGL clears its buffer once it is shown), copy it
   into a 2D canvas and count bright pixels (bone ivory, muscle red) against the near-black studio. Reading in a frame
   callback that happened to run before the module's own render saw an empty buffer and failed at random. */
const DRAWN = `new Promise((res) => requestAnimationFrame(() => { try {
  const c = document.querySelector('.am-root.on .am-canvas'); if (!c) return res(-1);
  window.ANATOMOTION._test.renderNow();
  const w = 160, h = Math.round(160 * c.height / c.width), k = document.createElement('canvas'); k.width = w; k.height = h;
  const g = k.getContext('2d'); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
  let lit = 0, red = 0; for (let i = 0; i < d.length; i += 4) { const L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; if (L > 90) lit++; if (d[i] > 120 && d[i] > d[i + 1] * 1.6) red++; }
  let out = { lit: lit / (w * h), red: red / (w * h) };
  // Software WebGL in CI sometimes hands drawImage an empty drawing buffer (the picture taken a moment later is drawn).
  // Then read the same view back from an off-screen target instead, which does not depend on the presented buffer.
  if (out.lit <= 0.02) {
    const E = window.ANATOMOTION._test.engine, T3 = window.ANATOMOTION._test.THREE, rt = new T3.WebGLRenderTarget(w, h);
    E.renderer.setRenderTarget(rt); E.renderer.render(E.scene, E.camera); const px = new Uint8Array(w * h * 4);
    E.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); E.renderer.setRenderTarget(null); rt.dispose();
    let l2 = 0, r2 = 0; for (let i = 0; i < px.length; i += 4) { const L = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]; if (L > 90) l2++; if (px[i] > 120 && px[i] > px[i + 1] * 1.6) r2++; }
    out = { lit: l2 / (w * h), red: r2 / (w * h), offscreen: true };
  }
  res(out); } catch (e) { res(String(e)); } }))`;
const T = `window.ANATOMOTION._test`;

/* Buttons, labels, effort bars and movement box of the 3D view: text or icon colour against its own surface over the stage. */
const CONTROLS = `(() => {
  const parse = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] == null ? 1 : m[3] }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  const stage = parse(getComputedStyle(document.getElementById('amStage')).backgroundColor), bad = []; let n = 0;
  const check = (el, box, need) => { if (!el || !box) return; n++; const bg = over(parse(getComputedStyle(box).backgroundColor), stage), fg = over(parse(getComputedStyle(el).color), bg);
    const a = lum(fg), b = lum(bg), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (r < need) bad.push((box.getAttribute('aria-label') || el.textContent).trim().slice(0, 24) + ' ' + r.toFixed(2)); };
  document.querySelectorAll('.am-root.on .am-vtop button').forEach((b) => check(b, b, 4.5));
  document.querySelectorAll('.am-root.on .am-lab').forEach((b) => check(b.querySelector('span'), b, 4.5));
  document.querySelectorAll('.am-root.on .am-meter > span').forEach((b) => check(b, b.closest('.am-meters'), 4.5));
  document.querySelectorAll('.am-root.on .am-angle span, .am-root.on .am-angle b').forEach((b) => check(b, b.closest('.am-angle'), 4.5));
  ['amName', 'amRegion'].forEach((id) => check(document.getElementById(id), document.getElementById('amStage'), 4.5));
  return { n, bad };
})()`;
/* How far the nearby muscles stand off the bare background (mean RGB distance, 0 to 441), where no bone is behind them:
   the same frame drawn with them, without them, and empty. The old 16% look gave about 16 on light and 75 on dark. */
const MUSCLES_SEEN = `new Promise((res) => requestAnimationFrame(() => { try {
  const T = window.ANATOMOTION._test, E = T.engine, c = document.querySelector('.am-root.on .am-canvas'), w = 150, h = Math.round(150 * c.height / c.width);
  const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d', { willReadFrequently: true });
  const grab = () => { T.renderNow(); g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const near = Object.values(E.muscles).filter((m) => m.visible && m.userData.id !== T.S.sel);
  const all = grab(); near.forEach((m) => { m.visible = false; }); const none = grab();
  E.rig.visible = false; const orbs = E.orbs.map((o) => o.visible); E.orbs.forEach((o) => { o.visible = false; }); const empty = grab();
  E.rig.visible = true; near.forEach((m) => { m.visible = true; }); E.orbs.forEach((o, i) => { o.visible = orbs[i]; });
  const d = (p, q, i) => Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2]);
  let sum = 0, n = 0; for (let i = 0; i < all.length; i += 4) { if (d(none, empty, i) < 3 && d(all, empty, i) > 3) { sum += d(all, empty, i); n++; } }
  res({ n, off: n ? Math.round(sum / n) : 0, blank: !empty[3] });
} catch (e) { res(String(e)); } }))`;
async function viewerMode(want) {
  if (await ev(`window.ANATOMOTION._test.S.bg !== ${JSON.stringify(want)}`)) await click('.am-root.on .am-vtop [data-am="bg"]');
  await sleep(700);
  // buttons ease from one mode's colour to the other; software WebGL draws about one frame a second, so wait for them to land
  await until(`document.getAnimations().every((a) => !(a instanceof CSSTransition) || a.playState !== 'running' || !/color/.test(a.transitionProperty))`, 12000);
}

async function openModule() {
  await ev(`(window.ANATOMOTION.isOpen() && window.ANATOMOTION.close(), 1)`);
  await sleep(200);
  await ev(`(window.ANATOMOTION.open({ from: 'home' }), 1)`);
  const up = await until(`document.querySelectorAll('.am-root.on .am-home .am-row').length >= 167`, 30000);
  await ev(`(document.fonts && document.fonts.ready ? document.fonts.ready.then(() => 1) : 1)`);
  await sleep(500);
  return up;
}
async function pickMuscle(id, wait = 1800) {
  await ev(`(${T}.select(${JSON.stringify(id)}), 1)`);
  await sleep(wait);
}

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
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",name:"Dr Test",email:"qa@example.test"}));localStorage.removeItem("smd_anatomotion");localStorage.removeItem("smd_anatomotion_last")}catch(e){}` });

  for (const size of SIZES) {
    await boot(size);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);

      /* Home: the Learn tab, scrolled to the RadioAnatome / AnatoMotion tiles (before and after) */
      await click('#homeV2 [data-hometab="learn"]'); await sleep(600);
      const tile = await ev(`(() => { const els = [...document.querySelectorAll('#homeV2 button, #homeV2 [role=button], #homeV2 a')];
        const t = els.find((n) => /AnatoMotion/.test(n.textContent)) || els.find((n) => /RadioAnatome/.test(n.textContent));
        if (t) t.scrollIntoView({ block: 'center' }); return t ? t.textContent.trim().slice(0, 60) : ''; })()`);
      ok(/AnatoMotion/.test(tile), `${tag}: Home shows the AnatoMotion tile (${tile})`);
      await shot(`${tag}-home-learn`);

      /* RadioAnatome catalog with its AnatoMotion card */
      await ev(`(window.ATLAS && window.ATLAS.open && window.ATLAS.open(), 1)`);
      const atl = await until(`!!document.querySelector('#atlasBrowse')`, 30000);
      if (atl) {
        await sleep(800);
        const card = await ev(`(() => { const c = document.querySelector('#atlasBrowse .atlas-am-card'); if (c) c.scrollIntoView({ block: 'center' }); return !!c; })()`);
        ok(card, `${tag}: RadioAnatome catalog shows the AnatoMotion card`);
        await shot(`${tag}-radioanatome`);
        if (!BEFORE && card) {
          await click('#atlasBrowse .atlas-am-card');
          ok(await until(`window.ANATOMOTION.isOpen() && document.querySelectorAll('.am-root.on .am-row').length >= 50`, 30000), `${tag}: the card opens AnatoMotion`);
          await ev(`(window.ANATOMOTION.back(), 1)`); await sleep(300);
          ok(await ev(`!window.ANATOMOTION.isOpen() && window.ATLAS.isOpen()`), `${tag}: back from AnatoMotion returns to RadioAnatome`);
        }
        await ev(`(window.ATLAS.close && window.ATLAS.close(), 1)`); await sleep(400);
      } else ok(false, `${tag}: RadioAnatome opened`);
      if (BEFORE) continue;

      /* Module home */
      ok(await openModule(), `${tag}: AnatoMotion opens with all 167 muscles listed (arm, leg, trunk, head and neck)`);
      ok(await ev(`document.querySelectorAll('.am-root.on .am-hero').length === 4 && ['leg', 'trunk', 'head and neck'].every((n) => document.querySelector('.am-root.on .am-home').innerText.includes('Open the 3D ' + n))`), `${tag}: a card for each part of the body`);
      const bgHome = await ev(`getComputedStyle(document.querySelector('.am-root.on')).backgroundColor`);
      ok(dark ? bgHome === 'rgb(7, 9, 13)' : bgHome === 'rgb(245, 245, 247)', `${tag}: module home follows the app's ${dark ? 'dark' : 'light'} mode (${bgHome})`);
      let bad = await ev(CONTRAST('.am-root.on .am-home'));
      ok(bad.length === 0, `${tag}: module home text readable (${bad.slice(0, 5).join(' | ')})`);
      let wide = await ev(WIDE('.am-root.on .am-home'));
      ok(wide.length === 0, `${tag}: module home fits the screen (${wide.join(',')})`);
      const txt = await ev(`document.querySelector('.am-root.on').innerText`);
      ok(!/Gemini/i.test(txt) && !/BodyParts3D|CC BY|DBCLS|Z-Anatomy/.test(txt), `${tag}: no credit line or Gemini printed on the home`);
      ok(!/\u2014/.test(txt), `${tag}: no em-dash on the module home`);
      await shot(`${tag}-module-home`);
      if (size.full) {
        await ev(`(document.querySelector('.am-root.on .am-scroll').scrollTop = 420, 1)`); await sleep(300);
        await shot(`${tag}-module-home-list`);
      }

      /* Phase 1 and 2 home: search everything, bone-first, basics, progress (owner ticked 2026-12-25) */
      await ev(`(() => { const q = document.getElementById('amQ'); q.scrollIntoView({ block: 'center' }); q.value = 'humerus'; q.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      ok(await until(`document.querySelector('.am-root.on #amList').innerText.includes('Bones') && document.querySelector('.am-root.on #amList').innerText.includes('Humerus')`, 15000), `${tag}: search finds the humerus bone`);
      await shot(`${tag}-search-humerus`);
      await click('.am-root.on [data-am="hometab"][data-id="bones"]');
      ok(await until(`document.querySelector('.am-root.on #amList').innerText.includes('Upper limb bones')`, 15000), `${tag}: bone-first contents list bones`);
      await ev(`(() => { const b = [...document.querySelectorAll('.am-root.on [data-am="bone"]')].find((n) => n.innerText.startsWith('Humerus')); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } return !!b; })()`);
      ok(await until(`document.querySelector('.am-root.on #amList').innerText.includes('muscles attach here') && !!document.querySelector('.am-root.on .am-row[data-id="deltoid"]')`, 15000), `${tag}: humerus opens its attaching muscles`);
      await shot(`${tag}-bones-first`);
      await click('.am-root.on [data-am="hometab"][data-id="basics"]'); await sleep(400);
      ok(await ev(`document.querySelector('.am-root.on #amList').innerText.includes('Anatomical position and planes')`), `${tag}: anatomy basics chapter`);
      await shot(`${tag}-basics`);
      await click('.am-root.on [data-am="hometab"][data-id="progress"]'); await sleep(400);
      ok(await ev(`document.querySelector('.am-root.on #amList').innerText.includes('studied')`), `${tag}: progress tab`);
      await shot(`${tag}-progress`);
      await click('.am-root.on [data-am="hometab"][data-id="muscles"]');
      await ev(`(() => { const q = document.getElementById('amQ'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.am-root.on .am-scroll').scrollTop = 0; return 1; })()`); await sleep(400);

      /* Viewer: biceps */
      await click('.am-root.on .am-row[data-id="biceps_brachii"]');
      const built = await until(`${T}.engine && ${T}.engine.built && document.getElementById('amLoading').hidden`, 90000);
      ok(built, `${tag}: the 3D arm loads`);
      if (!built) { console.log('loading text:', await ev(`document.getElementById('amLt') && document.getElementById('amLt').textContent`)); continue; }
      const parts = await ev(`({ b: ${T}.engine.bones.length, m: Object.keys(${T}.engine.muscles).length })`);
      ok(parts.b === 80 && parts.m === 50, `${tag}: 80 bones and 50 muscles built (${JSON.stringify(parts)})`);
      await sleep(1300);
      const drawn = await ev(DRAWN);
      ok(drawn && drawn.lit > 0.02 && drawn.red > 0.002, `${tag}: the 3D view really draws bone and muscle (${JSON.stringify(drawn)})`);
      // software WebGL in CI draws about one frame a second, so give the movement time to get going
      ok(await ev(`${T}.S.move === 'el_flex' && ${T}.S.playing`) && await until(`${T}.S.k > 0.05`, 20000), `${tag}: biceps opens on elbow flexion, and it plays`);
      bad = await ev(CONTRAST('.am-root.on .am-panel'));
      ok(bad.length === 0, `${tag}: Learn text readable (${bad.slice(0, 5).join(' | ')})`);
      wide = await ev(WIDE('.am-root.on .am-viewer'));
      ok(wide.length === 0, `${tag}: the viewer fits the screen (${wide.join(',')})`);
      if (size.width >= 900 && size.width >= size.height) { const pt = await ev(`document.getElementById('amPanel').getBoundingClientRect().top`); ok(Math.abs(pt) < 1, `${tag}: the side panel starts at the top of the screen (${pt})`); }
      await shot(`${tag}-biceps-learn`);
      /* Phase 1 and 2 viewer: playback, ghost, synergists, simple shape, surface */
      ok(await ev(`!!document.querySelector('.am-root.on .am-playback') && document.querySelector('.am-root.on .am-panel').innerText.includes('Ghost start')`), `${tag}: playback and new toggles are in Learn`);
      await click('.am-root.on [data-am="speed"][data-id="0.5"]');
      ok(await ev(`${T}.S.speed === 0.5`), `${tag}: playback speed 0.5x`);
      await click('.am-root.on [data-am="reverse"]');
      ok(await ev(`${T}.S.dir === -1`), `${tag}: playback reverse`);
      await click('.am-root.on [data-am="reverse"]'); await click('.am-root.on [data-am="speed"][data-id="1"]');
      await click('.am-root.on [data-am="step"][data-id="1"]');
      ok(await ev(`!${T}.S.playing && ${T}.S.t > 0`), `${tag}: frame step pauses and advances`);
      for (const id of ['ghost', 'shape', 'surface']) {
        await click(`.am-root.on [data-am="tog"][data-id="${id}"]`); await sleep(900);
        ok(await ev(`${T}.S.${id} === true`), `${tag}: ${id} toggle on`);
        await shot(`${tag}-biceps-${id}`);
      }
      await click('.am-root.on [data-am="tog"][data-id="synergists"]'); await sleep(600);
      ok(await ev(`${T}.S.synergists === false`), `${tag}: synergists off hides helpers`);
      await shot(`${tag}-biceps-no-synergists`);
      /* Phase 3: body surface and hand grips (pack is server only; before the owner uploads it the
         toggle must say so plainly instead of breaking) */
      ok(await ev(`document.querySelector('.am-root.on .am-panel').innerText.includes('Body surface') && document.querySelector('.am-root.on .am-panel').innerText.includes('Hook grip')`), `${tag}: body surface toggle and grip chips are in Learn`);
      await click('.am-root.on [data-am="tog"][data-id="body"]'); await sleep(2500);
      const bodyState = await ev(`({ on: ${T}.S.body, note: ${T}.S.bodyNote })`);
      ok(bodyState.on === true || /not available yet/.test(bodyState.note), `${tag}: body surface on, or plain unavailable note (${JSON.stringify(bodyState)})`);
      await click('.am-root.on [data-am="move"][data-id="fist"]'); await sleep(1200);
      await shot(`${tag}-biceps-body-fist`);
      await click('.am-root.on [data-am="move"][data-id="oppose"]'); await sleep(1200);
      await shot(`${tag}-biceps-body-oppose`);
      if (bodyState.on) await click('.am-root.on [data-am="tog"][data-id="body"]');
      for (const id of ['ghost', 'shape', 'surface', 'synergists']) await click(`.am-root.on [data-am="tog"][data-id="${id}"]`);
      await sleep(400);
      // hold the top of the movement for a still picture
      await ev(`(() => { const k = document.getElementById('amK'); k.value = 100; k.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); await sleep(3000);
      await shot(`${tag}-biceps-contracted`);

      /* Dark and light viewer: controls, sheet and nearby muscles, whatever the app's own theme */
      if (!dark) {
        await pickMuscle('coracobrachialis', 2200);
        await ev(`(() => { const k = document.getElementById('amK'); k.value = 25; k.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); await sleep(2500);
        for (const mode of ['white', 'dark']) {
          await viewerMode(mode);
          const ct = await ev(CONTROLS);
          ok(ct.n >= 12 && ct.bad.length === 0, `${tag}: ${mode} viewer: ${ct.n} buttons, labels and boxes readable (${ct.bad.join(' | ')})`);
          const pb = await ev(CONTRAST('.am-root.on .am-panel'));
          ok(pb.length === 0, `${tag}: ${mode} viewer: sheet readable (${pb.slice(0, 5).join(' | ')})`);
          let seen = null; for (let t = 0; t < 4 && !(seen && seen.n > 40 && !seen.blank); t++) seen = await ev(MUSCLES_SEEN);
          ok(seen && seen.n > 40 && seen.off >= 90, `${tag}: ${mode} viewer: nearby muscles stand off the background (${JSON.stringify(seen)})`);
          await shot(`${tag}-${mode}-viewer`);
          await click('.am-root.on .am-vtop [data-am="list"]'); await sleep(400);
          const ls = await ev(`({ y: document.getElementById('amRoot').scrollTop, on: (() => { const r = document.querySelector('.am-sheet .am-row.on').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })() })`);
          ok(ls.y === 0 && ls.on, `${tag}: ${mode} viewer: the muscle list opens on this muscle and the screen stays put (${JSON.stringify(ls)})`);
          const lb = await ev(CONTRAST('.am-root.on .am-sheet'));
          ok(lb.length === 0, `${tag}: ${mode} viewer: muscle list readable (${lb.slice(0, 5).join(' | ')})`);
          await click('.am-root.on [data-am="sheetclose"]'); await sleep(200);
        }
        await pickMuscle('biceps_brachii', 1200);
      }

      /* Card */
      await click('.am-root.on .am-seg [data-tab="card"]'); await sleep(700);
      bad = await ev(CONTRAST('.am-root.on .am-panel'));
      ok(bad.length === 0, `${tag}: Card text readable (${bad.slice(0, 5).join(' | ')})`);
      await shot(`${tag}-biceps-card`);
      ok(await ev(`document.querySelector('.am-root.on .am-panel').innerText.includes('Plate and export') && !!document.querySelector('.am-root.on [data-am="export"]')`), `${tag}: plate and export controls are in Card`);
      await ev(`(() => { const b = document.querySelector('.am-root.on [data-am="export"]'); if (b) b.scrollIntoView({ block: 'center' }); return !!b; })()`); await sleep(400);
      await shot(`${tag}-biceps-export`);

      /* Test me */
      // The model shows above the sheet (am12 sheet moves by transform): visible room = viewer height minus the sheet's visible height.
      const STAGE_H = `(() => { const v = document.querySelector('.am-root.on .am-viewer'), sw = document.querySelector('.am-root.on .am-stage-wrap'); if (innerWidth >= 900 && innerWidth >= innerHeight) return sw.getBoundingClientRect().height; const sh = parseFloat(getComputedStyle(v).getPropertyValue('--am-sheet')) || 0; return v.clientHeight - sh; })()`;
      if (!(size.width >= 900 && size.width >= size.height)) { await ev(`(${T}.setDetent(2, false), 1)`); await sleep(600); }   // a phone with the sheet pulled up to Full while learning
      const learnH = await ev(STAGE_H);
      await click('.am-root.on .am-seg [data-tab="test"]'); await sleep(700);
      ok(await ev(`!!${T}.S.test && ${T}.S.test.qs.length === 6`), `${tag}: Test me has 6 questions`);
      const testH = await ev(STAGE_H), sideP = size.width >= 900 && size.width >= size.height;
      ok(sideP ? testH >= learnH - 1 : testH > learnH + 60, `${tag}: Test me gives the 3D view more room (${Math.round(learnH)} to ${Math.round(testH)} px)`);
      ok(await ev(`getComputedStyle(document.querySelector('.am-root.on .am-hud')).display === 'none'`), `${tag}: Test me hides the effort bars`);
      await shot(`${tag}-biceps-test`);
      const mcqAt = await ev(`${T}.S.test.qs.findIndex((q) => q.type === 'mcq')`);
      await ev(`(${T}.S.test.i = ${mcqAt}, ${T}.S.test.answered = false, ${T}.renderTest(), 1)`); await sleep(300);
      await click('.am-root.on .am-opt'); await sleep(500);
      ok(await ev(`/Correct|Not quite/.test(document.getElementById('amFb').textContent)`), `${tag}: a Test me answer is marked`);
      bad = await ev(CONTRAST('.am-root.on .am-panel'));
      ok(bad.length === 0, `${tag}: Test me text readable (${bad.slice(0, 5).join(' | ')})`);
      if (size.full) await shot(`${tag}-biceps-test-answer`);
      await click('.am-root.on .am-seg [data-tab="learn"]'); await sleep(300);

      /* Other regions */
      for (const id of size.full ? ['deltoid', 'supraspinatus', 'triceps_brachii', 'flexor_digitorum_profundus', 'supinator', 'opponens_pollicis', 'palmaris_brevis', 'latissimus_dorsi'] : ['deltoid', 'flexor_digitorum_profundus']) {
        await pickMuscle(id, 2200);
        // Software WebGL draws about one frame a second and the camera eases per frame, so the fly-in to a far muscle
        // can take longer than the pause above: wait until the chosen muscle is on screen (up to 15 s) before judging.
        await until(`(${DRAWN}).then((d) => !!d && d.lit > 0.02)`, 15000);
        const d = await ev(DRAWN);
        ok(d && d.lit > 0.02, `${tag}: ${id} draws (${JSON.stringify(d)})`);
        await shot(`${tag}-${id}`);
      }
      if (size.full) {
        await pickMuscle('supinator', 400);
        await click('.am-root.on [data-am="tog"][data-id="nerve"]'); await sleep(900);
        const roots = await ev(`(() => { const r = document.getElementById('amRoots'); if (!r || r.hidden) return null;
          const lit = {}; r.querySelectorAll('.am-rt').forEach((s) => { lit[s.textContent] = +getComputedStyle(s).getPropertyValue('--lit') || 0; }); return lit; })()`);
        ok(roots && roots.C5 === 1 && roots.C6 === 1 && !roots.C7 && !roots.C8, `${tag}: supinator roots: C5, C6 mainly C6 (signed-off v3, Chaurasia) (${JSON.stringify(roots)})`);
        ok(await ev(`/Roots: C5, C6/.test(document.querySelector('.am-panel').innerText)`), `${tag}: supinator roots text`);
        const sn = await ev(NLIT); ok(sn === 'plexus,radial,radial_deep', `${tag}: supinator lights the deep branch, radial nerve and plexus in 3D (${sn})`);
        await shot(`${tag}-supinator-nerve`);
        await click('.am-root.on [data-am="tog"][data-id="nerve"]');
        await click('.am-root.on [data-am="tog"][data-id="artery"]'); await sleep(900);
        await shot(`${tag}-supinator-artery`);
        await click('.am-root.on [data-am="tog"][data-id="artery"]');
        await click('.am-root.on [data-am="list"]'); await sleep(500);
        await shot(`${tag}-muscle-list`);
        await click('.am-root.on [data-am="sheetclose"]'); await sleep(200);
        await click('.am-root.on .am-vtop [data-am="info"]'); await sleep(400);
        ok(await ev(`/CC BY 4\\.0/.test(document.querySelector('.am-infop').innerText)`), `${tag}: the i button shows the model credit and licence`);
        await shot(`${tag}-info`);
        const done = await ev(`(() => { const r = document.querySelector('.am-infop .am-done').getBoundingClientRect(); return { t: r.top, b: r.bottom, h: innerHeight }; })()`);
        ok(done.t >= 0 && done.b <= done.h, `${tag}: the info sheet's Done button is on screen (${JSON.stringify(done)})`);
        await click('.am-root.on .am-infop .am-done'); await sleep(200);
        ok(await ev(`!document.querySelector('.am-infop')`), `${tag}: Done closes the info sheet`);
      }

      /* Lower limb: a leg muscle builds the leg's own 3D pack in the same view, and an arm muscle brings the arm back */
      await pickMuscle('gluteus_medius', 400);
      const legBuilt = await until(`${T}.engine && ${T}.engine.built && ${T}.engine.limb === 'lower_limb' && document.getElementById('amLoading').hidden`, 90000);
      ok(legBuilt, `${tag}: a leg muscle loads the 3D leg`);
      if (legBuilt) {
        const lp = await ev(`({ b: ${T}.engine.bones.length, m: Object.keys(${T}.engine.muscles).length })`);
        ok(lp.b === 38 && lp.m === 50, `${tag}: 38 bones and 50 leg muscles built (${JSON.stringify(lp)})`);
        for (const id of size.full ? ['gluteus_medius', 'rectus_femoris', 'biceps_femoris', 'gastrocnemius', 'tibialis_anterior', 'abductor_hallucis'] : ['gluteus_medius', 'tibialis_anterior']) {
          await pickMuscle(id, 2200);
          await until(`(${DRAWN}).then((d) => !!d && d.lit > 0.02)`, 15000);
          const d = await ev(DRAWN);
          ok(d && d.lit > 0.02, `${tag}: ${id} draws (${JSON.stringify(d)})`);
          await shot(`${tag}-${id}`);
        }
        if (size.full) {
          await pickMuscle('biceps_femoris', 400);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]'); await sleep(900);
          const lr = await ev(`(() => { const r = document.getElementById('amRoots'); if (!r || r.hidden) return null;
            const lit = {}; r.querySelectorAll('.am-rt').forEach((s) => { lit[s.textContent] = +getComputedStyle(s).getPropertyValue('--lit') || 0; }); return lit; })()`);
          ok(lr && lr.L5 === 1 && lr.S1 === 1 && lr.S2 === 1 && !lr.C5 && lr.L1 === 0, `${tag}: leg roots strip runs L1 to S3 (${JSON.stringify(lr)})`);
          const bn = await ev(NLIT); ok(bn === 'common_fibular,sciatic', `${tag}: biceps femoris lights the sciatic and common fibular nerves (${bn})`);
          await shot(`${tag}-biceps_femoris-nerve`);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]');
          await click('.am-root.on .am-seg [data-tab="card"]'); await sleep(500);
          await shot(`${tag}-biceps_femoris-card`);
          await click('.am-root.on .am-seg [data-tab="learn"]'); await sleep(200);
        }
        await pickMuscle('biceps_brachii', 400);
        ok(await until(`${T}.engine.built && ${T}.engine.limb === 'upper_limb' && ${T}.engine.bones.length === 80 && document.getElementById('amLoading').hidden`, 90000), `${tag}: an arm muscle brings the 3D arm back`);
      }

      /* Back and trunk: its own pack (spine, ribs, pelvis), breathing and bending */
      await pickMuscle('rectus_abdominis', 400);
      const trBuilt = await until(`${T}.engine && ${T}.engine.built && ${T}.engine.limb === 'trunk' && document.getElementById('amLoading').hidden`, 90000);
      ok(trBuilt, `${tag}: a trunk muscle loads the 3D trunk`);
      if (trBuilt) {
        const tp = await ev(`({ b: ${T}.engine.bones.length, m: Object.keys(${T}.engine.muscles).length, hid: ${T}.engine.bones.filter((x) => !x.visible).length })`);
        ok(tp.b === 63 && tp.m === 24 && tp.hid === 1, `${tag}: 63 bones (one hidden marker) and 24 trunk muscles built (${JSON.stringify(tp)})`);
        for (const id of size.full ? ['rectus_abdominis', 'external_oblique', 'diaphragm', 'external_intercostals', 'iliocostalis', 'multifidus', 'quadratus_lumborum', 'levator_ani'] : ['rectus_abdominis', 'diaphragm']) {
          await pickMuscle(id, 2200);
          await until(`(${DRAWN}).then((d) => !!d && d.lit > 0.02)`, 15000);
          const d = await ev(DRAWN);
          ok(d && d.lit > 0.02, `${tag}: ${id} draws (${JSON.stringify(d)})`);
          await shot(`${tag}-${id}`);
        }
        if (size.full) {
          await pickMuscle('diaphragm', 400);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]'); await sleep(900);
          const dr = await ev(`(() => { const r = document.getElementById('amRoots'); if (!r || r.hidden) return null;
            const lit = {}; r.querySelectorAll('.am-rt').forEach((s) => { lit[s.textContent] = +getComputedStyle(s).getPropertyValue('--lit') || 0; }); return lit; })()`);
          ok(dr && dr.C3 === 1 && dr.C4 === 1 && dr.C5 === 1 && !dr.T7 && !dr.L1, `${tag}: diaphragm roots strip shows C3, C4, C5 (${JSON.stringify(dr)})`);
          const dn = await ev(NLIT); ok(dn === '' && await ev(`!!document.querySelector('#amRoots .am-nodraw')`), `${tag}: diaphragm (phrenic, no model) lights no nerve and says so (${dn})`);
          await shot(`${tag}-diaphragm-nerve`);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]');
          await click('.am-root.on .am-seg [data-tab="card"]'); await sleep(500);
          await shot(`${tag}-diaphragm-card`);
          await click('.am-root.on .am-seg [data-tab="learn"]'); await sleep(200);
        }
        await pickMuscle('biceps_brachii', 400);
        ok(await until(`${T}.engine.built && ${T}.engine.limb === 'upper_limb' && ${T}.engine.bones.length === 80 && document.getElementById('amLoading').hidden`, 90000), `${tag}: an arm muscle brings the 3D arm back after the trunk`);
      }

      /* Head and neck: its own pack (cervical spine, skull, jaw, hyoid, face markers) */
      await pickMuscle('sternocleidomastoid', 400);
      const hnBuilt = await until(`${T}.engine && ${T}.engine.built && ${T}.engine.limb === 'head_neck' && document.getElementById('amLoading').hidden`, 90000);
      ok(hnBuilt, `${tag}: a neck muscle loads the 3D head and neck`);
      if (hnBuilt) {
        const hp = await ev(`({ b: ${T}.engine.bones.length, m: Object.keys(${T}.engine.muscles).length, hid: ${T}.engine.bones.filter((x) => !x.visible).length })`);
        ok(hp.b === 53 && hp.m === 43 && hp.hid === 6, `${tag}: 53 bones (six hidden face markers) and 43 head and neck muscles built (${JSON.stringify(hp)})`);
        for (const id of size.full ? ['sternocleidomastoid', 'scalenus_anterior', 'splenius_capitis', 'digastric', 'masseter', 'temporalis', 'zygomaticus_major', 'occipitofrontalis'] : ['sternocleidomastoid', 'masseter']) {
          await pickMuscle(id, 2200);
          await until(`(${DRAWN}).then((d) => !!d && d.lit > 0.02)`, 15000);
          const d = await ev(DRAWN);
          ok(d && d.lit > 0.02, `${tag}: ${id} draws (${JSON.stringify(d)})`);
          await shot(`${tag}-${id}`);
        }
        if (size.full) {
          await pickMuscle('masseter', 400);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]'); await sleep(900);
          ok(await ev(`(() => { const r = document.getElementById('amRoots'); return !!r && !r.hidden && /cranial nerve/.test(r.textContent) && !r.querySelector('.am-rt'); })()`), `${tag}: masseter says its nerve is a cranial nerve (no unlit strip)`);
          const mn = await ev(NLIT); ok(mn === 'v3', `${tag}: masseter lights the mandibular nerve (${mn})`);
          await shot(`${tag}-masseter-nerve`);
          await click('.am-root.on [data-am="tog"][data-id="nerve"]');
          await click('.am-root.on .am-seg [data-tab="card"]'); await sleep(500);
          await shot(`${tag}-masseter-card`);
          await click('.am-root.on .am-seg [data-tab="learn"]'); await sleep(200);
        }
        await pickMuscle('biceps_brachii', 400);
        ok(await until(`${T}.engine.built && ${T}.engine.limb === 'upper_limb' && ${T}.engine.bones.length === 80 && document.getElementById('amLoading').hidden`, 90000), `${tag}: an arm muscle brings the 3D arm back after the head`);
      }

      /* Back: viewer -> module home -> closed */
      await ev(`(window.ANATOMOTION.back(), 1)`); await sleep(300);
      ok(await ev(`window.ANATOMOTION.isOpen() && !document.querySelector('.am-root').classList.contains('viewer')`), `${tag}: back from the 3D view returns to the module home`);
      await ev(`(window.ANATOMOTION.back(), 1)`); await sleep(300);
      ok(await ev(`!window.ANATOMOTION.isOpen() && getComputedStyle(document.querySelector('.am-root')).display === 'none'`), `${tag}: back again closes AnatoMotion`);
    }

    /* The app's no-blur pass (Android, low memory, Reduce Transparency; fastup-blur.js) rewrites glass surfaces with !important:
       it must not pin the viewer's controls to one mode's colour (owner's pictures, 2026-12-24) */
    if (size.full && !BEFORE) {
      await ev(`(localStorage.setItem('smd_fastup_blur_all', '1'), 1)`);
      await boot(size); await setTheme(false);
      await openModule();
      await click('.am-root.on .am-row[data-id="coracobrachialis"]');
      const up = await until(`${T}.engine && ${T}.engine.built && document.getElementById('amLoading').hidden`, 90000);
      ok(up && await until(`!!(window.SMD_NOBLUR && SMD_NOBLUR.stats.rules > 0)`, 15000), `${size.name}: no-blur pass on, 3D arm loaded`);
      await sleep(2500);
      for (const mode of ['white', 'dark']) {
        await viewerMode(mode);
        const ct = await ev(CONTROLS);
        ok(ct.n >= 12 && ct.bad.length === 0, `${size.name}: no-blur pass, ${mode} viewer: ${ct.n} buttons, labels and boxes readable (${ct.bad.join(' | ')})`);
        await shot(`${size.name}-noblur-${mode}-viewer`);
      }
      await ev(`(localStorage.removeItem('smd_fastup_blur_all'), window.ANATOMOTION.close(), 1)`);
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
