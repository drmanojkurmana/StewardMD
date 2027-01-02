// Real-browser headless Chrome test for Phase D5 (Checklists 100%):
// 1. PRISMA 2020 checklist renders 42/42 auto-filled items (with RoB dedup, GRADE SoF,
//    section pointers, resolved {{run:...}} and [@cite] tokens), enables Approve, and
//    exports a clean CSV with zero unresolved tokens at 390px light mode.
// 2. STROBE checklist renders 34/34 auto-filled / Not applicable items with reasons
//    and section pointers at 1024px dark mode, and exports a clean 34-row CSV.
// 3. Zero horizontal overflow, zero em/en dashes, zero uncaught page errors.
//   node test/run-research-d5-ui.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile, readFileSync } from 'node:fs';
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
  console.error('Chrome/Chromium binary not found; set CHROME env var');
  process.exit(1);
}

const PRISMA = JSON.parse(readFileSync(join(repo, 'data/research-checklists/prisma2020.json'), 'utf8'));
const STROBE = JSON.parse(readFileSync(join(repo, 'data/research-checklists/strobe.json'), 'utf8'));

const PORT = 9155, CDP = 9555;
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

const prismaManuscript = {
  id: 'man_prisma',
  projectId: 'prj_prisma',
  version: 1,
  title: 'Prophylactic tranexamic acid for postpartum haemorrhage: a systematic review and meta-analysis',
  authors: ['Clinician A'],
  affiliations: '',
  status: 'draft',
  sections: [
    { id: 'abstract', heading: 'Abstract', level: 1, text: '**Background:** Postpartum haemorrhage remains a leading maternal complication. **Methods:** We searched PubMed and Europe PMC through 2026-11-28. **Results:** Across {{run:run_txa.k}} trials ({{run:run_txa.n}} women), pooled RR was {{run:run_txa.effect}} ({{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}}).' },
    { id: 'introduction', heading: 'Introduction', level: 1, text: 'Postpartum haemorrhage causes severe maternal morbidity [@st_1]. Prophylactic tranexamic acid may reduce bleeding.' },
    { id: 'methods', heading: 'Methods', level: 1, text: 'PubMed and Europe PMC were searched up to 2026-11-28. Pooled effect used random-effects REML with Knapp-Hartung adjustment.' },
    { id: 'results', heading: 'Results', level: 1, text: 'Four randomised trials [@st_1,@st_2,@st_3,@st_4] including {{run:run_txa.n}} participants yielded pooled RR {{run:run_txa.effect}} (95% CI {{run:run_txa.ciLower}} to {{run:run_txa.ciUpper}}).' },
    { id: 'discussion', heading: 'Discussion', level: 1, text: 'Consistent with earlier syntheses, the pooled interval crosses unity.\n\nLimitations of the included evidence include baseline risk differences.\n\nLimitations of the review processes include searching two databases and k < 10 studies for Egger testing.\n\nImplications for practice and future research support larger multicentre trials.' },
    { id: 'declarations', heading: 'Declarations', level: 1, text: '**Funding:** No external funding.\n\n**Competing interests:** None declared.\n\n**Data availability:** All extracted study data are stored in the project.' }
  ],
  references: [
    { key: 'st_1', citation: 'Gungorduk K. Am J Perinatol. 2013;30:407-414. PMID 23023559.', doi: '10.1055/s-0032-1326986', pmid: '23023559' },
    { key: 'st_2', citation: 'Igboke FN. BMC Pregnancy Childbirth. 2022;22:178. PMID 35241023.', doi: '10.1186/s12884-022-04462-z', pmid: '35241023' },
    { key: 'st_3', citation: 'Zhang P. Ann Med. 2024;56:2389302. PMID 39129492.', doi: '10.1080/07853890.2024.2389302', pmid: '39129492' },
    { key: 'st_4', citation: 'Sentilhes L. N Engl J Med. 2018;379:731-742. PMID 30134136.', doi: '10.1056/NEJMoa1800942', pmid: '30134136' }
  ],
  tokens: {}
};

