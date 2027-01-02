// Real-browser headless test: ResearchMD Manuscript Screen (plain-prose editor).
// Mocks the research API from docs/research/contracts/phase-5/manuscript-api.md.
// Tests:
// - no raw {{run:...}} tokens or the word "token" visible anywhere
// - number spans non-editable, show resolved values, popover with plain names
// - save without edits sends byte-identical section text (PUT body)
// - Insert a result adds the exact token at the caret/end
// - version diff (plain text), approve then lock makes it read-only
// - gate failures listed in plain words and jump
// - DOCX export: gates first, then native Filesystem CACHE + Share (stubbed)
// - at 375/390x844/768/1024/1024x1366, no horizontal overflow (box and document), no em/en dash, no page errors
//
// Usage:
//   node test/run-research-manuscript-ui.mjs   (CHROME=/path/to/chrome to override)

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

const PORT = 9098, CDP = 9498;
const TYPES = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2'
};

const PID = 'prj_bcg_1994';
const T0 = '2026-11-20T10:00:00Z';

const RESULTS_TEXT = 'A total of {{run:run_1.k}} trials were included. The pooled relative risk was {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}, p {{run:run_1.p}}). Between-study heterogeneity was observed (I2 {{run:run_1.i2}}, tau2 {{run:run_1.tau2}}).';

/* Saved local run for Insert a result (engine pool() shape, log-scale RR). */
const LOCAL_RUN = {
  id: 'run_local_1',
  projectId: PID,
  measure: 'RR',
  model: 'random',
  createdAt: 1763700000000,
  manifest: {
    measure: 'RR',
    inputs: [{ id: 'bcg_1', values: { events1: 4, n1: 123, events2: 11, n2: 139 } }]
  },
  result: {
    pooled: { effect: Math.log(0.49), ciLower: Math.log(0.34), ciUpper: Math.log(0.70), se: 0.18 },
    heterogeneity: { q: 152.2, df: 12, p: 0.0001, i2: 72.8, tau2: 0.36 },
    weights: [100]
  }
};

/* ---------------- Mock In-Memory Manuscript Database ---------------- */
const db = {
  versions: [
    {
      id: 'man_v1',
      version: 1,
      title: 'BCG vaccination against tuberculosis: systematic review and meta-analysis',
      status: 'locked',
      sectionCount: 5,
      referenceCount: 2,
      versionHash: '9b1c7849e8a5b28d051e948f21915f02bc34220fa1689255a01bc89fb13632ef',
      createdAt: T0,
      createdBy: 'researcher',
      lockedAt: '2026-11-20T10:30:00Z',
      lockedBy: 'clinician'
    },
    {
      id: 'man_v2',
      version: 2,
      title: 'BCG vaccination against tuberculosis: systematic review and meta-analysis',
      status: 'draft',
      sectionCount: 5,
      referenceCount: 2,
      createdAt: '2026-11-21T09:00:00Z',
      createdBy: 'researcher'
    }
  ],
  manuscript: {
    id: 'man_v2',
    projectId: PID,
    version: 2,
    title: 'BCG vaccination against tuberculosis: systematic review and meta-analysis',
    authors: ['A. Clinician', 'B. Statistician'],
    affiliations: 'StewardMD Clinical Research Collaborative',
    status: 'draft',
    sections: [
      {
        id: 'abstract',
        heading: 'Abstract',
        level: 1,
        text: 'Objective: Evaluate BCG efficacy against tuberculosis.\nMethods: Systematic review of randomized trials.\nResults: BCG reduced tuberculosis risk (RR {{run:run_1.estimate}}, 95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}, p {{run:run_1.p}}). Heterogeneity was moderate (I2 {{run:run_1.i2}}).\nConclusion: BCG vaccination demonstrates significant protective efficacy.'
      },
      {
        id: 'introduction',
        heading: 'Introduction',
        level: 1,
        text: 'Tuberculosis remains a major public health challenge worldwide [@who2023]. The Bacillus Calmette-Guerin vaccine has been evaluated across multiple distinct populations [@colditz1994].'
      },
      {
        id: 'methods',
        heading: 'Methods',
        level: 1,
        text: 'We conducted a systematic review following PRISMA 2020 guidelines. Eligible studies included randomized controlled trials reporting tuberculosis incidence in vaccinated and control cohorts.'
      },
      { id: 'results', heading: 'Results', level: 1, text: RESULTS_TEXT },
      {
        id: 'discussion',
        heading: 'Discussion',
        level: 1,
        text: 'Our findings confirm substantial protective efficacy of BCG vaccination against clinical tuberculosis. These results support current WHO recommendations for infant vaccination in high-incidence settings [@who2023].'
      }
    ],
    tokens: {
      'run_1:estimate': { value: 0.49, formatted: '0.49' },
      'run_1:ciLower': { value: 0.34, formatted: '0.34' },
      'run_1:ciUpper': { value: 0.70, formatted: '0.70' },
      'run_1:p': { value: 0.0001, formatted: '< .001' },
      'run_1:k': { value: 13, formatted: '13' },
      'run_1:i2': { value: 72.8, formatted: '72.8%' },
      'run_1:tau2': { value: 0.36, formatted: '0.36' }
    },
    references: [
      { key: 'colditz1994', title: 'Efficacy of BCG vaccine in the prevention of tuberculosis', doi: '10.1001/jama.1994.03510370074034', pmid: '8309034' },
      { key: 'who2023', title: 'Global Tuberculosis Report 2023', doi: '10.1016/S0140-6736(23)02145-X' }
    ],
    approval: null,
    lock: null
  }
};

const putLog = [];
const exportLog = [];
const aiDraftCalls = [];
const jobsCalls = [];
const jobsQuoteCalls = [];
const jobsCancelCalls = [];
let exportGatesPass = false;
let firstSaveMode = false;
let firstSaveCreated = false;

