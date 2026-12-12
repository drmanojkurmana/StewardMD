// Real-browser test: MaiK FreeCheck shows "Not found in the cited references: <items>. Check before use."
// using existing .maik-verify styles without blocking or rewriting the answer, and honours ?freecheck=0.
//   node test/run-maik-freecheck-ui.mjs      (CHROME=/path/to/chrome to override the browser)
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));
const PORT = 9091, CDP = 9491, OUT = '/tmp/stewardmd-freecheck';
const TYPES = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2'
};

let serverMode = 'sse-unsupported';
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/refine') && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ primaryConcept: 'pneumonia', topic: 'pneumonia', intent: 'treatment', confidence: 0.9 }));
    return;
  }
  if (/\/explain$/.test(p) && req.method === 'POST') {
    if (serverMode === 'sse-unsupported') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write('data: ' + JSON.stringify({ delta: 'Start amoxicillin 999 mg PO TDS for 21 days or inventicillin 250 mg daily.' }) + '\n\n');
      res.end('data: ' + JSON.stringify({ done: true, unsupported: ['999 mg', '21 days', 'inventicillin'] }) + '\n\n');
      return;
    }
    if (serverMode === 'json-unsupported') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ text: 'Administer digoxin 500 mg once daily.', mode: 'grounded', unsupported: ['500 mg'] }));
      return;
    }
    if (serverMode === 'sse-supported') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write('data: ' + JSON.stringify({ delta: 'Start amoxicillin 500 mg PO TDS for 5 days.' }) + '\n\n');
      res.end('data: ' + JSON.stringify({ done: true }) + '\n\n');
      return;
    }
  }
  if (p.startsWith('/api/')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":"not_found"}');
    return;
  }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/maik-freecheck-chrome-${process.pid}`, '--no-first-run', '--disable-gpu'
], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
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
    try { if (await ev(expr)) return true; } catch { /* page busy */ }
    await sleep(100);
  }
  return false;
};
async function shot(name) {
  await sleep(200);
  await mkdir(OUT, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
}

async function setupSheet(url) {
  await call('Page.navigate', { url });
  ok(await until('!!(window.SMD_askMaik && window.SMD_AI)', 30000), `app and MaiK loaded (${url})`);
  await ev(`window.AI_PROXY="/api/ai";try{localStorage.setItem("smd_ai","1");localStorage.setItem("smd_maik_llm_first","1");if(SMD_AI.setFlag)SMD_AI.setFlag(true)}catch(e){};try{SMD_MAIK_ENGINE&&SMD_MAIK_ENGINE.setPref&&SMD_MAIK_ENGINE.setPref("cloud")}catch(e){};['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await ev(`SMD_askMaik("");1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikQ')`), 'MaiK sheet open');
  await sleep(500);
}

async function ask(qText) {
  await ev(`(()=>{const q=document.querySelector('#maikQ');q.value=${JSON.stringify(qText)};q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#maikSend')?.click()})();1`);
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  // 1. Default ON + SSE stream with unsupported items
  await setupSheet(`http://localhost:${PORT}/`);
  serverMode = 'sse-unsupported';
  await ask('Management of unusual xyzzy pneumonia?');
  const gotSse = await until(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return !!(b&&b.querySelector('.maik-freecheck'));})()`, 15000);
  ok(gotSse, 'SSE stream rendered .maik-freecheck advisory line');

  const sseInfo = await ev(`(()=>{
    const bs = document.querySelectorAll('#maikBody .maik-b.ai');
    const bub = bs[bs.length - 1];
    const fc = bub && bub.querySelector('.maik-freecheck');
    const sheet = document.getElementById('maikSheet');
    const body = document.getElementById('maikBody');
    const cs = fc ? getComputedStyle(fc) : null;
    const r = fc ? fc.getBoundingClientRect() : null;
    const sr = sheet ? sheet.getBoundingClientRect() : null;
    return {
      bubText: bub ? bub.innerText : '',
      fcText: fc ? fc.innerText : '',
      role: fc ? fc.getAttribute('role') : null,
      hasVerifyClass: !!(fc && fc.classList.contains('maik-verify')),
      overflow: body ? body.scrollWidth > body.clientWidth + 1 : false,
      fitsWidth: !!(r && sr && r.width > 0 && r.height > 0 && r.right <= sr.right + 1),
      color: cs ? cs.color : '',
      bg: cs ? cs.backgroundColor : '',
      fontSize: cs ? parseFloat(cs.fontSize) : 0
    };
  })()`);

  ok(/Start amoxicillin 999 mg PO TDS for 21 days or inventicillin 250 mg daily\./.test(sseInfo.bubText),
    'answer text is intact and never blocked or rewritten');
  ok(sseInfo.fcText === 'Not found in the cited references: 999 mg, 21 days, inventicillin. Check before use.',
    'exact quiet line shown: ' + JSON.stringify(sseInfo.fcText));
  ok(sseInfo.role === 'note' && sseInfo.hasVerifyClass, 'uses .maik-verify with role="note"');
  ok(!sseInfo.overflow && sseInfo.fitsWidth, `390px mobile layout has no horizontal overflow (fitsWidth=${sseInfo.fitsWidth})`);
  ok(sseInfo.fontSize >= 11.5, `readable font-size (${sseInfo.fontSize}px)`);
  await shot('freecheck-light');

  // 2. Dark mode check (body.dark and body.v3-dark)
  const darkColors = await ev(`(()=>{
    document.body.classList.add('dark');
    const fc = document.querySelector('#maikBody .maik-freecheck');
    const c1 = fc ? getComputedStyle(fc).color : '';
    document.body.classList.remove('dark');
    document.body.classList.add('v3-dark');
    const c2 = fc ? getComputedStyle(fc).color : '';
    return { dark: c1, v3dark: c2 };
  })()`);
  ok(darkColors.dark === 'rgb(252, 211, 77)' && darkColors.v3dark === 'rgb(252, 211, 77)',
    'dark & v3-dark themes apply readable amber text: ' + JSON.stringify(darkColors));
  await shot('freecheck-dark');
  await ev(`document.body.classList.remove('v3-dark');1`);

  // 3. JSON response path (streaming off)
  serverMode = 'json-unsupported';
  await ev(`try{localStorage.setItem("smd_maik_stream","0")}catch(e){};1`);
  await ask('Management of unusual xyzzy digoxin toxicity?');
  const gotJson = await until(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return !!(b&&/Administer digoxin 500 mg once daily/.test(b.innerText||''));})()`, 15000);
  const jsonFc = await ev(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return (b&&b.querySelector('.maik-freecheck')||{}).innerText||'';})()`);
  ok(gotJson && jsonFc === 'Not found in the cited references: 500 mg. Check before use.',
    'JSON /explain path renders quiet line: ' + JSON.stringify(jsonFc));

  // 4. Supported answer (no unsupported items -> no .maik-freecheck)
  serverMode = 'sse-supported';
  await ev(`try{localStorage.removeItem("smd_maik_stream")}catch(e){};1`);
  await ask('Management of unusual xyzzy bronchitis?');
  const gotSup = await until(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return !!(b&&/Start amoxicillin 500 mg PO TDS for 5 days/.test(b.innerText||''));})()`, 15000);
  const supFc = await ev(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return !!(b&&b.querySelector('.maik-freecheck'));})()`);
  ok(gotSup && !supFc, 'supported answer shows no .maik-freecheck line');

  // 5. Kill switch ?freecheck=0 suppresses the line cleanly
  serverMode = 'sse-unsupported';
  await setupSheet(`http://localhost:${PORT}/?freecheck=0`);
  await ev(`document.getElementById('maikNew')?.click();1`);
  await sleep(200);
  await ask('Management of unusual xyzzy cellulitis?');
  const gotOff = await until(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return !!(b&&/Start amoxicillin 999 mg PO TDS/.test(b.innerText||''));})()`, 15000);
  const offFc = await ev(`(()=>{const bs=document.querySelectorAll('#maikBody .maik-b.ai');const b=bs[bs.length-1];return b?b.querySelectorAll('.maik-freecheck').length:0;})()`);
  ok(gotOff && offFc === 0, '?freecheck=0 suppresses .maik-freecheck while keeping answer intact');
} catch (e) {
  console.log('FAIL', e.message);
  failures++;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  server.close();
}

console.log(failures ? failures + ' failed' : 'all passed');
process.exit(failures ? 1 : 0);
