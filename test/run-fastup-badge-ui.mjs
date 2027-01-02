/* FASTUP pro-badge.js in the real app (Playwright Chromium): with smd_fastup on the Pro mark is still placed on every
 * wordmark at boot, on a wordmark added later and on one whose text is re-rendered, while DOM additions elsewhere no
 * longer re-run its six page-wide queries.
 * USAGE: node test/run-fastup-badge-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 8997;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
for (const qs of ['?fastup=0', '?fastup=1']) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto('http://localhost:' + port + '/index.html' + qs, { waitUntil: 'load', timeout: 200000 }); await p.waitForTimeout(3000);
  out[qs] = await p.evaluate(async () => {
    const T = [".v3-brand-tt", ".rnav-brand > span", ".v4-hero-tt", ".rnav-hero-tt", ".v3-h-hero", ".sb-head b"].join(',');
    const cnt = () => [...document.querySelectorAll(T)].filter(e => e.querySelector('.smd-probadge')).length + '/' + document.querySelectorAll(T).length;
    const boot = cnt();
    let n = 0; const q = Document.prototype.querySelectorAll; Document.prototype.querySelectorAll = function () { n++; return q.apply(this, arguments); };
    for (let i = 0; i < 30; i++) { const d = document.createElement('div'); d.className = 'fu-x'; document.body.appendChild(d); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); }
    await new Promise(r => setTimeout(r, 300)); const storm = n; Document.prototype.querySelectorAll = q;
    // new wordmark added + an existing wordmark's text re-rendered: both get the badge
    const w = document.createElement('div'); w.className = 'sb-head'; w.innerHTML = '<b>StewardMD</b>'; document.body.appendChild(w);
    const ex = document.querySelector(T); if (ex) ex.textContent = 'StewardMD';
    await new Promise(r => setTimeout(r, 400));
    const res = { boot, storm, added: !!w.querySelector('.smd-probadge'), rerender: !ex || !!ex.querySelector('.smd-probadge') }; w.remove(); return res;
  });
  await p.close();
}
console.log(JSON.stringify(out)); await b.close(); srv.kill();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const A = out['?fastup=0'], B = out['?fastup=1'];
ok(A.boot === B.boot && /^(\d+)\/\1$/.test(B.boot), `every wordmark badged at boot, off and on (${A.boot} / ${B.boot})`);
ok(A.added && B.added, 'a wordmark added later gets the badge (off and on)');
ok(A.rerender && B.rerender, 'a re-rendered wordmark gets the badge back (off and on)');
ok(B.storm < A.storm, `30 unrelated DOM additions: page-wide queries x${B.storm} on vs x${A.storm} off`);
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
