/* FASTUP 3.6 image work in a Worker (smd_fastup_imgworker, default ON), in the real app (Playwright Chromium).
 * A 12 MP camera-like JPEG (and a PNG with transparency) goes through the real callers with the worker on and off;
 * the results must match: same size, same type, same pixels within JPEG noise, and the legacy byte loop lands on the
 * same size and quality. With the worker on, the main thread has no long task during the work.
 *   MEDLIST._compressImage (icu.js has the same code), SMD_SKNX_CLOUDVISION.toDataURL, SMD_IMG.fast with the settings
 *   of pglog-photos.js and study-insert.js (JPEG and PNG), and the legacy loop forced to run (small byte budget).
 * USAGE: bash scripts/build-www.sh && node test/run-fastup-imgworker-ui.mjs */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = createRequire('/opt/node-tools/node_modules/x.js')('playwright')); }
const repo = new URL('../', import.meta.url).pathname, root = repo + 'www/';
if (!existsSync(root + 'img-worker.js')) { console.log('ERROR no www/img-worker.js: run bash scripts/build-www.sh'); process.exit(1); }
const port = 9019;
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
  await p.waitForFunction(() => window.SMD_IMG && SMD_IMG.fast && window.MEDLIST && MEDLIST._compressImage && window.SMD_SKNX_CLOUDVISION, null, { timeout: 120000 });
  await p.waitForTimeout(3000);
  // test images: a 4032x3024 camera-like JPEG and an 800x600 PNG with a transparent half
  await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 4032; c.height = 3024; const x = c.getContext('2d');
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2500; i++) { x.fillStyle = `hsl(${rnd() * 360},55%,${25 + rnd() * 55}%)`; x.fillRect(rnd() * 4032, rnd() * 3024, 30 + rnd() * 500, 30 + rnd() * 500); }
    x.fillStyle = '#000'; x.font = 'bold 90px sans-serif'; for (let i = 0; i < 20; i++) x.fillText('K+ 5.4 mmol/L  Na 132', 100, 150 + i * 140);
    window.__jpg = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    const d = document.createElement('canvas'); d.width = 800; d.height = 600; const y = d.getContext('2d');
    y.fillStyle = '#0e6e63'; y.fillRect(0, 0, 400, 600); y.fillStyle = '#f00'; y.beginPath(); y.arc(500, 300, 120, 0, 7); y.fill();
    window.__png = await new Promise(r => d.toBlob(r, 'image/png'));
    window.__jpgUrl = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(window.__jpg); });
    // pixel compare of two data URLs: mean abs difference per channel (0-255) and alpha agreement
    window.__cmp = (a, b2) => Promise.all([a, b2].map(u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; }))).then(([i1, i2]) => {
      if (i1.width !== i2.width || i1.height !== i2.height) return { same: false, dims: [i1.width, i1.height, i2.width, i2.height] };
      const g = im => { const c2 = document.createElement('canvas'); c2.width = im.width; c2.height = im.height; const z = c2.getContext('2d'); z.drawImage(im, 0, 0); return z.getImageData(0, 0, im.width, im.height).data; };
      const A = g(i1), B = g(i2); let sum = 0, n = 0, alpha = 0;
      for (let k = 0; k < A.length; k += 4) { sum += Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2]); n += 3; if (Math.abs(A[k + 3] - B[k + 3]) > 8) alpha++; }
      return { same: true, w: i1.width, h: i1.height, mad: +(sum / n).toFixed(2), alphaOff: alpha };
    });
  });
  const cdp = await ctx.newCDPSession(p);
  const setFlag = (v) => p.evaluate((v) => { if (v == null) localStorage.removeItem('smd_fastup_imgworker'); else localStorage.setItem('smd_fastup_imgworker', v); }, v);
  ok(await p.evaluate(() => SMD_IMG.fastOn()), 'worker path is on by default');
  // each case: run with the worker, then with it off, compare
  const cases = {
    medlist: () => new Promise(r => MEDLIST._compressImage(window.__jpg, (u, m) => r({ u, m }))),
    sknxBlob: () => SMD_SKNX_CLOUDVISION.toDataURL(window.__jpg).then(u => ({ u })),
    sknxUrl: () => SMD_SKNX_CLOUDVISION.toDataURL(window.__jpgUrl).then(u => ({ u })),
    pglog: '{"maxEdge":1600,"quality":0.72,"white":false,"smooth":"medium"}',
    studyJpeg: '{"maxEdge":2048,"quality":0.85,"white":true,"smooth":"medium"}',
    studyPng: '{"maxEdge":2048,"quality":0.85,"type":"png","white":false,"smooth":"medium"}',
    legacyLoop: '{"maxEdge":1500,"quality":0.72,"white":true,"smooth":"medium","maxBytes":60000,"fit":"legacy"}'
  };
  for (const [name, fn] of Object.entries(cases)) {
    const runIt = async (on) => {
      await setFlag(on ? null : '0');
      return p.evaluate(async ({ name, src, on }) => {
        window.__lt = [];
        const t0 = performance.now();
        let r;
        if (src.startsWith('{')) {
          const o = JSON.parse(src), img = o.type === 'png' ? window.__png : window.__jpg;
          if (on) { const x = await SMD_IMG.fast(img, o); r = { u: x.dataUrl, m: { w: x.w, h: x.h, q: x.quality } }; }
          else {   // the callers' own main-thread code, as written in pglog-photos.js / study-insert.js / icu.js
            r = await new Promise(res => { const im = new Image(); im.onload = () => {
              const s = Math.min(1, o.maxEdge / Math.max(im.width, im.height)); let cw = Math.round(im.width * s), ch = Math.round(im.height * s);
              const cv = document.createElement('canvas'); let ctx; const paint = () => { cv.width = cw; cv.height = ch; ctx = cv.getContext('2d'); if (o.white && o.type !== 'png') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); } ctx.drawImage(im, 0, 0, cw, ch); };
              paint(); let q = o.quality; const enc = (qq) => o.type === 'png' ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', qq);
              let out = enc(q), guard = 0; const bytes = u => Math.ceil((u.length - (u.indexOf(',') + 1)) * 3 / 4);
              if (o.fit === 'legacy') while (bytes(out) > o.maxBytes && guard++ < 6) { q -= 0.12; if (q < 0.4) { cw = Math.round(cw * 0.85); ch = Math.round(ch * 0.85); paint(); q = 0.6; } out = enc(Math.max(0.35, q)); }
              res({ u: out, m: { w: cw, h: ch, q: Math.max(0.35, q) } }); }; im.src = URL.createObjectURL(img); });
          }
        } else r = await (0, eval)('(' + src + ')')();
        await new Promise(z => setTimeout(z, 200));
        return { u: r.u, m: r.m || null, ms: Math.round(performance.now() - t0), lt: window.__lt.map(Math.round) };
      }, { name, src: typeof fn === 'string' ? fn : fn.toString(), on });
    };
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });   // phone-like: the main-thread work shows as long tasks
    const A = await runIt(true), B = await runIt(false);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const cmp = await p.evaluate(([a, b2]) => window.__cmp(a, b2), [A.u, B.u]);
    const typeA = A.u.slice(0, 15), typeB = B.u.slice(0, 15);
    const tol = name === 'studyPng' ? 1.5 : 2.5;
    console.log(`  ${name}: worker ${cmp.w}x${cmp.h} ${Math.round(A.u.length * .75 / 1024)} KB lt[${A.lt}] | main ${Math.round(B.u.length * .75 / 1024)} KB lt[${B.lt}] | mean diff ${cmp.mad}` + (A.m && A.m.q != null ? ` | q ${A.m.q} / ${B.m.q}` : ''));
    ok(cmp.same && typeA === typeB && cmp.mad < tol && cmp.alphaOff === 0, `${name}: same size and type, pixels within JPEG noise (mean diff ${cmp.mad} < ${tol})` + (cmp.same ? '' : ' dims ' + cmp.dims));
    if (A.m && A.m.q != null && B.m && B.m.q != null) ok(Math.abs(A.m.q - B.m.q) < 1e-9 && A.m.w === B.m.w, `${name}: byte loop ends on the same size and quality`);
    if (name === 'medlist' || name === 'sknxBlob') ok(!A.lt.some(x => x > 100) && B.lt.some(x => x > 100), `${name}: main thread free with the worker (long tasks [${A.lt}] vs [${B.lt}])`);
  }
  await setFlag(null);
  // a broken input falls back to the caller's own path (no hang, same answer as before)
  const bad = await p.evaluate(() => SMD_SKNX_CLOUDVISION.toDataURL('data:image/jpeg;base64,AAAA').then(u => u.slice(0, 30), e => 'rejected'));
  ok(bad === 'data:image/jpeg;base64,AAAA', 'undecodable image: falls back to the caller (sknx returns the original), ' + bad);
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
