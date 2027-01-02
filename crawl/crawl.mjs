/* UI crawl: opens every module of the app at a phone or iPad size, presses its tabs, tiles and rows, takes a picture of
 * every distinct screen and writes measured findings. Test harness only; never merged into the app.
 * env: APP=<app checkout> OUT=<dir> MODE=<size-theme> SHARD=i/n ACTS=a,b DEPTH=2 CAP=36 PLAN=<json of paths to replay> DPR=1 */
import http from 'node:http';
import { readFile, existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const APP = process.env.APP, OUT = process.env.OUT, MODE = process.env.MODE || 'phone-light';
const [SIZE, THEME] = [MODE.slice(0, MODE.lastIndexOf('-')), MODE.slice(MODE.lastIndexOf('-') + 1)];
const SIZES = { android: [411, 923, 48, 24], phone: [393, 852, 59, 34], small: [360, 640, 24, 0], ipad: [820, 1180, 24, 20], ipadl: [1180, 820, 24, 20], iminil: [1133, 744, 24, 20], iprol: [1366, 1024, 24, 20], ipro: [1024, 1366, 24, 20], imini: [744, 1133, 24, 20], split: [590, 820, 24, 20, 1180, 820], third: [375, 820, 24, 20, 1180, 820], two3: [795, 820, 24, 20, 1180, 820] };
const [W, H, ST, SB, SW = SIZES[SIZE][0], SH = SIZES[SIZE][1]] = SIZES[SIZE]; const MORE = process.env.MORE ? readFileSync(new URL('./more.js', import.meta.url), 'utf8') : '', ACTCAP = +(process.env.ACTCAP || 240) * 1000, ONLYBAD = !!process.env.ONLYBAD; const kbSeen = new Set(); let NSHOT = 0; const DARK = THEME === 'dark';
const DEPTH = +(process.env.DEPTH || 2), CAP = +(process.env.CAP || 36), DPR = +(process.env.DPR1 || process.env.DPR || 1), WORKERS = +(process.env.WORKERS || 4);
const BUDGET = +(process.env.BUDGET || 900) * 1000, T0 = Date.now();
mkdirSync(OUT, { recursive: true });
const ALL = ['home', 'menu', 'alltools', 'hospital', 'drugmenu', 'dosing', 'startcase', 'reasoning', 'search', 'cases', 'calculators', 'guidelines', 'syndromes', 'drugs', 'interactions',
  'govschemes', 'docs', 'review', 'kxinbox', 'speckit', 'icdsearch', 'dosecalc', 'research', 'neo', 'adultref', 'electrolytes', 'insulin', 'icu', 'ward', 'codeblue', 'queue', 'wardsynq', 'settings',
  'atlas', 'ophthalmos', 'tokos', 'anatomotion', 'endolab', 'prep', 'psyche', 'osteon', 'acctools', 'neuron', 'otos', 'narke', 'kardiox', 'kxlearn', 'oncohome', 'oncotree', 'staging',
  'prescription', 'prescriptionVerify', 'askai', 'antibiogram', 'about', 'aboutfacts', 'dictate', 'retinalscan', 'thorex', 'sknx', 'clinix', 'pglog', 'cme', 'surgx', 'connect', 'connectpatient',
  'demoward', 'demoicu', 'icupt', 'icuboard', 'prephome', 'agentconnect', 'followcare', 'maitri', 'customizetools', 'digest', 'notifications', 'welcome', 'billing'];
const only = (process.env.ACTS || '').split(',').filter(Boolean);
const [si, sn] = (process.env.SHARD || '0/1').split('/').map(Number);
const acts = (only.length ? only : ALL).filter((_, i) => i % sn === si);
const PLAN = process.env.PLAN ? JSON.parse(readFileSync(process.env.PLAN, 'utf8')) : null; // {act: [[label, ...], ...]}

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.gz': 'application/gzip' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  if (/^\/connect-emr\.html$/.test(p)) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(APP, 'admin/connect-emr.html'))); return; }
  let fp = join(APP, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  if (!existsSync(fp) && extname(p) && existsSync(join(APP, 'data', p))) fp = join(APP, 'data', p);
  if (!existsSync(fp) && !extname(p) && existsSync(fp + '.html')) fp += '.html';
  readFile(fp, (err, d) => { if (err) { res.writeHead(404); res.end('404'); return; } res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' }); res.end(d); });
});
await new Promise((r) => server.listen(0, r)); const ORIGIN = 'http://localhost:' + server.address().port;

const src = readFileSync(join(APP, 'test/run-app-ui-audit.mjs'), 'utf8');
const C0 = src.indexOf('const CHECKER = String.raw`') + 27; const CHECKER = '(()=>{' + src.slice(C0, src.indexOf('}`;', C0) + 1) + '; return 1;})()';

/* More checks, in the page: bars and buttons under the clock or home line, text printed over text, near-empty screens, sideways scroll inside the screen. */
const EXTRA = `(${function (ST, SB) {
  const W = innerWidth, H = innerHeight, out = [];
  const add = (k, s) => { if (!out.some((o) => o.k === k && o.s === s)) out.push({ k, s: String(s).slice(0, 170) }); };
  const lab = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40) + '"';
  const top = (el, x, y) => { const h = document.elementFromPoint(x, y); return h && (h === el || el.contains(h) || h.contains(el)); };
  const vis = (el) => { if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; return true; };
  const clipOf = (el) => { let l = 0, t = 0, r = W, b = H, sx = false; if (getComputedStyle(el).position !== 'fixed') for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const q = p.getBoundingClientRect(); if (s.overflowX !== 'visible') { l = Math.max(l, q.left); r = Math.min(r, q.right); if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 2) sx = true; } if (s.overflowY !== 'visible') { t = Math.max(t, q.top); b = Math.min(b, q.bottom); } } if (s.position === 'fixed') break; } return { l, t, r, b, sx }; };
  const leaves = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(), c = 0; n && c < 9000; n = walker.nextNode(), c++) {
    const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t.length < 2) continue;
    const el = n.parentElement; if (!el || /SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA/.test(el.tagName) || el.closest('svg')) continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect();
    if (r.width < 4 || r.height < 6 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
    if (!vis(el)) continue;
    const cl = clipOf(el); const q = { l: Math.max(r.left, cl.l), t: Math.max(r.top, cl.t), r: Math.min(r.right, cl.r), b: Math.min(r.bottom, cl.b) };
    if (q.r - q.l < 4 || q.b - q.t < 5) continue;
    if (!top(el, Math.min(W - 1, (q.l + q.r) / 2), Math.min(H - 1, (q.t + q.b) / 2))) continue;
    leaves.push({ el, q, t, r, cl, lines: [...rg.getClientRects()] });
  }
  if (leaves.reduce((a, x) => a + x.t.length, 0) < 25) add('empty', 'hardly any text on the screen');
  for (const x of leaves) {
    const fixed = (() => { for (let p = x.el; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2 && p.scrollTop > 2) return false; } return true; })();
    if (fixed && x.q.t < ST - 6 && ST > 0) add('notch', Math.round(x.q.t) + 'px from the top: ' + lab(x.el));
    if (!fixed && ST >= 50 && x.q.t < ST - 12) add('under', 'scrolled text shows under the clock: ' + lab(x.el));
    if (!x.cl.sx && x.r.right > x.cl.r + 3) add('cut', 'text cut at the right by ' + Math.round(x.r.right - x.cl.r) + 'px: ' + lab(x.el));
    if (!x.cl.sx && x.q.r > W - 3) add('edge', 'text touches the right edge: ' + lab(x.el));
    else if (!x.cl.sx && x.q.l < 3) add('edge', 'text touches the left edge: ' + lab(x.el));
  }
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length && j < i + 60; j++) {
    const a = leaves[i], b = leaves[j]; if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    for (const p of a.lines.slice(0, 6)) for (const q of b.lines.slice(0, 6)) {
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 6 && h > Math.min(p.height, q.height) * 0.45) add('overlap', lab(a.el) + ' over ' + lab(b.el));
    }
  }
  document.querySelectorAll('button,a[href],[role=button],[role=tab],input,select').forEach((b) => {
    const r = b.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || !vis(b)) return;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (cx < 0 || cx > W || cy < 0 || cy > H || !top(b, cx, cy)) return;
    const s = clipOf(b); const scrolled = (() => { for (let p = b; p && p !== document.body; p = p.parentElement) if (p.scrollTop > 2) return true; return false; })();
    if (ST && !scrolled && r.top < ST - 8 && cy < ST) add('notch', 'button ' + Math.round(r.top) + '..' + Math.round(r.bottom) + 'px from the top: ' + lab(b));
    let scrollable = false; for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll/.test(c.overflowY) && p.scrollHeight > p.clientHeight + 2) { scrollable = true; break; } }
    if (SB && !scrollable && r.bottom > H - 12) add('homebar', 'button under the home line: ' + lab(b));
    if (b.matches('button') && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflowX !== 'visible') add('btncut', 'button text wider than the button: ' + lab(b));
  });
  document.querySelectorAll('*').forEach((e) => { const c = getComputedStyle(e); if (/auto|scroll/.test(c.overflowY) && /auto|scroll/.test(c.overflowX) && e.clientHeight > H * 0.4 && e.scrollWidth > e.clientWidth + 3 && vis(e)) add('sideways', lab(e).slice(0, 60) + ' scrolls sideways ' + e.scrollWidth + '>' + e.clientWidth); });
  document.querySelectorAll('*').forEach((e) => { const c = getComputedStyle(e); if (c.boxShadow === 'none' || !vis(e)) return; const r = e.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return; if (r.left >= W - 1 || r.right <= 1 || r.top >= H - 1 || r.bottom <= 1) { const m = c.boxShadow.match(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/); const reach = m ? Math.abs(+m[1]) + Math.abs(+m[2]) + +m[3] : 0; const gap = Math.max(r.left - W, -r.right, r.top - H, -r.bottom); if (reach > gap + 4) add('offshadow', lab(e).slice(0, 80) + ' ' + c.boxShadow.slice(0, 60)); } });
  return out;
}})(${ST},${SB})`;

/* Things to press on the screen in front: tabs first, then tiles, then one or two of each kind of row. */
/* var(--x) with no fallback whose --x is empty on a visible element: that declaration is silently dropped. */
const VARS = `(${function () {
  const out = new Set(), seen = new Set();
  const scan = (rules) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { if (!r.media || matchMedia(r.media.mediaText).matches) scan(r.cssRules); continue; } if (!r.selectorText || !r.style) continue; const t = r.style.cssText; if (t.indexOf('var(') < 0) continue; const need = [...t.matchAll(/([\w-]+):[^;]*?var\(\s*(--[\w-]+)\s*\)/g)]; if (!need.length) continue; const sel = r.selectorText.replace(/::?(before|after|placeholder|-webkit-[\w-]+|active|hover|focus[\w-]*)/g, ''); let els; try { els = document.querySelectorAll(sel); } catch { continue; } for (const el of [...els].slice(0, 4)) { const b = el.getBoundingClientRect(); if (!b.width || b.top > innerHeight || b.bottom < 0) continue; const cs = getComputedStyle(el); for (const m of need) { const k = r.selectorText.slice(0, 80) + m[2]; if (seen.has(k)) continue; if (!cs.getPropertyValue(m[2]).trim()) { seen.add(k); out.add(m[2] + ' empty for ' + m[1] + ' on ' + r.selectorText.slice(0, 90)); } } } } };
  for (const s of document.styleSheets) { try { scan(s.cssRules); } catch {} }
  return [...out].slice(0, 20);
}})()`;
const CANDS = `(${function () {
  const W = innerWidth, H = innerHeight;
  const layer = (() => { let best = null; for (const [x, y] of [[W / 2, H / 2], [W / 2, H * .3], [W / 2, H * .75]]) { let c = null; for (let e = document.elementFromPoint(x, y); e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.position === 'fixed') { const r = e.getBoundingClientRect(); if (r.width > W * .5 && r.height > H * .3) c = e; } } if (c) { best = c; break; } } return best || document.body; })();
  const bad = /^(back|close|done|cancel|home|delete|remove|sign ?out|log ?out|erase|reset|clear|call|share|print|export|download|upload|dismiss|go back|exit)\b|×|✕|whatsapp|reload|restart|update now|buy|pay|subscribe|mail/i;
  const groups = {}, out = [];
  const els = [...layer.querySelectorAll('button,a[href^="#"],[role=button],[role=tab],[data-act],[data-tab],summary,[onclick]')];
  for (const el of els) {
    const r = el.getBoundingClientRect(); if (r.width < 14 || r.height < 14) continue;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-selected') === 'true') continue;
    if (layer === document.body && el.closest('[aria-hidden=true]')) continue;
    const label = (el.getAttribute('aria-label') || el.innerText || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!label || bad.test(label)) continue;
    const isTab = el.getAttribute('role') === 'tab' || el.hasAttribute('data-tab') || !!el.closest('nav,[role=tablist],[class*=tabs],[class*=tabbar],[class*=-nav]');
    const cls = (isTab ? 'T:' : '') + el.tagName + '.' + String(el.className.baseVal ?? el.className).split(/\s+/).filter((c) => !/^(on|active|sel|selected|is-)/.test(c))[0] + '|' + (el.parentElement ? String(el.parentElement.className).split(/\s+/)[0] : '');
    (groups[cls] = groups[cls] || []).push({ label, isTab, tile: r.width > 60 && r.height > 50, y: r.top, n: 0 });
  }
  const cnt = {};
  for (const k in groups) { const g = groups[k], lim = g[0].isTab ? 14 : g.length <= 12 ? 12 : 3; for (const c of g.slice(0, lim)) out.push({ ...c, k }); }
  for (const o of out) { o.n = cnt[o.label] = (cnt[o.label] ?? -1) + 1; }
  out.sort((a, b) => (b.isTab - a.isTab) || (b.tile - a.tile) || (a.y - b.y));
  const txt = (layer.innerText || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 900);
  return { root: layer.id || String(layer.className).split(' ')[0] || 'body', sig: (layer.id || layer.className || '') + '|' + txt, cands: out };
}})()`;
const PRESS = (label, n) => `(${function (label, n) {
  const W = innerWidth, H = innerHeight;
  const layer = (() => { for (const [x, y] of [[W / 2, H / 2], [W / 2, H * .3], [W / 2, H * .75]]) { let c = null; for (let e = document.elementFromPoint(x, y); e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.position === 'fixed') { const r = e.getBoundingClientRect(); if (r.width > W * .5 && r.height > H * .3) c = e; } } if (c) return c; } return document.body; })();
  let k = 0; const els = [...layer.querySelectorAll('button,a[href^="#"],[role=button],[role=tab],[data-act],[data-tab],summary,[onclick]')];
  for (const el of els) { const r = el.getBoundingClientRect(); if (r.width < 14 || r.height < 14) continue; if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if ((el.getAttribute('aria-label') || el.innerText || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 60) !== label) continue;
    if (k++ === n) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); el.click(); return true; } }
  return false;
}})(${JSON.stringify(label)},${n})`;

const INIT = `try{ if(!localStorage.getItem('__uic')){ localStorage.setItem('__uic','1'); ['smd_onboarded','smd_onboard_v2_done','smd_intro_seen','smd_boot_seen','stewardmd_guest_used','smd_opd_queue','smd_cme','smd_pglog','smd_surgx','smd_clinix','smd_tokos','smd_kardiox','smd_thorex','smd_sknx','smd_fundx'].forEach(function(k){localStorage.setItem(k,'1')}); localStorage.setItem('smd_onboarding_tour','0'); localStorage.setItem('smd_applock_method','none'); localStorage.setItem('smd_applock','0'); localStorage.setItem('smd_profile_setup_snoozed_at',String(Date.now())); ['smd_ob2_pre_done','smd_ob2_returning','smd_consent'].forEach(function(k){localStorage.setItem(k,'1')}); localStorage.setItem('stewardmd_account',JSON.stringify({type:'google',name:'Dr Test',email:'qa@example.test'})); localStorage.setItem('smd_theme','${DARK ? 'dark' : 'light'}'); } localStorage.removeItem('smd_resume_route'); }catch(e){} if(localStorage.getItem('__uic')==='1')window.SMD_AUTH={currentUser:{uid:'qa',email:'qa@example.test',displayName:'Dr Test',emailVerified:true,providerData:[],getIdToken:function(){return Promise.resolve('test')}},onAuthStateChanged:function(f){setTimeout(function(){f(window.SMD_AUTH.currentUser)},50);return function(){}},onIdTokenChanged:function(f){return function(){}},signOut:function(){return Promise.resolve()}}; if(localStorage.getItem('__uic')==='1')new MutationObserver(function(){['pfSetupRoot','smdAppLock','smdApplock','smdAppLockRoot','applockRoot'].forEach(function(i){if(window.__pfok)return;var e=document.getElementById(i);if(e)e.remove()})}).observe(document,{childList:true,subtree:true}); window.confirm=function(){return false}; window.alert=function(){}; window.prompt=function(){return null}; window.open=function(){return null}; Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:function(){return 5}});`;
const CHROME_BITS = `(${function (ST, SB, DARK) {
  let d = document.getElementById('__uicbar'); if (d) d.remove(); d = document.createElement('div'); d.id = '__uicbar'; d.setAttribute('aria-hidden', 'true');
  d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  d.innerHTML = (ST >= 50 ? '<div style="position:absolute;top:11px;left:50%;width:120px;height:35px;margin-left:-60px;border-radius:20px;background:#000;border:1px solid #333"></div>' : '') + (SB ? '<div style="position:absolute;bottom:8px;left:50%;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:' + (DARK ? '#fff' : '#000') + '"></div>' : '');
  document.documentElement.appendChild(d); return 1; }})(${ST},${SB},${DARK})`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34) || 'x';

async function boot(ctxErr, act) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, screen: { width: SW, height: SH }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, colorScheme: DARK ? 'dark' : 'light', serviceWorkers: 'block' });
  if (act === 'welcome') await ctx.addInitScript(`try{ if(!localStorage.getItem('__uic')) localStorage.setItem('__uic','w'); }catch(e){}`);
  await ctx.addInitScript(INIT); if (process.env.PROBE) await ctx.addInitScript(`(function f(){var d=document.documentElement;if(!d){setTimeout(f,0);return}d.style.setProperty('--sai-top','${ST}px');d.style.setProperty('--sai-bottom','${SB}px')})()`);
  if (act === 'prephome') await ctx.addInitScript(`(function(){ var F='/test/fixtures/prep/'; window.SMD_PREP_BANK_VER='v1'; window.SMD_PREP_PYQ_VER='v2'; window.SMD_PREP_BASE=F; window.SMD_PREP_BANK_API=F+'api/'; window.SMD_PREP_FLAG_API=F+'hidden.json'; window.SMD_PREP_ONBOARD=false; try{ localStorage.setItem('smd_prep','1'); localStorage.setItem('smd_prep_arena','0'); localStorage.setItem('smd_prep_ob2','0'); }catch(e){} })();`);
  await ctx.route((u) => u.origin !== ORIGIN, (r) => { const u = new URL(r.request().url()); if (r.request().method() === 'GET' && /(^|\.)(stewardmd\.in|stewardmd\.pages\.dev|gstatic\.com|googleapis\.com|jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|esm\.sh)$/.test(u.hostname) && !u.pathname.startsWith('/api/') && !/firebasejs|identitytoolkit|firestore|securetoken|firebaseapp/.test(u.href)) return r.continue(); return r.abort(); });
  if (MORE) await ctx.addInitScript(MORE);
  if (SW !== W) await ctx.addInitScript(`(function(){var d=function(k,v){try{Object.defineProperty(Screen.prototype,k,{configurable:true,get:function(){return v}})}catch(e){}};d('width',${SW});d('availWidth',${SW});d('height',${SH});d('availHeight',${SH});})()`);
  const page = await ctx.newPage(); page.setDefaultTimeout(20000);
  // A page that stops answering must not stop the run: every call has a limit, and the first one that runs out marks the page.
  const guard = (o, m, ms) => { const f = o[m].bind(o); o[m] = (...a) => page.__hung ? Promise.reject(new Error(page.__hung)) : Promise.race([f(...a), new Promise((_, j) => setTimeout(() => j(new Error('HUNG ' + m + ' ' + String(a[0]).replace(/\s+/g, ' ').slice(0, 60))), ms))]).catch((e) => { if (/^HUNG/.test(e.message)) page.__hung = page.__hung || e.message; throw e; }); };
  guard(page, 'evaluate', 25000); guard(page, 'screenshot', 25000); guard(page, 'setViewportSize', 12000);
  const nc = ctx.newCDPSession.bind(ctx); ctx.newCDPSession = async (pg) => { const c = await nc(pg); const f = c.send.bind(c); c.send = (...a) => Promise.race([f(...a), new Promise((_, j) => setTimeout(() => j(new Error('slow ' + a[0])), 10000))]); return c; };
  const cl = ctx.close.bind(ctx); ctx.close = () => Promise.race([cl(), new Promise((r) => setTimeout(r, 8000))]);
  page.on('pageerror', (e) => ctxErr.push('exception: ' + String(e.message).slice(0, 160)));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const cdp = await ctx.newCDPSession(page);
  // A real iPad reports 5 touch points; the app's iPad layouts (html.smd-tablet) switch on that.
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }).catch((e) => ctxErr.push('touch: ' + e.message));
  await ctx.addInitScript(`try{Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get:function(){return 5}})}catch(e){}`);
  try { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: ST, topMax: ST, bottom: SB, bottomMax: SB, left: 0, right: 0 } }); } catch (e) { ctxErr.push('insets: ' + e.message); }
  return { ctx, page };
}
async function load(page, keepGate) {
  await page.goto(ORIGIN + '/?tour=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.SMD_openRoute && window.SB, null, { timeout: 45000 });
  await page.waitForTimeout(500);
  await page.evaluate(([dark, keep]) => { if (!keep) ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash'].forEach((k) => document.getElementById(k)?.remove()); document.body.classList.toggle('dark', dark); document.documentElement.classList.toggle('dark', dark); window.__errMark = 1; }, [DARK, keepGate]);
}
async function openAct(page, act) {
  if (act === 'billing') { await page.goto(ORIGIN + '/clinic-billing.html', { waitUntil: 'load' }); await page.waitForTimeout(1500); return; }
  if (act === 'welcome') return;
  if (act === 'demoward' || act === 'demoicu') { // the app's own demo hospital: made-up patients only
    await page.waitForFunction(() => window.ghisLoadDemoHospital && window.openGHIS && window.ICU, null, { timeout: 20000 }).catch(() => {});
    await page.evaluate(() => { window.openGHIS(); window.showGhisScreen && window.showGhisScreen('hospital'); window.ghisLoadDemoHospital(); }); await page.waitForTimeout(3500);
    if (act === 'demoicu') { await page.evaluate(() => { const g = document.getElementById('ghisModal') || document.getElementById('ghisOverlay'); if (window.closeGHIS) window.closeGHIS(); else if (g) g.style.display = 'none'; window.ICU.open(); }); await page.waitForTimeout(1500); }
    await settle(page, 1200); return;
  }
  if (act === 'icupt' || act === 'icuboard') { // made-up ICU patients typed in through the app's own ICU functions
    await page.waitForFunction(() => window.ICU && ICU.ingestPatient && ICU.savePatient, null, { timeout: 20000 }).catch(() => {});
    await page.evaluate((a) => {
      try { localStorage.setItem('smd_icu_groups', '0'); } catch (e) {}
      const P = [
        [{ name: 'Demo Patient A', age: '58', sex: 'M', weight: '70', height: '170', bed: '1', diagnosis: 'Septic shock, pneumonia', icuDay: '3' }, { hr: 112, sbp: 92, dbp: 54, spo2: 93, rr: 26, temp: 38.6 }, { lactate: 3.4, na: 134, k: 4.6, cr: 1.9, hb: 10.2, wbc: 18.4, plt: 142, ph: 7.29, pco2: 38, po2: 72, hco3: 18 }],
        [{ name: 'Demo Patient B', age: '41', sex: 'F', weight: '62', height: '160', bed: '2', diagnosis: 'Diabetic ketoacidosis' }, { hr: 98, sbp: 124, dbp: 76, spo2: 98, rr: 20 }, { na: 131, k: 3.6, cr: 1.1 }],
        [{ name: 'Demo Patient C', age: '67', sex: 'M', weight: '75', height: '172', bed: '3', diagnosis: 'Post-operative, day 1' }, { hr: 82, sbp: 138, dbp: 80, spo2: 97, rr: 16 }, { na: 139, k: 4.1, cr: 0.9 }]];
      P.reverse().forEach((x) => { ICU.reset(); ICU.ingestPatient(x[0]); ICU.ingestMonitor(x[1]); ICU.ingestLabs && ICU.ingestLabs(x[2]); if (x[0].bed === '1' && ICU.ingestInfusion) ICU.ingestInfusion({ drug: 'Noradrenaline', dose: 0.12, unit: 'mcg/kg/min', rateMlHr: 8, source: 'manual' }); ICU.savePatient(); });
      ICU.open();
    }, act);
    await page.waitForTimeout(1200);
    if (act === 'icupt') { await page.evaluate(() => { const c = document.querySelector('#icuRoot .icu-v2-card'); if (c) { const o = c.querySelector('[data-icu-act^="openpt"]') || c; o.click(); } }); await page.waitForTimeout(1200); }
    await settle(page, 1200); return;
  }
  if (act === 'prephome') { await page.waitForFunction(() => window.PREP || window.SMD_openRoute, null, { timeout: 20000 }); await page.evaluate(() => { if (window.PREP && PREP.open) PREP.open(); else SMD_openRoute('prep'); }); await settle(page, 2500, 'homeV2'); return; }
  await page.evaluate((a) => { if (a === 'home') return; const h = document.getElementById('homeV2') || document.body; const b = document.createElement('button'); b.setAttribute('data-act', a); b.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px'; if (a === 'digest' || window.SMD_openRoute.length === undefined) return SMD_openRoute(a); h.appendChild(b); b.click(); b.remove(); }, act);
  await settle(page, 1200, act === 'home' ? '' : 'homeV2');
}
const STATE = `(${function () { const W = innerWidth, H = innerHeight; let f = null; for (const [x, y] of [[W / 2, H / 2], [W / 2, H * .3], [W / 2, H * .75]]) { let c = null; for (let e = document.elementFromPoint(x, y); e && e !== document.body; e = e.parentElement) { if (getComputedStyle(e).position === 'fixed') { const r = e.getBoundingClientRect(); if (r.width > W * .5 && r.height > H * .3) c = e; } } if (c) { f = c; break; } } const l = f || document.body; return { root: l.id || String(l.className).split(' ')[0] || 'body', n: l.querySelectorAll('*').length, t: (l.innerText || '').length, ld: !!document.querySelector('.smd-ld-cover') }; }})()`;
/* Wait until the screen in front stops changing (and, for a module being opened, is no longer Home). */
async function settle(page, ms, leave) {
  await page.waitForTimeout(Math.min(ms, 600)); const end = Date.now() + (leave ? 14000 : 6000); let prev = '', same = 0;
  while (Date.now() < end) {
    const s = await page.evaluate(STATE).catch(() => null); const k = s ? s.root + '|' + s.n + '|' + s.t : '';
    if (s && !s.ld && k === prev && !(leave && s.root === leave) && s.t > 12) { if (++same >= 2) break; } else same = 0;
    prev = k; await page.waitForTimeout(350);
  }
  await page.waitForTimeout(250);
}
/* Drag a real finger up on three columns of the screen: a pane with more below must move. Also: content cut off in a box that cannot scroll. */
const SCROLLERS = `(${function () {
  const W = innerWidth, H = innerHeight, out = []; window.__ts = [];
  const lab = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  for (const fx of [.12, .3, .5, .7, .9]) for (const fy of [.45, .7]) {
    const x = Math.round(W * fx), y = Math.round(H * fy); let sc = null;
    for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) { const c = getComputedStyle(e); if ((/(auto|scroll)/.test(c.overflowY) || e === document.scrollingElement) && e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 120) { sc = e; break; } }
    if (sc && !window.__ts.includes(sc)) { sc.scrollTop = 0; window.__ts.push(sc); out.push({ i: window.__ts.length - 1, x, y, s: lab(sc), ta: (() => { const a = []; for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) { const t = getComputedStyle(e).touchAction; if (t !== 'auto') a.push(lab(e) + ':' + t); } return a.slice(0, 3).join(' '); })() }); }
  }
  const cut = [];
  document.querySelectorAll('*').forEach((e) => { const c = getComputedStyle(e); if (!/hidden|clip/.test(c.overflowY) || e.clientHeight < H * .3 || e.clientWidth < 200 || e.scrollHeight < e.clientHeight + 24) return; if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const r = e.getBoundingClientRect(); if (r.top > H || r.bottom < 0 || r.left > W || r.right < 0) return; const h = document.elementFromPoint(Math.min(W - 2, Math.max(2, r.left + r.width / 2)), Math.min(H - 2, Math.max(2, r.top + r.height / 2))); if (!h || !e.contains(h)) return;
    const lost = [...e.querySelectorAll('button,a,input,p,h2,h3,li,label')].find((b) => { const q = b.getBoundingClientRect(); if (q.height < 8 || q.width < 8 || q.top < r.bottom + 2 || q.left > W || q.right < 0) return false; if (b.checkVisibility && !b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; for (let p = b.parentElement; p && p !== e; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowY) || s.position === 'fixed') return false; } return true; });
    if (lost) cut.push('cut off below and cannot scroll: ' + lab(e) + ' loses "' + (lost.innerText || lost.placeholder || '').trim().slice(0, 40) + '"'); });
  return { out, cut: cut.slice(0, 4) };
}})()`;
async function touchScroll(page) {
  const bad = []; const { out, cut } = await page.evaluate(SCROLLERS); bad.push(...cut);
  const cdp = await page.context().newCDPSession(page);
  for (const o of out) {
    await tap(cdp, { type: 'touchStart', touchPoints: [{ x: o.x, y: o.y }] });
    for (let k = 1; k <= 8; k++) { await tap(cdp, { type: 'touchMove', touchPoints: [{ x: o.x, y: o.y - k * 22 }] }); await page.waitForTimeout(16); }
    await page.waitForTimeout(60); await tap(cdp, { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(250);
    const moved = await page.evaluate((i) => window.__ts[i] ? window.__ts[i].scrollTop : -1, o.i);
    if (moved >= 0 && moved < 20) bad.push(`finger drag does not scroll ${o.s} at ${o.x},${o.y} (moved ${Math.round(moved)}) ${o.ta}`);
  }
  await cdp.detach().catch(() => {}); return bad;
}
async function capture(page, act, path, errs, info) {
  const name = [act, ...path.map((p) => slug(p[0]) + (p[1] ? '~' + p[1] : ''))].join('__');
  const rec = { act, path, name, root: info.root, issues: [], errs: errs.splice(0) };
  const grab = async (suffix) => {
    try {
      await page.evaluate(CHECKER); const a = await page.evaluate('window.__uiAudit()'); const b = await page.evaluate(EXTRA);
      for (const x of [...a.issues, ...b]) if (!rec.issues.some((y) => y.k === x.k && y.s === x.s)) rec.issues.push({ k: x.k, s: x.s, at: suffix || 'top' });
      if (MORE) for (const x of await page.evaluate('window.__more ? window.__more() : []')) rec.issues.push({ k: x.k, s: x.s, at: suffix || 'top' });
      if (!suffix) for (const v of await page.evaluate(VARS)) rec.issues.push({ k: 'var', s: v, at: 'top' });
    } catch (e) { rec.errs.push('check: ' + String(e.message).slice(0, 120)); }
    if (ONLYBAD && !rec.issues.some((x) => x.at === (suffix || 'top') && !/var|truncated|tiny|ghost|contrast|offshadow/.test(x.k))) return;
    await page.evaluate(CHROME_BITS).catch(() => {});
    await page.screenshot({ path: join(OUT, `${name}${suffix}.jpg`), type: 'jpeg', quality: DPR > 1 ? 88 : 72, animations: 'disabled' }).catch((e) => rec.errs.push('shot: ' + String(e.message).slice(0, 80)));
    await page.evaluate(() => document.getElementById('__uicbar')?.remove()).catch(() => {});
  };
  await grab('');
  const scrolled = await page.evaluate(() => { let sc = null; for (let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); e; e = e.parentElement) { const c = getComputedStyle(e); if ((/(auto|scroll)/.test(c.overflowY) || e === document.scrollingElement) && e.scrollHeight > e.clientHeight + 60) { sc = e; break; } } if (!sc) return 0; window.__sc = sc; const from = sc.scrollTop; sc.scrollTop = Math.min(sc.scrollHeight, from + innerHeight * 0.72); return sc.scrollHeight / sc.clientHeight; }).catch(() => 0);
  if (scrolled) {
    await page.waitForTimeout(300); await grab('@s');
    if (scrolled > 2.4 || path.length === 0) { await page.evaluate(() => { window.__sc.scrollTop = window.__sc.scrollHeight; }).catch(() => {}); await page.waitForTimeout(300); await grab('@end'); }
    await page.evaluate(() => { window.__sc.scrollTop = 0; }).catch(() => {});
  }
  if (process.env.TOUCH) { try { for (const x of await touchScroll(page)) rec.issues.push({ k: 'noscroll', s: x, at: 'touch' }); } catch (e) { rec.errs.push('touch: ' + String(e.message).slice(0, 80)); } }
  if (MORE) { for (const x of (page.__behind || []).splice(0)) rec.issues.push({ k: 'behind', s: x, at: 'press' }); await extra(page, rec, grab).catch((e) => rec.errs.push('extra: ' + String(e.message).slice(0, 120))); }
  report.push(rec); return rec;
}
// Chrome can hold back the answer to a touch for as long as no new frame is drawn, so the answer is not waited for.
async function tap(c, a) { const p = c.send('Input.dispatchTouchEvent', a).catch(() => {}); await Promise.race([p, new Promise((r) => setTimeout(r, WORKERS === 1 ? 500 : 14))]); }
async function extra(page, rec, grab) {
  const root = async () => { const s = await page.evaluate(STATE).catch(() => null); return s ? s.root : ''; };
  // sliders: a finger drags each one a third of its length
  const sl = await page.evaluate('window.__sliders()'); const cdp = await page.context().newCDPSession(page);
  for (const o of sl) { const key = 'sl' + o.n; if (kbSeen.has(key)) continue; kbSeen.add(key); const d = Math.min(140, (o.vert ? o.h : o.w) * .35) * o.dir, at = (k) => ({ x: o.vert ? o.x : o.x + d * k / 8, y: o.vert ? o.y - d * k / 8 : o.y });
    await tap(cdp, { type: 'touchStart', touchPoints: [at(0)] }); for (let k = 1; k <= 8; k++) { await tap(cdp, { type: 'touchMove', touchPoints: [at(k)] }); await page.waitForTimeout(16); } await tap(cdp, { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(150);
    const v = await page.evaluate(`window.__slv(${o.i})`); if (v !== null && v === o.v) rec.issues.push({ k: 'deadslider', s: o.n + ' stays at ' + v, at: 'touch' }); }
  await cdp.detach().catch(() => {});
  const r0 = await root();
  // turn the iPad with the same screen (and any open box) in front
  if (!process.env.NOTURN && SW === W) { await page.setViewportSize({ width: H, height: W }); await page.waitForTimeout(700); const r1 = await root(); await grab('@turn'); if (r1 !== r0) rec.issues.push({ k: 'turnlost', s: r0 + ' became ' + r1, at: 'turn' });
    for (const x of await page.evaluate('window.__front ? window.__front(null) : []')) rec.issues.push({ k: 'behind', s: 'after turning: ' + x, at: 'turn' });
    await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(450); const r2 = await root(); if (r2 !== r0) rec.issues.push({ k: 'turnlost', s: r0 + ' became ' + r2 + ' after turning back', at: 'turn' }); }
  // the keyboard: the web view gets shorter; the field and the screen's last button must stay reachable
  const inp = await page.evaluate(() => { const E = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]):not([type=date]):not([type=time]):not([type=datetime-local]),textarea'; const l = [...document.querySelectorAll(E)].filter((e) => { const r = e.getBoundingClientRect(); if (r.width < 40 || r.top < 0 || r.bottom > innerHeight || e.readOnly || e.disabled) return false; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && (h === e || e.parentElement.contains(h)); }); const e = l[l.length - 1]; if (!e) return null; window.__kb = e; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, n: (e.id || e.className || e.placeholder || '').slice(0, 50) }; });
  if (inp && !kbSeen.has('kb' + rec.act + inp.n)) { kbSeen.add('kb' + rec.act + inp.n);
    await page.evaluate(() => window.__kb.focus()); const kh = W > H ? H - 398 : H - 320; await page.setViewportSize({ width: W, height: kh }); await page.waitForTimeout(900);
    const k = await page.evaluate(() => { const e = window.__kb, o = []; if (!e.isConnected) return o; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(Math.max(1, r.left + r.width / 2), Math.min(innerHeight - 2, Math.max(1, r.top + r.height / 2))); if (r.top < 0 || r.bottom > innerHeight + 2) o.push('the field is out of view at ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ' of ' + innerHeight); else if (!h || !(h === e || (e.parentElement && e.parentElement.contains(h)))) o.push('the field is covered by ' + (h ? h.id || String(h.className).slice(0, 40) : '?')); return o; });
    for (const x of k) rec.issues.push({ k: 'keyboard', s: x + ': ' + inp.n, at: 'kbd' }); if (k.length) await grab('@kbd');
    await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(350); }
}
async function press(page, l, n) { if (!MORE) return page.evaluate(PRESS(l, n)); await page.evaluate('window.__bf = new Set(window.__boxes ? window.__boxes() : [])').catch(() => {}); const ok = await page.evaluate(PRESS(l, n)); if (ok) { await page.waitForTimeout(700); const b = await page.evaluate('window.__front && window.__bf ? window.__front(window.__bf) : []').catch(() => []); page.__behind = (page.__behind || []).concat(b); } return ok; }
async function runAct(act) {
  const errs = []; let { ctx, page } = await boot(errs, act); const t0 = Date.now(); let n = 0; const seen = new Set();
  const fresh = async (path) => {
    await load(page, act === 'welcome'); await openAct(page, act);
    for (const [l, k] of path) { const ok = await press(page, l, k); if (!ok) return false; await settle(page, 800); }
    return true;
  };
  try {
    if (PLAN) { for (const path of PLAN[act] || []) { try { const ok = await fresh(path); const info = await page.evaluate(CANDS); const r = await capture(page, act, path, errs, info); if (!ok) r.missed = true; } catch (e) { report.push({ act, path, failed: String(e.message).slice(0, 200) }); } } }
    else {
      await fresh([]); let base = await page.evaluate(CANDS); for (let k = 0; k < 5 && base.cands.length < 2; k++) { await page.waitForTimeout(1200); base = await page.evaluate(CANDS); } seen.add(base.sig); await capture(page, act, [], errs, base); n++; if (page.__hung) { report.push({ act, path: [], name: act, hung: page.__hung, issues: [] }); await ctx.close().catch(() => {}); ({ ctx, page } = await boot(errs, act)); }
      let queue = base.cands.map((c) => [[c.label, c.n]]); let clean = n === 1 && !report.some((r) => r.act === act && r.hung);
      while (queue.length && n < CAP && Date.now() - T0 < BUDGET && Date.now() - t0 < ACTCAP) {
        const path = queue.shift();
        try {
          // Tabs of the same screen can be pressed in place; otherwise start again from the module's first screen.
          let ok = false; const par = path.slice(0, -1), last = path[path.length - 1];
          const here = clean && par.length === 0 ? true : false;
          if (here) ok = await press(page, last[0], last[1]); if (ok) await settle(page, 800);
          if (!ok) ok = await fresh(path);
          if (!ok) { clean = false; continue; }
          const info = await page.evaluate(CANDS); clean = info.root === base.root && info.cands.length > 2;
          if (seen.has(info.sig)) continue; seen.add(info.sig);
          await capture(page, act, path, errs, info); n++; if (page.__hung) throw new Error(page.__hung);
          if (act === 'home' || act === 'alltools' || act === 'hospital') { clean = false; continue; }
          if (path.length < DEPTH) { const old = new Set(base.cands.map((c) => c.label)); const kinds = {}; const next = info.cands.filter((c) => !old.has(c.label)).filter((c) => (kinds[c.k] = (kinds[c.k] || 0) + 1) <= (c.isTab ? 5 : 1)).slice(0, 5).map((c) => [...path, [c.label, c.n]]); queue = queue.concat(next); }
          if (info.root !== base.root) clean = false;
        } catch (e) { clean = false; errs.push('step ' + JSON.stringify(path) + ': ' + String(e.message).slice(0, 100)); if (page.__hung) report.push({ act, path, name: act, hung: page.__hung, issues: [] }); if (page.isClosed() || page.__hung) { await ctx.close().catch(() => {}); ({ ctx, page } = await boot(errs, act)); } }
      }
      if (queue.length) report.push({ act, left: queue.length });
    }
  } catch (e) { report.push({ act, failed: String(e.message).slice(0, 300), errs }); }
  writeFileSync(join(OUT, `report-${si}.json`), JSON.stringify({ mode: MODE, report }, null, 0));
  const tab = await page.evaluate(() => document.documentElement.classList.contains('smd-tablet')).catch(() => '?');
  await ctx.close().catch(() => {});
  console.log(`${act}: ${process.env.TOUCH ? 'tablet=' + tab + ' ' : ''}${n} screens, ${Math.round((Date.now() - t0) / 1000)}s`);
}
if (process.env.PROBE) { await (await import(process.env.PROBE)).default({ acts, boot, load, openAct, settle, browser, OUT, MODE, W, H, DARK, CHROME_BITS, join }).catch((e) => console.log('PROBE FAILED', e)); await browser.close(); server.close(); process.exit(0); }
const q = acts.slice(); await Promise.all(Array.from({ length: WORKERS }, async () => { while (q.length) { const a = q.shift(); await runAct(a); } }));
await browser.close(); server.close();
writeFileSync(join(OUT, `report-${si}.json`), JSON.stringify({ mode: MODE, report }, null, 0));
console.log('done', report.length, Math.round((Date.now() - T0) / 1000) + 's'); process.exit(0);
