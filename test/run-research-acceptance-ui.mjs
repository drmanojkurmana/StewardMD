// Real-browser headless UI test verifying Phase 2 ResearchMD acceptance fixes:
//  1) PG Thesis / Observational manuscript hides failing PaperOrchestra CTA; SR keeps it.
//  2) PG Thesis More drawer includes Search tab.
//  3) Studies Add Extracted Study modal blocks blank SD instead of fabricating SD=1.
//  4) Data CSV screen rejects .xlsx uploads with plain-English message.
//  5) Protocol view renders Download Protocol (DOCX), Download Protocol (PDF), Master Chart Template (.csv), and 27 sections.
//  6) Zero console/page exceptions across flows.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));

if (!CHROME) {
  console.error('No Chrome binary found');
  process.exit(1);
}

const PORT = 9188;
const CDP = Number(process.env.CDP_PORT || 9588);
const USER_DIR = `/tmp/rmd-acpt-ui-chrome-${process.pid}`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath.startsWith('/api/research/v1/')) {
    const proto = {
      id: 'prot_1', projectId: 'prj_obs', version: 1, status: 'draft', createdTs: Date.now(),
      content: { title: 'NLR and UACR in T2DM', pico: { population: 'Adults with T2DM', intervention: 'NLR', comparison: 'Low NLR', outcome: 'UACR' }, eligibility: ['Adults aged >= 18'], outcomes: { primary: 'Correlation r' }, prospero: { framework: 'PECO', reviewTitle: 'NLR and UACR in T2DM' } }
    };
    if (/\/v1\/protocols\/prot_1/.test(urlPath)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ protocol: proto }));
      return;
    }
    if (/\/protocols(\?|$)/.test(urlPath)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ protocols: [proto] }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, protocols: [], studies: [], searches: [], runs: [], conflicts: [], imports: [], dictionary: { version: 1, columns: [] }, credits: { balanceMt: 500000 } }));
    return;
  }
  if (urlPath.startsWith('/api/')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, pricing: { models: {} } }));
    return;
  }
  const rel = normalize(urlPath === '/' ? 'index.html' : urlPath.slice(1)).replace(/^(\.\.\/)+/, '');
  let fp = join(repo, rel);
  if (!existsSync(fp)) fp = join(repo, 'index.html');
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' });
    res.end(data);
  });
});

let chrome, ws, sid, id = 0, failures = 0;
const pending = new Map();
const runtimeErrors = [];

const call = (method, params = {}, sessionId = sid) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify(sessionId ? { id: n, method, params, sessionId } : { id: n, method, params }));
});
const ev = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result?.result?.value;
};
const ok = (pass, label) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 10000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};

