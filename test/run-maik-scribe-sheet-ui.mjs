/* test/run-maik-scribe-sheet-ui.mjs - Real-browser check of the MaiK Scribe sheet (voice.js openDialog).
 *
 * Owner 2026-12-16: "Remove big buttons ... Audio Model as per device ... keep it premium simple and
 * classic UI", plus "I dont want ui mistakes pls". At a small phone, a large phone and an iPad (portrait
 * and landscape), light and dark, for each place the sheet opens (Dx My Patient, ICU, text/chat):
 *   - no Fast/Clinical, Base/Pro/Ultimate, "Remove Clinical model" or debug rows; five quiet controls only
 *   - language on the left and the model (Automatic / Standard / Best) on the right, in one row
 *   - nothing cut, nothing off screen, no sideways scroll, tap targets big enough, text >= 16px in the box
 *   - text contrast at least 4.5:1
 *   - the language picker opens cleanly; recording shows a timer; "Writing it down" after stop
 * The on-device model plugin is stubbed (an 8 GB iPad with the standard model installed).
 *
 * Usage:
 *   node test/run-maik-scribe-sheet-ui.mjs
 *   SHOT_DIR=/path/to/out node test/run-maik-scribe-sheet-ui.mjs
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));

if (!CHROME) {
  console.error('No Chrome/Chromium binary found. Set CHROME=/path/to/chrome.');
  process.exit(1);
}

const PORT = 9097;
const CDP = 9497;
const USER_DIR = `/tmp/maik-scribe-chrome-${process.pid}`;
const SHOT_DIR = process.env.SHOT_DIR || '';
const TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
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

try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean),
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${USER_DIR}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--mute-audio'
], { stdio: ['ignore', 'ignore', 'pipe'] });

let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += d; });

let ws, sid, msgId = 0, failures = 0;
const pending = new Map();

const call = (method, params = {}) => new Promise((resolve) => {
  const id = ++msgId;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, sessionId: sid }));
});

const ev = async (expression) => {
  const r = await call('Runtime.evaluate', {
    expression: `(() => { try { return (${expression}); } catch (e) { return { __evalErr: String(e) }; } })()`,
    returnByValue: true,
    awaitPromise: true
  });
  if (r.result?.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  const val = r.result?.result?.value;
  if (val && typeof val === 'object' && val.__evalErr) {
    throw new Error(val.__evalErr);
  }
  return val;
};

const ok = (pass, label) => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failures++;
};

const until = async (expr, ms = 12000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};


async function shot(name) {
  if (!SHOT_DIR) return;
  await sleep(250);
  await mkdir(SHOT_DIR, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(SHOT_DIR, `${name}.png`), Buffer.from(r.result.data, 'base64'));
}

const SIZES = [
  { name: 'phone-small', width: 320, height: 568 },
  { name: 'phone-large', width: 430, height: 932 },
  { name: 'ipad-portrait', width: 768, height: 1024 },
  { name: 'ipad-landscape', width: 1180, height: 820 }
];

async function setTheme(dark) {
  await ev(`(document.body.classList.toggle('dark', ${dark}), document.documentElement.classList.toggle('dark', ${dark}), 1)`);
}

/* A native-looking device: the on-device model plugin is present, memory reads as an 8 GB iPad, the
 * standard model is installed, and a download / a transcription can be driven from the test. */
const STUB = `(() => {
  window.Capacitor = window.Capacitor || {};
  window.Capacitor.getPlatform = () => 'ios';
  window.Capacitor.Plugins = Object.assign(window.Capacitor.Plugins || {}, {
    Whisper: { startTranscribe: () => Promise.resolve({}) },
    Llama: { available: () => Promise.resolve({ totalMemory: 8.4e9 }) }
  });
  // The test browser runs without a graphics chip; an 8 GB iPhone has one, so V2 Live is on offer there.
  if (window.SMD_MAI_VOICE_V2_LIVE) window.SMD_MAI_VOICE_V2_LIVE.supported = true;
  window.__tw = null; window.__fast = null;
  window.SMD_NATIVE = Object.assign(window.SMD_NATIVE || {}, {
    transcribe(o) { window.__fast = o; return () => {}; },
    whisperModelInstalled: (k) => Promise.resolve({ installed: k === 'small-q8_0' }),
    downloadWhisperModel(k, o) { window.__dlP = o; o && o.onProgress && o.onProgress(0.37); return new Promise(() => {}); },
    transcribeWhisper(o) { window.__tw = o; return () => {}; },
    whisperCanFlushAtPause: () => true,
    flushWhisperAtPause(l) { window.__asks = (window.__asks || 0) + 1; window.__limits = l; }
  });
  return 1;
})()`;