const prismaSnapshot = {
  project: {
    title: prismaManuscript.title,
    studyType: 'Systematic review and meta-analysis',
    researchQuestion: 'Does prophylactic tranexamic acid reduce postpartum haemorrhage?'
  },
  protocol: {
    prospero: { notRegistered: true, reason: 'Methodological evaluation study' },
    objectives: ['Evaluate prophylactic tranexamic acid for postpartum haemorrhage'],
    outcomes: [{ name: 'Postpartum haemorrhage >= 500 mL', measure: 'RR', timepoint: 'At delivery or within 24h' }],
    otherVariables: ['Delivery mode', 'Prophylactic oxytocin co-administration'],
    inclusion: 'Randomised controlled trials of prophylactic IV tranexamic acid',
    exclusion: 'Non-randomised studies',
    subgroups: ['Delivery mode'],
    sources: ['PubMed', 'Europe PMC'],
    protocolVersion: 1,
    protocolStatus: 'locked',
    lockHash: 'hash_d5'
  },
  searches: [
    { database: 'PubMed', query: 'tranexamic acid AND postpartum', dateFrom: '2010-01-01', dateTo: '2026-11-28', count: 140 },
    { database: 'Europe PMC', query: 'TITLE:"tranexamic acid" AND postpartum', dateFrom: '2010-01-01', dateTo: '2026-11-28', count: 92 }
  ],
  screening: { reviewers: 2, independent: true, automation: 'None', recordsScreened: 232 },
  prisma: {
    recordsIdentified: 232,
    duplicatesRemoved: 40,
    recordsScreened: 192,
    recordsExcluded: 188,
    reportsSought: 4,
    reportsNotRetrieved: 0,
    reportsAssessed: 4,
    reportsExcluded: 0,
    studiesIncluded: 4,
    reportsIncluded: 4
  },
  extractionProcess: { reviewers: 2, independent: true, dataItems: ['authors', 'year', 'events1', 'n1', 'events2', 'n2'], effectMeasures: ['RR'] },
  extractions: [
    { citation: 'Gungorduk K, 2013, Am J Perinatol, PMID 23023559', verified: true, characteristics: { n: 442, counts: '4/222 vs 15/220' }, effect: { measure: 'RR', estimate: 0.266, ciLower: 0.090, ciUpper: 0.788 } },
    { citation: 'Igboke FN, 2022, BMC Pregnancy Childbirth, PMID 35241023', verified: true, characteristics: { n: 343, counts: '9/175 vs 12/168' }, effect: { measure: 'RR', estimate: 0.720, ciLower: 0.312, ciUpper: 1.663 } },
    { citation: 'Zhang P, 2024, Ann Med, PMID 39129492', verified: true, characteristics: { n: 2245, counts: '186/1128 vs 215/1117' }, effect: { measure: 'RR', estimate: 0.857, ciLower: 0.717, ciUpper: 1.024 } },
    { citation: 'Sentilhes L, 2018, N Engl J Med, PMID 30134136', verified: true, characteristics: { n: 3839, counts: '156/1921 vs 188/1918' }, effect: { measure: 'RR', estimate: 0.828, ciLower: 0.676, ciUpper: 1.015 } }
  ],
  rob: [
    { citation: 'Gungorduk K, 2013, Am J Perinatol, PMID 23023559', tool: 'rob2', overall: 'low', reviewers: 2, independent: true },
    { citation: 'Igboke FN, 2022, BMC Pregnancy Childbirth, PMID 35241023', tool: 'rob2', overall: 'low' },
    { citation: 'Zhang P, 2024, Ann Med, PMID 39129492', tool: 'rob2', overall: 'low' },
    { citation: 'Sentilhes L, 2018, N Engl J Med, PMID 30134136', tool: 'rob2', overall: 'low' }
  ],
  runs: [
    {
      id: 'run_txa',
      measure: 'RR',
      model: 'random_reml',
      test: 'knha',
      software: 'research-engine',
      effect: 0.785,
      ciLower: 0.562,
      ciUpper: 1.096,
      i2: 41.2,
      tau2: 0.031,
      q: 5.10,
      preparation: 'Individual study counts converted to log RR weights.',
      display: 'Forest plot of individual study estimates and pooled summary, risk-of-bias plot, and GRADE SoF table.',
      subgroup: {
        method: 'Heterogeneity quantified with I2, tau2, and Cochran Q; k < 10.',
        result: 'I2 = 41.2%, tau2 = 0.031, Q = 5.10. Not applicable: fewer than 10 studies (k = 4).'
      },
      sensitivity: {
        method: 'Fixed-effect comparison and leave-one-out refits.',
        result: 'Fixed-effect RR 0.816 (95% CI 0.713 to 0.933); leave-one-out consistent.'
      },
      reportingBias: {
        method: 'Funnel plot inspection; Egger test requires k >= 10 studies.',
        result: 'Not applicable: formal asymmetry testing omitted because fewer than 10 studies contributed to the synthesis (k = 4).'
      }
    }
  ],
  grade: [
    {
      outcome: 'Postpartum haemorrhage >= 500 mL',
      design: 'rct',
      certainty: 'moderate',
      symbols: '+++-',
      downgrades: [{ domain: 'imprecision', severity: 'serious', reason: '95% CI crosses 1.0' }],
      sofText: 'Outcome: Postpartum haemorrhage >= 500 mL | Certainty: Moderate | RR 0.79 (0.56 to 1.10)'
    }
  ],
  manuscript: {
    title: prismaManuscript.title,
    sections: prismaManuscript.sections.map((s) => ({ heading: s.heading, paragraphs: s.text.split('\n\n') })),
    references: prismaManuscript.references
  }
};

