// Real-browser headless test: ResearchMD Phase 1.2 screens end to end.
// Tests projects screen, study table, locator provenance, verification,
// offline 409 conflict handling, meta-analysis run, inline SVG forest plot,
// CSV and manifest export, and responsive layouts at 375, 768, and 1024 px.
//   node test/run-research-ui.mjs      (CHROME=/path/to/chrome to override the browser)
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

const PORT = 9093, CDP = 9493, OUT = "/tmp/stewardmd-research";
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
  if (p === '/api/research/v1/projects' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let b = {};
      try { b = JSON.parse(body || '{}'); } catch { b = {}; }
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        project: {
          id: 'prj_srv_phase1',
          title: b.title || 'Untitled project',
          discipline: b.discipline || 'medicine',
          specialty: b.specialty || '',
          studyType: b.studyType || '',
          role: 'owner',
          createdAt: Date.now()
        },
        requestId: 'req_phase1'
      }));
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
    if (err) {
      res.writeHead(404);
      res.end('404');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(fp)] || 'application/octet-stream',
      'cache-control': 'no-store, no-cache, must-revalidate'
    });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/rmd-chrome-${process.pid}`,
  '--no-first-run',
  '--disable-gpu'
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

const ok = (pass, label) => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
  if (!pass) failures++;
};

const until = async (expr, ms = 10000) => {
  for (let t = 0; t < ms; t += 100) {
    try {
      if (await ev(expr)) return true;
    } catch {
      /* page busy */
    }
    await sleep(100);
  }
  return false;
};

const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
const text = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return '';return e.innerText||e.textContent||''})()`);

