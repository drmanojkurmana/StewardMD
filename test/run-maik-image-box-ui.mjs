// Real-browser test: Ask MaiK image upload (MaiK Cloud). Attach via the camera button, one-time notice,
// up to 3 images shrunk to JPEG, sent with the question, cleared after, images-left note under the answer.
//   node test/run-maik-image-box-ui.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => existsSync(p));
const PORT = 9097, CDP = 9497, OUT = '/tmp/stewardmd-imgbox';
const USER_DIR = `/tmp/maik-imgbox-chrome-${process.pid}`;
const TYPES = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2',
};

const explainBodies = [];
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/api/billing/status') && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ signedIn: true, pro: true, tier: 'pro', effortTiers: { enabled: true, canUseHigh: true, highUsed: 0, highLimit: 25, highRemaining: 25 } }));
    return;
  }
  if (p.endsWith('/api/ai/usage') && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ day: '2026-12-18', effortTiers: { enabled: true, canUseHigh: true, highUsed: 0, highLimit: 25, highRemaining: 25 } }));
    return;
  }
  if (p.endsWith('/refine') && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ primaryConcept: 'atrial fibrillation', topic: 'atrial fibrillation', intent: 'diagnosis', confidence: 0.9 }));
    return;
  }
  if (/\/explain$/.test(p) && req.method === 'POST') {
    let buf = '';
    req.on('data', (c) => { buf += c; });
    req.on('end', () => {
      let body = {}; try { body = JSON.parse(buf); } catch {}
      explainBodies.push(body);
      const n = (body.images || []).length;
      const tierInfo = { requested: 'high', actual: 'high', model: 'deepseek:v4.1@flash-1214', reason: n ? 'images' : null, canUseHigh: true, highLimit: 25, highUsed: 0, highRemaining: 25 };
      if (n) Object.assign(tierInfo, { imagesUsed: n, imagesLimit: 10, imagesRemaining: 10 - n });
      const text = 'The ECG shows an irregularly irregular rhythm.';
      if ((req.headers.accept || '').indexOf('text/event-stream') >= 0) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write('data: ' + JSON.stringify({ delta: text }) + '\n\n');
        res.end('data: ' + JSON.stringify({ done: true, tierInfo }) + '\n\n');
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ text, mode: 'grounded', tierInfo }));
      }
    });
    return;
  }
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${USER_DIR}`, '--no-first-run', '--disable-gpu',
], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const exceptions = [];
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const ok = (pass, label) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
const setWidth = (w) => call('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 2, mobile: true });
async function shot(name) {
  await sleep(200);
  await mkdir(OUT, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
}

async function openFresh(url) {
  await call('Page.navigate', { url });
  ok(await until('!!(window.SMD_askMaik && window.SMD_AI)', 30000), 'app and MaiK loaded');
  await ev(`window.AI_PROXY="/api/ai";try{localStorage.setItem("smd_ai","1");localStorage.setItem("smd_maik_llm_first","1");localStorage.removeItem("smd_maik_img_ok");if(SMD_AI.setFlag)SMD_AI.setFlag(true)}catch(e){};try{SMD_MAIK_ENGINE&&SMD_MAIK_ENGINE.setPref&&SMD_MAIK_ENGINE.setPref("cloud")}catch(e){};['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await ev(`SMD_askMaik("");1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikQ')`), 'MaiK sheet rendered');
  await sleep(600);
}
// A real 1x1 PNG, decodable by the browser, written as several files to attach.
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
async function attach(files) {
  const doc = await call('DOM.getDocument', { depth: -1, pierce: true });
  const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#maikImgFile' });
  await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files });
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Runtime.enable', {});
  await call('DOM.enable', {});
  await call('Page.enable', {});
  await call('Page.setInterceptFileChooserDialog', { enabled: true });
  await setWidth(390);
  await mkdir(OUT, { recursive: true });
  const files = [];
  for (let i = 1; i <= 4; i++) { const f = `${OUT}/ecg-${i}.png`; await writeFile(f, Buffer.from(PNG_B64, 'base64')); files.push(f); }

  await openFresh(`http://localhost:${PORT}/`);
  ok(await ev(`!document.querySelector('#maikImg').hidden`), 'camera button shows for MaiK Cloud');
  ok(await ev(`document.querySelector('#maikImg').getAttribute('aria-label')`) === 'Add up to 3 images to your question', 'button label says up to 3 images');

  // One-time notice before the first upload: declined -> nothing opens; accepted -> remembered.
  await ev(`window.__conf=0;window.confirm=function(){window.__conf++;return false};document.querySelector('#maikImg').click();1`);
  ok(await ev(`window.__conf===1 && localStorage.getItem('smd_maik_img_ok')!=='1'`), 'notice shown; declining does not remember');
  await ev(`window.confirm=function(){window.__conf++;return true};document.querySelector('#maikImg').click();document.querySelector('#maikImg').click();1`);
  ok(await ev(`window.__conf===2 && localStorage.getItem('smd_maik_img_ok')==='1'`), 'accepted once, then not asked again');

  await attach(files.slice(0, 2));
  ok(await until(`document.querySelectorAll('#maikAttach img.maik-attach-th').length===2`), 'chip shows 2 thumbnails');
  ok(/2 images attached/.test(await ev(`document.querySelector('#maikAttach').textContent`)), 'chip says 2 images attached');
  await shot('attached-390');

  await ev(`(()=>{const q=document.querySelector('#maikQ');q.value='What does this ECG show?';q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#maikSend').click()})();1`);
  for (let t = 0; t < 400 && !explainBodies.length; t++) await sleep(100);
  await until(`/irregularly irregular/.test(document.querySelector('#maikBody').textContent)`, 20000);
  await sleep(500);
  const imgs = explainBodies[0]?.images || [];
  ok(imgs.length === 2, `request carries 2 images (got ${imgs.length})`);
  ok(imgs.every((d) => /^data:image\/jpeg;base64,/.test(d)), 'images shrunk to JPEG data URLs');
  ok(explainBodies[0]?.tier === undefined, 'image question asks for one full answer (no lazy lead)');
  ok(await until(`/8 image uploads left today/.test(document.querySelector('#maikBody').textContent)`, 5000), 'answer shows "8 image uploads left today."');
  ok(await ev(`!document.querySelector('#maikAttach')`), 'images cleared after sending');
  ok(await ev(`!!document.querySelector('#maikBody .maik-sent-img')`), 'sent bubble shows the image');
  await shot('answered-390');

  // A follow-up without new images sends none (no image charge).
  await ev(`(()=>{const q=document.querySelector('#maikQ');q.value='Is rate control enough?';q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#maikSend').click()})();1`);
  for (let t = 0; t < 400 && explainBodies.length < 2; t++) await sleep(100);
  ok(explainBodies.length >= 2 && !explainBodies[1].images, 'follow-up sends no images');

  // Four files picked: only 3 are kept.
  await sleep(800);
  await attach(files);
  ok(await until(`document.querySelectorAll('#maikAttach img.maik-attach-th').length===3`), '4 picked, 3 kept');
  await setWidth(320);
  await shot('three-320');
  ok(await ev(`(()=>{const a=document.querySelector('#maikAttach');return a.scrollWidth<=a.clientWidth+1})()`), 'chip fits at 320 px');
  if (exceptions.length) console.log('EXC', JSON.stringify(exceptions.map((x) => [x.text, x.exception && x.exception.description, x.url, x.lineNumber])).slice(0, 1500));
  ok(exceptions.length === 0, `no page exceptions (${exceptions.length})`);
} catch (e) {
  console.log('FAIL', e.message);
  failures++;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  server.close();
  await sleep(300);
  try { await rm(USER_DIR, { recursive: true, force: true }); } catch {}
}

console.log(failures ? failures + ' failed' : 'all passed');
process.exit(failures ? 1 : 0);