const prismaRuns = [
  {
    id: 'run_txa',
    measure: 'RR',
    model: 'random_reml',
    test: 'knha',
    manifest: {
      inputs: [
        { id: 'st_1', values: { n1: 222, n2: 220 } },
        { id: 'st_2', values: { n1: 175, n2: 168 } },
        { id: 'st_3', values: { n1: 1128, n2: 1117 } },
        { id: 'st_4', values: { n1: 1921, n2: 1918 } }
      ]
    },
    result: {
      scale: 'log',
      pooled: { effect: Math.log(0.785), ciLower: Math.log(0.562), ciUpper: Math.log(1.096) },
      heterogeneity: { i2: 41.2, tau2: 0.031, q: 5.10 },
      weights: [10, 12, 39, 39]
    }
  }
];

const strobeManuscript = {
  id: 'man_strobe',
  projectId: 'prj_strobe',
  version: 1,
  title: 'Clinical and laboratory risk factors for mortality in chronic heart failure: a retrospective cohort study',
  authors: ['Clinician B'],
  affiliations: '',
  status: 'draft',
  sections: [
    { id: 'abstract', heading: 'Abstract', level: 1, text: '**Background:** Mortality in heart failure. **Methods:** Retrospective cohort of 299 adults. **Results:** 96 deaths occurred. **Conclusion:** Age and creatinine predicted mortality.' },
    { id: 'introduction', heading: 'Introduction', level: 1, text: 'Chronic heart failure carries substantial mortality burden. We aimed to assess baseline predictors of all-cause mortality.' },
    { id: 'methods', heading: 'Methods', level: 1, text: 'This retrospective cohort study used public clinical records (DOI 10.1186/s12911-020-1023-5) with 4 to 285 days follow-up. All 299 records were analysed in a complete-case analysis. Continuous predictors were modelled without categorisation. Multivariable logistic regression and Cox proportional hazards models adjusted for confounding with Schoenfeld residual checks.' },
    { id: 'results', heading: 'Results', level: 1, text: 'Among 299 participants (96 death events), median age was 60.0 years (IQR 51.0 to 70.0) with 0 missing values. Unadjusted and adjusted odds ratios and hazard ratios are reported, alongside log-rank p = 0.95 and Schoenfeld global p = 0.11.' },
    { id: 'discussion', heading: 'Discussion', level: 1, text: 'In this retrospective cohort, key results link higher creatinine and lower ejection fraction with mortality. Limitations include residual confounding in observational data. Interpretation remains cautious without causal claims. Generalisability to external populations requires validation.' },
    { id: 'declarations', heading: 'Declarations', level: 1, text: '**Ethics:** Public de-identified dataset.\n\n**Funding:** No external funding was received for this secondary analysis.\n\n**Competing interests:** None.' }
  ],
  references: [],
  tokens: {}
};

