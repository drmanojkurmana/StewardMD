/* FASTUP 2.6 search.js in the real app (Playwright Chromium, 4x CPU): with smd_fastup_search on, fast typing renders
 * the results once after the burst instead of once per key, the results for the final query are the same as with the
 * flag off, the first key still renders at once, and Enter right after typing acts on the full query.
 * USAGE: node test/run-fastup-search-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 8998;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
try {
  for (const qs of ['fastupsearch=0', 'fastupsearch=1']) {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 200000 });
    await p.waitForFunction(() => typeof window.openSearch === 'function' && !!window.SMD_HOME_TOOLS, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { ['introPoster','splash','accountGate','introOverlay','smdBootSplash','consentOverlay'].forEach(k => document.getElementById(k)?.remove()); window.openSearch(); });
    await p.waitForTimeout(600);
    const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    out[qs] = await p.evaluate(async () => {
      const inp = document.getElementById('usInput'), body = document.getElementById('usBody');
      const snap = () => [...body.querySelectorAll('.us-row')].map(r => r.textContent.trim()).join('|');
      let renders = 0; const mo = new MutationObserver(() => renders++); mo.observe(body, { childList: true });
      const type = (q) => { inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      // first key alone renders at once
      type('s'); await new Promise(r => setTimeout(r, 0)); const firstNow = snap() !== '' && renders > 0;
      await new Promise(r => setTimeout(r, 400)); inp.value = ''; type(''); await new Promise(r => setTimeout(r, 400));
      renders = 0; let syncMs = 0;
      const word = 'pneumonia';
      for (let i = 1; i <= word.length; i++) { const t = performance.now(); type(word.slice(0, i)); syncMs += performance.now() - t; await new Promise(r => setTimeout(r, 40)); }
      await new Promise(r => setTimeout(r, 900));
      mo.disconnect();
      const final = snap();
      // Enter right after a burst: the panel acts on the full query (the first row of "sodium")
      type('so'); type('sod'); type('sodi'); type('sodiu'); type('sodium');
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const afterKey = snap();
      return { firstNow, renders, syncMs: Math.round(syncMs), final, afterKeyHasSodium: /sodium/i.test(afterKey) };
    });
    console.log('  ' + qs, JSON.stringify({ ...out[qs], final: out[qs].final.slice(0, 80) + '...' }));
    await p.close();
  }
  const A = out['fastupsearch=0'], B = out['fastupsearch=1'];
  ok(A.final.length > 0 && A.final === B.final, 'results for the final query are identical off and on');
  ok(A.firstNow && B.firstNow, 'a first key renders at once (off and on)');
  ok(B.renders < A.renders, `a 9-key burst renders x${B.renders} on vs x${A.renders} off`);
  ok(B.syncMs < A.syncMs, `time spent inside the keystroke handlers: ${B.syncMs} ms on vs ${A.syncMs} ms off (4x CPU)`);
  ok(A.afterKeyHasSodium && B.afterKeyHasSodium, 'an arrow key right after typing acts on the full query (off and on)');
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
