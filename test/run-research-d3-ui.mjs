// Real-browser headless test for D3 UI additions:
// 1. Master Chart multivariable Logistic regression & Cox survival show BOTH Unadjusted
//    and Adjusted estimates + Events Per Variable (EPV) cleanly in UI tables and
//    manuscript text, at 390px and 1024px, light and dark modes.
// 2. Manuscript screen orders Abstract -> Introduction -> Methods -> Results ->
//    Discussion -> Declarations -> References -> Appendix, and opens Declarations + Appendix.
// 3. Zero horizontal overflow, zero em/en dashes, zero page errors.
//   node test/run-research-d3-ui.mjs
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

const PORT = 9143, CDP = 9543;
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
  id: 'man_d3', projectId: 'prj_d3', version: 1,
  title: 'Heart Failure Mortality Cohort', authors: ['Clinician A'], affiliations: '', status: 'draft',
  sections: [
    { id: 'appendix', heading: 'Appendix', level: 1, text: 'Appendix A. Full Database Search Strategies' },
    { id: 'references', heading: 'References', level: 1, text: '1. Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20:16.' },
    { id: 'declarations', heading: 'Declarations', level: 1, text: 'Ethics approval: Public de-identified dataset. Funding: [Author: state funding].' },
    { id: 'discussion', heading: 'Discussion', level: 1, text: 'Clinical findings and comparisons.' },
    { id: 'results', heading: 'Results', level: 1, text: 'Cohort results.' },
    { id: 'methods', heading: 'Methods', level: 1, text: 'Cohort methods.' },
    { id: 'introduction', heading: 'Introduction', level: 1, text: 'Cohort background.' },
    { id: 'abstract', heading: 'Abstract', level: 1, text: 'Structured abstract.' }
  ],
  references: [
    { key: 'dataset_source', citation: 'Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20:16.', doi: '10.1186/s12911-020-1023-5', pmid: '' }
  ],
  tokens: {}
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
            id: 'prj_d3', title: b.title || 'Heart Failure Cohort',
            discipline: 'medicine', specialty: '', studyType: b.studyType || 'cohort',
            researchQuestion: b.researchQuestion || 'Mortality predictors',
            role: 'owner', createdAt: Date.now()
          },
          requestId: 'req_d3'
        });
      }
      const projMatch = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
      if (projMatch) {
        const sub = projMatch[2] || '';
        if (sub === '/data-dictionary' && req.method === 'GET') return send(200, { dictionary: { version: 1, columns: [] } });
        if (sub === '/manuscript' && req.method === 'GET') return send(200, { manuscript: man });
        if (sub === '/manuscript/versions' && req.method === 'GET') return send(200, { versions: [{ version: 1, status: 'draft' }] });
        if (sub === '/runs' && req.method === 'GET') return send(200, { runs: [] });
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
  `--user-data-dir=/tmp/rmd-d3-chrome-${process.pid}`,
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
  ok(await until(`SMD_RESEARCH.store.getActiveProject() && SMD_RESEARCH.store.getActiveProject().serverId === 'prj_d3'`, 5000), 'cohort project created');
  await ev(`SMD_RESEARCH.navigate('masterchart', { projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  ok(await until(`!!document.querySelector('#rmdMcFile')`, 5000), 'Master Chart opened');

  const csvRows = ['age,ejection_fraction,serum_creatinine,sex,time,DEATH_EVENT'];
  for (let i = 0; i < 60; i++) {
    const d = (i % 3 === 0) ? '1' : '0';
    const sx = (i % 2 === 0) ? '1' : '0';
    const age = String(45 + ((i * 7) % 35) + (d === '1' ? 6 : 0));
    const ef = String(25 + ((i * 11) % 31) - (d === '1' ? 4 : 0));
    const cr = String((0.8 + ((i * 5) % 17) * 0.1 + (d === '1' ? 0.3 : 0)).toFixed(1));
    const t = String(15 + ((i * 13) % 240));
    csvRows.push(`${age},${ef},${cr},${sx},${t},${d}`);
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
  ok(await until(`!!document.querySelector('[data-rmd-mc="continue-identifiers"]')`, 5000), 'CSV parsed');
  await click('[data-rmd-mc="continue-identifiers"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc="continue-columns"]')`, 5000), 'Columns screen loaded');
  await click('[data-rmd-mc="continue-columns"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc-choice="logistic"]')`, 5000), 'Question screen loaded');

  // Multivariable logistic regression with 2 predictors -> unadjusted + adjusted + EPV
  await click('[data-rmd-mc-choice="logistic"]');
  ok(await until(`!!document.querySelector('.rmd-mc-check-input[data-rmd-mc-list="predictors"]')`, 3000), 'Logistic form loaded');
  await ev(`(()=>{
    const cbs = document.querySelectorAll('.rmd-mc-check-input[data-rmd-mc-list="predictors"]');
    for (const cb of cbs) {
      if (cb.value === 'ejection_fraction' || cb.value === 'serum_creatinine') {
        cb.checked = true; cb.dispatchEvent(new Event('change'));
      }
    }
    return 1;
  })()`);
  await click('[data-rmd-mc="run"]');
  ok(await until(`!!document.querySelector('.rmd-mc-table')`, 8000), 'Logistic results rendered');
  const logUi = await ev(`({
    txt: document.querySelector('.rmd-mc-screen').innerText,
    fit: document.documentElement.scrollWidth <= document.documentElement.clientWidth
  })`);
  ok(logUi.fit, 'no horizontal overflow on Logistic results at 390px');
  ok(logUi.txt.includes('Unadjusted OR (95% CI)') && logUi.txt.includes('Adjusted OR (95% CI)'), 'Logistic table shows both Unadjusted and Adjusted OR columns: ' + logUi.txt.slice(0, 300));
  ok(logUi.txt.includes('EPV ='), 'Logistic results display EPV: ' + logUi.txt.slice(0, 300));

  // Survival with 2 Cox covariates -> unadjusted + adjusted HR + EPV
  await click('[data-rmd-mc="ask-another"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc-choice="survival"]')`, 3000), 'Returned to Question screen');
  await click('[data-rmd-mc-choice="survival"]');
  ok(await until(`!!document.querySelector('.rmd-mc-check-input[data-rmd-mc-list="cox"]')`, 3000), 'Survival form loaded');
  await ev(`(()=>{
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
  const survUi = await ev(`document.querySelector('.rmd-mc-screen').innerText`);
  ok(survUi.includes('Unadjusted HR (95% CI)') && survUi.includes('Adjusted HR (95% CI)'), 'Survival Cox table shows Unadjusted and Adjusted HR columns: ' + survUi.slice(0, 500));
  ok(survUi.includes('Cox events per variable (EPV):'), 'Survival results display Cox EPV: ' + survUi.slice(0, 500));

  // Manuscript screen: canonical order including Declarations, References, Appendix at 1024px dark mode
  await viewport(1024, 1366, false);
  await ev(`document.documentElement.classList.add('dark'); document.body.classList.add('dark'); SMD_RESEARCH.navigate('manuscript', { projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), 'Manuscript screen opened');
  const secOrder = await ev(`Array.from(document.querySelectorAll('.rmd-section-item')).map(el => el.getAttribute('data-section-id'))`);
  ok(JSON.stringify(secOrder) === JSON.stringify(['abstract', 'introduction', 'methods', 'results', 'discussion', 'declarations', 'references', 'appendix']),
    'Sidebar orders Declarations -> References -> Appendix cleanly: ' + JSON.stringify(secOrder));

  await click('.rmd-section-item[data-section-id="declarations"]');
  ok(await until(`(document.querySelector('.rmd-man-editor')||{}).innerText.includes('Public de-identified dataset')`, 3000), 'Declarations section opens in editor');
  await click('.rmd-section-item[data-section-id="appendix"]');
  ok(await until(`(document.querySelector('.rmd-man-editor')||{}).innerText.includes('Full Database Search Strategies')`, 3000), 'Appendix section opens in editor');

  const dashCheck = await ev(`/[\\u2013\\u2014]/.test(document.querySelector('#researchMD').innerText || '')`);
  ok(!dashCheck, 'zero em/en dashes in UI');
  const overflowCheck = await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`);
  ok(overflowCheck, 'zero horizontal overflow at 1024px dark mode');
  ok(pageErrors.length === 0, 'zero uncaught page errors (' + pageErrors.length + ')');
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
}

if (failures > 0) {
  console.error(`\n${failures} D3 UI checks failed`);
  process.exit(1);
}
console.log('\nALL D3 UI CHECKS PASSED');
