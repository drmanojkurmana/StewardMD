// Real-browser headless test: Phase D4 Tables & Figures in Word (.docx) Export.
// Verifies BOTH Paper A (Systematic Review / Meta-Analysis) and Paper B (Master Chart Cohort):
// - Paper A: PRISMA flow PNG, Characteristics table, RoB 2 traffic-light PNG, Forest plot PNG,
//   Funnel plot PNG (with k < 10 limitation wording), GRADE SoF table.
// - Paper B: Master Chart persistence across Table 1 + Logistic + Survival, Word export containing
//   Table 1, Multivariable Logistic table, Cox PH table, and real Kaplan-Meier PNG with numbers at risk.
// - Unzips real .docx bytes produced in Chromium and verifies PNG magic headers + OOXML structure.
// - Checks 390px and 1024px layouts, zero em/en dashes, zero page errors.

import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || [
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => existsSync(p));

const PORT = 9104, CDP = 9504;
const TYPES = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2'
};

function parseZipEntries(bytes) {
  const buf = Buffer.from(bytes);
  const entries = {};
  let off = 0;
  while (off + 30 <= buf.length) {
    if (buf.readUInt32LE(off) !== 0x04034b50) break;
    const comp = buf.readUInt16LE(off + 8);
    const csize = buf.readUInt32LE(off + 18);
    const nlen = buf.readUInt16LE(off + 26);
    const elen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nlen).toString('utf8');
    const dataStart = off + 30 + nlen + elen;
    const raw = buf.subarray(dataStart, dataStart + csize);
    entries[name] = comp === 8 ? inflateRawSync(raw) : raw;
    off = dataStart + csize;
  }
  return entries;
}

function isPng(buf) {
  return buf && buf.length > 24 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
}

const PID_SR = 'prj_d4_sr';
const PID_MC = 'prj_d4_mc';

const SR_STUDIES = [
  { id: 's1', label: 'PMID 23023559', measure: 'RR', verified: true, inputs: { effect: 0.266, ciLower: 0.09, ciUpper: 0.788 }, locator: { citation: 'PMID 23023559. DOI 10.1055/s-0032-1326986', section: 'abstract' } },
  { id: 's2', label: 'PMID 35241023', measure: 'RR', verified: true, inputs: { effect: 0.71, ciLower: 0.38, ciUpper: 1.79 }, locator: { citation: 'PMID 35241023. DOI 10.1186/s12884-022-04462-z', section: 'full text' } },
  { id: 's3', label: 'PMID 39129492', measure: 'RR', verified: true, inputs: { effect: 0.86, ciLower: 0.72, ciUpper: 1.02 }, locator: { citation: 'PMID 39129492. DOI 10.1080/07853890.2024.2389302', section: 'Results' } },
  { id: 's4', label: 'PMID 30134136', measure: 'RR', verified: true, inputs: { effect: 0.83, ciLower: 0.68, ciUpper: 1.01 }, locator: { citation: 'PMID 30134136. DOI 10.1056/nejmoa1800942', section: 'abstract' } }
];

const SR_RECORDS = [
  { id: 'rec1', source: 'pubmed', externalId: '23023559', authors: ['Gungorduk K', 'Asicioglu O'], year: 2013, doi: '10.1055/s-0032-1326986', journal: 'Am J Perinatol' },
  { id: 'rec2', source: 'pubmed', externalId: '35241023', authors: ['Igboke FN'], year: 2022, doi: '10.1186/s12884-022-04462-z', journal: 'BMC Pregnancy Childbirth' },
  { id: 'rec3', source: 'pubmed', externalId: '39129492', authors: ['Zhang P'], year: 2024, doi: '10.1080/07853890.2024.2389302', journal: 'Ann Med' },
  { id: 'rec4', source: 'pubmed', externalId: '30134136', authors: ['Sentilhes L'], year: 2018, doi: '10.1056/NEJMoa1800942', journal: 'N Engl J Med' },
  { id: 'rec5', source: 'pubmed', externalId: '34024233', authors: ['Kashanian M'], year: 2022, doi: '10.1080/14767058.2021.1888911', journal: 'J Matern Fetal Neonatal Med' },
  { id: 'rec6_excluded', source: 'pubmed', externalId: '99999999', authors: ['Excluded Z'], year: 2020, doi: '10.1000/excluded', journal: 'Excluded J' }
];

