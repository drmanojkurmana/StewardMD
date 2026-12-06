/* FASTUP 1.2 Code Blue in the real app (Playwright Chromium, phone size).
 *   flag off: the 11 Code Blue scripts load at boot, as before;
 *   flag on (?fastuplazy=1): none at boot; CodeBlueLive.open() loads them in order and opens Code Blue (stub replaced);
 *   flag on, no tap: the idle warm-up loads them a few seconds after launch, so a first open is instant.
 * USAGE: node test/run-fastup-codeblue-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9001;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const N = `document.querySelectorAll('script[src^="/codeblue"]').length`;
async function page(qs) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 200000 });
  return { p, errs };
}
try {
  { const { p } = await page('fastuplazy=0'); await p.waitForTimeout(500);
    ok(await p.evaluate(N) === 11, `flag off: 11 Code Blue scripts at boot (${await p.evaluate(N)})`);
    ok(await p.evaluate(() => !window.CodeBlueLive.__lazy && typeof CodeBlueLive.isOpen === 'function'), 'flag off: the real CodeBlueLive');
    await p.close(); }
  { const { p, errs } = await page('fastuplazy=1');
    ok(await p.evaluate(N) === 0, `flag on: no Code Blue script at load (${await p.evaluate(N)})`);
    ok(await p.evaluate(() => !!(CodeBlueLive.__lazy && CodeBlueTrainer.__lazy && CodeBlueECG.__lazy && CodeBlueSheet.__lazy) && CodeBlueLive.isOpen() === false), 'flag on: stubs stand in for Live, Trainer, ECG and Sheet');
    await p.evaluate(() => { ['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove()); window.CodeBlueLive.open({ training: true, mode: 'adult' }); });
    await p.waitForFunction(() => { const r = document.getElementById('cblRoot'); return r && r.classList.contains('on'); }, null, { timeout: 20000 }).catch(() => {});
    ok(await p.evaluate(() => { const r = document.getElementById('cblRoot'); return !!r && r.classList.contains('on'); }), 'flag on: open() loads Code Blue and it opens');
    ok(await p.evaluate(N) === 11, 'all 11 scripts loaded on open');
    ok(await p.evaluate(() => !CodeBlueLive.__lazy && CodeBlueLive.isOpen() === true && !CodeBlueSheet.__lazy), 'the real modules replaced the stubs');
    const order = await p.evaluate(() => [...document.querySelectorAll('script[src^="/codeblue"]')].map(s => s.getAttribute('src').split('?')[0].slice(1)).join(','));
    ok(/codeblue-live\.js$/.test(order) && order.indexOf('codeblue-trainer-data') === 0, 'scripts added in their listed order');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0].slice(0, 140) : ''));
    await p.close(); }
  { const { p } = await page('fastuplazy=1');
    await p.waitForFunction(() => document.querySelectorAll('script[src^="/codeblue"]').length === 11 && !window.CodeBlueLive.__lazy, null, { timeout: 20000 }).catch(() => {});
    ok(await p.evaluate(() => !window.CodeBlueLive.__lazy && document.querySelectorAll('script[src^="/codeblue"]').length === 11), 'flag on, no tap: warm-up loads Code Blue soon after launch');
    await p.close(); }
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