/* ---------------- API Handler ---------------- */
async function handleApi(req, res, path, query) {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body = {};
  if (req.method === 'POST' || req.method === 'PUT') {
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
  }

  // GET /v1/projects/:projectId/manuscript/versions
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript\/versions$/) && req.method === 'GET') {
    if (firstSaveMode && !firstSaveCreated) return send(200, { versions: [] });
    return send(200, { versions: db.versions });
  }

  // POST /v1/projects/:projectId/manuscript/versions
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript\/versions$/) && req.method === 'POST') {
    const nextVer = (Number(db.manuscript.version) || 1) + 1;
    db.manuscript = Object.assign({}, db.manuscript, {
      id: 'man_v' + nextVer,
      version: nextVer,
      status: 'draft',
      approval: null,
      lock: null
    });
    db.versions.push({
      id: db.manuscript.id,
      version: nextVer,
      title: db.manuscript.title,
      status: 'draft',
      sectionCount: db.manuscript.sections.length,
      createdAt: new Date().toISOString()
    });
    return send(201, { manuscript: db.manuscript });
  }

  // GET /v1/projects/:projectId/manuscript
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript$/) && req.method === 'GET') {
    if (firstSaveMode && !firstSaveCreated) {
      return send(404, { error: { code: 'manuscript_not_found', message: 'Manuscript not found' } });
    }
    return send(200, { manuscript: db.manuscript });
  }

  // PUT /v1/projects/:projectId/manuscript/sections/:sectionId
  const secMatch = path.match(/^\/v1\/projects\/[^/]+\/manuscript\/sections\/([^/]+)$/);
  if (secMatch && req.method === 'PUT') {
    const sid = secMatch[1];
    if (firstSaveMode) {
      firstSaveCreated = true;
      putLog.push({ sid, text: body.text, version: body.version });
      return send(200, { section: { id: sid, heading: body.heading || sid, level: 1, text: body.text }, version: 1, tokens: {} });
    }
    const sec = db.manuscript.sections.find((s) => s.id === sid);
    if (!sec) {
      return send(404, { error: { code: 'section_not_found', message: 'No such section' } });
    }
    putLog.push({ sid, text: body.text });
    if (body.text !== undefined) sec.text = body.text;
    if (body.heading !== undefined) sec.heading = body.heading;
    return send(200, { section: sec, version: db.manuscript.version, tokens: db.manuscript.tokens });
  }

  // POST /v1/projects/:projectId/manuscript/approval/approve
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript\/approval\/approve$/) && req.method === 'POST') {
    db.manuscript.status = 'approved';
    db.manuscript.approval = {
      status: 'approved',
      approvedBy: 'clinician',
      approvedAt: new Date().toISOString(),
      note: body.note || 'Verified'
    };
    return send(200, { status: 'approved', approval: db.manuscript.approval });
  }

  // POST /v1/projects/:projectId/manuscript/lock
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript\/lock$/) && req.method === 'POST') {
    db.manuscript.status = 'locked';
    db.manuscript.lock = {
      version_hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      locked_at: new Date().toISOString(),
      locked_by: 'clinician',
      run_ids: ['run_1'],
      manuscript_title: db.manuscript.title,
      section_count: db.manuscript.sections.length,
      reference_count: db.manuscript.references.length,
      status: 'locked'
    };
    return send(200, { status: 'locked', lock: db.manuscript.lock });
  }

  // POST /v1/projects/:projectId/manuscript/export
  if (path.match(/^\/v1\/projects\/[^/]+\/manuscript\/export$/) && req.method === 'POST') {
    exportLog.push({ version: body.version, format: body.format });
    if (firstSaveMode && !firstSaveCreated) {
      return send(404, { error: { code: 'manuscript_not_found', message: 'Manuscript not found' } });
    }
    if (firstSaveMode) {
      if (body.version !== 1) {
        return send(409, { error: { code: 'stale_version', message: 'Expected version 1 after first save, got ' + body.version } });
      }
      return send(202, { jobId: 'job_docx_first', status: 'pending', format: 'docx', gatesPassed: true });
    }
    if (exportGatesPass) {
      return send(202, { jobId: 'job_docx_1', status: 'pending', format: 'docx', gatesPassed: true });
    }
    // Gate failures: server messages carry raw tokens; the screen must reword them.
    return send(422, {
      status: 'failed',
      gatesPassed: false,
      error: {
        code: 'gate_failed',
        message: 'Export blocked: release gates failed.'
      },
      gateFailures: [
        {
          type: 'unresolved_token',
          message: 'Token {{run:run_missing.estimate}} cannot be resolved from saved runs.',
          token: '{{run:run_missing.estimate}}',
          sectionId: 'results',
          location: 'Results section'
        },
        {
          type: 'unresolved_citation',
          message: 'Citation key smith2020 has neither DOI nor PMID in references.',
          key: 'smith2020',
          sectionId: 'introduction',
          location: 'Introduction section'
        },
        {
          type: 'unlinked_claim',
          message: 'Claim of statistical significance in Results has no linked run token.',
          sectionId: 'results',
          location: 'Results section'
        }
      ]
    });
  }

  // GET /v1/credits
  if (path === '/v1/credits' && req.method === 'GET') {
    return send(200, {
      balanceInr: 500,
      balanceMt: 500,
      pricing: {
        mtPerInr: 1,
        usdInrRate: 85,
        tasks: {
          manuscript_draft: { minMt: 18, maxMt: 32, typicalMt: 25, inr: 25, po: false },
          case_report_draft: { minMt: 12, maxMt: 22, typicalMt: 17, inr: 17, po: false },
          polish: { minMt: 2, maxMt: 5, typicalMt: 3, inr: 3, po: false },
          humanize: { minMt: 3, maxMt: 8, typicalMt: 5, inr: 5, po: false }
        }
      }
    });
  }

  // GET /v1/journals
  if (path === '/v1/journals' && req.method === 'GET') {
    const catalogue = [
      { id: 'ijccm', name: 'Indian Journal of Critical Care Medicine (IJCCM)', wordLimit: 3000, abstractWordLimit: 350, structuredAbstract: true, abstractHeadings: ['Background', 'Methods', 'Results', 'Conclusion'], referenceLimit: 30, tableLimit: 5, figureLimit: 5, reportingGuideline: 'STROBE / CONSORT / PRISMA', articleTypes: ['Original Article', 'Short Communication', 'Case Report'] },
      { id: 'bmj_open', name: 'BMJ Open', wordLimit: 4000, abstractWordLimit: 300, structuredAbstract: true, abstractHeadings: ['Objectives', 'Design', 'Setting', 'Participants', 'Interventions', 'Primary outcome measures', 'Results', 'Conclusions'], referenceLimit: null, tableLimit: null, figureLimit: null, reportingGuideline: 'CONSORT / STROBE / PRISMA', articleTypes: ['Research', 'Protocol'] },
      { id: 'plos_one', name: 'PLOS ONE', wordLimit: null, abstractWordLimit: 300, structuredAbstract: false, abstractHeadings: [], referenceLimit: null, tableLimit: null, figureLimit: null, reportingGuideline: 'PRISMA / CONSORT / STROBE', articleTypes: ['Research Article'] }
    ];
    return send(200, { journals: catalogue, catalogue });
  }

  // GET /v1/ai-quote
  if (path === '/v1/ai-quote' && req.method === 'GET') {
    const taskName = (query && query.get('task')) || 'manuscript_draft';
    const lm = (query && query.get('lengthMode')) || 'balanced';
    const sec = (query && query.get('sectionId')) || '';
    const mult = lm === 'short' ? 0.5 : (lm === 'detailed' ? 1.55 : 1.0);
    const secScale = sec ? 0.35 : 1.0;
    const minMt = Math.max(2, Math.round(18 * mult * secScale));
    const maxMt = Math.max(minMt + 2, Math.round(32 * mult * secScale));
    const typicalMt = Math.round((minMt + maxMt) / 2);
    return send(200, {
      pricing: {
        mtPerInr: 1,
        usdInrRate: 85
      },
      quote: {
        task: taskName,
        lengthMode: lm,
        sectionId: sec,
        typicalMt, minMt, maxMt, inr: typicalMt,
        mtPerInr: 1,
        usdInrRate: 85,
        quoteText: 'Typically ' + minMt + ' to ' + maxMt + ' MaiK tokens (INR ' + minMt + ' to ' + maxMt + ')'
      }
    });
  }

  // GET /v1/projects/:projectId/jobs/quote
  if (path.match(/^\/v1\/projects\/[^/]+\/jobs\/quote$/) && req.method === 'GET') {
    const lm = (query && query.get('lengthMode')) || 'balanced';
    const sec = (query && query.get('sectionId')) || '';
    const mult = lm === 'short' ? 0.45 : (lm === 'detailed' ? 1.35 : 1.0);
    const secScale = sec ? 0.3 : 1.0;
    const quoteMt = Math.max(40, Math.round(180 * mult * secScale));
    const calls = sec ? 16 : (lm === 'short' ? 24 : 64);
    const jId = (query && query.get('journalId')) || '';
    jobsQuoteCalls.push({ lengthMode: lm, journalId: jId, sectionId: sec });
    return send(200, {
      kind: 'manuscript_draft',
      calls,
      quoteMt,
      expectedMinMt: Math.round(quoteMt * 0.65),
      expectedMaxMt: Math.round(quoteMt * 1.15),
      draftOption: { lengthMode: lm, journalId: jId, sectionId: sec }
    });
  }

  // POST /v1/projects/:projectId/ai-draft
  if (path.match(/^\/v1\/projects\/[^/]+\/ai-draft$/) && req.method === 'POST') {
    aiDraftCalls.push(body);
    if (body.task === 'case_report_draft') {
      return send(200, {
        draft: {
          id: 'draft_cr_1',
          status: 'unverified',
          task: 'case_report_draft',
          sections: {
            title: 'Scrub typhus complicated by ARDS: a case report',
            abstract: 'A 45-year-old man presented with fever and eschar.',
            introduction: 'Scrub typhus is an acute febrile illness.',
            casePresentation: 'A 45-year-old man with fever for 7 days and right axillary eschar.',
            timeline: 'Day 1: admission; Day 2: doxycycline; Day 10: discharge.',
            discussion: 'Early empiric doxycycline led to rapid recovery.',
            conclusion: 'Prompt recognition prevents mortality.'
          }
        },
        model: 'gemini-2.5-flash',
        costInr: 0.25
      });
    }
    if (body.task === 'manuscript_draft') {
      const secOnly = body.input && (body.input.sectionId || (body.input.draftOption && body.input.draftOption.sectionId));
      const fullSections = [
        { id: 'abstract', heading: 'Abstract', text: 'Objective: Evaluate BCG efficacy against tuberculosis.\nResults: Pooled RR {{run:run_1.estimate}} (95% CI {{run:run_1.ciLower}} to {{run:run_1.ciUpper}}).' },
        { id: 'introduction', heading: 'Introduction', text: 'Tuberculosis remains a global priority [@who2023].' },
        { id: 'methods', heading: 'Methods', text: 'Systematic review and meta-analysis following PRISMA 2020.' },
        { id: 'results', heading: 'Results', text: RESULTS_TEXT },
        { id: 'discussion', heading: 'Discussion', text: 'BCG vaccination offers protection in high-burden cohorts [@colditz1994].' }
      ];
      return send(200, {
        draft: {
          id: 'draft_man_1',
          status: 'unverified',
          task: 'manuscript_draft',
          draftOption: body.input && body.input.draftOption ? body.input.draftOption : null,
          title: db.manuscript.title,
          sections: secOnly
            ? [{ id: secOnly, heading: secOnly.charAt(0).toUpperCase() + secOnly.slice(1), text: 'Updated single section text for ' + secOnly + ' [@colditz1994].' }]
            : fullSections
        },
        model: 'gemini-2.5-flash',
        costInr: 0.42
      });
    }
    if (body.task === 'humanize') {
      if (globalThis.__humanizeMockFail) {
        return send(422, { error: { code: 'invalid_draft', message: 'Humanizer rejected: model altered a number.' } });
      }
      const txt = String((body.input && body.input.text) || '');
      const rawParas = txt.split(/\n\n+/);
      const paras = rawParas.map((p, idx) => {
        let after = p
          .replace(/\bIt is important to note that\s+/gi, '')
          .replace(/\bpivotal\s+/gi, '')
          .replace(/\bdelve into\s+/gi, 'examine ')
          .replace(/\bsubstantial protective efficacy\b/gi, 'protective efficacy');
        if (after === p && /Updated single section text/.test(p)) {
          after = p.replace('Updated single section text', 'Revised single section text');
        }
        return {
          index: idx,
          before: p,
          after,
          changed: after !== p,
          tellsRemoved: after !== p ? ['stock_ai_word', 'staged_runup'] : []
        };
      });
      return send(200, {
        draft: {
          id: 'draft_hum_1',
          status: 'unverified',
          task: 'humanize',
          humanized: paras.map((x) => x.after).join('\n\n'),
          paragraphs: paras,
          sectionId: (body.input && body.input.sectionId) || '',
          sectionHeading: (body.input && body.input.sectionHeading) || ''
        },
        model: 'gemini-2.5-flash',
        costInr: 0.15,
        costMt: 4
      });
    }
    return send(400, { error: { code: 'invalid_task', message: 'Unexpected task: ' + body.task } });
  }

  // POST /v1/projects/:projectId/jobs (must not be called by Ask MaiK on manuscript screen)
  if (path.match(/^\/v1\/projects\/[^/]+\/jobs$/) && req.method === 'POST') {
    jobsCalls.push(body);
    if (body.kind === 'manuscript_draft') {
      return send(202, { job: { id: 'job_po_harness', status: 'queued', kind: 'manuscript_draft' } });
    }
    return send(400, { error: { code: 'invalid_body', message: 'kind must be pdf_extract' } });
  }

  // GET /v1/jobs/:jobId
  if (path.match(/^\/v1\/jobs\/[^/]+$/) && req.method === 'GET') {
    return send(200, { job: { id: 'job_po_harness', status: 'running', kind: 'manuscript_draft' } });
  }

  // POST /v1/jobs/:jobId/cancel
  if (path.match(/^\/v1\/jobs\/[^/]+\/cancel$/) && req.method === 'POST') {
    jobsCancelCalls.push(path);
    return send(200, { ok: true, status: 'cancelled' });
  }

  // GET /v1/projects/:projectId/studies
  if (path.match(/^\/v1\/projects\/[^/]+\/studies$/)) {
    return send(200, { studies: [] });
  }

  return send(404, { error: { code: 'not_found', message: 'Unknown endpoint: ' + path } });
}