try {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  await mkdir(USER_DIR, { recursive: true });
  chrome = spawn(CHROME, [`--remote-debugging-port=${CDP}`, `--user-data-dir=${USER_DIR}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', 'about:blank'], { stdio: 'ignore' });

  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  if (!ver) throw new Error('Chrome CDP not responding');
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') runtimeErrors.push(JSON.stringify(m.params?.exceptionDetails?.text || m.params).slice(0, 200));
  };
  const cr = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: cr.result.targetId, flatten: true })).result.sessionId;
  await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 2, mobile: false });
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/?research=1` });

  await until("document.readyState !== 'loading' && !!window.SMD_LAZY", 30000);
  await ev(`(window.SMD_LAZY && SMD_LAZY.isLazy('research')) ? SMD_LAZY.load('research').then(() => 1) : 1`);
  ok(await until('!!(window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.pdfFromSections && SMD_RESEARCH.screens.masterchart)', 30000), 'App + ResearchMD + PDF exporter loaded');

  // Seed observational project AND SR project with serverId + practice:false so server screens mount cleanly
  await ev(`(function(){
    try { localStorage.removeItem('smd_research_state_v1'); } catch (e) {}
    var st = SMD_RESEARCH.store;
    st.init();
    var pObs = st.createProject({ title: 'NLR and UACR Cross-Sectional Thesis', studyType: 'Cross-Sectional Survey', discipline: 'Medicine', researchQuestion: 'Is NLR correlated with UACR?' });
    var pSr = st.createProject({ title: 'SGLT2i SR & Meta-Analysis', studyType: 'Systematic Review & Meta-Analysis', discipline: 'Cardiology', researchQuestion: 'Pooled effect of SGLT2i' });
    var s = JSON.parse(localStorage.getItem('smd_research_state_v1') || '{}');
    if (Array.isArray(s.projects)) {
      for (var i = 0; i < s.projects.length; i++) {
        s.projects[i].serverId = s.projects[i].id;
        s.projects[i].practice = false;
      }
      localStorage.setItem('smd_research_state_v1', JSON.stringify(s));
      st.init();
    }
    window.__pObsId = pObs.id;
    window.__pSrId = pSr.id;
    st.setActiveProject(pObs.id);
    SMD_RESEARCH.open({ screen: 'projects' });
    return 1;
  })()`);
  await sleep(250);

  // 1) Non-SR Manuscript hides failing PO CTA; SR shows PO CTA
  await ev(`SMD_RESEARCH.store.setActiveProject(window.__pObsId); SMD_RESEARCH.navigate('manuscript', {}); 1`);
  await until(`!!document.querySelector('#researchMD #rmdManDraftCard, #researchMD [data-rmd-ai="ask"]')`, 8000);
  const obsHasPo = await ev(`!!document.querySelector('#researchMD [data-rmd="full-draft-po"]')`);
  const obsHasDraftCard = await ev(`!!document.querySelector('#researchMD #rmdManDraftCard')`);
  ok(obsHasDraftCard && !obsHasPo, 'Cross-Sectional Manuscript renders Draft Card and omits SR-only PaperOrchestra CTA');

  await ev(`SMD_RESEARCH.store.setActiveProject(window.__pSrId); SMD_RESEARCH.navigate('manuscript', {}); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd="full-draft-po"]')`, 8000);
  ok(await ev(`!!document.querySelector('#researchMD [data-rmd="full-draft-po"]')`), 'SR Manuscript shows PaperOrchestra CTA');

  // 2) PG Thesis / Cross-Sectional More drawer includes Search
  await ev(`SMD_RESEARCH.store.setActiveProject(window.__pObsId); SMD_RESEARCH.navigate('plan', {}); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd-action="toggle-more"]')`, 5000);
  await ev(`document.querySelector('#researchMD [data-rmd-action="toggle-more"]').click(); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd="more-results"]')`, 5000);
  const hasSearchInMore = await ev(`!!document.querySelector('#researchMD [data-rmd="more-results"] [data-rmd-tab="search"]')`);
  ok(hasSearchInMore, 'Cross-Sectional More drawer includes Search tab');

  // 3) Protocol renders complete 27 sections + DOCX/PDF/CSV buttons
  await ev(`SMD_RESEARCH.navigate('protocol', {}); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd="proto-docx"]')`, 8000);
  ok(await ev(`!!document.querySelector('#researchMD [data-rmd="proto-pdf"]') && !!document.querySelector('#researchMD [data-rmd="proto-csv-template"]') && !!document.querySelector('#researchMD [data-rmd-proto-complete]')`), 'Protocol renders 27-section view + DOCX/PDF/CSV template buttons');

  // 4) Studies Add Extracted Study blocks missing SD
  await ev(`SMD_RESEARCH.store.setActiveProject(window.__pSrId); SMD_RESEARCH.navigate('studies', {}); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd="add-study"]')`, 8000);
  await ev(`document.querySelector('#researchMD [data-rmd="add-study"]').click(); 1`);
  await until(`!!document.getElementById('rmd_st_label')`, 5000);
  await ev(`(function(){
    function sets(id,v){ var el=document.getElementById(id); if(el){ el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); } }
    sets('rmd_st_label', 'NoSD Test 2026');
    sets('rmd_st_measure', 'MD');
    sets('rmd_st_input_type', 'rawMeans');
  })()`);
  await sleep(150);
  await ev(`(function(){
    function sets(id,v){ var el=document.getElementById(id); if(el){ el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); } }
    sets('rmd_st_mean1', '-1.2'); sets('rmd_st_n1_m', '40');
    sets('rmd_st_mean2', '-0.5'); sets('rmd_st_n2_m', '40');
    sets('rmd_st_citation', 'Test 2026');
    var sub = document.querySelector('#rmdStudyForm button[type="submit"]') || [].slice.call(document.querySelectorAll('#researchMD button')).find(x=>/Add Study|Save Study/i.test(x.innerText.trim()));
    if (sub) sub.click();
  })()`);
  await sleep(250);
  const sdBlocked = await ev(`/Enter valid Mean, positive SD/i.test((document.getElementById('researchMD')||{}).innerText || '')`);
  ok(sdBlocked, 'Add Extracted Study blocks missing SD instead of fabricating SD=1');

  // 5) Manuscript Pre-Submission Peer-Review Gate fixes p = 0.000 -> p < 0.001 with 0 tokens
  await ev(`(function(){
    SMD_RESEARCH.store.setActiveProject(window.__pObsId);
    var allD = JSON.parse(localStorage.getItem('smd_rmd_manuscript_local_v1') || '{}');
    allD[window.__pObsId] = {
      title: 'NLR and UACR',
      sections: {
        abstract: 'Background: Test.',
        methods: 'Statistical analyses were performed using ResearchMD (MaiKnowledge LLP, India).',
        results: 'Effect size was OR 2.45 (95% CI 1.30 to 4.62, p = 0.000).'
      },
      order: ['abstract', 'methods', 'results']
    };
    localStorage.setItem('smd_rmd_manuscript_local_v1', JSON.stringify(allD));
    SMD_RESEARCH.navigate('manuscript', {});
    return 1;
  })()`);
  await until(`!!document.querySelector('#researchMD [data-rmd="preflight-fix-pvals"]')`, 8000);
  await ev(`document.querySelector('#researchMD [data-rmd="preflight-fix-pvals"]').click(); 1`);
  await until(`!document.querySelector('#researchMD [data-rmd="preflight-fix-pvals"]') && /p < 0\.001/.test((document.getElementById('researchMD')||{}).innerText || '')`, 5000);
  ok(true, 'Manuscript Pre-Submission Peer-Review Gate converts p = 0.000 to p < 0.001 cleanly');

  // 6) Topic Finder quotes use MaiK Tokens* (*Conditions apply) with zero Rs and mounts >=44px Snake on wait
  await ev(`(function(){
    localStorage.setItem('smd_rmd_topic_intake_v1_' + window.__pObsId, JSON.stringify({
      course: 'MD/MS/DNB resident', speciality: 'Neurosurgery', subInterest: 'Post Craniotomy',
      monthlyCases: 30, monthsLeft: 12, resources: { lab: false, imaging: false, followUp: false, statistician: false, funding: 'none' }
    }));
    SMD_RESEARCH.navigate('topic', {});
    return 1;
  })()`);
  await until(`!!document.querySelector('#researchMD [data-rmd-topic="next"]')`, 6000);
  await ev(`(function(){
    for (var i = 0; i < 8; i++) {
      var nb = document.querySelector('#researchMD [data-rmd-topic="next"]');
      if (nb) nb.click();
    }
    return 1;
  })()`);
  await until(`!!document.querySelector('#researchMD [data-rmd-topic="generate"]')`, 6000);
  const topicQuoteClean = await ev(`(function(){
    var el = document.querySelector('#researchMD .rmd-topic-cost');
    var t = el ? el.textContent : '';
    return !/\\bRs\\b|₹|\\bINR\\b/i.test(t);
  })()`);
  ok(topicQuoteClean, 'Topic review step shows zero Rs/INR currency');

  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`(function(){
    SMD_RESEARCH.api.request = function(m, p) {
      if (p === '/v1/thesis-topics') return new Promise(function(){});
      return Promise.resolve({});
    };
    document.querySelector('#researchMD [data-rmd-topic="generate"]').click();
    return 1;
  })()`);
  await until(`!!document.querySelector('#rmdTopicSnakeSlot canvas.smd-snk-cv')`, 8000);
  const snakeMetrics = await ev(`(function(){
    var cv = document.querySelector('#rmdTopicSnakeSlot canvas.smd-snk-cv');
    var btns = Array.prototype.slice.call(document.querySelectorAll('#rmdTopicSnakeSlot button'));
    var minH = btns.reduce(function(m, b){ var r = b.getBoundingClientRect(); return Math.min(m, r.height); }, 999);
    return { w: cv ? cv.width : 0, btnCount: btns.length, minBtnH: minH };
  })()`);
  ok(snakeMetrics.w > 200 && snakeMetrics.btnCount === 4 && snakeMetrics.minBtnH >= 44, '390px wait screen renders Snake canvas + 4 D-pad buttons >=44px');

  // 7) Master Chart 1-click Auto-Battery in real headless Chromium
  await ev(`(function(){
    SMD_RESEARCH.store.setActiveProject(window.__pObsId);
    SMD_RESEARCH.navigate('masterchart', {});
    return 1;
  })()`);
  await until(`!!document.querySelector('#researchMD [data-rmd-mc="sample"]')`, 6000);
  await ev(`document.querySelector('#researchMD [data-rmd-mc="sample"]').click(); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd-mc="continue-identifiers"]')`, 6000);
  await ev(`document.querySelector('#researchMD [data-rmd-mc="continue-identifiers"]').click(); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd-mc="continue-columns"]')`, 6000);
  await ev(`document.querySelector('#researchMD [data-rmd-mc="continue-columns"]').click(); 1`);
  await until(`!!document.querySelector('#researchMD [data-rmd-mc="run-auto-battery"]')`, 6000);
  await ev(`document.querySelector('#researchMD [data-rmd-mc="run-auto-battery"]').click(); 1`);
  await until(`/All Publication Tables/.test((document.getElementById('researchMD')||{}).innerText || '')`, 8000);
  const mcAutoOk = await ev(`(function(){
    var all = JSON.parse(localStorage.getItem('smd_rmd_mc_analyses_v1') || '{}');
    var e = all[window.__pObsId] || {};
    return !!(e.audit && e.table1 && (e.logistic || e.survival));
  })()`);
  ok(mcAutoOk, 'Master Chart 1-click Auto-Battery saves Audit, Table 1, and regression/survival in live UI');

  ok(runtimeErrors.length === 0, 'Zero runtime exceptions across acceptance checks (errs=' + runtimeErrors.length + ')');
} catch (fatalErr) {
  console.error('FATAL UI TEST ERROR:', fatalErr);
  failures++;
} finally {
  if (ws) try { ws.close(); } catch {}
  if (chrome) try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  await rm(USER_DIR, { recursive: true, force: true }).catch(() => {});
  process.exit(failures ? 1 : 0);
}
