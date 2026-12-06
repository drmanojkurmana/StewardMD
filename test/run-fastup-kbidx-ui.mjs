/* FASTUP 3.1 KB index at idle (smd_fastup_kbidx) in the real app (Playwright Chromium, 4x CPU on open).
 *   flag on: the index is built in slices after the KB is ready (no long task from it), and the first Library open
 *   is faster than with the flag off. Same index as the synchronous build: test/kb-search-async.test.mjs.
 * USAGE: node test/run-fastup-kbidx-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9004;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
try {
  for (const qs of ['fastupkbidx=0', 'fastupkbidx=1']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 300000 });
    await p.waitForFunction(() => window.SMD_KB && window.KB_ENRICHMENT && Object.keys(KB_ENRICHMENT.byId || {}).length > 5000, null, { timeout: 120000 });
    if (qs.endsWith('=1')) await p.waitForFunction(() => window.SMD_KBIDX_MS > 0, null, { timeout: 60000 }).catch(() => {});
    else await p.waitForTimeout(8000);
    await p.evaluate(() => ['introPoster','splash','accountGate','introOverlay','smdBootSplash','disclaimerModal'].forEach(k => document.getElementById(k)?.remove()));
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const openMs = await p.evaluate(() => { const t = performance.now(); SMD_KB.open(); return Math.round(performance.now() - t); });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await p.waitForTimeout(1500);
    out[qs] = { openMs, built: await p.evaluate(() => window.SMD_KBIDX_MS || 0) };
    console.log('  ' + qs, JSON.stringify(out[qs]));
    await ctx.close();
  }
  const A = out['fastupkbidx=0'], B = out['fastupkbidx=1'];
  ok(B.built > 0, `flag on: index built at idle in slices (${B.built} ms wall time)`);
  ok(A.built === 0, 'flag off: no idle build');
  ok(B.openMs < A.openMs * 0.7, `first Library open at 4x: ${B.openMs} ms on vs ${A.openMs} ms off`);
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
