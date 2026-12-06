/* FASTUP 1.3 antibiogram on open (smd_fastup_abgopen) in the real app (Playwright Chromium, phone size).
 *   flag off: the bundle loads ~2.5 s after launch, as before;
 *   flag on, signed in, no antibiogram-backed profile, never used: not loaded at launch;
 *     ASP.open() waits for it, then opens with every institution in the profile picker (same list as flag off);
 *     ABG.open() the same; once used, the next launch preloads it when idle (~8 s), not at 2.5 s;
 *   flag on, first run (nobody signed in): loads at launch, as before.
 * USAGE: node test/run-fastup-abgopen-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9003;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const CLEAR = () => ['introPoster','splash','accountGate','introOverlay','smdBootSplash','disclaimerModal'].forEach(k => document.getElementById(k)?.remove());
const loaded = () => !!(window.ABG_STORE && ABG_STORE.loaded());
async function launch(ctx, qs) {
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 200000 });
  await p.waitForFunction(() => window.ASP && window.ABG && window.ABG_STORE, null, { timeout: 60000 });
  await p.waitForTimeout(6000); await p.evaluate(CLEAR);
  return { p, errs };
}
async function context(signedIn) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  if (signedIn) await ctx.addInitScript(() => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('stewardmd_account', '{"email":"t@example.org"}'); localStorage.setItem('__seeded', '1'); } });
  return ctx;
}
const picker = () => { const s = document.getElementById('aspRegionSel'); return s ? s.options.length : -1; };
try {
  // flag off
  let ctx = await context(true); let { p } = await launch(ctx, 'fastupabgopen=0');
  ok(await p.evaluate(loaded), 'flag off: loaded after launch');
  await p.evaluate(() => ASP.open('PYELONEPHRITIS')); await p.waitForTimeout(1200);
  const offN = await p.evaluate(picker);
  await ctx.close();

  // flag on, signed in, never used
  ctx = await context(true); ({ p } = await launch(ctx, 'fastupabgopen=1'));
  ok(!(await p.evaluate(loaded)), 'flag on, signed in, not used before: NOT loaded 6 s after launch');
  await p.evaluate(() => ASP.open('PYELONEPHRITIS'));
  await p.waitForFunction(() => document.getElementById('aspRegionSel'), null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(800);
  ok(await p.evaluate(loaded), 'ASP.open() loaded the antibiogram before opening');
  const onN = await p.evaluate(picker);
  ok(onN > 1 && onN === offN, `profile picker lists the same profiles as flag off (${onN} vs ${offN})`);
  ok(await p.evaluate(() => localStorage.getItem('smd_abg_used') === '1'), 'use is remembered on this device');
  await p.close();
  ({ p } = await launch(ctx, 'fastupabgopen=1'));
  ok(!(await p.evaluate(loaded)), 'next launch after use: still not loaded 6 s in (off the startup path)');
  await p.waitForFunction(() => window.ABG_STORE.loaded(), null, { timeout: 15000 }).catch(() => {});
  ok(await p.evaluate(loaded), 'next launch after use: preloaded once the app is idle');
  await ctx.close();

  // flag on, antibiogram screen
  ctx = await context(true); ({ p } = await launch(ctx, 'fastupabgopen=1'));
  ok(!(await p.evaluate(loaded)), 'flag on, fresh device: not loaded at launch');
  await p.evaluate(() => ABG.open());
  await p.waitForFunction(() => { const r = document.getElementById('abgOverlay'); return r && r.classList.contains('on'); }, null, { timeout: 20000 }).catch(() => {});
  ok(await p.evaluate(() => { const r = document.getElementById('abgOverlay'); return !!r && r.classList.contains('on'); }) && await p.evaluate(loaded), 'ABG.open() waits for the data, then the antibiogram screen opens');
  await ctx.close();

  // flag on, first run
  ctx = await context(false); let r = await launch(ctx, 'fastupabgopen=1');
  ok(await r.p.evaluate(loaded), 'flag on, first run (not signed in): loaded at launch, as before');
  ok(r.errs.length === 0, 'no page errors' + (r.errs.length ? ': ' + r.errs[0].slice(0, 140) : ''));
  await ctx.close();
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
