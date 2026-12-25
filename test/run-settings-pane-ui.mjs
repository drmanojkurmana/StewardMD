/* test/run-settings-pane-ui.mjs — Real-browser check that every Settings row opens beside the list on iPad, and of
 * the classic Settings look.
 *
 * Owner 2026-12-17 (iPad Settings screenshot, an arrow from every row into the right pane, "all should open here
 * itself"): "Fix setting page to look classic premium abd non vibe coded and all should open by side".
 *
 * iPad (html.smd-tablet, 768 px and wider), light and dark:
 *   - every row in the list opens its page in the right pane: either a Settings page, or the module's own page placed
 *     over the pane (left edge at the list's right edge, full height). The list stays in view, takes taps, never steps
 *     back or dims, and the row is marked as open.
 *   - Appearance and Experimental features (they work offline) must open in the pane.
 *   - a page opened from inside a pane page (Notifications > Choose what you get, About > Privacy) opens in the pane
 *     with a Back button; Back returns to the page under it.
 *   - another row replaces what the pane shows; Escape closes the pane page first, then Settings.
 *   - Apple look (owner 2026-12-17, screenshots of the iPhone's own Settings: "Should look ditto same to same in dark
 *     mode and light mode"): large "Settings" title, coloured icon tiles with white glyphs, 26 px card corners, iOS
 *     switches (green when on), a top card on each page, the open row filled with iOS blue; no text cut on any page.
 * Phone: nothing changes, rows still slide in full screen over Settings.
 * Kill switches: smd_settings_pane=0 (iPad rows cover the screen again), smd_settings_look=classic (line-icon look).
 *
 * Usage:
 *   node test/run-settings-pane-ui.mjs
 *   SMALL_SHOTS=1 SHOT_DIR=/path/to/out node test/run-settings-pane-ui.mjs
 *   BEFORE_ROOT=/path/to/main SHOT_DIR=/path/to/out node test/run-settings-pane-ui.mjs   (pictures of main, no checks)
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
const USER_DIR = `/tmp/settings-pane-chrome-${process.pid}`;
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
const ok = (pass, label) => { if (BEFORE) return; console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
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
  { name: 'ipad-1180x820', width: 1180, height: 820 },
  { name: 'ipad-768x1024', width: 768, height: 1024 },
  { name: 'ipad-1366x1024', width: 1366, height: 1024 }
];
const PHONES = [{ name: 'phone-393x852', width: 393, height: 852 }];

async function boot(size) {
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
const TIDY = `(document.querySelector('#sbrSettings [data-sset="close"]')?.click(), document.getElementById('sbrSettings')?.remove(),
  document.getElementById('hvSheet')?.classList.contains('on') && document.getElementById('hvScrim')?.click(),
  ['sbrExperimental', 'smdaw-ov'].forEach(k => document.getElementById(k)?.remove()), window.SMD_PROFILE_SETUP?.close?.(), 1)`;
async function openSettings() {
  await ev(TIDY); await sleep(600);
  await ev(`(window.SMD_openSettings(), 1)`);
  const opened = await until(`!!document.querySelector('#sbrSettings .sv2-page')`, 4000);
  await sleep(600);
  return opened;
}
async function closeSettings() {
  await ev(`(document.querySelector('#sbrSettings [data-sset="close"]')?.click(), document.getElementById('sbrSettings')?.remove(), 1)`);
  await sleep(700);
}
const click = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);

/* Where things are after a row was tapped. */
const STATE = `(() => {
  const ov = document.querySelector('#sbrSettings'); if (!ov) return { gone: true };
  const root = ov.querySelector('.sv2-root'), rr = root.getBoundingClientRect(), x = Math.round(rr.right);
  const shown = (n) => { const cs = getComputedStyle(n); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.5 && n.getClientRects().length > 0; };
  const hosted = [...document.querySelectorAll('body > .sv2-inpane')].filter(n => shown(n) && (n.id !== 'hvSheet' || n.classList.contains('on'))).map(n => {
    const r = n.getBoundingClientRect();
    const back = n.querySelector('.sbr-push-back,[data-sexp="close"]');
    return { id: n.id || String(n.className).split(' ')[0], l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), sub: n.hasAttribute('data-sv2-sub'),
      back: !!back && back.getClientRects().length > 0 && getComputedStyle(back).visibility !== 'hidden' };
  });
  const probe = [0.3, 0.55, 0.8].map(f => { const h = document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height * f); return !!(h && h.closest('#sbrSettings .sv2-root')); });
  const mid = document.elementFromPoint(x + (innerWidth - x) / 2, innerHeight / 2);
  const midIn = !mid ? 'none' : mid.closest('.sv2-inpane') ? 'hosted' : mid.closest('#sbrSettings .sv2-page:not(.sv2-root)') ? 'page' : ((mid.closest('[id]') || {}).id || mid.tagName);
  const pages = [...ov.querySelectorAll('.sv2-page:not(.sv2-root)')].map(p => p.getAttribute('data-sv2-page'));
  return { x, w: innerWidth, h: innerHeight, hosted, listOk: probe.every(Boolean), under: ov.classList.contains('sbr-under'), dim: !!document.querySelector('#sbrDim.on'),
    sel: [...ov.querySelectorAll('.sv2-root .sv2-sel')].map(b => b.getAttribute('data-sv2-go') || b.getAttribute('data-sbr-act')), midIn, pages };
})()`;
const inPane = (s) => s.hosted.length > 0 && s.hosted.every(h => Math.abs(h.l - s.x) <= 2 && Math.abs(h.r - s.w) <= 2 && h.t <= 1 && Math.abs(h.b - s.h) <= 2);
const CUT = `(() => {
  const ov = document.querySelector('#sbrSettings'); const bad = [];
  ov.querySelectorAll('.sv2-page:not(.sv2-under)').forEach((pg) => {
    const pr = pg.getBoundingClientRect();
    pg.querySelectorAll('.sv2-title,.sv2-val,.sv2-pname,.sv2-pmail,.sv2-gh,.sv2-nav-t,.sv2-badge,.sv2-sub').forEach((el) => {
      const r = el.getBoundingClientRect(); if (!r.width) return;
      if (el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + el.textContent.trim().slice(0, 40));
      if (r.right > pr.right + 0.5 || r.left < pr.left - 0.5) bad.push('off pane: ' + el.textContent.trim().slice(0, 40));
    });
  });
  return bad;
})()`;
// Owner 2026-12-17 ("A and when scrolled bring it down"): search under the title at the top, floating at the
// bottom of the screen once the list scrolls, back under the title at the top again.
const SEARCH_AT = (y) => `(() => {
  const pg = document.querySelector('#sbrSettings .sv2-root'), s = pg && pg.querySelector('.sv2-search');
  if (!pg || !s) return { err: 'no search' };
  if (pg.scrollHeight - pg.clientHeight < ${y} + 20) return { skip: true };
  pg.scrollTop = ${y}; pg.dispatchEvent(new Event('scroll'));
  return { ok: true };
})()`;
const SEARCH_POS = `(() => {
  const pg = document.querySelector('#sbrSettings .sv2-root'), s = pg.querySelector('.sv2-search'), r = s.getBoundingClientRect(), pr = pg.getBoundingClientRect();
  return { float: pg.classList.contains('sv2-sfloat'), top: Math.round(r.top), gapBottom: Math.round(innerHeight - r.bottom), inside: r.left >= pr.left - 0.5 && r.right <= pr.right + 0.5, h: Math.round(r.height) };
})()`;
async function checkSearchFloat(tag) {
  const st = await ev(SEARCH_AT(320));
  if (st.skip) { ok(true, `${tag}: list too short to scroll, search stays under the title`); return; }
  await sleep(500);
  const down = await ev(SEARCH_POS);
  ok(down.float && down.gapBottom >= 0 && down.gapBottom <= 60 && down.inside, `${tag}: scrolled, search floats at the bottom (${JSON.stringify(down)})`);
  await shot(`${tag}-scrolled`);
  await ev(SEARCH_AT(0)); await sleep(400);
  const up = await ev(SEARCH_POS);
  ok(!up.float && up.top < 260, `${tag}: back at the top, search returns under the title (${JSON.stringify(up)})`);
}
const LOOK = `(() => {
  const ov = document.querySelector('#sbrSettings');
  const tile = ov.querySelector('.sv2-root .sv2-row .sv2-tile'), title = ov.querySelector('.sv2-root .sv2-title');
  const sel = ov.querySelector('.sv2-root .sv2-sel .sv2-title');
  const big = ov.querySelector('.sv2-root .sv2-large'), card = ov.querySelector('.sv2-root .sv2-card');
  const selRow = ov.querySelector('.sv2-root .sv2-row.sv2-sel'), sw = ov.querySelector('.sv2-page .sbr-sw.on');
  const hero = [...ov.querySelectorAll('.sv2-page:not(.sv2-root) .sv2-hero-t')].pop();
  return { apple: ov.classList.contains('sv2-apple'), tileBg: tile ? getComputedStyle(tile).backgroundColor : '', font: title ? getComputedStyle(title).fontFamily : '',
    selInk: sel ? getComputedStyle(sel).color : '', selBg: selRow ? getComputedStyle(selRow).backgroundColor : '',
    big: big ? big.textContent + ' ' + getComputedStyle(big).fontSize + ' ' + getComputedStyle(big).fontWeight : '',
    radius: card ? getComputedStyle(card).borderTopLeftRadius : '', sw: sw ? getComputedStyle(sw).backgroundColor : '', hero: hero ? hero.textContent : '' };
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
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem("smd_onboarding_tour","0");localStorage.setItem("smd_ob2_pre_done","1");localStorage.setItem("smd_ob2_returning","1");localStorage.setItem("smd_consent","1");localStorage.setItem("smd_sso","0");localStorage.setItem("smd_applock_method","none");localStorage.setItem("stewardmd_account",JSON.stringify({type:"google",name:"Dr Test Tablet",email:"qa@example.test"}));["smd_settings_v2","smd_settings_split","smd_settings_pane","smd_settings_classic","smd_settings_look","smd_settings_tint"].forEach(function(k){localStorage.removeItem(k)})}catch(e){}` });

  /* ---------- iPad ---------- */
  for (const size of TABLETS) {
    await boot(size);
    ok(await ev(`document.documentElement.classList.contains('smd-tablet')`), `${size.name}: runs as a tablet`);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      ok(await openSettings(), `${tag}: Settings opens`);
      const s0 = await ev(STATE);
      ok(s0.pages.length === 1 && s0.listOk, `${tag}: list on the left, one page on the right (${JSON.stringify({ pages: s0.pages, listOk: s0.listOk })})`);
      const look = await ev(LOOK);
      ok(look.apple, `${tag}: Apple look is on`);
      ok(/^-apple-system/.test(look.font), `${tag}: rows use the Apple system typeface (SF Pro on the iPad) (${look.font.slice(0, 40)})`);
      ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(look.tileBg), `${tag}: icons sit on coloured tiles (${look.tileBg})`);
      ok(look.big === 'Settings 28px 700', `${tag}: large bold Settings title (${look.big})`);
      ok(look.radius === '16px', `${tag}: cards have the agreed corners, owner 2026-12-25 (${look.radius})`);
      ok(look.selBg === (dark ? 'rgb(10, 132, 255)' : 'rgb(0, 122, 255)') && look.selInk === 'rgb(255, 255, 255)', `${tag}: the open row is iOS blue with white text (${look.selBg} / ${look.selInk})`);
      ok(look.sw === (dark ? 'rgb(48, 209, 88)' : 'rgb(52, 199, 89)'), `${tag}: switches that are on are iOS green (${look.sw})`);
      ok(look.hero === 'General', `${tag}: the General page opens with its top card (${look.hero})`);
      const cut0 = await ev(CUT);
      ok(cut0.length === 0, `${tag}: no cut text in the list or General (${cut0.slice(0, 4).join(' | ')})`);
      await shot(`${tag}-settings`);
      await checkSearchFloat(tag);

      /* Every row in the list. */
      const rows = await ev(`[...document.querySelectorAll('#sbrSettings .sv2-root [data-sv2-go], #sbrSettings .sv2-root [data-sbr-act]')].map(b => ({ go: b.getAttribute('data-sv2-go'), act: b.getAttribute('data-sbr-act') }))`);
      ok(rows.length >= 8, `${tag}: ${rows.length} rows in the list`);
      for (const r of rows) {
        const id = r.go || r.act;
        await click(`#sbrSettings .sv2-root [${r.go ? 'data-sv2-go' : 'data-sbr-act'}="${id}"]`);
        await sleep(r.go ? 700 : 1900);
        const s = await ev(STATE);
        if (s.gone) { ok(false, `${tag}: ${id}: Settings stayed open (it closed)`); await openSettings(); continue; }
        if (r.go) {
          ok(s.pages.length === 1 && s.pages[0] === id && !s.hosted.length && s.listOk && s.sel.join() === id, `${tag}: ${id}: its page fills the right pane (${JSON.stringify({ pages: s.pages, hosted: s.hosted.length, sel: s.sel })})`);
          const cut = await ev(CUT);
          ok(cut.length === 0, `${tag}: ${id}: no cut text (${cut.slice(0, 4).join(' | ')})`);
        } else if (s.hosted.length) {
          ok(inPane(s), `${tag}: ${id}: opens beside the list (${JSON.stringify(s.hosted)} pane from ${s.x})`);
          ok(s.listOk && !s.under && !s.dim, `${tag}: ${id}: the list stays in view and takes taps (${JSON.stringify({ listOk: s.listOk, under: s.under, dim: s.dim })})`);
          ok(s.sel.join() === id, `${tag}: ${id}: its row is marked as open (${s.sel.join()})`);
          ok(s.hosted.every(h => !h.back), `${tag}: ${id}: no Back button on a page opened from the list`);
        } else {
          /* Nothing opened here (it needs a sign-in or the network): it must not cover the list either. */
          console.log(`NOTE ${tag}: ${id}: opened nothing in this test page (${s.midIn})`);
          ok(s.listOk && !s.under && (s.midIn === 'page'), `${tag}: ${id}: nothing covers the list or the pane (${JSON.stringify({ listOk: s.listOk, under: s.under, midIn: s.midIn })})`);
        }
        if (['appearance', 'experimental'].includes(id)) ok(inPane(s), `${tag}: ${id} opens in the right pane`);
        if (/^(appearance|experimental|profile|aiusage)$/.test(id) && /1180x820/.test(size.name)) await shot(`${tag}-${id}`);
        if (BEFORE && !r.go) { await openSettings(); }   // main: the page covered the list, start again from a clean list
      }

      /* Another row replaces the pane; Escape closes the pane page first. */
      await click('#sbrSettings .sv2-root [data-sbr-act="appearance"]'); await sleep(1900);
      await click('#sbrSettings .sv2-root [data-sbr-act="experimental"]'); await sleep(1900);
      let s = await ev(STATE);
      ok(s.hosted.length === 1 && s.hosted[0].id === 'sbrExperimental', `${tag}: another row replaces what the pane shows (${JSON.stringify(s.hosted.map(h => h.id))})`);
      await click('#sbrSettings .sv2-root [data-sv2-go="general"]'); await sleep(900);
      s = await ev(STATE);
      ok(!s.hosted.length && s.pages.join() === 'general' && s.sel.join() === 'general', `${tag}: a Settings row clears it again (${JSON.stringify({ hosted: s.hosted.length, pages: s.pages, sel: s.sel })})`);
      await click('#sbrSettings .sv2-root [data-sbr-act="appearance"]'); await sleep(1900);
      await ev(`(document.querySelector('#sbrSettings .sv2-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`);
      await sleep(900);
      s = await ev(STATE);
      ok(!s.gone && !s.hosted.length, `${tag}: Escape closes the pane page and keeps Settings open (${JSON.stringify({ gone: !!s.gone, hosted: s.hosted && s.hosted.length })})`);

      /* A page opened from inside a pane page has Back, and Back returns to that page. */
      for (const [page, act] of [['notifications', 'notifprefs'], ['about', 'privacy']]) {
        await click(`#sbrSettings .sv2-root [data-sv2-go="${page}"]`); await sleep(800);
        const has = await click(`#sbrSettings .sv2-page[data-sv2-page="${page}"] [data-sbr-act="${act}"]`);
        if (!has) { console.log(`NOTE ${tag}: ${page} has no ${act} row here`); continue; }
        await sleep(1900);
        s = await ev(STATE);
        if (page === 'notifications' && /1180x820/.test(size.name) && BEFORE) { await shot(`${tag}-${page}-${act}`); await openSettings(); continue; }
        if (!s.hosted.length) { console.log(`NOTE ${tag}: ${page} > ${act} opened nothing in this test page`); ok(s.listOk && s.midIn === 'page', `${tag}: ${page} > ${act}: nothing covers the list`); continue; }
        ok(inPane(s) && s.listOk && !s.under, `${tag}: ${page} > ${act} opens in the pane (${JSON.stringify(s.hosted)})`);
        ok(s.hosted.some(h => h.sub && h.back), `${tag}: ${page} > ${act} has a Back button`);
        ok(s.sel.join() === page, `${tag}: ${page} stays marked while ${act} is open (${s.sel.join()})`);
        if (page === 'notifications' && /1180x820/.test(size.name)) await shot(`${tag}-${page}-${act}`);
        await click('body > .sv2-inpane[data-sv2-sub] .sbr-push-back'); await sleep(1000);
        s = await ev(STATE);
        ok(!s.hosted.length && s.pages.join() === page, `${tag}: Back returns to ${page} (${JSON.stringify({ hosted: s.hosted.length, pages: s.pages })})`);
      }
      await closeSettings();
      ok(await ev(`!document.querySelector('body > .sv2-inpane') && !document.documentElement.classList.contains('sv2-hosting') && !(document.getElementById('hvSheet') || {}).classList?.contains('on')`), `${tag}: closing Settings leaves nothing behind`);
    }
    if (BEFORE) continue;
    /* Kill switches */
    await ev(`(localStorage.setItem('smd_settings_pane', '0'), localStorage.setItem('smd_settings_classic', '0'), 1)`);
    await setTheme(false);
    await openSettings();
    await click('#sbrSettings .sv2-root [data-sbr-act="appearance"]'); await sleep(1900);
    const k = await ev(`(() => { const sh = document.getElementById('hvSheet'); const r = sh && sh.classList.contains('on') ? sh.getBoundingClientRect() : null; return { l: r ? Math.round(r.left) : -1, classic: document.querySelector('#sbrSettings').classList.contains('sv2-classic'), inpane: !!document.querySelector('.sv2-inpane') }; })()`);
    ok(k.l === 0 && !k.inpane, `${size.name}: smd_settings_pane=0 opens Appearance over the whole screen again (${JSON.stringify(k)})`);
    ok(!k.classic, `${size.name}: smd_settings_classic=0 brings back the old look`);
    await closeSettings();
    await ev(`(localStorage.removeItem('smd_settings_pane'), localStorage.removeItem('smd_settings_classic'), 1)`);

    /* A larger and a smaller Display size zoom the page (documentElement.style.zoom); the Display sheet takes that zoom
       back out, Experimental and Profile do not. Every hosted page must still start exactly at the list's edge. */
    if (!/1180x820/.test(size.name)) continue;
    for (const fontScale of [1.2, 0.9]) {
      await ev(`(localStorage.setItem('smd_display_v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('smd_display_v1') || '{}'), { fontScale: ${fontScale}, autoFit: false }))), 1)`);
      await boot(size);
      const z = await ev(`document.documentElement.style.zoom || '1'`);
      await openSettings();
      for (const id of ['appearance', 'experimental']) {
        await click(`#sbrSettings .sv2-root [data-sbr-act="${id}"]`); await sleep(1900);
        const s = await ev(STATE);
        ok(inPane(s), `${size.name} Display size ${fontScale} (page zoom ${z}): ${id} starts at the list's edge (${JSON.stringify(s.hosted)} pane from ${s.x})`);
      }
      await closeSettings();
    }
    await ev(`(localStorage.removeItem('smd_display_v1'), 1)`);
  }

  /* ---------- Phone: unchanged slide-in pages ---------- */
  for (const size of PHONES) {
    await boot(size);
    ok(await ev(`!document.documentElement.classList.contains('smd-tablet')`), `${size.name}: runs as a phone`);
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      ok(await openSettings(), `${tag}: Settings opens`);
      const look = await ev(LOOK);
      ok(look.apple && !/rgba\(0, 0, 0, 0\)|transparent/.test(look.tileBg) && look.big === 'Settings 28px 700', `${tag}: Apple look on the phone too (${look.tileBg} / ${look.big})`);
      const cut = await ev(CUT);
      ok(cut.length === 0, `${tag}: no cut text in the list (${cut.slice(0, 4).join(' | ')})`);
      await shot(`${tag}-settings`);
      await checkSearchFloat(tag);
      await click('#sbrSettings [data-sv2-go="notifications"]'); await sleep(800);
      ok(await ev(`document.querySelectorAll('#sbrSettings .sv2-page').length === 2`), `${tag}: Notifications slides in over the list`);
      await shot(`${tag}-notifications`);
      await click('#sbrSettings .sv2-page:last-child [data-sv2-back]'); await sleep(700);
      await click('#sbrSettings [data-sv2-go="general"]'); await sleep(800);
      ok(await ev(`[...document.querySelectorAll('#sbrSettings .sv2-page')].pop().querySelector('.sv2-hero-t')?.textContent === 'General'`), `${tag}: General opens with its top card`);
      const bare = await ev(`[...[...document.querySelectorAll('#sbrSettings .sv2-page')].pop().querySelectorAll('.sv2-card>:is(.sv2-row,.sbr-tg)')].filter(r => !r.querySelector(':scope>.sv2-tile')).map(r => r.textContent.trim().slice(0, 30))`);
      ok(Array.isArray(bare) && !bare.length, `${tag}: every General row has its colour tile (${JSON.stringify(bare)})`);
      await shot(`${tag}-general`);
      await click('#sbrSettings .sv2-page:last-child [data-sv2-back]'); await sleep(700);
      await click('#sbrSettings .sv2-root [data-sbr-act="appearance"]'); await sleep(1900);
      const p = await ev(`(() => { const sh = document.getElementById('hvSheet'); const r = sh && sh.classList.contains('on') ? sh.getBoundingClientRect() : null; return { l: r ? Math.round(r.left) : -1, w: r ? Math.round(r.width) : 0, inpane: !!document.querySelector('.sv2-inpane') }; })()`);
      ok(p.l === 0 && p.w === size.width && !p.inpane, `${tag}: Appearance still opens full screen on the phone (${JSON.stringify(p)})`);
      await closeSettings();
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