/* Layout problems inside the sheet: text wider than its box, anything off screen, small tap targets. */
const LAYOUT = `(() => {
  const s = document.querySelector('#smdvSheet .smdv-sheet');
  if (!s) return ['no sheet'];
  const bad = [];
  const sr = s.getBoundingClientRect();
  if (sr.left < -0.5 || sr.right > innerWidth + 0.5) bad.push('sheet off screen ' + Math.round(sr.left) + '..' + Math.round(sr.right));
  if (s.scrollWidth > s.clientWidth + 1) bad.push('sheet scrolls sideways ' + s.scrollWidth + '>' + s.clientWidth);
  if (sr.top < 0) bad.push('sheet taller than the screen (top ' + Math.round(sr.top) + ')');
  s.querySelectorAll('.smdv-ttl,.smdv-sub,.smdv-status,.smdv-hint,.smdv-kind,.smdv-lang,.smdv-langbtn,.smdv-modelbtn,.smdv-extract,.smdv-disc').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest('[hidden]')) return;
    if (el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + el.className + ' "' + el.textContent.trim().slice(0, 30) + '"');
    if (r.right > sr.right + 0.5 || r.left < sr.left - 0.5) bad.push('outside sheet: ' + el.className);
  });
  /* Auto fit zooms the whole app to 0.9 on phones under 340 px (home.js zoomNowD, documentElement.style.zoom), as on
   * every other screen, so targets are judged in CSS pixels: the size the sheet asks for before that zoom. */
  const z = parseFloat(document.documentElement.style.zoom) || parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  s.querySelectorAll('button').forEach((b) => {
    const r0 = b.getBoundingClientRect(), r = { width: r0.width / z, height: r0.height / z };
    if (!r.width || b.closest('[hidden]')) return;
    const after = getComputedStyle(b, '::after');
    const grow = after.content && after.content !== 'none' ? Math.max(0, -parseFloat(after.top) || 0) * 2 : 0;
    const seg = b.matches('.smdv-kind,.smdv-lang');
    const need = seg ? 36 : 44;
    if (r.height + grow < need - 0.5 || r.width + grow < need - 0.5) bad.push('small target ' + (b.id || b.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  });
  const ta = s.querySelector('.smdv-ta');
  if (ta && parseFloat(getComputedStyle(ta).fontSize) < 16) bad.push('textarea under 16px zooms on iOS');
  return bad;
})()`;

/* WCAG contrast of the text against the sheet. */
const CONTRAST = `(() => {
  const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const s = document.querySelector('#smdvSheet .smdv-sheet');
  const bg = lum(getComputedStyle(s).backgroundColor);
  const out = {};
  ['.smdv-ttl', '.smdv-sub', '.smdv-status', '.smdv-hint', '.smdv-disc', '.smdv-langbtn'].forEach((q) => {
    const el = s.querySelector(q); if (!el) return;
    const l = lum(getComputedStyle(el).color);
    out[q] = Math.round(((Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05)) * 10) / 10;
  });
  const b = s.querySelector('.smdv-extract');
  const lb = lum(getComputedStyle(b).backgroundColor), lt = lum(getComputedStyle(b).color);
  out['.smdv-extract'] = Math.round(((Math.max(lb, lt) + 0.05) / (Math.min(lb, lt) + 0.05)) * 10) / 10;
  return out;
})()`;

async function openSheet(target) {
  await ev(`(window.SMD_VOICE && SMD_VOICE.stop && SMD_VOICE.stop(), document.getElementById('smdvSheet')?.remove(), 1)`);
  await ev(`(SMD_VOICE.openDialog({ target: ${JSON.stringify(target)} }), 1)`);
  await until(`!!document.querySelector('#smdvSheet.on .smdv-sheet')`, 3000);
  await sleep(450);
}