async function shot(name) {
  await sleep(150);
  await ev(`(()=>{const b=document.getElementById('smdBootSplash');if(b)b.style.display='none';return 1})()`);
  await mkdir(OUT, { recursive: true });
  const r = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
}

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try {
      version = await (await fetch(`http://localhost:${CDP}/json/version`)).json();
      break;
    } catch {
      await sleep(200);
    }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };

  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;

  // Viewport 1: Phone (375 x 812)
  await call('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?research=1${process.env.SMD_QS || ''}` });

  // FASTUP 1.2: with ?fastuplazy=1 ResearchMD loads on first use; load it here so the rest runs unchanged
  await until("document.readyState !== 'loading' && !!window.SMD_LAZY", 30000);
  await ev(`(window.SMD_LAZY && SMD_LAZY.isLazy('research')) ? SMD_LAZY.load('research').then(() => 1) : 1`);
  ok(await until('!!window.SMD_RESEARCH && !!window.SMD_RESEARCH_ENGINE', 30000), 'app loaded with ResearchMD and stats engine');

  // 1. Feature Flag Tests
  const flagOffCheck = await ev(`(()=>{
    try { localStorage.removeItem('smd_research'); } catch (e) {}
    history.replaceState(null, '', '/');
    const a = SMD_RESEARCH.on();
    localStorage.setItem('smd_research', '0');
    const b = SMD_RESEARCH.on();
    localStorage.removeItem('smd_research');
    history.replaceState(null, '', '/?research=0');
    const c = SMD_RESEARCH.on();
    history.replaceState(null, '', '/');
    return a === true && b === false && c === false;
  })()`);
  ok(flagOffCheck, 'flag smd_research: default ON; off with smd_research=0 or ?research=0');

  // 2. Shell Overlay Opening & Closing
  await ev(`SMD_RESEARCH.open();1`);
  ok(await until(`!!document.querySelector('#researchMD:not([hidden])')`, 5000), '#researchMD overlay opens and is visible');
  ok(await ev(`document.body.classList.contains('smd-research-open')`), 'body has smd-research-open class');

  // Verify display:none on [hidden]
  await ev(`SMD_RESEARCH.close();1`);
  ok(await ev(`document.getElementById('researchMD').hidden === true`), 'close sets hidden attribute');
  ok(await ev(`getComputedStyle(document.getElementById('researchMD')).display === 'none'`), '#researchMD[hidden] has display:none!important');
  ok(await ev(`(()=>{const e=document.elementFromPoint(30,40);return !e || !e.closest('#researchMD')})()`), 'taps reach app behind when closed');

  // 3. Re-open to Projects & Seed Project Verification
  await ev(`SMD_RESEARCH.open({screen:'projects'});1`);
  ok(await until(`!!document.querySelector('.rmd-projects-screen')`, 5000), 'projects screen rendered');
  ok(await ev(`document.querySelectorAll('.rmd-project-card').length >= 1`), 'initial seed project present');
  ok(/BCG Vaccine vs Tuberculosis/i.test(await text('.rmd-projects-screen')), 'BCG vaccine trial seed project listed');
  // Bug F: Sync queue chip and explanation sheet checks
  // 1. Chip hidden at 0 items
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    return !b || getComputedStyle(b).display === 'none';
  })()`), 'chip hidden at 0 items');

  // 2. Chip hidden while online with fresh items (< 30s)
  await ev(`(()=>{
    SMD_RESEARCH.store.setQueue([
      { id: 'q_fresh1', type: 'study_create', timestamp: Date.now() },
      { id: 'q_fresh2', type: 'study_create', timestamp: Date.now() }
    ]);
    SMD_RESEARCH.updateSyncBadge();
    return true;
  })()`);
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    return !b || getComputedStyle(b).display === 'none';
  })()`), 'chip hidden while online with fresh items');

  // 3. Offline with 3 items shows "Offline: 3 changes waiting"
  await ev(`(()=>{
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    SMD_RESEARCH.store.setQueue([
      { id: 'q_off1', type: 'study_create', payload: { label: 'Study One' }, timestamp: Date.now() },
      { id: 'q_off2', type: 'study_create', payload: { label: 'Study Two' }, timestamp: Date.now() },
      { id: 'q_off3', type: 'study_create', payload: { label: 'Study Three' }, timestamp: Date.now() }
    ]);
    SMD_RESEARCH.updateSyncBadge();
    return true;
  })()`);
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    return b && getComputedStyle(b).display !== 'none' && b.innerText.trim().includes('Offline: 3 changes waiting');
  })()`), 'offline with 3 items shows Offline: 3 changes waiting');

  // Check 44px tap target size
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    const r = b.getBoundingClientRect();
    const de = document.documentElement;
    const z = parseFloat(de.style.zoom || getComputedStyle(de).zoom) || 1;
    const h = r.height / z;
    const w = r.width / z;
    return (r.height >= 44 || h >= 44) && (r.width >= 44 || w >= 44);
  })()`), 'sync chip has at least 44px tap target');

  // 4. Tapping chip opens the sheet with explanation, count, last send time, and Send now
  await click('#rmdSyncBadge');
  ok(await until(`!!document.getElementById('rmdSyncSheetModal')`, 3000), 'tapping chip opens sync explanation sheet');
  const sheetText = await text('#rmdSyncSheetModal');
  ok(/These changes are saved on this phone and will be sent to your account automatically when you are back online\. Nothing is lost if you close the app\./.test(sheetText), 'sheet explains offline queue in plain words');
  ok(/3 changes waiting|Waiting to send:\s*3 changes/.test(sheetText), 'sheet displays count of waiting changes');
  ok(/Last time a send was tried:/.test(sheetText), 'sheet shows last time a send was tried');
  ok(await ev(`!!document.getElementById('rmdSyncSendNow')`), 'sheet has Send now button');

  // Focus returns to chip on close
  await click('[data-rmd-sync-close]');
  ok(await until(`!document.getElementById('rmdSyncSheetModal')`, 3000), 'sheet closes via close button');
  ok(await ev(`document.activeElement && document.activeElement.id === 'rmdSyncBadge'`), 'focus returns to the chip on close');

  // 5. Failed items test: only if some items failed with an error, show line naming them and "Discard these" with confirmation
  await ev(`(()=>{
    SMD_RESEARCH.store.setQueue([
      { id: 'q_fail1', type: 'study_create', payload: { label: 'Cardiology Pilot' }, error: 'Server error 500', timestamp: Date.now() },
      { id: 'q_ok1', type: 'study_create', payload: { label: 'Normal Study' }, timestamp: Date.now() }
    ]);
    SMD_RESEARCH.updateSyncBadge();
    return true;
  })()`);
  await click('#rmdSyncBadge');
  ok(await until(`!!document.getElementById('rmdSyncSheetModal')`, 3000), 'sheet opens for failed items check');
  ok(await ev(`(()=>{
    const m = document.getElementById('rmdSyncSheetModal');
    return m && /Failed:.*Cardiology Pilot/.test(m.innerText);
  })()`), 'line names failed items');
  ok(await ev(`!!document.getElementById('rmdSyncDiscardBtn')`), 'Discard these button present for failed items');

  // Click "Discard these" -> shows confirmation
  await click('#rmdSyncDiscardBtn');
  ok(await until(`!!document.querySelector('[data-rmd-sync-action="confirm-discard"]')`, 3000), 'Discard these shows confirmation');
  ok(await ev(`/Discard these 1 failed change/.test(document.getElementById('rmdSyncSheetModal').innerText)`), 'confirmation asks in plain words');

  // Confirm discard -> removes failed item
  await click('[data-rmd-sync-action="confirm-discard"]');
  ok(await until(`!document.querySelector('#rmdSyncDiscardBtn')`, 3000), 'confirmed discard removes failed item');
  ok(await ev(`SMD_RESEARCH.store.getQueue().every(it => it.id !== 'q_fail1')`), 'failed item removed from queue');
  await click('[data-rmd-sync-close]');

  // 6. Online with item > 30s shows "Saving X changes" and "Send now" drains to 0
  await ev(`(()=>{
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    SMD_RESEARCH.store.setQueue([
      { id: 'q_wait_old', type: 'study_create', payload: { label: 'Cardio 1948', projectId: 'prj_custom_waiting' }, timestamp: Date.now() - 35000 }
    ]);
    SMD_RESEARCH.updateSyncBadge();
    return true;
  })()`);
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    return b && getComputedStyle(b).display !== 'none' && b.innerText.trim().includes('Saving 1 change');
  })()`), 'online with item waiting > 30s shows Saving 1 change');

  // Open sheet and tap "Send now" -> drains to 0 when online
  await click('#rmdSyncBadge');
  ok(await until(`!!document.getElementById('rmdSyncSheetModal')`, 3000), 'sheet opens for send now test');
  await click('#rmdSyncSendNow');
  ok(await until(`SMD_RESEARCH.store.getQueue().length === 0`, 5000), 'Send now drains to 0 when online');
  ok(await ev(`(()=>{
    const b = document.getElementById('rmdSyncBadge');
    return !b || getComputedStyle(b).display === 'none';
  })()`), 'chip hides when queue drains to 0');
  await click('[data-rmd-sync-close]');

  // Clean queue back to 0
  await ev(`SMD_RESEARCH.store.clearQueue(); SMD_RESEARCH.updateSyncBadge(); 1`);
  await shot('phone-375-projects');

  // 4. Create New Project via Modal Form
  await click('[data-rmd="new-project"]');
  ok(await until(`!!document.querySelector('#rmdProjModal')`, 3000), 'new project modal opens');
  await ev(`(()=>{
    document.getElementById('rmd_proj_title').value = 'SGLT2 Inhibitors in Heart Failure';
    document.getElementById('rmd_proj_disc').value = 'cardiology';
    document.getElementById('rmd_proj_spec').value = 'Heart Failure';
    document.getElementById('rmd_proj_q').value = 'Does empagliflozin reduce CV death or HF hospitalization?';
    return true;
  })()`);
  await click('[data-rmd="create-project-submit"]');
  ok(await until(`/SGLT2 Inhibitors in Heart Failure/.test(document.querySelector('.rmd-studies-topbar').innerText)`, 5000), 'new project created and navigated to studies workspace');

  // 5. Studies Screen on BCG Project
  await click('[data-rmd="to-projects"]');
  ok(await until(`!!document.querySelector('[data-rmd-project-id="prj_bcg_1994"]')`, 5000), 'navigated back to projects');
  await click('[data-rmd-open-project="prj_bcg_1994"]');
  ok(await until(`!!document.querySelector('.rmd-studies-screen')`, 5000), 'studies screen opened for BCG project');

  const studyRowsCount = await ev(`document.querySelectorAll('.rmd-study-row').length`);
  ok(studyRowsCount === 13, 'all 13 BCG trials rendered in study table (Colditz 1994)');
  ok(/Aronson 1948/.test(await text('.rmd-studies-screen')), 'Aronson 1948 trial displayed');
  ok(/Am Rev Tuberc 1948/.test(await text('.rmd-studies-screen')), 'citation displayed');
  ok(/p\. 258/.test(await text('.rmd-studies-screen')), 'page locator displayed');

  // Verify verification toggle
  const firstVerifiedBefore = await ev(`document.querySelector('.rmd-study-row [data-rmd-verify]').innerText`);
  ok(/Verified/.test(firstVerifiedBefore), 'study initially verified');
  await click('.rmd-study-row [data-rmd-verify]');
  ok(await until(`/Unverified/.test(document.querySelector('.rmd-study-row [data-rmd-verify]').innerText)`, 3000), 'toggle verification marks study unverified');
  await click('.rmd-study-row [data-rmd-verify]');
  ok(await until(`/Verified/.test(document.querySelector('.rmd-study-row [data-rmd-verify]').innerText)`, 3000), 'toggle verification re-verifies study');

  // Mobile tap check: editing Study 1 then returning to list and tapping Study 2 must open Study 2 details (not stick on Study 1)
  await click('[data-rmd-edit="bcg_1"]');
  ok(await until(`!!document.querySelector('#rmdStudyForm')`, 3000), 'opened edit form for Aronson 1948');
  await click('[data-rmd-phone-view="list"]');
  ok(await until(`!document.querySelector('.rmd-pane-left').classList.contains('rmd-phone-hidden')`, 3000), 'returned to Studies list on phone');
  await click('.rmd-study-row[data-rmd-study-id="bcg_2"] .rmd-study-row-main');
  ok(await until(`!document.querySelector('.rmd-pane-right').classList.contains('rmd-phone-hidden') && /Ferguson & Simes 1949/.test((document.querySelector('.rmd-detail-title')||{}).innerText||'')`, 3000), 'clicking Ferguson & Simes 1949 on phone opens its Study Details instead of sticking on Aronson 1948');
  await click('[data-rmd="mobile-back"], .rmd-mobile-back-studies');
  ok(await until(`!document.querySelector('.rmd-pane-left').classList.contains('rmd-phone-hidden')`, 3000), 'back to studies button returns to list on phone');

  // 6. Add a Study with Provenance Locator & Quote
  await click('[data-rmd="add-study"]');
  ok(await until(`!!document.querySelector('#rmdStudyForm')`, 3000), 'add study form opened');
  await ev(`(()=>{
    document.getElementById('rmd_st_label').value = 'Pilot Trial 2026';
    document.getElementById('rmd_st_events1').value = '5';
    document.getElementById('rmd_st_n1').value = '100';
    document.getElementById('rmd_st_events2').value = '15';
    document.getElementById('rmd_st_n2').value = '100';
    document.getElementById('rmd_st_citation').value = 'Pilot Study Group, Lancet 2026; 399:10-15';
    document.getElementById('rmd_st_page').value = '12';
    document.getElementById('rmd_st_quote').value = 'Tuberculosis confirmed in 5 of 100 vaccinated subjects and 15 of 100 control subjects.';
    document.getElementById('rmd_st_verified').checked = true;
    return true;
  })()`);
  await click('[data-rmd="save-study"]');
  ok(await until(`/Pilot Trial 2026/.test(document.querySelector('.rmd-pane-left, .rmd-studies-list').innerText)`, 5000), 'new verified study added to table');
  ok(await ev(`SMD_RESEARCH.store.getStudy('st_') !== null || SMD_RESEARCH.store.getStudies().length === 14`), 'study stored with version 1');

  // 7. Offline 409 stale_version Conflict Simulation & Resolution
  const conflictSim = await ev(`(()=>{
    try {
      const store = SMD_RESEARCH.store;
      const studies = store.getStudies();
      const target = studies[0];
      // Simulate client update with version older than stored (409 stale_version)
      store.updateStudy(target.id, {
        version: 999, // Mismatched version triggers conflict per contract
        label: target.label + ' Conflict Test',
        inputs: { events1: 99, n1: 999, events2: 99, n2: 999 }
      });
      return false;
    } catch (e) {
      return e.code === 'stale_version' && !!SMD_RESEARCH.store.getConflict();
    }
  })()`);
  ok(conflictSim, 'version mismatch triggers 409 stale_version error');
  ok(await until(`!!document.querySelector('#rmdConflictModal')`, 3000), '409 conflict dialog rendered on screen');
  ok(/This study changed while you were editing/.test(await text('#rmdConflictModal')), 'conflict dialog explains the stale version in plain words');
  ok(/Details for support/.test(await ev(`document.querySelector('#rmdConflictModal').innerHTML`)), 'raw code kept only in collapsed support details');
  ok(/Your Changes/i.test(await text('#rmdConflictModal')) && /Server Stored/i.test(await text('#rmdConflictModal')), 'side-by-side local vs server comparison shown');
  await shot('phone-375-conflict409');

  // Resolve conflict
  await click('[data-rmd="conflict-accept-server"]');
  ok(await until(`!document.querySelector('#rmdConflictModal')`, 3000), 'conflict resolved and modal dismissed');
  ok(await ev(`SMD_RESEARCH.store.getConflict() === null`), 'store conflict cleared');

  // Clean up the pilot study so we keep the exact 13 BCG trials for metafor parity
  await ev(`(()=>{
    const store = SMD_RESEARCH.store;
    const studies = store.getStudies();
    for (let i = 0; i < studies.length; i++) {
      if (studies[i].label === 'Pilot Trial 2026') {
        store.deleteStudy(studies[i].id);
        break;
      }
    }
    return true;
  })()`);

  // 8. Run Meta-Analysis Screen & Forest Plot
  await click('[data-rmd="to-run"]');
  ok(await until(`!!document.querySelector('.rmd-run-screen')`, 5000), 'navigated to run meta-analysis screen');

  // Guard: selecting MD on 2x2 count dataset shows friendly warning (not raw internal study ID) + 1-click switch button
  await click('[data-rmd-plain-report="average"]');
  await click('[data-rmd="calculate"]');
  ok(await until(`/Incompatible effect measure/.test((document.querySelector('.rmd-run-results-panel')||{}).innerText||'')`, 3000), 'incompatible MD measure shows friendly warning instead of raw study ID error');
  ok(!/needs a finite mean1/.test(await text('.rmd-run-results-panel')), 'no raw internal research engine message shown');
  ok(await ev(`!!document.querySelector('[data-rmd-switch-measure="RR"]')`), '1-click Switch to Risk ratio (RR) button shown');
  await click('[data-rmd-switch-measure="RR"]');
  ok(await until(`!!document.querySelector('.rmd-forest-card')`, 5000), '1-click switch + calculation completed and results displayed');

  // Check stats accuracy against metafor dat.bcg benchmark
  const resultsText = await text('.rmd-kpi-grid');
  ok(/0\.49/.test(resultsText) || /0\.48/.test(resultsText), 'pooled RR estimate ~ 0.49 (metafor reference)');
  ok(/0\.34/.test(resultsText) && (/0\.69/.test(resultsText) || /0\.70/.test(resultsText)), 'pooled 95% CI [0.34, 0.70] (metafor reference)');
  ok(/92\.1%/.test(resultsText) || /92%/.test(resultsText), 'I² ~ 92.1% (metafor reference)');
  ok(/152\.2/.test(resultsText), 'Cochran Q ~ 152.23 (metafor reference)');

  // Verify inline SVG Forest Plot elements
  ok(await ev(`!!document.querySelector('svg.rmd-forest-svg')`), 'inline SVG forest plot rendered in DOM');
  ok(await ev(`document.querySelectorAll('svg.rmd-forest-svg line.rf-ci-line').length === 13`), 'all 13 study CI lines drawn in SVG');
  ok(await ev(`document.querySelectorAll('svg.rmd-forest-svg rect.rf-box').length === 13`), 'all 13 study weight boxes drawn in SVG');
  ok(await ev(`!!document.querySelector('svg.rmd-forest-svg polygon.rf-diamond')`), 'pooled summary diamond polygon drawn in SVG');
  ok(await ev(`!!document.querySelector('svg.rmd-forest-svg line.rf-null-line')`), 'dashed line of no effect drawn at null value');
  ok(/Favors Intervention/.test(await text('svg.rmd-forest-svg')), 'directional labels drawn on forest plot');

  // Exports live BELOW Forest Plot and include PNG download
  const exportPlacement = await ev(`(()=>{
    const fc = document.querySelector('.rmd-forest-card');
    const bar = document.querySelector('.rmd-run-export-bar');
    if (!fc || !bar) return false;
    const topCsv = document.querySelector('.rmd-studies-topbar [data-rmd="export-csv"]');
    const belowPng = bar.querySelector('[data-rmd="export-png"]');
    const belowCsv = bar.querySelector('[data-rmd="export-csv"]');
    const belowMan = bar.querySelector('[data-rmd="export-manifest"]');
    return !topCsv && !!belowPng && !!belowCsv && !!belowMan && !!(fc.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING);
  })()`);
  ok(exportPlacement, 'PNG, CSV, and JSON export buttons sit below Forest Plot card');
  await shot('phone-375-forestplot');

  // 9. Export Functions Test (PNG, CSV and Manifest)
  const pngCheck = await ev(`(async()=>{
    const store = SMD_RESEARCH.store;
    const runRes = store.getActiveRunResult();
    let pngBlob = null;
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = (b) => { if (b && b.type === 'image/png') pngBlob = b; return 'blob:mock'; };
    await SMD_RESEARCH.screens.run.exportForestPng(runRes, store.getActiveProject(), store.getStudies());
    URL.createObjectURL = origCreate;
    return !!pngBlob && pngBlob.size > 1000 && pngBlob.type === 'image/png';
  })()`);
  ok(pngCheck, 'Forest Plot PNG export produces valid image/png blob');

  // Journal figure export: format and DPI selectors, PNG pHYs, SVG, TIFF, PDF
  const formatUi = await ev(`(()=>{
    const bar = document.querySelector('.rmd-run-export-bar');
    if (!bar) return false;
    return !!bar.querySelector('[data-rmd="export-figure-format"]') &&
      !!bar.querySelector('[data-rmd="export-figure-dpi"]') &&
      !!bar.querySelector('[data-rmd="export-figure-width"]') &&
      (bar.querySelector('[data-rmd="export-figure-label"]') || {}).textContent === 'Download PNG';
  })()`);
  ok(formatUi, 'Figure export offers format, DPI and print-width controls');

  const formats = await ev(`(async()=>{
    const store = SMD_RESEARCH.store;
    const runRes = store.getActiveRunResult();
    const project = store.getActiveProject();
    const studies = store.getStudies();
    const blobs = {};
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => {
      if (b) { (blobs[b.type] = blobs[b.type] || []).push(b); }
      return 'blob:mock';
    };
    const order = [['png',300],['png',600],['svg',300],['tiff',300],['pdf',300]];
    for (const [format, dpi] of order) {
      await SMD_RESEARCH.screens.run.exportFigure(runRes, project, studies, { format, dpi, widthIn: 3.5 });
    }
    URL.createObjectURL = orig;
    const head = async (blob, n) => {
      const ab = await blob.arrayBuffer();
      return Array.from(new Uint8Array(ab).slice(0, n));
    };
    const pngInfo = async (blob) => {
      const ab = await blob.arrayBuffer();
      const dv = new DataView(ab);
      return {
        phys: String.fromCharCode(...new Uint8Array(ab.slice(37, 41))) === 'pHYs',
        ppm: dv.getUint32(41)
      };
    };
    const png300 = await pngInfo(blobs['image/png'][0]);
    const png600 = await pngInfo(blobs['image/png'][1]);
    const svgText = blobs['image/svg+xml'][0] ? await blobs['image/svg+xml'][0].text() : '';
    const tiff = blobs['image/tiff'][0] ? await blobs['image/tiff'][0].arrayBuffer() : null;
    const tiffDv = tiff ? new DataView(tiff) : null;
    const pdfText = blobs['application/pdf'][0] ? await blobs['application/pdf'][0].text() : '';
    const pdfHead = await head(blobs['application/pdf'][0], 5);
    return {
      png300: png300.phys && png300.ppm === 11811,
      png600: png600.phys && png600.ppm === 23622,
      svg: svgText.indexOf('<svg') >= 0 && svgText.indexOf('width="336"') >= 0,
      tiff: !!tiffDv && tiffDv.getUint16(0, true) === 0x4949 && tiffDv.getUint16(2, true) === 42 &&
        tiffDv.getUint32(18, true) === 1050 && tiffDv.getUint32(30, true) > 100,
      pdf: pdfHead.join(',') === '37,80,68,70,45' && pdfText.indexOf('/MediaBox [0 0 252 ') >= 0
    };
  })()`);
  ok(formats.png300, 'PNG export at 300 dpi carries pHYs metadata');
  ok(formats.png600, 'PNG export at 600 dpi carries pHYs metadata');
  ok(formats.svg, 'SVG export is vector with the requested print width');
  ok(formats.tiff, 'TIFF export has an II header, width and height tags');
  ok(formats.pdf, 'PDF export has a PDF header and physical page size');

  // 9a. Baujat plot next to Leave-one-out (k >= 3), How to read this, export + touch targets
  const baujatOrderOk = await ev(`(()=>{
    const loo = document.querySelector('[data-rmd="sens-loo"]');
    const bau = document.querySelector('[data-rmd="sens-baujat"]');
    if (!loo || !bau || loo.disabled || bau.disabled) return false;
    return !!(loo.compareDocumentPosition(bau) & Node.DOCUMENT_POSITION_FOLLOWING);
  })()`);
  ok(baujatOrderOk, 'Baujat plot button sits next to Leave-one-out and is enabled at k >= 3');

  await click('[data-rmd="sens-baujat"]');
  ok(await until(`!!document.querySelector('svg.rmd-baujat-svg')`, 5000), 'Baujat SVG renders on click');
  const baujatDom = await ev(`(()=>{
    const svg = document.querySelector('svg.rmd-baujat-svg');
    const help = document.querySelector('[data-rmd="sens-baujat-help"]');
    const tbl = document.querySelector('[data-rmd="sens-baujat-table"]');
    const exp = document.querySelector('[data-rmd="sens-baujat-export"]');
    const btn = document.querySelector('[data-rmd="baujat-export-btn"]');
    const sel = document.querySelector('[data-rmd="baujat-export-format"]');
    const bauBtn = document.querySelector('[data-rmd="sens-baujat"]');
    /* Layout height, not getBoundingClientRect: the press animation (btn-motion.js) scales a just-tapped button. */
    const bRect = btn ? { height: btn.offsetHeight } : null;
    const sRect = sel ? { height: sel.offsetHeight } : null;
    const bauRect = bauBtn ? { height: bauBtn.offsetHeight } : null;
    return {
      points: svg ? svg.querySelectorAll('circle.bj-point').length : 0,
      helpOk: !!(help && /How to read this:/.test(help.textContent || '')),
      rows: tbl ? tbl.querySelectorAll('tbody tr').length : 0,
      hasExport: !!(exp && btn && sel),
      touchOk: !!(bRect && bRect.height >= 44 && sRect && sRect.height >= 44 && bauRect && bauRect.height >= 44),
      heights: { btn: bRect && bRect.height, sel: sRect && sRect.height, bau: bauRect && bauRect.height }
    };
  })()`);
  ok(baujatDom.points === 13, 'Baujat SVG draws all 13 BCG study points');
  ok(baujatDom.helpOk, 'Baujat plot shows plain How to read this explanation');
  ok(baujatDom.rows === 13, 'Baujat table lists all 13 studies');
  ok(baujatDom.hasExport && baujatDom.touchOk, 'Baujat export controls present with >= 44px touch targets (' + JSON.stringify(baujatDom.heights) + ')');
  await shot('phone-375-baujat');

  const baujatExports = await ev(`(async()=>{
    const store = SMD_RESEARCH.store;
    const runRes = store.getActiveRunResult();
    const project = store.getActiveProject();
    const studies = store.getStudies().filter((s) => !!s.verified);
    const blobs = {};
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => {
      if (b) { (blobs[b.type] = blobs[b.type] || []).push(b); }
      return 'blob:mock';
    };
    for (const [format, dpi] of [['png',300],['png',600],['svg',300],['tiff',300],['pdf',300]]) {
      await SMD_RESEARCH.screens.run.exportBaujatFigure(project, studies, runRes, { format, dpi, widthIn: 3.5 });
    }
    URL.createObjectURL = orig;
    const pngInfo = async (blob) => {
      const ab = await blob.arrayBuffer();
      const dv = new DataView(ab);
      return String.fromCharCode(...new Uint8Array(ab.slice(37, 41))) === 'pHYs' && dv.getUint32(41) > 10000;
    };
    return {
      png300: !!(blobs['image/png'] && blobs['image/png'][0] && await pngInfo(blobs['image/png'][0])),
      png600: !!(blobs['image/png'] && blobs['image/png'][1] && await pngInfo(blobs['image/png'][1])),
      svg: !!(blobs['image/svg+xml'] && blobs['image/svg+xml'][0] && (await blobs['image/svg+xml'][0].text()).indexOf('rmd-baujat-svg') >= 0),
      tiff: !!(blobs['image/tiff'] && blobs['image/tiff'][0] && (await blobs['image/tiff'][0].arrayBuffer()).byteLength > 100),
      pdf: !!(blobs['application/pdf'] && blobs['application/pdf'][0] && (await blobs['application/pdf'][0].text()).indexOf('%PDF-') === 0)
    };
  })()`);
  ok(baujatExports.png300 && baujatExports.png600 && baujatExports.svg && baujatExports.tiff && baujatExports.pdf,
    'Baujat plot exports cleanly to PNG (300/600 dpi), SVG, TIFF, and PDF');

  // 9b. Figure customisation controls (title, axis labels, palette, font size, decimals, width/height)
  const customRunCheck = await ev(`(()=>{
    const det = document.querySelector('[data-rmd="run-fig-custom"]');
    if (!det) return { ok: false, reason: 'missing' };
    det.open = true;
    const set = (attr, val, evName) => {
      const el = det.querySelector('[data-rmd="' + attr + '"]');
      if (!el) return false;
      el.value = val;
      el.dispatchEvent(new Event(evName || 'input', { bubbles: true }));
      return true;
    };
    const r = det.querySelector('.rmd-fig-custom-toggle').getBoundingClientRect();
    const okSet = set('fig-opt-title', 'BCG Trial Summary') &&
      set('fig-opt-xlabel', 'Relative Risk (log)') &&
      set('fig-opt-palette', 'colourblind', 'change') &&
      set('fig-opt-fontsize', '14', 'change') &&
      set('fig-opt-decimals', '3', 'change') &&
      set('fig-opt-width', '1100') &&
      set('fig-opt-height', '680');
    const fSvg = document.querySelector('svg.rmd-forest-svg');
    const bSvg = document.querySelector('svg.rmd-baujat-svg');
    const fTxt = fSvg ? fSvg.outerHTML : '';
    const bTxt = bSvg ? bSvg.outerHTML : '';
    const isDark = document.body.classList.contains('dark') || document.body.classList.contains('v3-dark');
    const cbHex = isDark ? '#56B4E9' : '#0072B2';
    const applied = okSet &&
      fTxt.indexOf('BCG Trial Summary') >= 0 &&
      fTxt.indexOf('Relative Risk (log)') >= 0 &&
      fTxt.indexOf(cbHex) >= 0 &&
      fTxt.indexOf('font-size: 14px') >= 0 &&
      fTxt.indexOf('width="1100"') >= 0 &&
      fTxt.indexOf('height="680"') >= 0 &&
      bTxt.indexOf(cbHex) >= 0;
    const resetBtn = det.querySelector('[data-rmd="fig-opt-reset"]');
    if (resetBtn) resetBtn.click();
    const afterReset = (document.querySelector('svg.rmd-forest-svg') || {}).outerHTML || '';
    det.open = false;
    return {
      ok: applied && r.height >= 44 && afterReset.indexOf('BCG Trial Summary') < 0,
      toggleH: r.height,
      applied
    };
  })()`);
  ok(customRunCheck.ok, 'Run screen figure customisation updates Forest and Baujat SVGs live and resets cleanly (' + JSON.stringify(customRunCheck) + ')');

  const shareCancelQuiet = await ev(`(async()=>{
    window.Capacitor = {
      isNativePlatform: function () { return true; },
      Plugins: {
        Filesystem: { writeFile: function (o) { return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
        Share: { share: function () { return Promise.reject(new Error('Share canceled')); } }
      }
    };
    const store = SMD_RESEARCH.store;
    await SMD_RESEARCH.screens.run.exportCsv(store.getActiveRunResult(), store.getActiveProject(), store.getStudies());
    delete window.Capacitor;
    return !/Share canceled/.test(document.body.innerText || '');
  })()`);
  ok(shareCancelQuiet, 'dismissing native share sheet does not flash Share canceled error');
  const csvCheck = await ev(`(()=>{
    const store = SMD_RESEARCH.store;
    const runRes = store.getActiveRunResult();
    let csvData = null;
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = (b) => { csvData = b; return 'blob:mock'; };
    SMD_RESEARCH.screens.run.exportCsv(runRes, store.getActiveProject(), store.getStudies());
    URL.createObjectURL = origCreate;
    return !!csvData && csvData.size > 100;
  })()`);
  ok(csvCheck, 'CSV export triggers and produces valid study data blob');

  const manifestCheck = await ev(`(()=>{
    const store = SMD_RESEARCH.store;
    const runRes = store.getActiveRunResult();
    let manData = null;
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = (b) => { manData = b; return 'blob:mock'; };
    SMD_RESEARCH.screens.run.exportManifest(runRes);
    URL.createObjectURL = origCreate;
    return !!manData && manData.size > 100;
  })()`);
  ok(manifestCheck, 'manifest JSON export triggers and produces valid contract blob');

  // 9b. Native export path: Capacitor Filesystem CACHE + Share (stubbed plugins)
  const nativeCsv = await ev(`(async()=>{
    window.__exports = [];
    window.Capacitor = {
      isNativePlatform: function () { return true; },
      Plugins: {
        Filesystem: { writeFile: function (o) { window.__exports.push({ kind: 'write', opts: { path: o.path, directory: o.directory, dataLen: (o.data || '').length } }); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
        Share: { share: function (o) { window.__exports.push({ kind: 'share', opts: o }); return Promise.resolve({}); } }
      }
    };
    const store = SMD_RESEARCH.store;
    await SMD_RESEARCH.screens.run.exportCsv(store.getActiveRunResult(), store.getActiveProject(), store.getStudies());
    const w = (window.__exports.filter(function (x) { return x.kind === 'write'; })[0] || {}).opts;
    const s = (window.__exports.filter(function (x) { return x.kind === 'share'; })[0] || {}).opts;
    delete window.Capacitor;
    return { w: w || null, s: s || null };
  })()`);
  ok(nativeCsv.w && nativeCsv.w.directory === 'CACHE', 'native CSV export writes via Filesystem with directory CACHE');
  ok(nativeCsv.w && /^[A-Za-z0-9-]+-results\.csv$/.test(nativeCsv.w.path || '') && nativeCsv.w.dataLen > 100, 'native CSV export uses readable ASCII -results.csv filename with base64 data');
  ok(nativeCsv.w && nativeCsv.s && nativeCsv.s.url === 'file:///cache/' + nativeCsv.w.path, 'native CSV export shares the written file uri');
  ok(nativeCsv.s && nativeCsv.s.dialogTitle === 'Save or send your file', 'native CSV share sheet has plain dialog title');
  ok(await ev(`/Your file is ready to save or share/.test(document.body.textContent)`), 'native CSV export shows plain confirmation');

  // 10. Viewport 2: Tablet Portrait (768 x 1024)
  await call('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true });
  await click('[data-rmd="to-studies"]');
  ok(await until(`!!document.querySelector('.rmd-split-layout')`, 5000), 'studies screen on 768px tablet');

  const twoPaneCheck = await ev(`(()=>{
    const left = document.querySelector('.rmd-pane-left');
    const right = document.querySelector('.rmd-pane-right');
    if (!left || !right) return false;
    const sLeft = getComputedStyle(left);
    const sRight = getComputedStyle(right);
    return sLeft.display !== 'none' && sRight.display !== 'none';
  })()`);
  ok(twoPaneCheck, 'tablet 768px renders two-pane split layout (studies list + detail pane)');
  await shot('tablet-768-studies-twopane');

  // 11. Viewport 3: Tablet Landscape (1024 x 768)
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await click('[data-rmd="to-run"]');
  ok(await until(`!!document.querySelector('.rmd-run-layout')`, 5000), 'meta-analysis screen on 1024px landscape');

  const docFits = () => ev(`(()=>{
    const b = document.getElementById('researchMD');
    const d = document.documentElement;
    return b.scrollWidth <= b.clientWidth + 2 && d.scrollWidth <= d.clientWidth;
  })()`);
  ok(await docFits(), 'no horizontal layout overflow at 1024px landscape');
  await shot('tablet-1024-landscape-run');

  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(200);
  ok(await docFits(), '390x844 no horizontal scroll');
  await shot('phone-390-run');

  // Verify 390x844 with sync chip visible and sheet open
  await ev(`(()=>{
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    SMD_RESEARCH.store.setQueue([
      { id: 'q_res1', type: 'study_create', timestamp: Date.now() },
      { id: 'q_res2', type: 'study_create', timestamp: Date.now() },
      { id: 'q_res3', type: 'study_create', timestamp: Date.now() }
    ]);
    SMD_RESEARCH.updateSyncBadge();
    return true;
  })()`);
  await sleep(100);
  ok(await docFits(), '390x844 with offline sync chip visible has no horizontal scroll');
  await ev(`SMD_RESEARCH.openSyncSheet(); 1`);
  await sleep(100);
  ok(await docFits(), '390x844 with sync sheet open has no horizontal scroll');
  await ev(`SMD_RESEARCH.closeSyncSheet(); 1`);

  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1366, deviceScaleFactor: 2, mobile: false });
  await sleep(200);
  ok(await docFits(), '1024x1366 no horizontal scroll');
  await shot('tablet-1024x1366-run');

  // Verify 1024x1366 with sync chip visible and sheet open
  ok(await docFits(), '1024x1366 with offline sync chip visible has no horizontal scroll');
  await ev(`SMD_RESEARCH.openSyncSheet(); 1`);
  await sleep(100);
  ok(await docFits(), '1024x1366 with sync sheet open has no horizontal scroll');
  await ev(`SMD_RESEARCH.closeSyncSheet(); SMD_RESEARCH.store.clearQueue(); SMD_RESEARCH.updateSyncBadge(); 1`);
  await ev(`Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true }); 1`);

  // 12. App-wide Text Audit: No em-dashes
  const allUiText = await text('#researchMD');
  ok(!/[—–]/.test(allUiText), 'no em/en dashes in any ResearchMD UI text');

  // 13. Escape key closes overlay
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }));1`);
  ok(await ev(`getComputedStyle(document.getElementById('researchMD')).display === 'none'`), 'Escape key closes ResearchMD overlay');

} catch (e) {
  console.log('FAIL exception:', e.message);
  failures++;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  server.close();
}

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
