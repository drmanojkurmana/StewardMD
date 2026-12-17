/* FASTUP 1.2 Insulin calculator in the real app (Playwright Chromium, phone size).
 *   flag off: the 7 insulin scripts load at boot, as before;
 *   flag on (?fastuplazy=1): none at boot; INSULIN.open() (Home's tile) loads them in order and opens the calculator.
 * USAGE: node test/run-fastup-insulin-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9002;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const N = `document.querySelectorAll('script[src^="/insulin"]').length`;
async function page(qs) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 200000 });
  return { p, errs };
}
try {
  { const { p } = await page('fastuplazy=0'); await p.waitForTimeout(500);
    ok(await p.evaluate(N) === 7, `flag off: 7 insulin scripts at boot (${await p.evaluate(N)})`);
    ok(await p.evaluate(() => !window.INSULIN.__lazy && typeof INSULIN.isOn === 'function'), 'flag off: the real INSULIN');
    await p.close(); }
  { const { p, errs } = await page('fastuplazy=1');
    await p.waitForTimeout(3000);
    ok(await p.evaluate(N) === 0, `flag on: no insulin script at boot, even after 3 s (${await p.evaluate(N)})`);
    ok(await p.evaluate(() => !!INSULIN.__lazy && typeof INSULIN.open === 'function'), 'flag on: a stub stands in for INSULIN.open');
    await p.evaluate(() => { ['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k => document.getElementById(k)?.remove()); window.INSULIN.open(); });
    await p.waitForFunction(() => { const r = document.getElementById('insulinRoot'); return r && r.classList.contains('ins-open'); }, null, { timeout: 20000 }).catch(() => {});
    ok(await p.evaluate(() => { const r = document.getElementById('insulinRoot'); return !!r && r.classList.contains('ins-open'); }), 'flag on: open() loads the calculator and it opens');
    ok(await p.evaluate(N) === 7, 'all 7 scripts loaded on open');
    ok(await p.evaluate(() => !INSULIN.__lazy && typeof INSULIN.isOn === 'function'), 'the real module replaced the stub');
    const order = await p.evaluate(() => [...document.querySelectorAll('script[src^="/insulin"]')].map(s => s.getAttribute('src').split('?')[0].slice(1)).join(','));
    ok(order === 'insulin-flags.js,insulin-engine.js,insulin-safety.js,insulin-db.js,insulin-convert.js,insulin-ask.js,insulin.js', 'scripts added in their listed order');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0].slice(0, 140) : ''));
    await p.close(); }
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
