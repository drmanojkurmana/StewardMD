// Real-browser test: MaiK 3-way effort control (Low / Medium / High), entitlement gating,
// daily High quota display & live decrement, Medium fallback notice, light/dark + 390px/320px,
// engine switch, and ?aitiers=0 kill switch.
//   node test/run-maik-effort-tiers-ui.mjs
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
const PORT = 9093, CDP = 9493, OUT = '/tmp/stewardmd-aitiers';
const USER_DIR = `/tmp/maik-aitiers-chrome-${process.pid}`;
const TYPES = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2',
};

let subscriberMode = false;
let highUsed = 0;
const HIGH_LIMIT = 2;
const explainBodies = [];

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const readJsonBody = () => new Promise((resolve) => {
    let buf = '';
    req.on('data', (c) => { buf += c; });
    req.on('end', () => { try { resolve(buf ? JSON.parse(buf) : {}); } catch { resolve({}); } });
  });

  if (p.endsWith('/api/billing/status') && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      signedIn: true,
      pro: subscriberMode,
      tier: subscriberMode ? 'physicianpro' : 'free',
      effortTiers: {
        enabled: true,
        canUseHigh: subscriberMode,
        highUsed,
        highLimit: HIGH_LIMIT,
        highRemaining: subscriberMode ? Math.max(0, HIGH_LIMIT - highUsed) : 0,
      },
    }));
    return;
  }

  if (p.endsWith('/api/ai/usage') && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      day: '2026-12-09',
      effortTiers: {
        enabled: true,
        canUseHigh: subscriberMode,
        highUsed,
        highLimit: HIGH_LIMIT,
        highRemaining: subscriberMode ? Math.max(0, HIGH_LIMIT - highUsed) : 0,
      },
    }));
    return;
  }

  if (p.endsWith('/refine') && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ primaryConcept: 'pneumonia', topic: 'pneumonia', intent: 'treatment', confidence: 0.9 }));
    return;
  }

  if (/\/explain$/.test(p) && req.method === 'POST') {
    readJsonBody().then((body) => {
      explainBodies.push(body);
      const reqEff = body.effort || (body.depth === 'brief' ? 'low' : body.depth === 'detailed' ? 'high' : 'medium');
      let actual = reqEff;
      let downgraded = false;
      let reason = null;
      let note = null;
      if (reqEff === 'high') {
        if (!subscriberMode) {
          actual = 'medium';
          downgraded = true;
          reason = 'free-user';
        } else if (highUsed >= HIGH_LIMIT) {
          actual = 'medium';
          downgraded = true;
          reason = 'high-daily-limit';
          note = 'Daily High limit (2 per day) reached. Answered at Medium.';
        } else {
          highUsed += 1;
        }
      }
      const tierInfo = {
        requested: reqEff,
        actual,
        model: actual === 'low' ? 'google:gemma@4-31b' : actual === 'high' ? 'deepseek:v4.1@flash-1017' : 'deepseek:v4@flash',
        downgraded,
        reason,
        note,
        canUseHigh: subscriberMode,
        highLimit: HIGH_LIMIT,
        highUsed,
        highRemaining: subscriberMode ? Math.max(0, HIGH_LIMIT - highUsed) : 0,
      };
      const answerText = `Management guidance (${actual} effort). Start empirical therapy after cultures.`;
      const wantsSse = (req.headers.accept || '').indexOf('text/event-stream') >= 0;
      if (wantsSse) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write('data: ' + JSON.stringify({ delta: answerText }) + '\n\n');
        const done = Object.assign({ done: true, tierInfo }, note ? { tierNote: note } : {});
        res.end('data: ' + JSON.stringify(done) + '\n\n');
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(Object.assign({ text: answerText, mode: 'grounded', tierInfo }, note ? { tierNote: note } : {})));
      }
    });
    return;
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
  ok(await until('!!(window.SMD_askMaik && window.SMD_AI)', 30000), `app and MaiK loaded (${url})`);
  await ev(`window.AI_PROXY="/api/ai";try{localStorage.setItem("smd_ai","1");localStorage.setItem("smd_maik_llm_first","1");localStorage.removeItem("smd_maik_len");if(SMD_AI.setFlag)SMD_AI.setFlag(true)}catch(e){};try{SMD_MAIK_ENGINE&&SMD_MAIK_ENGINE.setPref&&SMD_MAIK_ENGINE.setPref("cloud")}catch(e){};['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await ev(`SMD_askMaik("");1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikEffortBar')`), 'MaiK sheet + effort bar rendered');
  await sleep(600);
}

async function ask(qText) {
  await ev(`(()=>{const q=document.querySelector('#maikQ');q.value=${JSON.stringify(qText)};q.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#maikSend')?.click()})();1`);
}

