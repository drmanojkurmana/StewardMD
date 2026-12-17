/* test/run-app-ui-audit.mjs - Whole-app UI audit in a real headless Chrome.
 *
 * Owner 2026-12-16: "Audit whole app and fix all UI mistakes or bugs please" and "I dont want ui mistakes pls".
 *
 * Opens Home and every Home tool (SMD_openRoute(act)) at one size and theme (AUDIT_SIZE, AUDIT_THEME), and on the
 * screen that is on top it looks for:
 *   - errors: uncaught exceptions and console errors raised while the screen opened
 *   - overflow: the page scrolls sideways, or a visible piece of text runs off the screen edge
 *   - clipped: text cut off with no "..." (overflow hidden, content wider or taller than its box)
 *   - covered: a button whose middle is under another element (a bar, a sheet, a sticky header)
 *   - tiny: buttons smaller than 24 x 24 px
 *   - ghost: a fixed or sticky bar that is see-through (what scrolls under it prints through)
 *   - contrast: text below 3:1 against the colour actually behind it
 *   - brokenimg: a local picture that failed to load
 *   - emdash / gemini / credit: owner rules (no em dash in app text, no "Gemini" anywhere, no credit line under images)
 *   - stuck: the screen did not close when Home was asked for
 *
 * It does not fail the build: it writes a JSON report (AUDIT_OUT) and screenshots (SHOT_DIR), and
 * test/ui-audit-annotate.mjs turns the report into short CI notes.
 *
 * Usage:
 *   AUDIT_SIZE=phone AUDIT_THEME=dark AUDIT_OUT=/tmp/a.json node test/run-app-ui-audit.mjs
 *   AUDIT_ONLY=prep,clinix ...   (only these tools)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/usr/bin/google-chrome',
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
if (!CHROME) { console.error('No Chrome found. Set CHROME=/path/to/chrome.'); process.exit(1); }

const SIZES = {
  'phone-small': { width: 320, height: 568 },
  phone: { width: 393, height: 852 },
  'ipad-portrait': { width: 768, height: 1024 },
  'ipad-landscape': { width: 1180, height: 820 }
};
const SIZE_NAME = process.env.AUDIT_SIZE || 'phone';
const SIZE = SIZES[SIZE_NAME] || SIZES.phone;
const DARK = (process.env.AUDIT_THEME || 'light') === 'dark';
const TAG = `${SIZE_NAME}-${DARK ? 'dark' : 'light'}`;
const OUT = process.env.AUDIT_OUT || `/tmp/ui-audit-${TAG}.json`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const ONLY = (process.env.AUDIT_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const PORT = 9100 + Math.floor(Math.random() * 400);
const CDP = PORT + 500;
const USER_DIR = `/tmp/ui-audit-chrome-${process.pid}`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

/* Every tool Home can open, plus the extra screens the owner named. Order: the Home grid. */
const ACTS = ['askai', 'kardiox', 'kxlearn', 'thorex', 'sknx', 'retinalscan', 'clinix', 'surgx', 'pglog', 'cme', 'followcare', 'maitri',
  'queue', 'oncohome', 'oncotree', 'staging', 'speckit', 'docs', 'review', 'kxinbox', 'dictate', 'interactions', 'guidelines',
  'atlas', 'ophthalmos', 'tokos', 'endolab', 'prep', 'narke', 'electrolytes', 'hospital', 'govschemes', 'icdsearch', 'icu',
  'codeblue', 'ward', 'agentconnect', 'startcase', 'reasoning', 'drugmenu', 'drugs', 'calculators', 'dosecalc', 'research', 'neo',
  'dosing', 'insulin', 'syndromes', 'antibiogram', 'adultref', 'cases'].filter((a) => !ONLY.length || ONLY.includes(a));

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
let errBuf = [];
const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++msgId;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});
const ev = async (expression, awaitPromise = false) => {
  const r = await call('Runtime.evaluate', { expression: `(() => { try { return (${expression}); } catch (e) { return { __evalErr: String(e) }; } })()`, returnByValue: true, awaitPromise });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  const v = r.result?.result?.value;
  if (v && typeof v === 'object' && v.__evalErr) throw new Error(v.__evalErr);
  return v;
};
const until = async (expr, ms = 8000) => {
  for (let t = 0; t < ms; t += 150) { try { if (await ev(expr)) return true; } catch {} await sleep(150); }
  return false;
};
async function shot(name) {
  if (!SHOT_DIR) return;
  try {
    await mkdir(SHOT_DIR, { recursive: true });
    const r = await call('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    if (r.result?.data) await writeFile(join(SHOT_DIR, `${TAG}-${name}.jpg`), Buffer.from(r.result.data, 'base64'));
  } catch {}
}

/* The checker. Runs in the page. root = the screen on top. Returns { issues: [{k, s}] } with short samples. */
const CHECKER = String.raw`window.__uiAudit = function () {
  var W = innerWidth, H = innerHeight, out = [], seen = {};
  function add(k, s) { var key = k + '|' + s; if (seen[key]) return; seen[key] = 1; out.push({ k: k, s: String(s).slice(0, 140) }); }
  function vis(el) {
    for (var e = el; e && e !== document.documentElement; e = e.parentElement) {
      var cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
    }
    return true;
  }
  function label(el) {
    var id = el.id ? '#' + el.id : '';
    var c = (typeof el.className === 'string' && el.className.trim()) ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    var t = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return el.tagName.toLowerCase() + id + c + (t ? ' "' + t + '"' : '');
  }
  /* The screen on top: walk up from the middle of the screen to the outermost fixed layer that fills most of it. */
  function topRoot() {
    var pts = [[W / 2, H / 2], [W / 2, H * 0.3], [W / 2, H * 0.7]], best = null;
    for (var i = 0; i < pts.length && !best; i++) {
      var el = document.elementFromPoint(pts[i][0], pts[i][1]), cand = null;
      for (var e = el; e && e !== document.body; e = e.parentElement) {
        var cs = getComputedStyle(e);
        if (cs.position === 'fixed') { var r = e.getBoundingClientRect(); if (r.width >= W * 0.6 && r.height >= H * 0.5) cand = e; }
      }
      best = cand;
    }
    return best || document.body;
  }
  function rgba(str) {
    /* color-mix() and friends come back as color(srgb r g b / a) with 0..1 channels. */
    var k = String(str).match(/color\(srgb\s+([^)]+)\)/);
    if (k) { var q = k[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return { r: q[0] * 255, g: q[1] * 255, b: q[2] * 255, a: q.length > 3 ? q[3] : 1 }; }
    var m = String(str).match(/rgba?\(([^)]+)\)/); if (!m) return null; var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  function lum(c) { function f(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); } return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); }
  function bgOf(el) {
    var layers = [];
    for (var e = el; e; e = e.parentElement) {
      var cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; /* gradient or picture: cannot know */
      var c = rgba(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 0.98) break; }
    }
    var base = document.body.classList.contains('dark') ? { r: 13, g: 27, b: 38 } : { r: 246, g: 247, b: 245 };
    for (var i = layers.length - 1; i >= 0; i--) { var l = layers[i]; base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }; }
    return base;
  }
  var root = topRoot();
  if (document.documentElement.scrollWidth > W + 1) add('overflow', 'page scrolls sideways: ' + document.documentElement.scrollWidth + 'px wide on a ' + W + 'px screen');
  var all = root.querySelectorAll('*'), n = 0;
  for (var i = 0; i < all.length && n < 6000; i++) {
    var el = all[i], tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg' || el.closest('svg')) continue;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
    n++;
    var cs = getComputedStyle(el);
    var ownText = '';
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) ownText += c.nodeValue;
    ownText = ownText.replace(/\s+/g, ' ').trim();
    var interactive = tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || (tag === 'INPUT' && el.type !== 'hidden') || el.getAttribute('role') === 'button';
    if (!ownText && !interactive && !(cs.position === 'fixed' || cs.position === 'sticky')) continue;
    if (!vis(el)) continue;
    /* Visually hidden labels (screen-reader text, a hidden word under a drawn wordmark) are not cut text. */
    if (r.width <= 2 || r.height <= 2 || (cs.clip && cs.clip !== 'auto') || (cs.clipPath && cs.clipPath !== 'none') || el.closest('.sr-only,.visually-hidden,[class*="sr-only"]')) continue;
    /* Inside a sideways scroller (chips, carousels): off-screen is expected there. */
    var inScroller = false, clipAnc = null;
    for (var a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      var acs = getComputedStyle(a);
      if (/(auto|scroll)/.test(acs.overflowX)) { inScroller = true; break; }
      if (!clipAnc && /(hidden|clip)/.test(acs.overflowX)) clipAnc = a;
    }
    /* What the user can actually see of it: the viewport cut down by every ancestor that clips (scroll boxes too).
       Nothing visible = hidden on purpose (a collapsed chip row, a list scrolled past), so it is not checked at all. */
    var vr = { l: 0, t: 0, r: W, b: H };
    for (var va = el.parentElement; va && va !== document.documentElement; va = va.parentElement) {
      var vcs = getComputedStyle(va);
      if (/(hidden|clip|auto|scroll)/.test(vcs.overflowX + vcs.overflowY)) {
        var vb = va.getBoundingClientRect();
        if (vcs.overflowX !== 'visible') { vr.l = Math.max(vr.l, vb.left); vr.r = Math.min(vr.r, vb.right); }
        if (vcs.overflowY !== 'visible') { vr.t = Math.max(vr.t, vb.top); vr.b = Math.min(vr.b, vb.bottom); }
      }
    }
    var seenW = Math.min(r.right, vr.r) - Math.max(r.left, vr.l), seenH = Math.min(r.bottom, vr.b) - Math.max(r.top, vr.t);
    if (seenW < 4 || seenH < 4) continue;
    if (ownText && !inScroller) {
      var clip = clipAnc ? clipAnc.getBoundingClientRect() : { left: 0, right: W };
      var right = Math.min(W, clip.right), left = Math.max(0, clip.left);
      if (r.right > right + 2 && r.left < right) add('overflow', 'runs off the edge by ' + Math.round(r.right - right) + 'px (box ' + Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + Math.round(right) + '): ' + label(el));
      else if (r.left < left - 2 && r.right > left) add('overflow', 'starts off the left edge: ' + label(el));
    }
    if (ownText && /(hidden|clip)/.test(cs.overflowX + cs.overflowY)) {
      var wide = el.scrollWidth > el.clientWidth + 1, tall = el.scrollHeight > el.clientHeight + 2 && !(cs.webkitLineClamp && cs.webkitLineClamp !== 'none');
      if (wide && cs.textOverflow === 'ellipsis') add('truncated', label(el));
      else if (wide || tall) add('clipped', (wide ? 'too wide ' + el.scrollWidth + '>' + el.clientWidth + ': ' : 'too tall ' + el.scrollHeight + '>' + el.clientHeight + ': ') + label(el));
    }
    if (interactive && !el.disabled) {
      if ((r.width < 24 || r.height < 24) && (ownText || el.querySelector('svg,img,i,span'))) add('tiny', Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + label(el));
      var cx = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
      if (r.top >= 0 && r.bottom <= H && cx >= vr.l && cx <= vr.r && cy >= vr.t && cy <= vr.b) {
        var hit = document.elementFromPoint(cx, cy);
        if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
          var hcs = getComputedStyle(hit);
          /* Under a fixed or sticky bar is normal while the list can still scroll it out from under the bar. */
          var bar = null;
          for (var b = hit; b && b !== document.body; b = b.parentElement) { var bp = getComputedStyle(b).position; if (bp === 'fixed' || bp === 'sticky') { bar = b; break; } }
          var reveal = false;
          if (bar && !bar.contains(el)) {
            for (var sc = el.parentElement; sc && sc !== document.body; sc = sc.parentElement) {
              var scs = getComputedStyle(sc);
              if (/(auto|scroll)/.test(scs.overflowY) && sc.scrollHeight > sc.clientHeight + 2) {
                var below = bar.getBoundingClientRect().top > H / 2;
                reveal = below ? sc.scrollTop < sc.scrollHeight - sc.clientHeight - 2 : sc.scrollTop > 2;
                break;
              }
            }
          }
          if (hcs.pointerEvents !== 'none' && !reveal) add('covered', label(el) + ' is under ' + label(hit));
        }
      }
    }
    if ((cs.position === 'fixed' || cs.position === 'sticky') && r.top <= 4 && r.width >= W * 0.8 && r.height >= 36 && r.height < H * 0.4) {
      var bc = rgba(cs.backgroundColor), bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
      var hasImg = cs.backgroundImage && cs.backgroundImage !== 'none';
      if (!hasImg && (!bc || bc.a < 0.9)) add('ghost', 'see-through top bar (' + cs.backgroundColor + (bf !== 'none' ? ', blur' : '') + '): ' + label(el).slice(0, 80));
    }
    if (ownText && ownText.length > 1) {
      var pseudoBg = false;
      for (var pe = el, pd = 0; pe && pd < 3; pe = pe.parentElement, pd++) {
        ['::before', '::after'].forEach(function (ps) { var pcs = getComputedStyle(pe, ps); var pc = rgba(pcs.backgroundColor); if (pcs.content !== 'none' && ((pc && pc.a > 0.2) || (pcs.backgroundImage && pcs.backgroundImage !== 'none'))) pseudoBg = true; });
      }
      var fg = rgba(cs.color), bg = pseudoBg ? null : bgOf(el);
      /* A disabled control is allowed to look faded (it says "not yet"); WCAG leaves it out too. */
      var off = el.disabled || el.getAttribute('aria-disabled') === 'true' || !!el.closest('button:disabled,[aria-disabled="true"]');
      if (fg && bg && fg.a > 0.5 && !off) {
        var L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        if (ratio < 3) add('contrast', ratio.toFixed(2) + ':1 (' + cs.color + ' on rgb(' + [bg.r, bg.g, bg.b].map(Math.round).join(',') + ')) ' + label(el));
      }
      if (/—/.test(ownText) && !el.closest('.mk-ans,.maik-ans,[data-maik-out],.mk-msg-ai,.maik-msg')) add('emdash', label(el));
      if (/gemini/i.test(ownText)) add('gemini', label(el));
      if (/^(image|photo|figure|picture)?\s*(credit|courtesy|source)\s*:/i.test(ownText) || /\bCC BY(-SA|-NC)?\b|©\s*\w|wikimedia/i.test(ownText)) {
        if (!el.closest('.smd-attrib-pop,.smd-attrib-sheet,[data-attrib-open],.attrib-sheet')) add('credit', label(el));
      }
    }
  }
  [].slice.call(root.querySelectorAll('img')).forEach(function (im) {
    if (!vis(im)) return;
    var src = im.currentSrc || im.src || '';
    if (im.complete && im.naturalWidth === 0 && src && src.indexOf(location.origin) === 0) add('brokenimg', src.replace(location.origin, ''));
  });
  return { root: label(root).slice(0, 80), issues: out };
}`;

const report = { size: SIZE_NAME, theme: DARK ? 'dark' : 'light', width: SIZE.width, height: SIZE.height, screens: [] };

try {
  let version;
  for (let i = 0; i < 300; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!version) throw new Error('Chrome did not start: ' + chromeErr.slice(-400));
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errBuf.push('exception: ' + ((d.exception && d.exception.description) || d.text || '').split('\n').slice(0, 2).join(' ') + (d.url ? ' @' + d.url.replace(/^https?:\/\/[^/]+/, '') + ':' + d.lineNumber : ''));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errBuf.push('console.error: ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && m.params.entry.source !== 'network') {
      errBuf.push('log: ' + m.params.entry.text.slice(0, 200));
    }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: SIZE.width, height: SIZE.height, deviceScaleFactor: 2, mobile: true });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: DARK ? 'dark' : 'light' }] });
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Log.enable');
  /* A signed-in, returning doctor: skip intro, onboarding and the account gate; turn on the tools that are off by default. */
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try {
    localStorage.setItem('smd_onboarded', '1'); localStorage.setItem('smd_onboard_v2_done', '1'); localStorage.setItem('smd_intro_seen', '1');
    localStorage.setItem('smd_opd_queue', '1'); localStorage.removeItem('smd_resume_route'); localStorage.setItem('smd_theme', ${JSON.stringify(DARK ? 'dark' : 'light')});
  } catch (e) {}` });
  await call('Page.navigate', { url: `http://localhost:${PORT}/` });
  const loaded = await until('!!(window.SMD_openRoute && window.SB)', 40000);
  report.loaded = loaded;
  await sleep(1500);
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await ev(`(document.body.classList.toggle('dark', ${DARK}), document.documentElement.classList.toggle('dark', ${DARK}), 1)`);
  await ev(CHECKER);
  report.bootErrors = errBuf.splice(0);

  /* Leave a screen the way a user does: the app's own back (swipe back / Android back), a few times. */
  const closeAll = async (homeRoot) => {
    for (let i = 0; i < 8; i++) {
      const root = await ev(`window.__uiAudit ? window.__uiAudit().root : ''`).catch(() => '');
      if (root === homeRoot) return true;
      const went = await ev(`!!(window.SMD_SWIPE_BACK && SMD_SWIPE_BACK.goBack())`).catch(() => false);
      if (!went) {
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      }
      await sleep(500);
    }
    return false;
  };
  const homeRoot = await ev(`window.__uiAudit().root`);

  /* Home first, top and scrolled. */
  const home = await ev('window.__uiAudit()');
  report.screens.push({ act: 'home', root: home.root, issues: home.issues, errors: [] });
  await shot('home');

  for (const act of ACTS) {
    errBuf = [];
    let entry = { act, issues: [], errors: [] };
    try {
      const has = await ev(`!!window.SMD_openRoute`);
      if (!has) { entry.skipped = 'no router'; report.screens.push(entry); continue; }
      await ev(`(window.SMD_openRoute(${JSON.stringify(act)}), 1)`);
      /* Wait for the loader cover to go, then a moment for content. */
      await sleep(900);
      await until(`!document.querySelector('.smd-ld-cover')`, 9000);
      await sleep(1100);
      await ev(CHECKER);
      const r = await ev('window.__uiAudit()');
      entry.root = r.root;
      entry.issues = r.issues;
      if (r.root === homeRoot) entry.noScreen = true;
      await shot(act);
      /* Scrolled to the middle: sticky bars, melt header and ghosting show up here. */
      const scrolled = await ev(`(() => { var root = document.elementFromPoint(innerWidth/2, innerHeight/2); var sc = null; for (var e = root; e; e = e.parentElement) { var cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 40) { sc = e; break; } } if (!sc) return false; sc.scrollTop = Math.min(sc.scrollHeight / 2, 1400); return true; })()`);
      if (scrolled) {
        await sleep(600);
        const r2 = await ev('window.__uiAudit()');
        const keys = new Set(entry.issues.map((x) => x.k + '|' + x.s));
        r2.issues.forEach((x) => { if (!keys.has(x.k + '|' + x.s)) entry.issues.push({ k: x.k, s: '(scrolled) ' + x.s }); });
        await shot(act + '-scrolled');
      }
    } catch (e) {
      entry.crash = String(e).slice(0, 300);
    }
    entry.errors = errBuf.splice(0).filter((x) => !/\/api\/|Failed to load resource|net::ERR|404/.test(x));
    await closeAll(homeRoot);
    const left = await ev(`window.__uiAudit().root`).catch(() => '');
    if (left && left !== homeRoot) {
      /* Why back stalled: which full-screen module claims the back step, and which Back/Close controls are on screen. */
      await sleep(600);
      const why = await ev(`(function () {
        var W = window, on = [];
        ['ATLAS','OPHTHALMOS','TOKOS','PREP','NARKE','KARDIA','FUNDX','ENDOLAB','CLINIX','SURGX'].forEach(function (k) { try { if (W[k] && W[k].isOpen && W[k].isOpen()) on.push(k); } catch (e) {} });
        if (document.body.classList.contains('maik-open')) on.push('maik-open');
        var sel = '[aria-label^="Back"],[aria-label^="Close"],[aria-label^="back"],[aria-label^="close"],[class*="-back"],[class*="-close"],[data-act="close"],[data-act="back"]';
        var c = [].slice.call(document.querySelectorAll(sel)).filter(function (el) { var r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; }).slice(0, 6).map(function (el) {
          var r = el.getBoundingClientRect(), h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(1, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(1, r.top + r.height / 2)));
          return el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + (h === el || el.contains(h) ? '' : ' [hidden under ' + (h ? h.tagName.toLowerCase() + '.' + String(h.className).split(' ')[0] : 'nothing') + ']');
        });
        /* One more back step, watching which element it presses. */
        var pressed = [], orig = HTMLElement.prototype.click;
        HTMLElement.prototype.click = function () { pressed.push(this.tagName.toLowerCase() + '#' + (this.id || '') + '.' + String(this.className).split(' ').slice(0, 2).join('.')); return orig.apply(this, arguments); };
        var ret; try { ret = W.SMD_SWIPE_BACK && SMD_SWIPE_BACK.goBack(); } finally { HTMLElement.prototype.click = orig; }
        var mine = [].slice.call(document.querySelectorAll('[aria-label="Back"]')).filter(function (el) { var r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4; }).map(function (el) { return el.tagName.toLowerCase() + '#' + el.id + ' z' + getComputedStyle(el.closest('[style],[class]') || el).zIndex; });
        return 'open modules: ' + (on.join(',') || 'none') + '; goBack returned ' + ret + ' and pressed ' + (pressed.join(' > ') || 'nothing') + '; Back-labelled: ' + (mine.join(', ') || 'none') + '; back controls: ' + (c.join(', ') || 'none');
      })()`).catch(e => 'why failed: ' + e);
      entry.issues.push({ k: 'stuck', s: 'back did not return to Home (8 tries): ' + left + ' | ' + why });
      /* Reload so one stuck screen does not spoil the rest (and drop the resume-where-you-left-off record). */
      await ev(`(localStorage.removeItem('smd_resume_route'), 1)`).catch(() => 0);
      await call('Page.reload', { ignoreCache: false });
      await until('!!(window.SMD_openRoute && window.SB)', 40000);
      await sleep(1200);
      await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove()), document.body.classList.toggle('dark', ${DARK}), document.documentElement.classList.toggle('dark', ${DARK}), 1)`);
      errBuf = [];
    }
    report.screens.push(entry);
    console.log(`${act}: ${entry.issues.length} issue(s), ${entry.errors.length} error(s)${entry.noScreen ? ' (no screen opened)' : ''}${entry.crash ? ' CRASH ' + entry.crash : ''}`);
  }
} catch (e) {
  report.fatal = String(e).slice(0, 500);
  console.error(e);
} finally {
  await writeFile(OUT, JSON.stringify(report, null, 1));
  try { await call('Browser.close'); } catch {}
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
console.log('report written to ' + OUT);
process.exit(0);