/* ---------------- HTTP Static Server ---------------- */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = decodeURIComponent(u.pathname);
  if (p.startsWith('/api/research/')) {
    try {
      await handleApi(req, res, p.slice('/api/research'.length), u.searchParams);
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'mock_error', message: String(e && e.message || e) } }));
    }
    return;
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
}).listen(PORT);

/* ---------------- CDP Headless Harness ---------------- */
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/rmd-manuscript-chrome-${process.pid}`, '--no-first-run', '--disable-gpu'
], { stdio: 'ignore' });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const pageErrors = [];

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
    try { if (await ev(expr)) return true; } catch { /* ignore page busy */ }
    await sleep(100);
  }
  return false;
};

const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
const text = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return '';return e.innerText||e.textContent||''})()`);
const noOverflow = () => ev(`(()=>{const b=document.getElementById('researchMD');const d=document.documentElement;return b.scrollWidth<=b.clientWidth+2 && d.scrollWidth<=d.clientWidth+1})()`);
const noDash = async () => !/[\u2014\u2013]/.test(await text('#researchMD'));
const noRawCode = async (label) => {
  const t = await text('#researchMD');
  // "MaiK tokens" is the AI cost currency (Ask MaiK bar), not a manuscript result token.
  const stripped = t.replace(/MaiK tokens?/gi, '');
  ok(!t.includes('{{run:') && !/token/i.test(stripped), `no raw tokens or the word "token" visible (${label})`);
};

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
    const msg = JSON.parse(e.data);
    if (pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push('JS: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 200));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && msg.params.entry.source !== 'network') {
      pageErrors.push((msg.params.entry.url || '') + ' :: ' + msg.params.entry.text.slice(0, 160));
    }
  };

  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Runtime.enable');
  await call('Log.enable');
  await call('Page.enable');

  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await call('Page.navigate', { url: `http://localhost:${PORT}/?research=1` });

  ok(await until('!!window.SMD_RESEARCH && !!SMD_RESEARCH.screens && !!SMD_RESEARCH.screens.manuscript', 30000), 'app loaded with manuscript screen registered');
  ok(await ev(`!!document.querySelector('script[src*="research-screen-manuscript.js?v="]')`), 'index.html carries research-screen-manuscript.js script tag with a ?v= token');

  // PaperOrchestra defaults ON (owner 2026-11-27); "0" is the per-device off switch the 1c-po block starts from.
  await ev(`localStorage.setItem('smd_rmd_po', '0')`);
  // Seed: server-backed project (practice gate skips it) + one saved local run.
  await ev(`(function(){var s=JSON.parse(localStorage.getItem('smd_research_state_v1'));s.projects[0].serverId=s.projects[0].id;s.projects[0].practice=false;s.runs=s.runs||{};s.runs[${JSON.stringify(PID)}]=[${JSON.stringify(LOCAL_RUN)}];localStorage.setItem('smd_research_state_v1',JSON.stringify(s));return 1})()`);
  await ev(`(()=>{const b=document.getElementById('smdBootSplash');if(b)b.style.display='none';return 1})()`);
  await ev(`SMD_RESEARCH.open({screen:'manuscript'});1`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 8000), 'manuscript screen renders');
  ok(await ev(`!!document.querySelector('[data-rmd-tab="manuscript"]')`), 'research shell nav carries Manuscript tab');

  /* 1. Plain prose editor, no raw code anywhere */
  await noRawCode('initial render');
  ok(await ev(`!!document.querySelector('#rmdSectionEditor') && !document.querySelector('#rmdSectionText')`), 'single contenteditable editor replaces the source textarea');
  ok(await ev(`!document.querySelector('.rmd-token-chip') && !document.querySelector('.rmd-preview-box')`), 'token chips and duplicate preview box removed');

  /* 1b. Header title (no ellipsis), quiet meta line, 44px targets, and single phone notice at 390x844 and 1024x1366 */
  const checkDraftBadgeLayout = async (label, w, h, mob) => {
    await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: mob });
    await until(`(()=>{const b=document.querySelector('.rmd-man-topbar-info .rmd-man-meta');return !!b && b.getBoundingClientRect().height > 0})()`, 3000);
    await sleep(100);
    const info = await ev(`(()=>{
      const b = document.querySelector('.rmd-man-topbar-info .rmd-man-meta');
      const t = document.querySelector('.rmd-man-topbar-info .rmd-man-title');
      if (!b || !t) return null;
      const br = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const tcs = getComputedStyle(t);
      const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) * 1.4) || 18;
      const others = Array.from(document.querySelectorAll('.rmd-man-topbar .rmd-btn, .rmd-man-topbar .rmd-man-title'));
      let overlapWith = null;
      for (const el of others) {
        const er = el.getBoundingClientRect();
        if (er.width === 0 || er.height === 0) continue;
        if (!(br.right <= er.left + 0.5 || br.left >= er.right - 0.5 || br.bottom <= er.top + 0.5 || br.top >= er.bottom - 0.5)) {
          overlapWith = (el.textContent || el.className || '').trim().slice(0, 40);
          break;
        }
      }
      const actionHeights = Array.from(document.querySelectorAll('.rmd-man-actions .rmd-btn, .rmd-man-phone-btn, .rmd-man-draft-card .rmd-btn'))
        .map(el => el.offsetHeight)
        .filter(ht => ht > 0);
      return {
        text: (b.textContent || '').trim(),
        titleOverflow: tcs.textOverflow,
        whiteSpace: cs.whiteSpace,
        height: br.height,
        lineHeight: lh,
        minActionH: actionHeights.length ? Math.min.apply(null, actionHeights) : 0,
        overlapWith
      };
    })()`);
    ok(info && /Version \d+ .* (Draft \(not final yet\)|Locked \(final\)|Approved)/.test(info.text), `quiet version + status meta line present at ${label} (${w}x${h}): ${info && info.text}`);
    ok(info && info.titleOverflow !== 'ellipsis', `title renders without ellipsis at ${label} (${w}x${h})`);
    ok(info && info.height > 8 && info.height <= info.lineHeight * 1.85, `meta line stays concise at ${label} (${w}x${h}): h=${info && info.height}, lh=${info && info.lineHeight}`);
    ok(info && !info.overlapWith, `no element overlaps meta line at ${label} (${w}x${h})${info && info.overlapWith ? ' (overlapped ' + info.overlapWith + ')' : ''}`);
    if (w === 390) {
      ok(info && info.minActionH >= 44, `phone topbar/tab/draft targets are >= 44px at ${label} (${w}x${h}): min=${info && info.minActionH}`);
      ok(await ev(`document.querySelectorAll('#researchMD .rmd-phone-notice').length === 1`), `manuscript shows exactly one phone notice banner at ${w}x${h}`);
    }
  };

  await checkDraftBadgeLayout('draft', 390, 844, true);
  await checkDraftBadgeLayout('draft', 1024, 1366, false);
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await sleep(150);

  /* 1c. Ask MaiK to draft on a review project sends ai-draft manuscript_draft (never /jobs), tags sections, collapses Draft card */
  if (await ev(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  await click('[data-rmd-ai="ask"]');
  ok(await until(`!!document.querySelector('[data-rmd-drafted="maik"]')`, 5000), 'Ask MaiK draft on review project succeeds and tags drafted sections');
  ok(aiDraftCalls.some((c) => c.task === 'manuscript_draft'), 'Ask MaiK sends ai-draft task manuscript_draft');
  ok(jobsCalls.length === 0, 'Ask MaiK does not call /jobs endpoint with invalid manuscript_draft kind');
  ok(!/Something went wrong on our side/.test(await text('.rmd-manuscript-screen')), 'Manuscript never shows "Something went wrong on our side" on review project');

  /* 1c-po. PaperOrchestra full draft button (behind Redraft toggle once draft exists): flag off -> no button; flag on -> button -> tap -> POST /jobs -> status row -> cancel */
  if (await ev(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await ev(`!document.querySelector('[data-rmd="full-draft-po"]')`), 'PO flag OFF: no Full draft (PaperOrchestra) button rendered');
  await ev(`localStorage.setItem('smd_rmd_po', '1')`);
  await ev(`SMD_RESEARCH.open({screen:'manuscript'});1`);
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 2000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await until(`!!document.querySelector('[data-rmd="full-draft-po"]')`, 5000), 'PO flag ON: Full draft (MaiK ResearchOrchestra) button rendered inside Draft card');
  ok((await text('[data-rmd="full-draft-po"]')).trim() === 'Full draft (MaiK ResearchOrchestra)', 'PO button has exact text "Full draft (MaiK ResearchOrchestra)"');
  const countBeforePo = jobsCalls.length;
  await click('[data-rmd="full-draft-po"]');
  ok(await until(`!!document.querySelector('[data-rmd="po-start"]')`, 3000), 'PO button asks for confirmation before starting the job');
  ok(jobsCalls.length === countBeforePo, 'no job is created before the clinician confirms');
  await click('[data-rmd="po-start"]');
  for (let i = 0; i < 50; i++) {
    if (jobsCalls.length > countBeforePo) break;
    await sleep(100);
  }
  ok(jobsCalls.length > countBeforePo, 'confirming the PO quote POSTs to /jobs');
  const poJobCall = jobsCalls[jobsCalls.length - 1];
  ok(poJobCall && poJobCall.kind === 'manuscript_draft', 'PO job request kind is manuscript_draft');
  ok(poJobCall && typeof poJobCall.idempotencyKey === 'string' && poJobCall.idempotencyKey.length > 0, 'PO job request has valid random idempotencyKey');
  ok(await until(`!!document.querySelector('.rmd-po-status')`, 5000), 'status row rendered with aria-live="polite"');
  ok((await ev(`document.querySelector('.rmd-po-status').getAttribute('aria-live')`)) === 'polite', 'status row aria-live is polite');
  ok(await ev(`!document.querySelector('.rmd-po-status').getAttribute('style')`), 'rmd-po-status has no inline style attributes');
  ok(await ev(`!document.querySelector('.rmd-po-status-text').getAttribute('style')`), 'rmd-po-status-text has no inline style attributes');
  ok(await until(`!!document.querySelector('[data-rmd="po-cancel"]')`, 5000), 'Cancel button visible while job is active');
  ok(await ev(`!document.querySelector('[data-rmd="po-cancel"]').getAttribute('style')`), 'Cancel button has no inline style attributes');
  ok(await ev(`document.querySelector('[data-rmd="full-draft-po"]').disabled === true`), 'PO draft button is disabled while job is active');
  const countBeforeCancel = jobsCancelCalls.length;
  await click('[data-rmd="po-cancel"]');
  for (let i = 0; i < 50; i++) {
    if (jobsCancelCalls.length > countBeforeCancel) break;
    await sleep(100);
  }
  ok(jobsCancelCalls.length > countBeforeCancel, 'tapping Cancel button POSTs to /jobs/:jobId/cancel');
  ok(await until(`!document.querySelector('[data-rmd="po-cancel"]')`, 5000), 'Cancel button dismissed after cancel tap');
  ok(await until(`document.querySelector('.rmd-po-status-text') && document.querySelector('.rmd-po-status-text').textContent.trim() === 'Cancelled'`, 5000), 'Cancelled state text is exact "Cancelled"');
  ok(await ev(`!/Draft cancelled/.test(document.querySelector('.rmd-po-status-text') ? document.querySelector('.rmd-po-status-text').textContent : '')`), 'Cancelled state does not say "Draft cancelled"');
  ok(await until(`document.querySelector('[data-rmd="full-draft-po"]').disabled === false`, 5000), 'PO draft button is re-enabled after cancel');

  // Verify non case-report only: case-report project renders NO PO button
  await ev(`(()=>{
    window.__origGetActive1c = SMD_RESEARCH.store.getActiveProject;
    window.__prevProj = SMD_RESEARCH.store.getActiveProject();
    const crProj = Object.assign({}, window.__prevProj, { studyType: 'case-report' });
    SMD_RESEARCH.store.getActiveProject = () => crProj;
    SMD_RESEARCH.open({screen:'manuscript'});
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), 'manuscript opened in case-report mode');
  if (await ev(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await ev(`!document.querySelector('[data-rmd="full-draft-po"]')`), 'PO button not rendered for case-report project');
  await ev(`(()=>{
    SMD_RESEARCH.store.getActiveProject = window.__origGetActive1c;
    SMD_RESEARCH.open({screen:'manuscript'});
    return 1;
  })()`);
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 2000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await until(`!!document.querySelector('[data-rmd="full-draft-po"]')`, 5000), 'PO button restored for systematic review project');

  await ev(`localStorage.setItem('smd_rmd_po', '0')`);
  await ev(`SMD_RESEARCH.open({screen:'manuscript'});1`);
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 2000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await until(`!document.querySelector('[data-rmd="full-draft-po"]')`, 5000), 'PO button cleaned up when flag set to 0');
  await ev(`localStorage.removeItem('smd_rmd_po')`);
  await ev(`SMD_RESEARCH.open({screen:'manuscript'});1`);
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 2000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await until(`!!document.querySelector('[data-rmd="full-draft-po"]')`, 5000), 'PO button shown by default when flag is unset');
  if (await ev(`!!document.querySelector('[data-rmd="manuscript-redraft-close"]')`)) {
    await click('[data-rmd="manuscript-redraft-close"]');
  }
  ok(await until(`!!document.getElementById('rmdSectionEditor')`, 5000), 'editor ready after reload');

  /* 1d. Polish empty or >5000 char section shows plain message, never "on our side" */
  await ev(`(()=>{
    const ed = document.getElementById('rmdSectionEditor');
    ed.textContent = '';
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return 1;
  })()`);
  await click('[data-rmd="polish-wording"]');
  ok(await until(`!!document.querySelector('.rmd-editor-card .rmd-banner-error')`, 3000), 'empty section polish shows inline notice');
  const emptyPolishText = await text('.rmd-editor-card .rmd-banner-error');
  ok(/Write a few lines first/i.test(emptyPolishText) && !/Something went wrong on our side/i.test(emptyPolishText), 'empty section polish shows plain "Write a few lines first" message');

  await ev(`(()=>{
    const ed = document.getElementById('rmdSectionEditor');
    ed.textContent = 'word '.repeat(1100);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return 1;
  })()`);
  await click('[data-rmd="polish-wording"]');
  ok(await until(`!!document.querySelector('.rmd-editor-card .rmd-banner-error')`, 3000), 'long section polish shows inline notice');
  const longPolishText = await text('.rmd-editor-card .rmd-banner-error');
  ok(/5,000-character limit/i.test(longPolishText) && !/Something went wrong on our side/i.test(longPolishText), 'too-long section polish shows plain character-limit message');

  /* 1e. Draft preview modal (Item 1): rendered on top of #researchMD shell with elementFromPoint inside popup */
  await ev(`(()=>{
    const c = document.querySelector('.rmd-manuscript-screen');
    if (window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.screens.manuscript && SMD_RESEARCH.screens.manuscript.showDraftPreviewModal) {
      SMD_RESEARCH.screens.manuscript.showDraftPreviewModal(c, 'prj_bcg_1994', 'Patient presented with 39 C fever. Day 1: stable.', [], false, 'prj_bcg_1994');
    }
    return 1;
  })()`);
  ok(await until('!!document.getElementById("rmdCaseReportDraftModal")', 5000), 'case report draft preview modal opened');
  const modalHit = await ev(`(()=>{
    const shell = document.getElementById('researchMD');
    const modal = document.getElementById('rmdCaseReportDraftModal');
    if (!shell || !modal) return null;
    const shellZ = parseInt(getComputedStyle(shell).zIndex, 10) || 0;
    const modalZ = parseInt(getComputedStyle(modal).zIndex, 10) || 0;
    const box = modal.querySelector('.rmd-modal-card');
    const target = box || modal;
    const r = target.getBoundingClientRect();
    const cx = Math.floor(r.left + r.width / 2);
    const cy = Math.floor(r.top + r.height / 2);
    const topEl = document.elementFromPoint(cx, cy);
    const inside = !!(modal && topEl && (modal === topEl || modal.contains(topEl)));
    return { shellZ, modalZ, inside, topElTag: topEl ? topEl.tagName : null };
  })()`);
  ok(modalHit && modalHit.modalZ > modalHit.shellZ, `draft preview modal z-index (${modalHit && modalHit.modalZ}) is above #researchMD (${modalHit && modalHit.shellZ})`);
  ok(modalHit && modalHit.inside, 'document.elementFromPoint at modal centre is inside popup');
  await click('#rmd-cr-close-modal');
  ok(await until('!document.getElementById("rmdCaseReportDraftModal")', 3000), 'draft preview modal closed');

  // Restore original Results section via reload so section tests below run on exact RESULTS_TEXT
  await ev(`SMD_RESEARCH.open({screen:'manuscript'});1`);
  ok(await until(`!!document.querySelector('.rmd-num[data-field="estimate"]')`, 5000), 'manuscript restored with analysis tokens');

  /* 2. Number spans: non-editable, resolved values, accessible */
  ok(await until(`!!document.querySelector('.rmd-num')`, 5000), 'number spans rendered for analysis results');
  const spanInfo = await ev(`(()=>{const c=document.querySelector('.rmd-num[data-field="estimate"]');return c?{editable:c.getAttribute('contenteditable'),text:c.textContent,role:c.getAttribute('role'),aria:c.getAttribute('aria-label'),token:c.getAttribute('data-token')}:null})()`);
  ok(spanInfo && spanInfo.editable === 'false', 'number spans not editable');
  ok(spanInfo && spanInfo.text === '0.49', 'number span shows resolved value 0.49');
  ok(spanInfo && spanInfo.role === 'button' && /combined result/.test(spanInfo.aria || ''), 'number span has role=button and plain aria-label');
  ok(spanInfo && spanInfo.token === '{{run:run_1.estimate}}', 'exact source token preserved in data attribute');
  ok(await ev(`(()=>{const e=document.getElementById('rmdSectionEditor');return e.getAttribute('contenteditable')==='true'&&e.getAttribute('role')==='textbox'})()`), 'editor is an editable multiline textbox on tablet draft mode');

  /* 3. Section navigation */
  ok(await ev(`document.querySelectorAll('.rmd-section-item[data-section-id]').length === 5`), 'section list renders 5 sections');
  ok(await ev(`(()=>{const m=document.querySelector('.rmd-section-item-meta');return m&&/^\\d+ words$/.test(m.textContent.trim())})()`), 'section meta shows word count only');
  await click('.rmd-section-item[data-section-id="methods"]');
  ok(await until(`/Methods/.test(document.querySelector('.rmd-editor-title').textContent)`, 3000), 'clicking section switches editor to Methods');
  await click('.rmd-section-item[data-section-id="results"]');
  ok(await until(`/Results/.test(document.querySelector('.rmd-editor-title').textContent)`, 3000), 'clicking section switches editor back to Results');

  /* 4. Save without edits: PUT body must be byte-identical */
  await click('[data-rmd="section-save"]');
  ok(await until(`!!document.querySelector('.rmd-banner-info')`, 5000), 'save displays confirmation');
  ok(await until(`/Saved\\./.test((document.querySelector('.rmd-banner-info')||{}).textContent||'')`, 5000), 'save confirmation is plain "Saved."');
  const noEditPut = putLog.filter((p) => p.sid === 'results').pop();
  ok(noEditPut && noEditPut.text === RESULTS_TEXT, 'save without edits sends byte-identical section text');

  /* 5. Tap a number: plain popover */
  await click('.rmd-num[data-field="estimate"]');
  ok(await until(`!!document.querySelector('.rmd-num-popover')`, 3000), 'tapping a number opens popover');
  const popText = await text('.rmd-num-popover');
  ok(/from your analysis run/.test(popText) && /updates by itself/.test(popText), 'popover explains where the number comes from');
  ok(!popText.includes('{{') && !popText.includes('run_1') && !/token/i.test(popText), 'popover shows no raw code');
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:27,bubbles:true}));1`);
  ok(await ev(`!document.querySelector('.rmd-num-popover')`), 'Escape closes the number popover');
  await ev(`(()=>{const s=document.querySelector('.rmd-num[data-field="estimate"]');s.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 1})()`);
  ok(await until(`!!document.querySelector('.rmd-num-popover')`, 3000), 'keyboard Enter on a number opens popover');
  await click('[data-rmd-pop-close]');
  ok(await ev(`!document.querySelector('.rmd-num-popover')`), 'popover Close button works');

  /* 6. Insert a result from the latest saved run */
  await click('[data-rmd="insert-result"]');
  ok(await until(`!!document.querySelector('.rmd-insert-panel')`, 3000), 'Insert a result opens the results panel');
  const insertText = await text('.rmd-insert-panel');
  ok(/Risk ratio \(RR\)/.test(insertText) && /0\.49/.test(insertText), 'insert panel lists plain scientific names with values');
  ok(!insertText.includes('{{') && !/token/i.test(insertText), 'insert panel shows no raw code');
  await click('[data-rmd-insert-field="estimate"]');
  ok(await until(`!!document.querySelector('.rmd-num[data-token="{{run:run_local_1.estimate}}"]')`, 3000), 'inserting a result adds the exact token span');
  await click('[data-rmd="section-save"]');
  await sleep(400);
  const insertPut = putLog.filter((p) => p.sid === 'results').pop();
  ok(insertPut && insertPut.text === RESULTS_TEXT + '{{run:run_local_1.estimate}}', 'save after insert sends original text plus the exact token');
  await noRawCode('after insert');

  /* 7. More menu -> Version diff in plain text */
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-more-toggle"]')`, 3000), 'More menu toggle rendered after draft');
  await click('[data-rmd="manuscript-more-toggle"]');
  ok(await until(`!document.getElementById('rmdManMoreMenu').hidden`, 3000), 'More menu opens on click');
  await click('[data-rmd="manuscript-diff-toggle"]');
  ok(await until(`!!document.querySelector('.rmd-diff-view')`, 5000), 'what-changed view renders');
  ok(await ev(`!!document.querySelector('.rmd-diff-view .rmd-diff-ins') || !!document.querySelector('.rmd-diff-view .rmd-diff-del')`), 'diff shows inserted/deleted content');
  const diffText = await text('.rmd-diff-view');
  ok(!diffText.includes('{{run:'), 'diff shows resolved numbers, not raw tokens');
  await click('[data-rmd="manuscript-mode-editor"]');
  ok(await until(`!!document.querySelector('#rmdSectionEditor')`, 5000), 'back to editor restores section view');

  /* 8. Section approvals unlock Mark as final; approve then lock makes it read-only */
  ok(await ev(`!document.querySelector('.rmd-locked-banner')`), 'manuscript is initially unlocked');
  ok(await ev(`!document.querySelector('[data-rmd="manuscript-approve"]')`), 'Mark as final is hidden until all drafted sections are approved');
  const secIds = await ev(`Array.from(document.querySelectorAll('.rmd-section-item[data-section-id]')).filter(el => { var m = el.querySelector('.rmd-section-item-meta'); return m && !/^0 words/.test((m.textContent||'').trim()); }).map(el => el.getAttribute('data-section-id'))`);
  for (const sid of secIds) {
    await ev(`document.querySelector('.rmd-section-item[data-section-id="' + ${JSON.stringify(sid)} + '"]').click()`);
    await until(`!!document.querySelector('[data-rmd-approve-sec]')`, 2000);
    const already = await ev(`document.querySelector('[data-rmd-approve-sec]').textContent.trim() === 'Approved section'`);
    if (!already) await click('[data-rmd-approve-sec]');
  }
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-approve"]')`, 3000), 'Mark as final unlocks once every section is approved');
  await click('[data-rmd="manuscript-approve"]');
  ok(await until(`/Approved/.test(document.querySelector('.rmd-man-topbar').textContent)`, 5000), 'Mark as final approves the manuscript');
  await click('[data-rmd="manuscript-lock"]');
  ok(await until(`/Locked/.test(document.querySelector('.rmd-man-topbar').textContent)`, 5000), 'lock freezes manuscript version');
  ok(await until(`!!document.querySelector('.rmd-locked-banner')`, 3000), 'locked banner displayed');
  const lockText = await text('.rmd-locked-banner');
  ok(!/e3b0c442|[0-9a-f]{32}/.test(lockText), 'locked banner hides the version hash');
  ok(await ev(`(()=>{const e=document.querySelector('#rmdSectionEditor');return e&&e.getAttribute('contenteditable')==='false'})()`), 'approve then lock makes the editor read-only');
  ok(await ev(`!document.querySelector('[data-rmd="section-save"]') && !document.querySelector('[data-rmd="insert-result"]')`), 'save and insert buttons hidden when locked');

  /* 9. Gate failures listed in plain words and jump */
  await click('[data-rmd="manuscript-export"]');
  ok(await until(`!!document.querySelector('.rmd-gate-card')`, 5000), 'Download Word file triggers gate check');
  ok(await until(`document.querySelectorAll('.rmd-gate-failure-item').length >= 3`, 5000), 'gate failures listed as items');
  const gateListText = await text('.rmd-gate-failure-list');
  ok(/Missing result/.test(gateListText), 'missing-result gate failure reported plainly');
  ok(/Reference needs details/.test(gateListText), 'reference gate failure reported plainly');
  ok(/Claim needs a result/.test(gateListText), 'claim gate failure reported plainly');
  ok(!/token/i.test(gateListText) && !gateListText.includes('{{'), 'gate failures show no raw codes');
  await noRawCode('gate failures');
  await click('[data-rmd-jump="introduction"]');
  ok(await until(`/Introduction/.test(document.querySelector('.rmd-editor-title').textContent)`, 3000), 'gate failure jump navigates to Introduction');

  /* 10. DOCX export success through native Filesystem CACHE + Share */
  exportGatesPass = true;
  await ev(`(function(){
    window.__exports = [];
    window.Capacitor = {
      isNativePlatform: function () { return true; },
      Plugins: {
        Filesystem: { writeFile: function (o) { window.__exports.push({ kind: 'write', opts: o }); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
        Share: { share: function (o) { window.__exports.push({ kind: 'share', opts: o }); return Promise.resolve({}); } }
      }
    };
    return 1;
  })()`);
  await click('[data-rmd="manuscript-export"]');
  ok(await until(`window.__exports && window.__exports.some(function(x){return x.kind==='share'})`, 8000), 'DOCX export writes and shares the file on native');
  const docxWrite = await ev(`(window.__exports.filter(function(x){return x.kind==='write'})[0]||{}).opts||null`);
  const docxShare = await ev(`(window.__exports.filter(function(x){return x.kind==='share'})[0]||{}).opts||null`);
  ok(docxWrite && docxWrite.directory === 'CACHE', 'DOCX writeFile uses directory CACHE');
  ok(docxWrite && /^[A-Za-z0-9-]+-draft\.docx$/.test(docxWrite.path || ''), 'DOCX filename is readable ASCII ending -draft.docx');
  ok(docxWrite && typeof docxWrite.data === 'string' && /^UEsDB/.test(docxWrite.data), 'DOCX data is base64 of a real ZIP (PK header)');
  ok(docxShare && docxWrite && docxShare.url === 'file:///cache/' + docxWrite.path, 'Share.share receives the written file uri');
  ok(docxShare && docxShare.dialogTitle === 'Save or send your file', 'share sheet has plain dialog title');
  ok(await until(`/Your file is ready to save or share/.test(document.querySelector('.rmd-man-right').textContent)`, 5000), 'plain confirmation shown after export');
  await noRawCode('after export');

  /* 11. Responsive layouts: 375 / 390x844 / 768 / 1024 / 1024x1366, no overflow, no dashes */
  for (const [width, height, mobile] of [[375, 812, true], [390, 844, true], [768, 1024, true], [1024, 768, false], [1024, 1366, false]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
    await ev(`SMD_RESEARCH.navigate('manuscript');1`);
    await sleep(200);

    ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), `manuscript screen renders at ${width}x${height}`);
    ok(await noOverflow(), `no horizontal overflow at ${width}x${height} (box and document)`);
    ok(await noDash(), `no em/en dash in UI text at ${width}px`);

    if (width === 390 || width === 1024) {
      await checkDraftBadgeLayout('responsive', width, height, mobile);
    }

    if (width === 375) {
      ok(await ev(`!!document.querySelector('.rmd-phone-notice')`), 'phone view notice visible at 375px');
      ok(await ev(`(()=>{const e=document.querySelector('#rmdSectionEditor');return e&&e.getAttribute('contenteditable')==='false'})()`), 'editor is view-only on phone at 375px');
      ok(await ev(`!!document.querySelector('[data-rmd-phone-tab="approve"]')`), 'phone offers approve tab at 375px');
    }

    if (width >= 768) {
      ok(await ev(`(()=>{const l=document.querySelector('.rmd-man-left');const r=document.querySelector('.rmd-man-right');return l&&r&&getComputedStyle(l).display!=='none'&&getComputedStyle(r).display!=='none'})()`), `two-pane visible at ${width}px`);
    }
  }

  /* 11a. Locked manuscript offers Start new draft version (next draft version) */
  ok(await ev(`!!document.querySelector('[data-rmd="manuscript-new-version"]')`), 'locked banner offers Start new draft version button');
  ok(await ev(`document.querySelector('[data-rmd="manuscript-new-version"]').offsetHeight >= 44`), 'Start new draft version button meets 44px touch target');
  await click('[data-rmd="manuscript-new-version"]');
  ok(await until(`/Version (?:2|3).*Draft/.test((document.querySelector('.rmd-man-meta')||{}).textContent||'') && !document.querySelector('.rmd-locked-banner') && !!document.querySelector('[data-rmd="section-save"]')`, 5000), 'Start new draft version creates editable next draft version');

  /* 11b. Fresh project (GET /manuscript 404 before first save): before a draft only drafting shows; once draft text entered locally, Export hits 404 recovery, then Save syncs version 1, then export sends version 1 */
  firstSaveMode = true;
  firstSaveCreated = false;
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await ev(`(function(){
    localStorage.removeItem('smd_rmd_manuscript_local_v1');
    localStorage.removeItem('smd_rmd_po');
    window.__exports=[];
    var st = SMD_RESEARCH.store;
    var fp = st.createProject({ title: 'Fresh Study Without Draft', studyType: 'systematic_review', discipline: 'medicine' });
    fp.serverId = 'prj_fresh_11b';
    st.updateProject && st.updateProject(fp.id, { serverId: 'prj_fresh_11b' });
    st.setActiveProject(fp.id);
    window.__fresh11bId = fp.id;
    SMD_RESEARCH.open({screen:'manuscript'});
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('[data-rmd="section-save"]')`, 5000), 'fresh project renders manuscript editor on 404 fallback');
  const preDraftActs = await ev(`({ hasExp: !!document.querySelector('[data-rmd="manuscript-export"]'), hasApp: !!document.querySelector('[data-rmd="manuscript-approve"]'), title: (document.querySelector('.rmd-man-title')||{}).textContent, acts: (document.querySelector('.rmd-man-actions')||{}).innerText, secWords: Array.from(document.querySelectorAll('.rmd-section-item-meta')).map(e=>e.textContent) })`);
  if (preDraftActs.hasExp || preDraftActs.hasApp) console.log('DIAG 11b', JSON.stringify(preDraftActs));
  ok(!preDraftActs.hasExp && !preDraftActs.hasApp, 'before a draft, Download Word file and Mark as final stay hidden');
  await ev(`(function(){var e=document.getElementById('rmdSectionEditor');if(e){e.textContent='Draft study results text.';e.dispatchEvent(new Event('input',{bubbles:true}));}return 1})()`);
  await click('.rmd-section-item[data-section-id="methods"]');
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-export"]')`, 3000), 'Download Word file appears once a section has local text');
  await click('[data-rmd="manuscript-export"]');
  ok(await until(`/Draft the manuscript first/.test((document.querySelector('.rmd-man-right')||{}).textContent||'') && !!document.querySelector('[data-rmd="draft-manuscript-first"]')`, 5000), '404 manuscript_not_found shows Draft the manuscript first with action button');
  ok(await ev(`document.querySelector('[data-rmd="draft-manuscript-first"]').offsetHeight >= 44`), 'Draft the manuscript button meets 44px touch target');
  await click('[data-rmd="draft-manuscript-first"]');
  ok(await until(`!!document.querySelector('[data-rmd="po-start"], [data-rmd-drafted="maik"]')`, 5000), 'Draft the manuscript button opens start-draft prompt or starts draft');
  if (await ev(`!!document.querySelector('[data-rmd="po-dismiss"]')`)) {
    await click('[data-rmd="po-dismiss"]');
  }
  await click('[data-rmd="section-save"]');
  ok(await until(`/Saved\\./.test((document.querySelector('.rmd-banner-info')||{}).textContent||'')`, 5000), 'first save on fresh project shows Saved.');
  await click('[data-rmd="manuscript-export"]');
  ok(await until(`window.__exports && window.__exports.some(function(x){return x.kind==='share'})`, 5000), 'export after first save succeeds and shares DOCX');
  const firstExport = exportLog[exportLog.length - 1];
  ok(firstExport && firstExport.version === 1, 'export after first save sends server version 1');

  /* 11c. Case Report on fresh project: Ask MaiK draft syncs all sections to server, tablet edit + Save reaches server, then export succeeds */
  firstSaveCreated = false;
  putLog.length = 0;
  exportLog.length = 0;
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`(function(){
    localStorage.removeItem('smd_rmd_manuscript_local_v1');
    window.__exports = [];
    window.__origActiveProj = SMD_RESEARCH.store.getActiveProject;
    window.__origGetProj = SMD_RESEARCH.store.getProject;
    var crP = Object.assign({}, window.__origActiveProj(), { studyType: 'Case Report', serverId: ${JSON.stringify(PID)}, practice: false });
    SMD_RESEARCH.store.getActiveProject = function () { return crP; };
    SMD_RESEARCH.store.getProject = function () { return crP; };
    SMD_RESEARCH.open({ screen: 'manuscript' });
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('[data-rmd="ask-maik-case-report"]')`, 5000), 'case report manuscript screen opens on phone');
  await click('[data-rmd="ask-maik-case-report"]');
  ok(await until(`!!document.querySelector('#rmdCaseReportDraftModal')`, 5000), 'case report Ask MaiK modal opens');
  ok(await ev(`!!document.querySelector('#rmdCaseReportDraftModal [data-rmd-dopt-panel]')`), 'case report Ask MaiK modal includes drafting options panel');
  await click('#rmdCaseReportDraftModal [data-rmd-dopt-mode="short"]');
  await click('#rmd-cr-tick-noid');
  await click('#rmd-cr-send-btn');
  ok(await until(`!document.querySelector('#rmdCaseReportDraftModal')`, 5000), 'case report Ask MaiK draft closes modal');
  ok(aiDraftCalls.some((c) => c.task === 'case_report_draft' && c.input && c.input.draftOption && c.input.draftOption.lengthMode === 'short'), 'case report Ask MaiK sends selected draftOption');
  for (let i = 0; i < 50 && putLog.length < 6; i++) await sleep(100);
  ok(putLog.length >= 6, 'case report Ask MaiK draft syncs drafted sections to server');
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1366, deviceScaleFactor: 2, mobile: false });
  ok(await until(`!!document.querySelector('[data-rmd="section-save"]') && document.querySelector('#rmdSectionEditor')?.getAttribute('contenteditable') === 'true'`, 5000), 'tablet resize renders editable editor and Save button');
  await ev(`(function(){
    var ed = document.querySelector('#rmdSectionEditor');
    ed.innerText = (ed.innerText || '') + '\\nTablet verification edit.';
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return 1;
  })()`);
  const putsBeforeTabletSave = putLog.length;
  await click('[data-rmd="section-save"]');
  const tabletSavedNotice = await until(`/Saved\\./.test((document.querySelector('.rmd-man-right .rmd-banner-info')||{}).textContent||'')`, 5000);
  for (let i = 0; i < 50 && putLog.length <= putsBeforeTabletSave; i++) await sleep(100);
  ok(tabletSavedNotice && putLog.length > putsBeforeTabletSave, 'tablet section edit + Save reaches server and shows Saved.');
  const tabletPut = putLog[putLog.length - 1];
  ok(tabletPut && /Tablet verification edit\./.test(tabletPut.text || ''), 'tablet Save sends edited section text to server');
  await click('[data-rmd="manuscript-export"]');
  ok(await until(`window.__exports && window.__exports.some(function(x){return x.kind==='share'})`, 5000), 'DOCX export succeeds after Case Report Ask MaiK draft + tablet edit + Save');
  await ev(`(function(){
    SMD_RESEARCH.store.getActiveProject = window.__origActiveProj;
    SMD_RESEARCH.store.getProject = window.__origGetProj;
    return 1;
  })()`);
  firstSaveMode = false;

  /* 11d. Drafting Options UI at 390x844 and 1024x1366 (Short/Balanced/Detailed/Journal-specific + over-limit warnings + Single section + PO quote/start) */
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`(function(){
    localStorage.removeItem('smd_rmd_draft_opt_v1');
    localStorage.removeItem('smd_rmd_po');
    var st = SMD_RESEARCH.store;
    var list = st.listProjects ? st.listProjects() : [];
    var revProj = list.find(function(x){ return x && x.serverId === ${JSON.stringify(PID)}; });
    if (revProj) st.setActiveProject(revProj.id);
    SMD_RESEARCH.open({ screen: 'manuscript' });
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('.rmd-manuscript-screen')`, 5000), 'systematic review manuscript reopens for 11d at 390x844');
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 2000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  ok(await until(`!!document.querySelector('#rmdManDraftCard [data-rmd-dopt-panel]')`, 5000), 'drafting options panel renders at 390x844');
  ok(await ev(`document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('#researchMD').scrollWidth <= document.querySelector('#researchMD').clientWidth + 1`), 'no horizontal overflow with drafting options at 390x844');
  ok(await ev(`['short','balanced','detailed','journal'].every(function(m){ var b = document.querySelector('#rmdManDraftCard [data-rmd-dopt-mode="'+m+'"]'); return b && b.offsetHeight >= 44; })`), 'all four drafting mode buttons meet 44px touch target at 390x844');
  ok(await ev(`document.querySelector('#rmdManDraftCard [data-rmd-dopt-scope="whole"]').offsetHeight >= 44 && document.querySelector('#rmdManDraftCard [data-rmd-dopt-scope="section"]').offsetHeight >= 44`), 'scope toggle buttons meet 44px touch target at 390x844');

  // Switch between Short and Detailed and verify live quote & Ask MaiK payload
  await click('#rmdManDraftCard [data-rmd-dopt-mode="short"]');
  await until(`!!document.querySelector('#rmdManDraftCard [data-rmd-dopt-mode="short"] .rmd-dopt-mode-cost')`, 3000);
  const shortBtnText = await text('#rmdManDraftCard [data-rmd-dopt-mode="short"]');
  const detBtnText = await text('#rmdManDraftCard [data-rmd-dopt-mode="detailed"]');
  ok(/INR|MaiK|token/i.test(shortBtnText) && /INR|MaiK|token/i.test(detBtnText), 'drafting mode cards show live cost quotes');
  aiDraftCalls.length = 0;
  await click('[data-rmd-ai="ask"]');
  for (let i = 0; i < 50; i++) {
    if (aiDraftCalls.some((c) => c.task === 'manuscript_draft')) break;
    await sleep(100);
  }
  ok(aiDraftCalls.some((c) => c.task === 'manuscript_draft' && c.input && c.input.lengthMode === 'short'), 'Short mode sends lengthMode=short to Ask MaiK');

  // Open Draft card again, choose Journal-specific -> BMJ Open -> inspect constraints -> then IJCCM
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 3000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  await click('#rmdManDraftCard [data-rmd-dopt-mode="journal"]');
  ok(await until(`!!document.querySelector('#rmdManDraftCard [data-rmd-dopt-journal]')`, 3000), 'Journal-specific shows journal dropdown');
  await ev(`(function(){
    var sel = document.querySelector('#rmdManDraftCard [data-rmd-dopt-journal]');
    sel.value = 'bmj_open';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return 1;
  })()`);
  ok(await until(`/Objectives.*Design/.test((document.querySelector('#rmdManDraftCard [data-rmd-dopt-summary]')||{}).textContent||'')`, 3000), 'BMJ Open shows structured abstract constraints');

  // Switch to iPad (1024x1366): verify no overflow, over-limit warning when Abstract > 350 words for IJCCM, single-section Draft button from editor, & PO option wiring
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1366, deviceScaleFactor: 2, mobile: false });
  await sleep(200);
  ok(await ev(`document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('#researchMD').scrollWidth <= document.querySelector('#researchMD').clientWidth + 1`), 'no horizontal overflow with drafting options at 1024x1366');

  // Select Abstract, paste 380 words, switch Journal to IJCCM -> live over-limit warning displays
  await click('.rmd-section-item[data-section-id="abstract"]');
  await until(`/#?Abstract/i.test((document.getElementById('rmdSectionEditor')&&document.getElementById('rmdSectionEditor').getAttribute('aria-label'))||'')`, 3000);
  await ev(`(function(){
    var ed = document.getElementById('rmdSectionEditor');
    if (ed) {
      ed.innerText = Array(380).fill('overlimitword').join(' ');
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }
    var sel = document.querySelector('#rmdManDraftCard [data-rmd-dopt-journal]');
    if (sel) {
      sel.value = 'ijccm';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return 1;
  })()`);
  ok(await until(`!!document.querySelector('#rmdManDraftCard [data-rmd-dopt-warnings]') && /Abstract is 380 words, over .*350-word limit/i.test(document.querySelector('#rmdManDraftCard [data-rmd-dopt-warnings]').textContent||'')`, 3000), 'over-limit warning displays when Abstract exceeds IJCCM 350-word limit');

  // Switch editor section to Discussion and click "Draft section"
  await click('.rmd-section-item[data-section-id="discussion"]');
  ok(await until(`!!document.querySelector('[data-rmd="draft-this-section"]')`, 3000), 'editor actions include Draft section button on tablet');
  const absBeforeSingle = await ev(`document.querySelector('.rmd-section-item[data-section-id="abstract"] .rmd-section-item-meta').textContent`);
  await click('[data-rmd="draft-this-section"]');
  ok(await until(`document.querySelector('#rmdManDraftCard [data-rmd-dopt-scope="section"]')?.getAttribute('aria-checked') === 'true'`, 3000), 'Draft section selects Single section scope');
  ok(await ev(`document.querySelector('#rmdManDraftCard [data-rmd-dopt-section]')?.value === 'discussion'`), 'Draft section pre-selects Discussion');
  ok((await text('[data-rmd="full-draft-po"]')).trim() === 'Draft section (MaiK ResearchOrchestra)' && /discussion section only/i.test(await text('[data-rmd-po-cost]')), 'PO button and quote note update for Single section scope');

  aiDraftCalls.length = 0;
  await click('[data-rmd-ai="ask"]');
  for (let i = 0; i < 50; i++) {
    if (aiDraftCalls.some((c) => c.task === 'manuscript_draft')) break;
    await sleep(100);
  }
  ok(aiDraftCalls.some((c) => c.task === 'manuscript_draft' && c.input && c.input.sectionId === 'discussion' && c.input.draftOption && c.input.draftOption.sectionId === 'discussion'), 'Single-section Ask MaiK sends sectionId=discussion');
  await until(`!!document.querySelector('.rmd-section-item[data-section-id="abstract"] .rmd-section-item-meta')`, 3000);
  const absAfterSingle = await ev(`document.querySelector('.rmd-section-item[data-section-id="abstract"] .rmd-section-item-meta').textContent`);
  ok(absAfterSingle === absBeforeSingle, 'single-section draft preserves untouched Abstract word count');

  // Check PO confirm receives lengthMode/journalId/sectionId
  if (await until(`!!document.querySelector('[data-rmd="manuscript-redraft"]')`, 3000)) {
    await click('[data-rmd="manuscript-redraft"]');
  }
  await click('#rmdManDraftCard [data-rmd-dopt-scope="whole"]');
  await click('#rmdManDraftCard [data-rmd-dopt-mode="short"]');
  const poQuoteCount11d = jobsQuoteCalls.length;
  const poJobCount11d = jobsCalls.length;
  await click('[data-rmd="full-draft-po"]');
  ok(await until(`!!document.querySelector('[data-rmd="po-start"]')`, 4000), 'PO confirmation opens for Short mode');
  for (let i = 0; i < 30; i++) {
    if (jobsQuoteCalls.length > poQuoteCount11d) break;
    await sleep(100);
  }
  ok(jobsQuoteCalls.slice(poQuoteCount11d).some((j) => j.lengthMode === 'short'), 'PO quote request sends lengthMode=short');
  await click('[data-rmd="po-start"]');
  for (let i = 0; i < 50; i++) {
    if (jobsCalls.length > poJobCount11d) break;
    await sleep(100);
  }
  ok(jobsCalls.slice(poJobCount11d).some((j) => j.kind === 'manuscript_draft' && j.draftOption && j.draftOption.lengthMode === 'short'), 'PO job POST carries draftOption.lengthMode=short');
  if (await until(`!!document.querySelector('[data-rmd="po-cancel"]')`, 2000)) {
    await click('[data-rmd="po-cancel"]');
  }

  /* 11e. Humanizer flow at 390x844 (phone) and 1024x1366 (iPad): end-of-draft button, ICMJE notice, cost quote, text selection, offline safety, diff per paragraph, Accept/Undo, version history */
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`(function(){ localStorage.removeItem('smd_rmd_po'); localStorage.removeItem('smd_rmd_humanize_history_v1'); SMD_RESEARCH.open({ screen: 'manuscript' }); return 1; })()`);
  ok(await until(`!!document.querySelector('[data-rmd="humanize-open"]')`, 5000), 'Humanize text button appears at end of drafting on phone');
  ok(await ev(`Array.from(document.querySelectorAll('[data-rmd="humanize-open"]')).filter(function(b){ return b.offsetParent !== null; }).every(function(b){ return b.offsetHeight >= 44; })`), 'Humanize text button meets 44px touch target at 390x844');
  await click('[data-rmd="humanize-open"]');
  ok(await until(`!!document.querySelector('[data-rmd="humanize-panel"]')`, 5000), 'Humanizer panel opens on phone');
  ok(await ev(`document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('#researchMD').scrollWidth <= document.querySelector('#researchMD').clientWidth + 1`), 'no horizontal overflow with Humanizer panel at 390x844');
  const humNotice = await text('.rmd-humanize-notice');
  ok(/does not hide AI use/i.test(humNotice) && /ICMJE/i.test(humNotice), 'Humanizer states plainly it does not hide AI use and preserves ICMJE disclosure');
  ok(/Estimated|Checking/i.test(await text('[data-rmd="humanize-panel"] [data-rmd-cost-task="humanize"]')), 'Humanizer quotes cost');
  ok(await ev(`Array.from(document.querySelectorAll('[data-rmd-hum-scope]')).every(function(b){ return b.offsetHeight >= 44; })`), 'Humanizer scope buttons meet 44px touch target at 390x844');

  // Switch to iPad 1024x1366: test text selection inside editor, offline error (no partial overwrite), whole-manuscript diff, Accept per paragraph, Undo, and version history
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1366, deviceScaleFactor: 2, mobile: false });
  await sleep(200);
  ok(await until(`!!document.querySelector('#rmdSectionEditor') && document.querySelector('#rmdSectionEditor').getAttribute('contenteditable') === 'true'`, 5000), 'iPad shows editable editor with Humanizer');
  await click('.rmd-section-item[data-section-id="discussion"]');
  await until(`/#?Discussion/i.test((document.querySelector('.rmd-editor-title')||{}).textContent||'')`, 3000);

  // Put AI tells + locked citation + number in Discussion, then select a sub-passage
  await ev(`(function(){
    var ed = document.getElementById('rmdSectionEditor');
    ed.innerText = 'It is important to note that BCG showed pivotal protection in 120 infants [@colditz1994].\\n\\nWe delve into substantial protective efficacy across 95% CI 0.34 to 0.70.';
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    var range = document.createRange();
    var tn = ed.firstChild;
    if (tn && tn.nodeType === 3) {
      range.setStart(tn, 0);
      range.setEnd(tn, Math.min(45, tn.nodeValue.length));
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    ed.dispatchEvent(new Event('mouseup', { bubbles: true }));
    return 1;
  })()`);
  await click('[data-rmd="humanize-open"]');
  ok(await until(`document.querySelector('[data-rmd-hum-scope="selection"]')?.getAttribute('aria-checked') === 'true'`, 3000), 'Text selection inside editor enables Selected text scope');

  // Offline-safe check: simulated offline fails cleanly with zero partial overwrite
  const beforeOfflineText = await ev(`document.getElementById('rmdSectionEditor').innerText`);
  await ev(`(function(){ Object.defineProperty(navigator, 'onLine', { configurable: true, get: function(){ return false; } }); return 1; })()`);
  await click('[data-rmd="humanize-run"]');
  ok(await until(`/offline/i.test((document.querySelector('[data-rmd="humanize-panel"] .rmd-banner-error')||{}).textContent||'')`, 3000), 'Offline humanize shows clear error');
  ok((await ev(`document.getElementById('rmdSectionEditor').innerText`)) === beforeOfflineText, 'Offline failure leaves manuscript untouched');
  await ev(`(function(){ Object.defineProperty(navigator, 'onLine', { configurable: true, get: function(){ return true; } }); return 1; })()`);

  // Switch to Whole manuscript scope and run Humanizer
  await click('[data-rmd-hum-scope="manuscript"]');
  await click('[data-rmd="humanize-run"]');
  ok(await until(`!!document.querySelector('[data-rmd="humanize-accept-all"]') && document.querySelectorAll('[data-rmd-hum-para]').length >= 2`, 5000), 'Whole-manuscript humanize renders per-paragraph before/after diff');
  ok(await ev(`document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('#researchMD').scrollWidth <= document.querySelector('#researchMD').clientWidth + 1`), 'no horizontal overflow with Humanizer diff at 1024x1366');

  // Accept one paragraph, verify Undo reverts it, then Accept all, verify locked items preserved, then Undo last humanize, and check Earlier versions
  const firstAcceptKey = await ev(`document.querySelector('[data-rmd-hum-accept]').getAttribute('data-rmd-hum-accept')`);
  await click('[data-rmd-hum-accept="' + firstAcceptKey + '"]');
  ok(await until(`!!document.querySelector('[data-rmd-hum-undo]') && !!document.querySelector('[data-rmd="humanize-undo-draft"]')`, 3000), 'Accepting paragraph shows per-paragraph Undo and draft Undo options');
  await click('[data-rmd-hum-undo]');
  ok(await until(`!!document.querySelector('[data-rmd-hum-accept="' + ${JSON.stringify('')} + '"]') || document.querySelectorAll('[data-rmd-hum-accept]').length >= 2`, 3000), 'Per-paragraph Undo reverts paragraph back to pending');
  await click('[data-rmd="humanize-accept-all"]');
  ok(await until(`/120 infants/.test(document.getElementById('rmdSectionEditor').innerText) && !/pivotal|delve into/i.test(document.getElementById('rmdSectionEditor').innerText)`, 3000), 'Accept all removes AI tells while preserving numbers and citations');

  await click('[data-rmd="humanize-undo-last"]');
  ok(await until(`/pivotal/.test(document.getElementById('rmdSectionEditor').innerText)`, 3000), 'Undo last humanize restores pre-humanize text');

  await click('[data-rmd="manuscript-more-toggle"]');
  await click('[data-rmd="manuscript-versions-toggle"]');
  ok(await until(`/Humanizer revision history/.test((document.querySelector('.rmd-man-right')||{}).textContent||'')`, 3000), 'Earlier versions displays Humanizer revision history');
  await click('[data-rmd="manuscript-mode-editor"]');

  /* 12. No page errors, Escape closes */
  if (pageErrors.length) console.log('PAGE ERRORS:\n' + pageErrors.join('\n'));
  ok(pageErrors.length === 0, `no page errors (${pageErrors.length})`);

  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:27}));1`);
  ok(await ev(`getComputedStyle(document.getElementById('researchMD')).display==='none'`), 'Escape closes the ResearchMD overlay');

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