const strobeSnapshot = {
  project: {
    title: strobeManuscript.title,
    studyType: 'Cohort study',
    researchQuestion: 'Which clinical and laboratory variables predict mortality in chronic heart failure?'
  },
  masterchart: {
    rowCount: 299,
    variables: [
      { name: 'age', label: 'Age', unit: 'years', type: 'numeric', missing: 0 },
      { name: 'ejection_fraction', label: 'Ejection fraction', unit: '%', type: 'numeric', missing: 0 },
      { name: 'serum_creatinine', label: 'Serum creatinine', unit: 'mg/dL', type: 'numeric', missing: 0 }
    ],
    followUpRange: { label: 'Follow-up', unit: 'days', min: 4, max: 285, median: 115 },
    dataSource: { citation: 'Chicco D, Jurman G. BMC Med Inform Decis Mak. 2020;20:16. doi:10.1186/s12911-020-1023-5', doi: '10.1186/s12911-020-1023-5' },
    analyses: { table1: true, logistic: true, survival: true }
  },
  manuscript: {
    title: strobeManuscript.title,
    sections: strobeManuscript.sections.map((s) => ({ heading: s.heading, paragraphs: s.text.split('\n\n') })),
    references: []
  }
};

const manualStore = { prisma: {}, strobe: {} };
const approveLog = [];
let activeKind = 'prisma';

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (p.startsWith('/api/research/v1/')) {
      let b = {};
      try { b = JSON.parse(body || '{}'); } catch { b = {}; }
      if (p === '/api/research/v1/checklists' && req.method === 'GET') {
        return send(200, {
          checklists: [
            { id: 'prisma2020', name: PRISMA.name, version: PRISMA.version, description: PRISMA.description },
            { id: 'strobe', name: STROBE.name, version: STROBE.version, description: STROBE.description }
          ]
        });
      }
      if (p === '/api/research/v1/checklists/prisma2020' && req.method === 'GET') {
        return send(200, { checklist: PRISMA });
      }
      if (p === '/api/research/v1/checklists/strobe' && req.method === 'GET') {
        return send(200, { checklist: STROBE });
      }
      const m = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
      if (m) {
        const pid = m[1], sub = m[2] || '';
        const isPrisma = pid === 'prj_prisma' || (pid !== 'prj_strobe' && activeKind === 'prisma');
        const storeKey = isPrisma ? 'prisma' : 'strobe';
        if (sub === '/checklist-snapshot' && req.method === 'GET') {
          return send(200, { snapshot: isPrisma ? prismaSnapshot : strobeSnapshot });
        }
        if (sub === '/manuscript' && req.method === 'GET') {
          return send(200, { manuscript: isPrisma ? prismaManuscript : strobeManuscript });
        }
        if (sub === '/runs' && req.method === 'GET') {
          return send(200, { runs: isPrisma ? prismaRuns : [] });
        }
        if (sub === '/grade-assessments' && req.method === 'GET') {
          return send(200, { assessments: [] });
        }
        if (sub === '/checklist-manual/prisma2020' && req.method === 'GET') {
          return send(200, { entries: manualStore[storeKey] });
        }
        if (sub === '/checklist-manual/strobe' && req.method === 'GET') {
          return send(200, { entries: manualStore[storeKey] });
        }
        if (sub.startsWith('/checklist-manual/') && req.method === 'PUT') {
          const itemNum = String(b.num || b.itemNum || '');
          manualStore[storeKey][itemNum] = String(b.text || '');
          if (itemNum === '_approved') approveLog.push({ pid, sub });
          return send(200, { ok: true });
        }
      }
      console.log('[MOCK 404]', req.method, p);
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
}).listen(PORT, '127.0.0.1');

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/rmd-d5-chrome-${process.pid}`,
  '--no-first-run', '--disable-gpu',
  'about:blank'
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
const until = async (expr, ms = 12000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
const viewport = (width, height, mobile) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json(); break; } catch { await sleep(200); }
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
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/?research=1` });
  ok(await until('!!(window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.screens.checklist && window.SMD_RESEARCH_CHECKLIST)', 20000), 'app loaded');

  // 1) PRISMA 2020 on 390px light mode
  await ev(`(()=>{
    localStorage.clear();
    SMD_RESEARCH.store.init();
    SMD_RESEARCH.open({ screen: 'projects' });
    var p = SMD_RESEARCH.store.adoptServerProject({
      id: 'prj_prisma',
      title: ${JSON.stringify(prismaManuscript.title)},
      studyType: 'Systematic review and meta-analysis',
      researchQuestion: 'Does prophylactic tranexamic acid reduce postpartum haemorrhage?',
      role: 'owner'
    });
    SMD_RESEARCH.p2.downloadText = function (name, text) {
      window.__d5Csv = { name: name, text: text };
      return Promise.resolve();
    };
    SMD_RESEARCH.navigate('checklist', { projectId: p.id });
    return 1;
  })()`);

  ok(await until(`document.querySelectorAll('.rmd-checklist-badge').length === 42`, 10000), 'PRISMA 2020 rendered 42 items');
  const prismaUi = await ev(`(() => {
    const badges = Array.from(document.querySelectorAll('.rmd-checklist-badge')).map(b => b.getAttribute('data-rmd-status'));
    const badItems = Array.from(document.querySelectorAll('[data-rmd-item]')).map(el => ({
      num: el.getAttribute('data-rmd-item'),
      status: (el.querySelector('.rmd-checklist-badge')||{}).getAttribute('data-rmd-status'),
      filled: (el.querySelector('[data-rmd-filled]')||{}).innerText || '',
      ev: Array.from(el.querySelectorAll('[data-rmd-evidence] li')).map(li => li.innerText)
    })).filter(it => it.status !== 'auto' || /\\{\\{run:|\\[@st_/.test(it.filled));
    const pointers = document.querySelectorAll('.rmd-checklist-pointer').length;
    const approveBtn = document.querySelector('[data-rmd-approve]');
    const text = (document.querySelector('#researchMD') || {}).innerText || '';
    return {
      auto: badges.filter(s => s === 'auto').length,
      partial: badges.filter(s => s === 'partial').length,
      missing: badges.filter(s => s === 'missing').length,
      badItems,
      pointers,
      approveDisabled: approveBtn ? approveBtn.disabled : true,
      hasTokenLeak: /\\{\\{run:|\\[@st_/.test(text),
      hasDashes: /[\\u2013\\u2014]/.test(text),
      fit: document.documentElement.scrollWidth <= document.documentElement.clientWidth
    };
  })()`);
  if (prismaUi.auto !== 42 || prismaUi.hasTokenLeak) console.log('PRISMA NON-AUTO/LEAK:', JSON.stringify(prismaUi.badItems, null, 2));
  ok(prismaUi.auto === 42 && prismaUi.partial === 0 && prismaUi.missing === 0, `PRISMA counts 42/42 auto (${JSON.stringify(prismaUi)})`);
  ok(prismaUi.pointers === 42, `PRISMA renders 42/42 section pointers (got ${prismaUi.pointers})`);
  ok(!prismaUi.approveDisabled, 'PRISMA Approve button enabled at 42/42');
  ok(!prismaUi.hasTokenLeak, 'PRISMA UI resolves all {{run:...}} and [@st_...] tokens');
  ok(!prismaUi.hasDashes, 'PRISMA UI has zero em/en dashes at 390px light');
  ok(prismaUi.fit, 'PRISMA UI has zero horizontal overflow at 390px light');

  await ev(`window.__d5Csv = null; document.querySelector('[data-rmd-export="csv"]').click(); 1`);
  ok(await until('!!window.__d5Csv && window.__d5Csv.text.length > 0', 5000), 'PRISMA CSV downloaded');
  const prismaCsv = await ev(`window.__d5Csv.text`);
  ok(!/\{\{run:|\[@st_|[\u2013\u2014]/.test(prismaCsv), 'PRISMA CSV has zero unresolved tokens or em/en dashes');
  ok(prismaCsv.includes('6869') && prismaCsv.includes('4') && prismaCsv.includes('Gungorduk K'), 'PRISMA CSV contains resolved n=6869, k=4, and Gungorduk K citation');

  await ev(`document.querySelector('[data-rmd-approve]').click(); 1`);
  ok(await until(`(document.querySelector('[data-rmd-approve]')||{}).textContent.includes('Approved')`, 5000), 'PRISMA Approve persists cleanly');

  // 2) STROBE at 1024px dark mode
  activeKind = 'strobe';
  await viewport(1024, 1366, false);
  await ev(`(() => {
    document.documentElement.classList.add('dark');
    document.body.classList.add('dark');
    window.__d5Csv = null;
    var p = SMD_RESEARCH.store.adoptServerProject({
      id: 'prj_strobe',
      title: ${JSON.stringify(strobeManuscript.title)},
      studyType: 'Cohort study',
      researchQuestion: 'Mortality predictors in heart failure',
      role: 'owner'
    });
    SMD_RESEARCH.navigate('checklist', { projectId: p.id });
    return 1;
  })()`);

  ok(await until(`document.querySelectorAll('.rmd-checklist-badge').length === 34`, 10000), 'STROBE rendered 34 items');
  const strobeUi = await ev(`(() => {
    const badges = Array.from(document.querySelectorAll('.rmd-checklist-badge')).map(b => b.getAttribute('data-rmd-status'));
    const pointers = document.querySelectorAll('.rmd-checklist-pointer').length;
    const approveBtn = document.querySelector('[data-rmd-approve]');
    const sel = document.querySelector('#rmdChecklistGuide');
    const text = (document.querySelector('#researchMD') || {}).innerText || '';
    return {
      guide: sel ? sel.value : '',
      auto: badges.filter(s => s === 'auto').length,
      partial: badges.filter(s => s === 'partial').length,
      missing: badges.filter(s => s === 'missing').length,
      pointers,
      approveDisabled: approveBtn ? approveBtn.disabled : true,
      hasNotApplicable: text.includes('Not applicable:'),
      hasDashes: /[\\u2013\\u2014]/.test(text),
      fit: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      preview: text.slice(0, 400)
    };
  })()`);
  if (prismaUi.auto !== 42) console.log('PRISMA UI PREVIEW:', prismaUi.preview, 'ERRORS:', pageErrors);
  ok(strobeUi.guide === 'strobe', `STROBE guideline selected (${strobeUi.guide})`);
  ok(strobeUi.auto === 34 && strobeUi.partial === 0 && strobeUi.missing === 0, `STROBE counts 34/34 auto (${JSON.stringify(strobeUi)})`);
  ok(strobeUi.pointers === 34, `STROBE renders 34/34 section pointers (got ${strobeUi.pointers})`);
  ok(!strobeUi.approveDisabled, 'STROBE Approve button enabled at 34/34');
  ok(strobeUi.hasNotApplicable, 'STROBE renders explicit Not applicable reasons');
  ok(!strobeUi.hasDashes, 'STROBE UI has zero em/en dashes at 1024px dark');
  ok(strobeUi.fit, 'STROBE UI has zero horizontal overflow at 1024px dark');

  await ev(`window.__d5Csv = null; document.querySelector('[data-rmd-export="csv"]').click(); 1`);
  ok(await until('!!window.__d5Csv && window.__d5Csv.text.length > 0', 5000), 'STROBE CSV downloaded');
  const strobeCsv = await ev(`window.__d5Csv.text`);
  ok(!/\{\{|\[@|[\u2013\u2014]/.test(strobeCsv) && strobeCsv.includes('Not applicable:'), 'STROBE CSV clean with Not applicable reasons');

  ok(pageErrors.length === 0, `zero uncaught page errors (${pageErrors.length})`);
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  server.close();
}

if (failures > 0) {
  console.error(`\n${failures} D5 UI checks failed`);
  process.exit(1);
}
console.log('\nALL D5 UI CHECKS PASSED');
