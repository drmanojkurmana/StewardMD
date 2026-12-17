/* FASTUP 3.8 ECG digitiser in a Worker (smd_fastup_ecgworker, default ON), in the real app (Playwright Chromium).
 * A synthetic 12x1 paper ECG (3000x4680, like a phone photo) as a PNG Blob: SMD_KARDIOX_DIGITIZE.digitize() through the
 * worker gives exactly the result of the same code on the main thread (digitizeHere), without a main-thread long task;
 * a blank page gives the same error (message, code, stage); the kill switch takes the main-thread path.
 * USAGE: bash scripts/build-www.sh && node test/run-fastup-ecgworker-ui.mjs */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = createRequire('/opt/node-tools/node_modules/x.js')('playwright')); }
const repo = new URL('../', import.meta.url).pathname, root = repo + 'www/';
if (!existsSync(root + 'kardiox-digitize-worker.js')) { console.log('ERROR no www/kardiox-digitize-worker.js: run bash scripts/build-www.sh'); process.exit(1); }
const port = 9021;
const srv = spawn('node', [repo + 'test/serve.mjs', root, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.addInitScript(() => { window.__lt = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask' }); } catch (e) {} });
  await p.goto(`http://localhost:${port}/index.html`, { waitUntil: 'load', timeout: 300000 });
  await p.waitForFunction(() => window.SMD_KARDIOX_DIGITIZE && SMD_KARDIOX_DIGITIZE.digitizeHere && window.SMD_FASTUP, null, { timeout: 120000 });
  await p.waitForTimeout(3000);
  await p.evaluate(async () => {
    const PXMM = 12, SECS = 10, MMS = 25, MMV = 10, W = SECS * MMS * PXMM, bandH = Math.round(32.5 * PXMM), H = bandH * 12;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.strokeStyle = '#000'; x.lineWidth = 2;
    for (let L = 0; L < 12; L++) { const cy = L * bandH + bandH / 2; x.beginPath();
      for (let px = 0; px < W; px++) { const t = px / W * SECS; const v = Math.exp(-(((t % (0.7 + L * 0.01)) - 0.3) ** 2) / 0.0004) * 1.2 - 0.1 + 0.1 * Math.sin(t * 6); const y = cy - v * MMV * PXMM; if (px) x.lineTo(px, y); else x.moveTo(px, y); }
      x.stroke(); }
    window.__ecg = await new Promise(r => c.toBlob(r, 'image/png'));
    const d = document.createElement('canvas'); d.width = 1200; d.height = 900; const y = d.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, 1200, 900);
    window.__blank = await new Promise(r => d.toBlob(r, 'image/png'));
  });
  const cdp = await ctx.newCDPSession(p);
  const run = (expr) => p.evaluate(async (expr) => {
    window.__lt = []; let out;
    try { const dig = await (0, eval)(expr); out = { ok: true, json: JSON.stringify(dig), leads: Object.keys(dig.leads || {}).length, layout: dig.layout }; }
    catch (e) { out = { ok: false, err: { message: e.message, code: e.code, stage: e.stage } }; }
    await new Promise(z => setTimeout(z, 300));
    out.lt = window.__lt.map(Math.round); return out;
  }, expr);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const W = await run('SMD_KARDIOX_DIGITIZE.digitize(window.__ecg)');
  const M = await run('SMD_KARDIOX_DIGITIZE.digitizeHere(window.__ecg)');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`  worker: ${W.layout} ${W.leads} leads, long tasks [${W.lt}] | main: ${M.layout} ${M.leads} leads, long tasks [${M.lt}]`);
  ok(W.ok && M.ok && W.leads === 12 && W.json === M.json, 'worker result is identical to the main-thread result (12 leads)');
  ok(!W.lt.some(x => x > 100) && M.lt.some(x => x > 100), `main thread free with the worker (long tasks [${W.lt}] vs [${M.lt}])`);
  const We = await run('SMD_KARDIOX_DIGITIZE.digitize(window.__blank)'), Me = await run('SMD_KARDIOX_DIGITIZE.digitizeHere(window.__blank)');
  console.log('  blank page: worker ' + JSON.stringify(We.err || We.layout) + ' | main ' + JSON.stringify(Me.err || Me.layout));
  ok(JSON.stringify([We.ok, We.err, We.json]) === JSON.stringify([Me.ok, Me.err, Me.json]), 'a blank page gives the same answer (error message, code, stage) as the main thread');
  await p.evaluate(() => localStorage.setItem('smd_fastup_ecgworker', '0'));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const K = await run('SMD_KARDIOX_DIGITIZE.digitize(window.__ecg)');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  ok(K.ok && K.json === M.json && K.lt.some(x => x > 100), 'kill switch: digitised on the main thread, same result');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