const CONTRAST_HELPERS = `
  window.__rgb = function (c) { var d = document.createElement("i"); d.style.color = c; document.body.appendChild(d); var v = getComputedStyle(d).color; d.remove(); var m = v.match(/[\\d.]+/g).map(Number); if (/^color\\(srgb/.test(v)) m = m.slice(0, 3).map(function (x) { return Math.round(x * 255); }); return m; };
  window.__lum = function (m) { var a = m.slice(0, 3).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
  window.__cr = function (a, b) { var x = __lum(__rgb(a)), y = __lum(__rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
`;

async function measureGeometry(label) {
  const g = await ev(`(() => {
    const bar = document.getElementById('maikEffortBar');
    const cmp = document.querySelector('.maik-cmp');
    const meta = document.getElementById('maikEffortMeta');
    const btns = Array.from(bar.querySelectorAll('[data-maik-effort]'));
    const br = bar.getBoundingClientRect();
    const cr = cmp.getBoundingClientRect();
    const mr = meta.getBoundingClientRect();
    const sheet = document.getElementById('maikSheet');
    const pageBg = getComputedStyle(sheet).getPropertyValue('--mk-bg').trim() || '#ffffff';
    const act = btns.find(b => b.getAttribute('aria-checked') === 'true');
    const acs = act ? getComputedStyle(act) : null;
    const mcs = getComputedStyle(meta);
    return {
      hidden: bar.hidden,
      fits: br.right <= cr.right + 1 && mr.right <= cr.right + 1 && bar.scrollWidth <= bar.clientWidth + 1,
      btns: btns.map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.getAttribute('data-maik-effort'), h: b.offsetHeight, w: b.offsetWidth, clip: b.scrollWidth - b.clientWidth, disabled: b.disabled, checked: b.getAttribute('aria-checked'), left: r.left, right: r.right, top: r.top };
      }),
      metaText: meta.textContent.trim(),
      activeCr: acs ? __cr(acs.color, acs.backgroundColor) : 0,
      metaCr: __cr(mcs.color, pageBg),
    };
  })()`);
  ok(!g.hidden && g.fits, `${label}: effort bar visible and fits cleanly without overflow`);
  ok(g.btns.length === 3 && g.btns.every(b => b.h >= 44 && b.w >= 44 && b.clip <= 1), `${label}: all 3 buttons >=44x44 and unclipped (${g.btns.map(b => b.t + ':' + b.w + 'x' + b.h).join(', ')})`);
  let overlap = false;
  for (let i = 1; i < g.btns.length; i++) if (g.btns[i].left < g.btns[i - 1].right - 0.5) overlap = true;
  ok(!overlap, `${label}: effort buttons do not overlap`);
  ok(g.activeCr >= 4.5, `${label}: active option contrast ${g.activeCr.toFixed(1)}:1 (>= 4.5)`);
  ok(g.metaCr >= 4.5, `${label}: meta label contrast ${g.metaCr.toFixed(1)}:1 (>= 4.5)`);
  return g;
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
  await setWidth(390);

  // 1. Free user: Low + Medium selectable, High locked ("High: Pro only"), light/dark + 390/320
  subscriberMode = false;
  highUsed = 0;
  await openFresh(`http://localhost:${PORT}/`);
  await ev(CONTRAST_HELPERS);
  await ev(`localStorage.setItem("smd_maik_atmo_cfg", JSON.stringify({ light: { plain: true }, dark: { plain: true } })); 1`);
  await until(`document.getElementById('maikEffortMeta')?.textContent === 'High: Pro only'`, 5000);

  for (const dark of [false, true]) {
    await ev(`document.body.classList.toggle("dark", ${dark}); 1`);
    await sleep(200);
    for (const w of [390, 320]) {
      await setWidth(w);
      await sleep(200);
      const g = await measureGeometry(`free ${dark ? 'dark' : 'light'} ${w}px`);
      ok(g.metaText === 'High: Pro only' && g.btns[2].disabled === true && g.btns[1].checked === 'true',
        `free ${dark ? 'dark' : 'light'} ${w}px: Medium checked, High disabled, meta="${g.metaText}"`);
      await shot(`free-${dark ? 'dark' : 'light'}-${w}`);
    }
  }
  await ev(`document.body.classList.remove("dark"); 1`);
  await setWidth(390);

  // Clicking Low updates #maikLen -> Short and sends effort:"low"
  await ev(`document.querySelector('[data-maik-effort="low"]').click(); 1`);
  await sleep(100);
  const lenAfterLow = await ev(`document.getElementById('maikLen').textContent`);
  ok(lenAfterLow === 'Short', `tapping Low syncs #maikLen to "Short" (got ${lenAfterLow})`);
  await ask('Management of unusual xyzzy pneumonia low?');
  await until(`document.querySelectorAll('#maikBody .maik-b.ai').length >= 1 && !document.querySelector('#maikBody .maik-thinking')`, 15000);
  ok(explainBodies[0]?.effort === 'low' && explainBodies[0]?.depth === 'brief', `Low sends effort="low", depth="brief" (got ${JSON.stringify({ e: explainBodies[0]?.effort, d: explainBodies[0]?.depth })})`);

  // 2. Paying subscriber: High enabled, 2/day counter decrements live, 3rd falls back to Medium with 1-line notice
  subscriberMode = true;
  highUsed = 0;
  explainBodies.length = 0;
  await openFresh(`http://localhost:${PORT}/`);
  await ev(CONTRAST_HELPERS);
  await until(`document.getElementById('maikEffortMeta')?.textContent === '2/2 High left'`, 5000);
  const gPaid = await measureGeometry('paid light 390px');
  ok(gPaid.btns[2].disabled === false && gPaid.metaText === '2/2 High left', 'paid user sees High unlocked and "2/2 High left"');

  await ev(`document.querySelector('[data-maik-effort="high"]').click(); 1`);
  await sleep(100);
  ok(await ev(`document.getElementById('maikLen').textContent`) === 'Detailed', 'tapping High syncs #maikLen to "Detailed"');

  // 1st High answer -> 1/2 High left
  await ask('Management of unusual xyzzy sepsis 1?');
  await until(`document.getElementById('maikEffortMeta')?.textContent === '1/2 High left'`, 15000);
  ok(explainBodies[0]?.effort === 'high' && explainBodies[0]?.depth === 'detailed', '1st High sends effort="high", depth="detailed"');
  ok(await ev(`document.getElementById('maikEffortMeta')?.textContent`) === '1/2 High left', '1st High decrements live to "1/2 High left"');

  // 2nd High answer -> 0/2 High left
  await ask('Management of unusual xyzzy sepsis 2?');
  await until(`document.getElementById('maikEffortMeta')?.textContent === '0/2 High left'`, 15000);
  ok(await ev(`document.getElementById('maikEffortMeta')?.textContent`) === '0/2 High left', '2nd High decrements live to "0/2 High left"');

  // 3rd High answer -> answered at Medium + quiet one-line notice
  await ask('Management of unusual xyzzy sepsis 3?');
  const gotNote = await until(`(() => { const bs = document.querySelectorAll('#maikBody .maik-b.ai'); const b = bs[bs.length - 1]; return !!(b && b.querySelector('.maik-tiernote')); })()`, 15000);
  ok(gotNote, '3rd High answer renders quiet .maik-tiernote fallback notice');
  const noteCheck = await ev(`(() => {
    const bs = document.querySelectorAll('#maikBody .maik-b.ai');
    const b = bs[bs.length - 1];
    const n = b.querySelector('.maik-tiernote');
    return { text: n ? n.textContent : '', role: n ? n.getAttribute('role') : null, body: b.innerText };
  })()`);
  ok(noteCheck.text === 'Daily High limit (2 per day) reached. Answered at Medium.' && noteCheck.role === 'note',
    'exact fallback notice shown: ' + JSON.stringify(noteCheck.text));
  ok(/Management guidance \(medium effort\)/.test(noteCheck.body), 'answer content is present at Medium');
  await shot('paid-fallback-notice');

  // 3. Switching engine to rag (MaiK Edge) hides effort bar; switching back to cloud reveals it
  await ev(`SMD_MAIK_ENGINE.setPref('rag'); 1`);
  await sleep(100);
  ok(await ev(`document.getElementById('maikEffortBar').hidden`) === true, 'effort bar hidden when engine is MaiK Edge (rag)');
  await ev(`SMD_MAIK_ENGINE.setPref('cloud'); 1`);
  await sleep(100);
  ok(await ev(`document.getElementById('maikEffortBar').hidden`) === false, 'effort bar shown again when engine returns to Cloud');

  // 4. ?aitiers=0 kill switch hides effort bar, drops effort param, and suppresses notice
  explainBodies.length = 0;
  await openFresh(`http://localhost:${PORT}/?aitiers=0`);
  await ev(`document.getElementById('maikNew')?.click(); 1`);
  await sleep(150);
  ok(await ev(`document.getElementById('maikEffortBar').hidden`) === true, '?aitiers=0 hides #maikEffortBar');
  await ev(`localStorage.setItem('smd_maik_len', 'long'); 1`);
  await ask('Management of unusual xyzzy sepsis 4?');
  await until(`document.querySelectorAll('#maikBody .maik-b.ai').length >= 1 && !document.querySelector('#maikBody .maik-thinking')`, 15000);
  ok(explainBodies[0]?.effort === undefined, '?aitiers=0 does not send effort param');
  ok(await ev(`document.querySelectorAll('#maikBody .maik-tiernote').length`) === 0, '?aitiers=0 suppresses .maik-tiernote');

  const mine = exceptions.filter((x) => /home\.js|reasoning\.js|maik-engine|maik-polish/.test(JSON.stringify(x)));
  ok(mine.length === 0, `no uncaught exceptions from MaiK files (${mine.length})`);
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