try {
  let version;
  for (let i = 0; i < 300; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  if (!version) throw new Error('Chrome did not start within 60 s: ' + chromeErr.slice(-600));
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Page.navigate', { url: `http://localhost:${PORT}/?ob2=0` });
  ok(await until('!!window.SMD_LAZY_BOOT || !!(window.SMD_VOICE && SMD_VOICE.listen)', 30000), 'app loaded');
  await ev(`(['introPoster','splash','accountGate','introOverlay','smdBootSplash','disclaimerModal'].forEach(k => document.getElementById(k)?.remove()), 1)`);
  await ev(`(window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy('voice') ? SMD_LAZY_BOOT.load('voice') : null, 1)`);
  ok(await until('!!(window.SMD_VOICE && SMD_VOICE.listen && SMD_VOICE.scribeEngine)', 20000), 'voice.js loaded');
  await ev(STUB);
  await ev(`(localStorage.removeItem('smd_scribe_lang'), localStorage.removeItem('smd_voice_tier_mode'), SMD_VOICE.refreshDeviceTier().then(() => 1))`);
  await sleep(200);
  ok((await ev(`SMD_VOICE.voiceTier()`)) === 'ultimate', 'an 8 GB iPad gets the best model automatically');

  for (const size of SIZES) {
    await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true });
    for (const dark of [false, true]) {
      const tag = `${size.name}-${dark ? 'dark' : 'light'}`;
      await setTheme(dark);
      for (const target of ['reasoning', 'icu', 'text']) {
        await openSheet(target);
        const t = `${tag}-${target}`;
        const big = await ev(`document.querySelectorAll('#smdvSheet .smdv-modes,#smdvSheet .smdv-tiers,#smdvSheet #smdvModelMgr,#smdvSheet .smdv-diag').length`);
        ok(big === 0, `${t}: no Fast/Clinical, tier, remove-model or debug rows`);
        const nb = await ev(`[...document.querySelectorAll('#smdvSheet .smdv-sheet button')].filter(b => b.getBoundingClientRect().width && !b.closest('[hidden]') && !b.classList.contains('smdv-kind')).length`);
        ok(nb === 5, `${t}: five controls (close, mic, language, model, main button): ${nb}`);
        const row = await ev(`(() => { const l = document.querySelector('#smdvLangBtn').getBoundingClientRect(), m = document.querySelector('#smdvModelBtn').getBoundingClientRect(), s = document.querySelector('#smdvSheet .smdv-sheet').getBoundingClientRect(); return { same: Math.abs(l.top - m.top) < 2, gap: Math.round(m.left - l.right), left: Math.round(l.left - s.left), right: Math.round(s.right - m.right) }; })()`);
        ok(row.same && row.gap > 12 && Math.abs(row.left - row.right) < 8, `${t}: language left, model right, same row ${JSON.stringify(row)}`);
        const lay = await ev(LAYOUT);
        ok(lay.length === 0, `${t}: layout ${lay.length ? JSON.stringify(lay) : 'clean'}`);
        const con = await ev(CONTRAST);
        ok(Object.values(con).every((v) => v >= 4.5), `${t}: text contrast >= 4.5 ${JSON.stringify(con)}`);
        if (target === 'reasoning') {
          await shot(`${tag}-1-open`);
          await ev(`(document.querySelector('#smdvLangBtn').click(), 1)`);
          await sleep(400);
          const lay2 = await ev(LAYOUT);
          ok(lay2.length === 0, `${t}: language picker open ${lay2.length ? JSON.stringify(lay2) : 'clean'}`);
          await shot(`${tag}-2-language`);
          await ev(`(document.querySelector('[data-lang="en"]').click(), 1)`);
          await ev(`(document.querySelector('#smdvModelBtn').click(), 1)`);
          await sleep(400);
          const lay4 = await ev(LAYOUT);
          ok(lay4.length === 0, `${t}: model picker open ${lay4.length ? JSON.stringify(lay4) : 'clean'}`);
          ok((await ev(`[...document.querySelectorAll('.smdv-model')].map(b => b.textContent).join(',')`)) === 'Automatic,Standard,Best,Mini,V2 Live', `${t}: model choices`);
          await shot(`${tag}-2b-model`);
          await ev(`(document.querySelector('[data-model="mini"]').click(), 1)`);
          ok((await ev(`document.querySelector('#smdvModelName').textContent`)) === 'Mai-Voice Mini', `${t}: model button reads Mai-Voice Mini`);
          await ev(`(document.querySelector('#smdvModelBtn').click(), document.querySelector('[data-model="v2"]').click(), 1)`);
          ok((await ev(`document.querySelector('#smdvModelName').textContent`)) === 'Mai-Voice V2 Live', `${t}: model button reads Mai-Voice V2 Live`);
          await sleep(400);   // let the press animation finish before measuring
          await ev(`(window.__dlP && window.__dlP.onProgress(0.5), 1)`);
          const h5 = await ev(`document.querySelector('#smdvHint').textContent`);
          ok(/V2 Live/.test(h5) && !/Getting the voice model/.test(h5), `${t}: the other model's download does not cover V2 Live's own line (${h5})`);
          const lay5 = await ev(LAYOUT);
          ok(lay5.length === 0, `${t}: with V2 Live chosen ${lay5.length ? JSON.stringify(lay5) : 'clean'}`);
          await ev(`(document.querySelector('#smdvModelBtn').click(), 1)`);
          await sleep(100);
          await ev(`(document.querySelector('[data-model="auto"]').click(), 1)`);
          ok((await ev(`document.querySelector('#smdvModelName').textContent`)) === 'Auto · Best', `${t}: model button reads Auto · Best`);
          await ev(`(document.querySelector('#smdvRec').click(), 1)`);
          await sleep(100);
          await ev(`(window.__tw && window.__tw.onStateChange('recording'), 1)`);
          await sleep(1200);
          const rec = await ev(`document.querySelector('#smdvEng').textContent`);
          ok(/^Recording 0:0\d$/.test(rec), `${t}: recording shows a timer (${rec})`);
          // Live dictation: the phone hands over a sentence at a pause and it lands in the box while the mic stays open.
          await ev(`(window.__tw.onFlush('fever since three days'), window.__tw.onFlush('జ్వరం తగ్గలేదు'), 1)`);
          await sleep(1200);
          const live = JSON.parse(await ev(`JSON.stringify({ text: document.querySelector('#smdvSheet textarea').value, state: document.querySelector('#smdvSheet .smdv-sheet').getAttribute('data-state'), hint: document.querySelector('#smdvSheet').innerText, asks: window.__asks || 0 })`));
          ok(live.text === 'fever since three days జ్వరం తగ్గలేదు' && live.state === 'recording', `${t}: words appear while still recording (${live.state}: ${live.text})`);
          ok(live.asks >= 2 && /appear after each pause/.test(live.hint), `${t}: the phone is asked for each sentence (${live.asks}) and the hint says so`);
          const liveLay = await ev(LAYOUT); ok(liveLay.length === 0, `${t}: layout while live ${liveLay.length ? JSON.stringify(liveLay) : 'clean'}`);
          await shot(`${tag}-3-recording`);
          await ev(`(document.querySelector('#smdvRec').click(), 1)`);
          await sleep(150);
          ok((await ev(`document.querySelector('#smdvEng').textContent`)) === 'Writing it down', `${t}: writing it down after stop`);
          await shot(`${tag}-4-writing`);
          await ev(`(window.__tw.onFinal('Sixty year old man with fever for three days, cough with yellow sputum, BP 100 by 60, saturation 91 percent on room air.'), 1)`);
          await sleep(200);
          const lay3 = await ev(LAYOUT);
          ok(lay3.length === 0, `${t}: with a transcript ${lay3.length ? JSON.stringify(lay3) : 'clean'}`);
          ok(await ev(`!document.querySelector('#smdvExtract').disabled`), `${t}: Extract is ready once there is text`);
          await shot(`${tag}-5-text`);
        }
      }
    }
  }
  await ev(`(document.getElementById('smdvSheet')?.remove(), 1)`);
} catch (e) {
  console.error(e); failures++;
} finally {
  try { await call('Browser.close'); } catch {}
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
