// Real-browser headless test for D1 UI additions:
// 1. Master Chart "Where is this data from?" DOI lookup via CrossRef/paper-card,
//    persistence into Ask MaiK manuscript_draft (input.datasetSource + fetchBackgroundRefs).
// 2. Manuscript "Background citations (PubMed)" flagging uncited claims in Introduction,
//    proposing verified PubMed citations, and applying "Cite this" (updating text,
//    References section, and PUT /manuscript/references).
// 3. Viewports 390x844 and 1024x1366, light & dark mode, 44px touch targets,
//    zero horizontal overflow, zero em/en dashes, zero page errors.
//   node test/run-research-d1-ui.mjs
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

const PORT = 9141, CDP = 9541;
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

const apiCalls = [];
const mans = {};
function baseManuscript(pid) {
  return {
    id: 'man_d1', projectId: pid, version: 1,
    title: 'Heart Failure Cohort', authors: ['Clinician A'], affiliations: '', status: 'draft',
    sections: [
      { id: 'abstract', heading: 'Abstract', level: 1, text: 'Cohort study of heart failure.' },
      { id: 'introduction', heading: 'Introduction', level: 1, text: 'Heart failure causes high mortality worldwide. This study aimed to assess predictors of death.' },
      { id: 'methods', heading: 'Methods', level: 1, text: 'Data came from a clinical cohort.' },
      { id: 'results', heading: 'Results', level: 1, text: 'Observed 96 deaths.' },
      { id: 'discussion', heading: 'Discussion', level: 1, text: 'Serum creatinine predicts mortality.' }
    ],
    references: [],
    tokens: {}
  };
}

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
      apiCalls.push({ method: req.method, path: p, body: b });
      if (p === '/api/research/v1/projects' && req.method === 'POST') {
        return send(201, {
          project: {
            id: 'prj_d1', title: b.title || 'Heart Failure Cohort',
            discipline: 'medicine', specialty: '', studyType: 'cohort',
            researchQuestion: b.researchQuestion || 'Risk factors for mortality in heart failure',
            role: 'owner', createdAt: Date.now()
          },
          requestId: 'req_d1'
        });
      }
      const projMatch = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
      if (projMatch) {
        const pid = projMatch[1];
        const sub = projMatch[2] || '';
        if (sub === '/paper-card' && req.method === 'POST') {
          return send(200, {
            card: {
              pmid: '32013925', pmcid: '', doi: '10.1186/s12911-020-1023-5',
              title: 'Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone',
              journal: 'BMC Med Inform Decis Mak', year: 2020, volume: '20', issue: '1', pages: '16',
              authors: ['Chicco D', 'Jurman G'], hasMoreAuthors: false,
              citation: 'Chicco D, Jurman G. Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone. BMC Med Inform Decis Mak. 2020;20(1):16. doi:10.1186/s12911-020-1023-5. PMID 32013925.'
            }
          });
        }
        if (sub === '/citations/suggest' && req.method === 'POST') {
          return send(200, {
            query: 'heart failure mortality',
            references: [
              {
                key: 'pmid32013925',
                citation: 'Chicco D, Jurman G. Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone. BMC Med Inform Decis Mak. 2020;20(1):16. doi:10.1186/s12911-020-1023-5. PMID 32013925.',
                title: 'Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone',
                authors: ['Chicco D', 'Jurman G'], journal: 'BMC Med Inform Decis Mak',
                year: 2020, volume: '20', issue: '1', pages: '16',
                doi: '10.1186/s12911-020-1023-5', pmid: '32013925'
              }
            ]
          });
        }
        if (sub === '/ai-draft' && req.method === 'POST') {
          return send(200, {
            model: 'gemini-2.5-flash',
            costInr: 1.5,
            draft: {
              id: 'drf_d1', status: 'unverified', task: 'manuscript_draft',
              title: 'Heart Failure Cohort',
              sections: [
                { id: 'abstract', heading: 'Abstract', text: 'Retrospective cohort study.' },
                { id: 'introduction', heading: 'Introduction', text: 'Heart failure causes high mortality worldwide. This study aimed to evaluate predictors.' },
                { id: 'methods', heading: 'Methods', text: 'Data came from the public dataset [@dataset_pmid32013925].' },
                { id: 'results', heading: 'Results', text: 'Observed 96 deaths.' },
                { id: 'discussion', heading: 'Discussion', text: 'Findings match prior work [@dataset_pmid32013925].' }
              ],
              references: [
                {
                  key: 'dataset_pmid32013925',
                  citation: 'Chicco D, Jurman G. Machine learning can predict survival of patients with heart failure from serum creatinine and ejection fraction alone. BMC Med Inform Decis Mak. 2020;20(1):16. doi:10.1186/s12911-020-1023-5. PMID 32013925.',
                  doi: '10.1186/s12911-020-1023-5', pmid: '32013925'
                }
              ]
            }
          });
        }
        if (sub === '/manuscript' && req.method === 'GET') {
          if (!mans[pid]) mans[pid] = baseManuscript(pid);
          return send(200, { manuscript: mans[pid] });
        }
        if (sub === '/manuscript/versions' && req.method === 'GET') return send(200, { versions: [{ version: 1, status: 'draft' }] });
        if (sub === '/manuscript/references' && req.method === 'PUT') {
          if (!mans[pid]) mans[pid] = baseManuscript(pid);
          mans[pid].references = Array.isArray(b.references) ? b.references : [];
          return send(200, { references: mans[pid].references, version: mans[pid].version });
        }
        const secMatch = sub.match(/^\/manuscript\/sections\/([^/]+)$/);
        if (secMatch && req.method === 'PUT') {
          if (!mans[pid]) mans[pid] = baseManuscript(pid);
          const man = mans[pid];
          let sec = man.sections.find((s) => s.id === secMatch[1]);
          if (!sec) { sec = { id: secMatch[1], heading: b.heading || secMatch[1], level: 1, text: '' }; man.sections.push(sec); }
          sec.text = b.text || '';
          sec.heading = b.heading || sec.heading;
          return send(200, { ok: true, version: man.version, tokens: {} });
        }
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
  `--user-data-dir=/tmp/rmd-d1-chrome-${process.pid}`,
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
  ok(await until(`!!document.querySelector('[data-rmd-start-choice="masterchart"]')`, 5000), 'start screen loaded');
  await click('[data-rmd-start-choice="masterchart"]');
  await until(`!!document.querySelector('#rmd_start_title')`, 3000);
  await ev(`(()=>{document.getElementById('rmd_start_title').value='Heart Failure Cohort';return 1})()`);
  await click('[data-rmd="start-create"]');
  ok(await until(`SMD_RESEARCH.store.getActiveProject() && SMD_RESEARCH.store.getActiveProject().serverId === 'prj_d1'`, 5000), 'project prj_d1 created');

  await click('[data-rmd-mc="sample"]');
  ok(await until(`!!document.querySelector('[data-rmd-mc-source-card]')`, 5000), 'Where is this data from? card visible on identifiers step');

  // Switch to published dataset mode & look up DOI
  await click('[data-rmd-mc="source-mode-published"]');
  ok(await until(`!!document.querySelector('#rmdMcSourceDoi')`, 3000), 'DOI input rendered');
  await ev(`(()=>{const i=document.getElementById('rmdMcSourceDoi');i.value='10.1186/s12911-020-1023-5';i.dispatchEvent(new Event('input'));return 1})()`);
  await click('[data-rmd-mc="lookup-source-doi"]');
  ok(await until(`/Chicco D, Jurman G/.test((document.querySelector('.rmd-mc-source-preview')||{}).innerText||'')`, 5000), 'verified Chicco & Jurman citation preview rendered');

  const mcGeometry = await ev(`(()=>{
    const docFit = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    const btns = Array.from(document.querySelectorAll('.rmd-mc-source-card button, .rmd-mc-source-card input'));
    const info = btns.map(b => ({ tag: b.tagName, cls: b.className, h: b.getBoundingClientRect().height, mh: getComputedStyle(b).minHeight }));
    const minH = Math.min.apply(null, info.map(x => x.h));
    return { docFit, minH, info };
  })()`);
  ok(mcGeometry.docFit, 'no horizontal overflow on Master Chart source card at 390px');
  ok(mcGeometry.minH >= 44, 'all Master Chart source controls >= 44px at 390px: min=' + mcGeometry.minH);

  await click('[data-rmd-mc="continue-identifiers"]');
  await click('[data-rmd-mc="continue-columns"]');
  ok(await until(`/Chicco D, Jurman G/.test((document.querySelector('.rmd-mc-source-bar')||{}).innerText||'')`, 3000), 'Question screen shows verified Data source summary bar');

  // Open Manuscript at 1024x1366 and test Ask MaiK datasetSource forwarding + background citation UI
  await viewport(1024, 1366, false);
  await ev(`SMD_RESEARCH.navigate('manuscript', { projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), 'manuscript screen opened');

  // Click Ask MaiK to draft manuscript and verify datasetSource was forwarded
  // A saved draft collapses the AI card to "Draft ready"; Redraft opens it.
  await click('[data-rmd="manuscript-redraft"]');
  await until(`!!document.querySelector('.rmd-man-ai-wrap [data-rmd-ai="ask"]')`, 3000);
  await click('.rmd-man-ai-wrap [data-rmd-ai="ask"]');
  ok(await until(`!!document.querySelector('.rmd-drafted-by-maik') || (document.body.innerText||'').includes('Drafted by MaiK')`, 5000), 'Ask MaiK draft applied');
  const quoteCalls = apiCalls.filter((c) => /\/v1\/(ai-quote|credits)/.test(c.path)).length;
  ok(quoteCalls <= 6, 'failed price quote is not retried on every render: ' + quoteCalls + ' calls');
  const aiReq = apiCalls.find((c) => c.path.endsWith('/ai-draft'));
  ok(!!aiReq && aiReq.body.input && aiReq.body.input.datasetSource && aiReq.body.input.datasetSource.doi === '10.1186/s12911-020-1023-5', 'ai-draft input includes verified datasetSource DOI');
  ok(!!aiReq && aiReq.body.input.fetchBackgroundRefs === true, 'ai-draft input requests fetchBackgroundRefs');

  // Switch to Introduction and test Background citations card
  await click('.rmd-section-item[data-section-id="introduction"]');
  ok(await until(`!!document.querySelector('[data-rmd-cite-card]')`, 3000), 'Background citations card rendered on Introduction');
  ok(/1 uncited claim flagged/.test(await ev(`document.querySelector('[data-rmd-cite-card]').innerText`)), 'uncited claim flagged in Introduction');

  await click('[data-rmd-cite-find="0"]');
  ok(await until(`!!document.querySelector('[data-rmd-cite-apply]')`, 5000), 'PubMed citation suggestion rendered');
  const citeGeo = await ev(`(()=>{
    const docFit = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    const btns = Array.from(document.querySelectorAll('.rmd-cite-card button, .rmd-cite-card input'));
    const minH = Math.min.apply(null, btns.map(b => b.getBoundingClientRect().height));
    return { docFit, minH };
  })()`);
  ok(citeGeo.docFit, 'no horizontal overflow on Background citations card at 1024px');
  ok(citeGeo.minH >= 44, 'all Background citations controls >= 44px: min=' + citeGeo.minH);

  await click('[data-rmd-cite-apply]');
  ok(await until(`/No uncited claims flagged/.test((document.querySelector('[data-rmd-cite-card]')||{}).innerText||'')`, 3000), 'Cite this cleared uncited claim flag');
  const putRefsCall = apiCalls.filter((c) => c.method === 'PUT' && c.path.endsWith('/manuscript/references')).pop();
  ok(!!putRefsCall && putRefsCall.body.references.some((r) => r.pmid === '32013925'), 'PUT /manuscript/references persisted cited PubMed reference');

  // Check 390px + dark mode on Manuscript background citations card
  await viewport(390, 844, true);
  await ev(`document.documentElement.classList.add('dark'); 1`);
  await click('[data-rmd-phone-tab="detail"]');
  const mobileOk = await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`);
  ok(mobileOk, 'no horizontal overflow on Manuscript Background citations card at 390px dark mode');

  const dashCheck = await ev(`/[\\u2013\\u2014]/.test(document.querySelector('#researchMD').innerText || '')`);
  ok(!dashCheck, 'no em/en dashes in visible ResearchMD UI text');
  ok(pageErrors.length === 0, 'zero uncaught page errors (' + pageErrors.length + ')');
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
}

if (failures > 0) {
  console.error(`\n${failures} D1 UI checks failed`);
  process.exit(1);
}
console.log('\nALL D1 UI CHECKS PASSED');
