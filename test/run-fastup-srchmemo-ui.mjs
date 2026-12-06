/* FASTUP 4.2 SMD_REASON.search memo (smd_fastup_srchmemo) in the real app (Playwright Chromium, 4x CPU).
 *   The ICU Care Plan resolves the working diagnosis through SMD_REASON.search on every repaint. Flag on: a repeat
 *   query returns the same answer without searching again, and a caller changing the returned array does not
 *   change the cached one. Flag off: every call searches.
 * USAGE: node test/run-fastup-srchmemo-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9005;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
try {
  for (const qs of ['fastupsrchmemo=0', 'fastupsrchmemo=1']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 300000 });
    await p.waitForFunction(() => window.SMD_REASON && SMD_REASON.search && window.KB_ENRICHMENT && Object.keys(KB_ENRICHMENT.byId || {}).length > 5000, null, { timeout: 120000 });
    await p.waitForTimeout(6000);
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    out[qs] = await p.evaluate(() => {
      const t = (f) => { const s = performance.now(); const r = f(); return [performance.now() - s, r]; };
      const [m1, r1] = t(() => SMD_REASON.search('Sepsis', 6));
      const ids1 = r1.map(x => x.id).join(',');
      r1.length = 0;                                              // a caller mangling the result
      const [m2, r2] = t(() => SMD_REASON.search('Sepsis', 6));
      const [m3, r3] = t(() => SMD_REASON.search('Sepsis', 12));  // other limit: its own entry
      return { m1: Math.round(m1), m2: Math.round(m2), m3: Math.round(m3), ids1, ids2: r2.map(x => x.id).join(','), n3: r3.length };
    });
    console.log('  ' + qs, JSON.stringify(out[qs]));
    await ctx.close();
  }
  const A = out['fastupsrchmemo=0'], B = out['fastupsrchmemo=1'];
  ok(B.ids1 && B.ids1 === B.ids2, 'flag on: repeat query gives the same hits, untouched by the caller changing the first array');
  ok(B.ids1 === A.ids1, 'same hits with the flag off and on');
  ok(B.m2 < Math.max(5, B.m1 * 0.2), `flag on: repeat query ${B.m2} ms vs first ${B.m1} ms`);
  ok(A.m2 > A.m1 * 0.3, `flag off: repeat query searches again (${A.m2} ms vs ${A.m1} ms)`);
  ok(B.n3 >= 6 && B.m3 > B.m2, 'a different limit is searched, not served from the 6-hit entry');
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