const SR_RUN = {
  id: 'run_txa_1',
  measure: 'RR',
  model: 'random_reml',
  manifest: {
    measure: 'RR',
    model: 'random_reml',
    test: 'knha',
    level: 0.95,
    inputs: SR_STUDIES.map((s) => ({ id: s.id, values: s.inputs }))
  },
  result: {
    model: 'random_reml',
    test: 'knha',
    weights: [4.7, 9.0, 49.4, 36.9],
    pooled: { effect: Math.log(0.8292), ciLower: Math.log(0.6421), ciUpper: Math.log(1.0709), se: 0.0802 },
    heterogeneity: { q: 4.54, df: 3, p: 0.2087, i2: 0.0, tau2: 0.0 }
  }
};

function apiHandler(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (p === '/api/research/v1/projects') return send(200, { projects: [] });
    const srMatch = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
    if (!srMatch) return send(200, {});
    const pid = decodeURIComponent(srMatch[1]);
    const sub = srMatch[2] || '';

    if (sub === '/manuscript' && req.method === 'GET') {
      return send(200, {
        manuscript: {
          id: 'man_' + pid,
          projectId: pid,
          version: 1,
          title: pid === PID_SR ? 'TXA for PPH Meta-Analysis' : 'Heart Failure Cohort Study',
          authors: ['Dr. Clinician'],
          status: 'draft',
          sections: [
            { id: 'abstract', heading: 'Abstract', level: 1, text: 'Structured summary.' },
            { id: 'introduction', heading: 'Introduction', level: 1, text: 'Clinical background.' },
            { id: 'methods', heading: 'Methods', level: 1, text: 'Study methods.' },
            { id: 'results', heading: 'Results', level: 1, text: pid === PID_SR ? 'Pooled {{run:run_txa_1.estimate}}.' : 'Cohort results.' },
            { id: 'discussion', heading: 'Discussion', level: 1, text: 'Clinical interpretation.' },
            { id: 'appendix', heading: 'Appendix', level: 1, text: 'Search details.' }
          ],
          references: [{ key: 'ref1', citation: 'Author A et al. Journal. 2024.' }],
          tokens: pid === PID_SR ? { 'run_txa_1:estimate': { value: 0.8292, formatted: '0.83' } } : {}
        }
      });
    }
    if (sub === '/manuscript/versions') return send(200, { versions: [] });
    if (sub === '/manuscript/export') return send(200, { gatesPassed: true, gateFailures: [] });

    if (pid === PID_SR) {
      if (sub === '/runs') return send(200, { runs: [SR_RUN] });
      if (sub === '/studies') return send(200, { studies: SR_STUDIES });
      if (sub === '/reports') {
        return send(200, {
          reports: SR_RECORDS.slice(0, 5).map((r, idx) => ({ id: 'rep' + (idx + 1), recordId: r.id, status: 'included', studyId: null })),
          nextCursor: null
        });
      }
      if (sub === '/records') return send(200, { records: SR_RECORDS, nextCursor: null });
      if (sub === '/prisma') {
        return send(200, {
          prisma: {
            recordsIdentified: 189, recordsFromDatabases: 189, recordsFromOtherSources: 0,
            recordsDuplicatesRemoved: 87, recordsScreened: 102, recordsExcluded: 89,
            reportsSought: 13, reportsNotRetrieved: 0, reportsAssessed: 13, reportsExcluded: 0,
            studiesIncluded: 13, conflictsOpen: 0, excludedByReason: []
          }
        });
      }
      if (sub === '/exclusion-reasons') return send(200, { reasons: [] });
      if (sub === '/grade-assessments') {
        return send(200, {
          assessments: [{
            runId: 'run_txa_1',
            outcome: 'Postpartum haemorrhage (>= 500 mL)',
            design: 'rct',
            input: { imprecision: { level: 'serious', reason: '95% CI crosses 1.0', by: 'clinician' } }
          }]
        });
      }
      const robMatch = sub.match(/^\/studies\/([^/]+)\/rob$/);
      if (robMatch) {
        return send(200, {
          assessment: {
            studyId: robMatch[1],
            tool: 'rob2',
            outcome: 'agreed',
            self: {
              submitted: true,
              overall: 'low',
              domains: [
                { key: 'd1', judgment: 'low' }, { key: 'd2', judgment: 'low' },
                { key: 'd3', judgment: 'low' }, { key: 'd4', judgment: 'low' },
                { key: 'd5', judgment: 'low' }
              ]
            }
          }
        });
      }
    }
    return send(200, {});
  });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return apiHandler(req, res);
  let rel = req.url.split('?')[0];
  if (rel === '/') rel = '/index.html';
  const filePath = join(repo, normalize(rel));
  if (!filePath.startsWith(repo)) { res.writeHead(403); return res.end(); }
  readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${CDP}`,
  '--user-data-dir=/tmp/smd-d4-ui-profile-' + Date.now(), 'about:blank'
], { stdio: 'ignore' });

let ws = null;
let version = null;
for (let i = 0; i < 40; i++) {
  try {
    version = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json();
    if (version && version.webSocketDebuggerUrl) {
      ws = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      break;
    }
  } catch {}
  await sleep(150);
}
if (!ws) throw new Error('Chrome CDP failed to connect');

let msgId = 0;
let sid = null;
const pending = new Map();
const pageErrors = [];
ws.onmessage = (evt) => {
  const m = JSON.parse(evt.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    pageErrors.push(m.params?.exceptionDetails?.text || 'Runtime exception');
  }
};
function call(method, params = {}, useSid = true) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const frame = { id, method, params };
    if (useSid && sid) frame.sessionId = sid;
    ws.send(JSON.stringify(frame));
  });
}
async function ev(expr) {
  const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result ? r.result.value : undefined;
}
async function until(expr, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ev(`!!(${expr})`)) return true;
    await sleep(80);
  }
  return false;
}

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  PASS:', msg);
  else { console.log('  FAIL:', msg); failures++; }
}

try {
  const created = await call('Target.createTarget', { url: 'about:blank' }, false);
  sid = (await call('Target.attachToTarget', { targetId: created.targetId, flatten: true }, false)).sessionId;
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/?research=1` });
  ok(await until('window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.screens.manuscript', 20000), 'ResearchMD loaded');
  await ev(`(()=>{const b=document.getElementById('smdBootSplash');if(b)b.style.display='none';return 1})()`);

  await ev(`(function(){
    localStorage.setItem('smd_research', '1');
    localStorage.setItem('smd_rmd_mc_analyses_v1', '{}');
    window.__exports = [];
    window.Capacitor = {
      isNativePlatform: function () { return true; },
      Plugins: {
        Filesystem: { writeFile: function (o) { window.__exports.push(o); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
        Share: { share: function (o) { window.__exports.push({ shared: o.url }); return Promise.resolve({}); } }
      }
    };
    window.__projects = {
      [ ${JSON.stringify(PID_SR)} ]: { id: ${JSON.stringify(PID_SR)}, serverId: ${JSON.stringify(PID_SR)}, title: 'TXA for PPH Meta-Analysis', studyType: 'Systematic Review & Meta-Analysis' },
      [ ${JSON.stringify(PID_MC)} ]: { id: ${JSON.stringify(PID_MC)}, serverId: ${JSON.stringify(PID_MC)}, title: 'Heart Failure Cohort Study', studyType: 'Cohort' }
    };
    window.__activePid = ${JSON.stringify(PID_SR)};
    SMD_RESEARCH.store.getActiveProject = function () { return window.__projects[window.__activePid]; };
    SMD_RESEARCH.store.getProject = function (id) { return window.__projects[id] || window.__projects[window.__activePid]; };
    return 1;
  })()`);

  // 1. Paper A (Meta-analysis) DOCX export with real PNGs + Word tables
  await ev(`SMD_RESEARCH.open({ screen: 'manuscript' }); 1`);
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-export"]')`, 6000), 'Paper A manuscript screen rendered');
  await ev(`document.querySelector('[data-rmd="manuscript-export"]').click(); 1`);
  ok(await until(`window.__exports.some(function(x){return x && x.shared})`, 10000), 'Paper A Word file exported');

  const srB64 = await ev(`(window.__exports.find(function(x){return x && x.data;}) || {}).data || ''`);
  ok(srB64.length > 1000, 'Paper A DOCX base64 is non-empty');
  const srZip = parseZipEntries(Buffer.from(srB64, 'base64'));
  const srDoc = srZip['word/document.xml'] ? srZip['word/document.xml'].toString('utf8') : '';
  const srRels = srZip['word/_rels/document.xml.rels'] ? srZip['word/_rels/document.xml.rels'].toString('utf8') : '';

  ok((srDoc.match(/<w:tbl>/g) || []).length === 2, 'Paper A DOCX has 2 real Word tables (Characteristics + GRADE SoF)');
  ok(/Characteristics of included studies \(n = 5\)\./.test(srDoc) && !/Excluded Z/.test(srDoc), 'Paper A DOCX Characteristics table includes only the 5 /reports-included studies');
  ok((srDoc.match(/<w:drawing>/g) || []).length === 5, 'Paper A DOCX has 5 embedded figures (PRISMA, RoB 2 traffic light, RoB 2 summary, Forest, Funnel)');
  ok(/Table 1\. /.test(srDoc) && /Table 2\. /.test(srDoc), 'Paper A DOCX has Table 1 and Table 2 captions');
  ok(/Figure 1\. /.test(srDoc) && /Figure 4\. /.test(srDoc), 'Paper A DOCX has Figure 1..4 captions');
  ok(/fewer than 10 studies|k < 10/i.test(srDoc), 'Paper A DOCX states k < 10 funnel plot limits');
  ok(/rId1/.test(srRels) && /rId4/.test(srRels), 'Paper A document.xml.rels maps all 4 images');
  for (let fn = 1; fn <= 4; fn++) {
    const fBuf = srZip[`word/media/figure${fn}.png`];
    ok(isPng(fBuf) && fBuf.length > 4000, `Paper A figure${fn}.png is a real PNG (${fBuf ? fBuf.length : 0} bytes)`);
  }

  // 2. Paper B (Master Chart) run analyses + DOCX export with Table 1, Logistic, Cox, and KM curve
  await ev(`(function(){
    window.__exports = [];
    window.__activePid = ${JSON.stringify(PID_MC)};
    var mc = SMD_RESEARCH.screens.masterchart;
    var S = window.SMD_RESEARCH_STATS;
    var cols = ['time', 'DEATH_EVENT', 'sex', 'age', 'ejection_fraction', 'serum_creatinine'];
    var rows = [];
    for (var i = 0; i < 40; i++) {
      var dead = i % 3 === 0 ? '1' : '0';
      var sex = i % 2 === 0 ? '1' : '0';
      rows.push([String(20 + i * 6), dead, sex, String(45 + (i % 30) + (dead === '1' ? 10 : 0)), String(dead === '1' ? 25 + (i % 10) : 42 + (i % 15)), String(dead === '1' ? (1.4 + (i % 5) * 0.2).toFixed(1) : (0.9 + (i % 4) * 0.1).toFixed(1))]);
    }
    var types = { time: 'numeric', DEATH_EVENT: 'binary', sex: 'binary', age: 'numeric', ejection_fraction: 'numeric', serum_creatinine: 'numeric' };
    var t1 = S.table1(rows, cols, 'DEATH_EVENT', ['age', 'ejection_fraction', 'serum_creatinine', 'sex'], types);
    var log = S.logistic(rows, cols, 'DEATH_EVENT', ['age', 'ejection_fraction', 'serum_creatinine'], types);
    var km = S.kaplanMeier(rows.map(function(r){return r[0];}), rows.map(function(r){return r[1];}), rows.map(function(r){return r[2];}), {});
    var lr = S.logRank(rows.map(function(r){return r[0];}), rows.map(function(r){return r[1];}), rows.map(function(r){return r[2];}));
    var coxRows = rows.map(function(r){return { time: r[0], event: r[1], ejection_fraction: r[4], serum_creatinine: r[5] };});
    var cox = S.cox(coxRows, { time: 'time', event: 'event', predictors: [{ name: 'ejection_fraction', type: 'numeric' }, { name: 'serum_creatinine', type: 'numeric' }] });
    mc._saveAggregateAnalysis({ kind: 'table1', group: 'DEATH_EVENT', table: t1 }, ${JSON.stringify(PID_MC)});
    mc._saveAggregateAnalysis({ kind: 'logistic', outcome: 'DEATH_EVENT', log: log, totalRows: 40, unadjusted: {} }, ${JSON.stringify(PID_MC)});
    mc._saveAggregateAnalysis({ kind: 'survival', ok: true, km: km, lr: lr, cox: cox, event: 'DEATH_EVENT', sgroup: 'sex', unadjusted: {}, followUp: { label: 'Follow-up time (days)', min: 20, max: 254, median: 137 }, totalRows: 40 }, ${JSON.stringify(PID_MC)});
    SMD_RESEARCH.open({ screen: 'manuscript' });
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-export"]')`, 6000), 'Paper B manuscript screen rendered');
  await ev(`document.querySelector('[data-rmd="manuscript-export"]').click(); 1`);
  ok(await until(`window.__exports.some(function(x){return x && x.shared})`, 10000), 'Paper B Word file exported');

  const mcB64 = await ev(`(window.__exports.find(function(x){return x && x.data;}) || {}).data || ''`);
  const mcZip = parseZipEntries(Buffer.from(mcB64, 'base64'));
  const mcDoc = mcZip['word/document.xml'] ? mcZip['word/document.xml'].toString('utf8') : '';
  ok((mcDoc.match(/<w:tbl>/g) || []).length === 3, 'Paper B DOCX has 3 real Word tables (Table 1, Logistic, Cox)');
  ok((mcDoc.match(/<w:drawing>/g) || []).length === 2, 'Paper B DOCX has 2 embedded figures (adjusted hazard ratio forest, Kaplan-Meier with numbers at risk)');
  ok(/Table 1\. /.test(mcDoc) && /Table 2\. /.test(mcDoc) && /Table 3\. /.test(mcDoc), 'Paper B DOCX has Table 1, Table 2, Table 3 captions');
  ok(/Figure 1\. .*Kaplan-Meier survival curve with numbers at risk/i.test(mcDoc), 'Paper B DOCX has Figure 1 KM caption');
  const kmPng = mcZip['word/media/figure1.png'];
  ok(isPng(kmPng) && kmPng.length > 4000, `Paper B figure1.png is a real PNG (${kmPng ? kmPng.length : 0} bytes)`);

  // 3. Layout check at 390px and 1024px, no em/en dashes, zero page errors
  for (const [w, h, mob] of [[390, 844, true], [1024, 768, false]]) {
    await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: mob });
    await sleep(150);
    const chk = await ev(`(function(){
      var sh = document.getElementById('researchMD');
      var txt = sh ? sh.innerText : '';
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        dash: /[\u2014\u2013]/.test(txt)
      };
    })()`);
    ok(chk && !chk.overflow, `No horizontal overflow at ${w}x${h}`);
    ok(chk && !chk.dash, `No em/en dashes at ${w}x${h}`);
  }
  ok(pageErrors.length === 0, `Zero page errors (${pageErrors.length})`);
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
