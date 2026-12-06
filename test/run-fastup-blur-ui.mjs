/* FASTUP 2.5 fastup-blur.js in the real app (Playwright Chromium, phone size): with smd_fastup_blur on and the device
 * in scope (forced here with fastupblurall=1, as Android / low memory / Reduce Transparency would), no element on
 * the page is left with a backdrop-filter, a see-through glass surface gets its own tint at 0.94, and nothing changes
 * with the flag off or on a device out of scope (desktop Chromium reports no Android and 8 GB).
 * USAGE: node test/run-fastup-blur-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 8999;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PROBE = `(() => {
  // a glass surface like the app's: see-through tint + blur, from a stylesheet rule
  const st = document.createElement('style'); st.textContent = '.fu-glass{position:fixed;left:0;top:0;width:200px;height:80px;background-color:rgba(255,255,255,0.55);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}';
  document.head.appendChild(st); const g = document.createElement('div'); g.className = 'fu-glass'; document.body.appendChild(g);
})()`;
const COUNT = `(() => { let n = 0, left = []; for (const e of document.querySelectorAll('*')) { const c = getComputedStyle(e); if ((c.backdropFilter && c.backdropFilter !== 'none') || (c.webkitBackdropFilter && c.webkitBackdropFilter !== 'none')) { n++; left.push((e.parentElement ? e.parentElement.tagName + '#' + e.parentElement.id + ' > ' : '') + e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 40) + ' ' + (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20)) + (/backdrop/.test(e.getAttribute('style') || '') ? ' [inline]' : '')); } }
  const g = getComputedStyle(document.querySelector('.fu-glass')); return { left: left.slice(0, 3), blurred: n, glass: g.backgroundColor, glassBlur: g.backdropFilter, cls: document.documentElement.classList.contains('smd-noblur'), stats: window.SMD_NOBLUR && SMD_NOBLUR.stats }; })()`;
try {
  for (const qs of ['fastupblur=0&fastupblurall=1', 'fastupblur=1', 'fastupblur=1&fastupblurall=1']) {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.addInitScript(PROBE.replace('(() => {', 'document.addEventListener("DOMContentLoaded", () => {').replace(/\}\)\(\)$/, '})'));
    await p.goto(`http://localhost:${port}/index.html?${qs}`, { waitUntil: 'load', timeout: 200000 });
    await p.waitForTimeout(12000);    // first pass at idle, second 6 s later
    out[qs] = await p.evaluate(COUNT);
    console.log('  ' + qs, JSON.stringify(out[qs]));
    await p.close();
  }
  const off = out['fastupblur=0&fastupblurall=1'], scopeOut = out['fastupblur=1'], on = out['fastupblur=1&fastupblurall=1'];
  ok(off.blurred > 0 && !off.cls, `flag off: page unchanged (${off.blurred} elements blur)`);
  ok(scopeOut.blurred === off.blurred && !scopeOut.cls, `flag on, device out of scope: page unchanged (${scopeOut.blurred})`);
  ok(on.cls && on.blurred === 0, `flag on, device in scope: no element blurs (${on.blurred}; ${on.stats && on.stats.rules} rule overrides, ${on.stats && on.stats.ms} ms)`);
  ok(/rgba\(255, 255, 255, 0\.94\)/.test(on.glass) && off.glass === 'rgba(255, 255, 255, 0.55)', `a see-through glass surface keeps its tint, near-solid (${off.glass} -> ${on.glass})`);
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
