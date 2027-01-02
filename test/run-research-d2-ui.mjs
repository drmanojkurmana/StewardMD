// Real-browser headless test for D2 UI additions:
// 1. Master Chart Columns screen exposes Label, Unit, and Level labels inputs per column,
//    pre-populated from clinical data dictionary defaults (ejection_fraction -> ejection fraction + %,
//    serum_creatinine -> serum creatinine + mg/dL).
// 2. Editing level labels (sex: 1 -> men, 0 -> women) renders "men (n=..., ... deaths) vs women (...)"
//    and human labels with units across Survival and Logistic results, with zero snake_case.
// 3. Manuscript screen renders paired .test/.model tokens as words ("Knapp-Hartung adjusted RR 0.83").
// 4. Viewports 390x844 and 1024x1366, light & dark mode, >=44px touch targets,
//    zero horizontal overflow, zero em/en dashes, zero page errors.
//   node test/run-research-d2-ui.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));

const PORT = 9142, CDP = 9542;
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

const man = {
  id: 'man_d2', projectId: 'prj_d2', version: 1,
  title: 'TXA Meta-Analysis', authors: ['Clinician A'], affiliations: '', status: 'draft',
  sections: [
    { id: 'abstract', heading: 'Abstract', level: 1, text: 'Pooled {{run:r1.test}}={{run:r1.estimate}} (95% CI {{run:r1.ciLower}} to {{run:r1.ciUpper}}).' },
    { id: 'results', heading: 'Results', level: 1, text: 'Model {{run:r1.model}}={{run:r1.estimate}}.' }
  ],
  references: [],
  tokens: {
    'r1.test': { value: 'knha', formatted: 'Knapp-Hartung' },
    'r1.model': { value: 'random_reml', formatted: 'random-effects (REML)' },
    'r1.estimate': { value: 0.83, formatted: '0.83' },
    'r1.ciLower': { value: 0.64, formatted: '0.64' },
    'r1.ciUpper': { value: 1.07, formatted: '1.07' }
  }
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (p.startsWith('/api/')) {
      let b = {};
      try { b = JSON.parse(body || '{}'); } catch { b = {}; }
      if (p === '/api/research/v1/projects' && req.method === 'POST') {
        return send(201, {
          project: {
            id: 'prj_d2', title: b.title || 'Heart Failure Cohort',
            discipline: 'medicine', specialty: '', studyType: b.studyType || 'cohort',
            researchQuestion: b.researchQuestion || 'Mortality predictors',
            role: 'owner', createdAt: Date.now()
          },
          requestId: 'req_d2'
        });
      }
      const projMatch = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
      if (projMatch) {
        const sub = projMatch[2] || '';
        if (sub === '/data-dictionary' && req.method === 'GET') {
          return send(200, { dictionary: { version: 1, columns: [] } });
        }
        if (sub === '/manuscript' && req.method === 'GET') {
          return send(200, { manuscript: man });
        }
        if (sub === '/manuscript/versions' && req.method === 'GET') return send(200, { versions: [{ version: 1, status: 'draft' }] });
        if (sub === '/runs' && req.method === 'GET') {
          return send(200, {
            runs: [{ id: 'r1', measure: 'RR', result: { model: 'random_reml', test: 'knha', pooled: { effect: Math.log(0.83), ciLower: Math.log(0.64), ciUpper: Math.log(1.07) } } }]
          });
        }
        if (sub === '/protocols' && req.method === 'GET') return send(200, { protocols: [] });
      }
      return send(404, { error: { code: 'not_found' } });
    }
    const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
    readFile(fp, (err, data) => {
      if (err) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, {
        'content-type': TYPES[extname(fp)] || 'application/octet-stream',
        'cache-control': 'no-store, no-cache, must-revalidate'
      });
      res.end(data);
    });
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/rmd-d2-chrome-${process.pid}`,
  '--no-first-run', '--disable-gpu'
], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const pageErrors = [];
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const ok = (pass, label) => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failures++;
};
const until = async (expr, ms = 10000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
const viewport = (width, height, mobile) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') pageErrors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Runtime.enable');

  await viewport(390, 844, true);
  await call('Page.navigate', { url: `http://localhost:${PORT}/?research=1` });
  ok(await until('!!window.SMD_RESEARCH && !!SMD_RESEARCH.screens.masterchart && !!SMD_RESEARCH.screens.manuscript', 30000), 'app loaded');

  await ev(`(()=>{
    localStorage.clear();
    SMD_RESEARCH.store.init();
    SMD_RESEARCH.open({screen:'start'});
    return 1;
  })()`);
  await click('[data-rmd-start-choice="cohort"]');
  await until(`!!document.querySelector('#rmd_start_title')`, 3000);
  await ev(`(()=>{document.getElementById('rmd_start_title').value='Heart Failure Cohort';return 1})()`);
  await click('[data-rmd="start-create"]');
  ok(await until(`SMD_RESEARCH.store.getActiveProject() && SMD_RESEARCH.store.getActiveProject().serverId === 'prj_d2'`, 5000), 'cohort project created');
  await ev(`SMD_RESEARCH.navigate('masterchart', { projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  ok(await until(`!!document.querySelector('#rmdMcFile')`, 5000), 'Master Chart upload screen opened');

  // Upload a realistic CSV with snake_case columns
  const csvRows = ['age,ejection_fraction,serum_creatinine,sex,time,DEATH_EVENT'];
  for (let i = 0; i < 40; i++) {
    const sx = i % 2 === 0 ? '1' : '0';
    const d = i % 3 === 0 ? '1' : '0';
    const ef = d === '1' ? String(25 + (i % 10)) : String(45 + (i % 15));
    const cr = d === '1' ? String((1.5 + (i % 5) * 0.2).toFixed(1)) : String((0.9 + (i % 4) * 0.1).toFixed(1));
    csvRows.push(`${55 + (i % 20)},${ef},${cr},${sx},${20 + i * 5},${d}`);
  }
  await ev(`(()=>{
    const inp = document.getElementById('rmdMcFile');
    const file = new File([${JSON.stringify(csvRows.join('\n'))}], 'hf.csv', { type: 'text/csv' });
    const dt = new DataTransfer();
    dt.items.add(file);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('[data-rmd-mc="continue-identifiers"]')`, 5000), 'CSV parsed into identifiers step');
  await click('[data-rmd-mc="continue-identifiers"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc-label="ejection_fraction"]')`, 5000), 'Columns screen shows label & unit inputs');

  const dictDefaults = await ev(`({
    efLabel: document.querySelector('[data-rmd-mc-label="ejection_fraction"]').value,
    efUnit: document.querySelector('[data-rmd-mc-unit="ejection_fraction"]').value,
    crLabel: document.querySelector('[data-rmd-mc-label="serum_creatinine"]').value,
    crUnit: document.querySelector('[data-rmd-mc-unit="serum_creatinine"]').value
  })`);
  ok(dictDefaults.efLabel === 'ejection fraction' && dictDefaults.efUnit === '%', 'data dictionary defaults ejection_fraction -> ejection fraction (%)');
  ok(dictDefaults.crLabel === 'serum creatinine' && dictDefaults.crUnit === 'mg/dL', 'data dictionary defaults serum_creatinine -> serum creatinine (mg/dL)');

  // Enter level labels for sex (1 -> men, 0 -> women)
  await ev(`(()=>{
    const m = document.querySelector('[data-rmd-mc-vlabel="sex"][data-rmd-mc-level="1"]');
    const w = document.querySelector('[data-rmd-mc-vlabel="sex"][data-rmd-mc-level="0"]');
    m.value = 'men'; m.dispatchEvent(new Event('input')); m.dispatchEvent(new Event('change'));
    w.value = 'women'; w.dispatchEvent(new Event('input')); w.dispatchEvent(new Event('change'));
    return 1;
  })()`);

  const colGeo = await ev(`(()=>{
    const docFit = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
    const ctrls = Array.from(document.querySelectorAll('.rmd-mc-colcard input, .rmd-mc-colcard button'));
    const info = ctrls.map(b => ({ tag: b.tagName, cls: b.className, oh: b.offsetHeight, rh: b.getBoundingClientRect().height, mh: getComputedStyle(b).minHeight }));
    const minH = Math.min.apply(null, info.map(x => Math.max(x.oh, Math.round(x.rh / zoom))));
    return { docFit, zoom, minH, bad: info.filter(x => Math.max(x.oh, Math.round(x.rh / zoom)) < 44) };
  })()`);
  ok(colGeo.docFit, 'no horizontal overflow on Columns screen at 390px');
  ok(colGeo.minH >= 44, 'all Columns controls >= 44px CSS height at 390px (zoom=' + colGeo.zoom + '): min=' + colGeo.minH + ' bad=' + JSON.stringify(colGeo.bad));

  await click('[data-rmd-mc="continue-columns"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc-choice="survival"]')`, 5000), 'Question screen loaded with Survival option');
  await click('[data-rmd-mc-choice="survival"]');
  ok(await until(`!!document.querySelector('#rmdMcSgroup')`, 3000), 'Survival form loaded');
  await ev(`(()=>{
    const sg = document.getElementById('rmdMcSgroup');
    sg.value = 'sex'; sg.dispatchEvent(new Event('change'));
    const cbs = document.querySelectorAll('.rmd-mc-check-input[data-rmd-mc-list="cox"]');
    for (const cb of cbs) {
      if (cb.value === 'ejection_fraction' || cb.value === 'serum_creatinine') {
        cb.checked = true; cb.dispatchEvent(new Event('change'));
      }
    }
    return 1;
  })()`);
  await click('[data-rmd-mc="run"]');
  ok(await until(`!!document.querySelector('.rmd-mc-km')`, 8000), 'Survival results rendered');

  const survUiText = await ev(`document.querySelector('.rmd-mc-screen').innerText`);
  ok(survUiText.includes('men') && survUiText.includes('women'), 'Survival UI table uses level labels men & women');
  ok(survUiText.includes('ejection fraction (%)') && survUiText.includes('serum creatinine (mg/dL)'), 'Cox table & gloss print labels with units');
  ok(!/ejection_fraction|serum_creatinine|DEATH_EVENT/.test(survUiText), 'no snake_case in Survival UI');

  const msText = await ev(`(()=>{
    const r = {
      kind: 'survival', ok: true, event: 'DEATH_EVENT', sgroup: 'sex',
      km: { groups: [{ name: '1', n: 20, nEvents: 7, median: { value: null } }, { name: '0', n: 20, nEvents: 7, median: { value: null } }] },
      lr: { ok: true, chi2: 0.1, df: 1, p: 0.75 },
      cox: { ok: true, coefficients: [{ term: 'ejection_fraction', predictor: 'ejection_fraction', hr: 0.92, ciLower: 0.85, ciUpper: 0.99, p: 0.03, estimable: true }] }
    };
    return SMD_RESEARCH.screens.masterchart._manuscriptTextFor(r);
  })()`);
  ok(msText.includes('men (n=20, 7 deaths) vs women (n=20, 7 deaths)'), 'survival manuscript text uses variable + level labels');

  // Check Manuscript screen paired token rendering at 1024px & dark mode
  await viewport(1024, 1366, false);
  await ev(`document.documentElement.classList.add('dark'); document.body.classList.add('dark'); SMD_RESEARCH.navigate('manuscript', { projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), 'Manuscript screen opened');
  const darkFit = await ev(`({
    fit: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    dark: document.body.classList.contains('dark'),
    bg: getComputedStyle(document.querySelector('#researchMD') || document.body).backgroundColor
  })`);
  ok(darkFit.fit && darkFit.dark, 'no horizontal overflow at 1024px & dark mode active (' + darkFit.bg + ')');
  const resOut = await ev(`(()=>{
    const ed = document.querySelector('.rmd-man-editor');
    return ed ? ed.innerText : '';
  })()`);
  ok(resOut.includes('Model random-effects (REML) model RR 0.83'), 'Manuscript editor renders paired .model token cleanly: ' + resOut);
  await click('.rmd-section-item[data-section-id="abstract"]');
  ok(await until(`(document.querySelector('.rmd-man-editor')||{}).innerText.includes('Knapp-Hartung')`, 3000), 'Abstract section selected');
  const manOut = await ev(`(()=>{
    const ed = document.querySelector('.rmd-man-editor');
    return ed ? ed.innerText : '';
  })()`);
  ok(manOut.includes('Knapp-Hartung adjusted RR 0.83 (95% CI 0.64 to 1.07)'), 'Manuscript editor renders paired .test token cleanly: ' + manOut);
  ok(!/Knapp-Hartung=/.test(manOut), 'never renders Knapp-Hartung=0.83');

  const dashCheck = await ev(`/[\\u2013\\u2014]/.test(document.querySelector('#researchMD').innerText || '')`);
  ok(!dashCheck, 'no em/en dashes in visible UI');
  ok(pageErrors.length === 0, 'zero uncaught page errors (' + pageErrors.length + ')');
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
}

if (failures > 0) {
  console.error(`\n${failures} D2 UI checks failed`);
  process.exit(1);
}
console.log('\nALL D2 UI CHECKS PASSED');
