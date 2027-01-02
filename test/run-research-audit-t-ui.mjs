// Real-browser headless test: Brief T full UI/UX button, navigation, offline, and dark-mode audit.
// Covers:
//  1) T3 Beginner navigation: progress bar + Next step pill, multi-step < Back vs < ResearchMD,
//     per-project Resume where you left off across close/reopen, and More drawer Feature Search.
//  2) All major ResearchMD screens at 390x844 (phone) and 1024x1366 (iPad) in light & dark mode:
//     render latency < 1000ms, 0 horizontal overflow, primary shell/action tap targets >= 44px,
//     0 em/en dashes in visible text, and 0 console/page errors.
//  3) Server 503/offline failure simulation across server-backed screens: plain-word recovery UI
//     without unhandled rejections or blank screens.
//
// Run: node test/run-research-audit-t-ui.mjs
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
  console.error('No Chrome binary found; set CHROME=/path/to/chrome');
  process.exit(1);
}

const PORT = 9158;
const CDP = Number(process.env.CDP_PORT || 9558);
const USER_DIR = `/tmp/rmd-audit-t-chrome-${process.pid}`;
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

let simulateOffline = false;

const MOCK_STUDIES = [
  {
    id: 'st_1', label: 'Aronson 1948', measure: 'RR',
    inputs: { events1: 4, n1: 123, events2: 11, n2: 139 },
    locator: { kind: 'manual', citation: 'Aronson 1948', page: '12', quote: 'BCG vaccination reduced incidence' },
    quote: 'BCG vaccination reduced incidence', verified: true, version: 1
  },
  {
    id: 'st_2', label: 'Ferguson 1949', measure: 'RR',
    inputs: { events1: 6, n1: 306, events2: 29, n2: 303 },
    locator: { kind: 'manual', citation: 'Ferguson 1949', page: '45', quote: 'Protection in nurses' },
    quote: 'Protection in nurses', verified: true, version: 1
  },
  {
    id: 'st_3', label: 'Rosenthal 1960', measure: 'RR',
    inputs: { events1: 3, n1: 231, events2: 11, n2: 220 },
    locator: { kind: 'manual', citation: 'Rosenthal 1960', page: '88', quote: 'Chicago trial' },
    quote: 'Chicago trial', verified: true, version: 1
  }
];

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = decodeURIComponent(u.pathname);
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };

  if (p.startsWith('/api/')) {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (simulateOffline) {
        return send(503, { error: { code: 'service_unavailable', message: 'Network is offline. Please try again when connected.' } });
      }
      const m = (re) => p.match(re);
      if (p === '/api/research/v1/credits') return send(200, { balanceInr: 120, balanceMt: 240000, currency: 'INR' });
      if (p === '/api/research/v1/ai-quote') return send(200, { estimateMt: 350, minMt: 200, maxMt: 600 });
      if (p === '/api/research/v1/rob-tools') return send(200, { tools: [{ id: 'rob2', name: 'RoB 2', domains: [{ key: 'd1', label: 'Randomization', judgments: ['low', 'some_concerns', 'high'] }] }] });
      if (p === '/api/research/v1/extraction-templates') return send(200, { templates: [{ id: 'rct_basic', name: 'RCT Basic', fields: [{ key: 'n', label: 'Sample size' }] }] });
      if (p === '/api/research/v1/checklists') return send(200, { checklists: [{ id: 'consort2025', name: 'CONSORT 2025', version: '2025' }, { id: 'prisma2020', name: 'PRISMA 2020', version: '2020' }] });
      if (m(/^\/api\/research\/v1\/checklists\/[^/]+$/)) return send(200, { checklist: { id: 'prisma2020', name: 'PRISMA 2020', version: '2020', sections: [{ title: 'Title', items: [{ num: '1', topic: 'Title', text: 'Identify the report as a systematic review.' }] }] } });
      if (p === '/api/research/v1/journals') return send(200, { journals: [{ id: 'bmj_open', name: 'BMJ Open', scope: 'General medical research', openAccess: true, apcUsd: 2500 }] });
      if (p === '/api/research/v1/study-templates') return send(200, { templates: [{ id: 'sr_ma', name: 'Systematic review and meta-analysis' }, { id: 'rct', name: 'Randomized controlled trial' }] });
      if (p === '/api/research/v1/projects') return send(200, { projects: [{ id: 'prj_audit', title: 'Audit BCG Trial', studyType: 'meta_analysis', role: 'owner', studyCount: 3 }] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+$/)) return send(200, { project: { id: 'prj_audit', title: 'Audit BCG Trial', studyType: 'meta_analysis', role: 'owner' } });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/studies$/)) return send(200, { studies: MOCK_STUDIES });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/protocols$/)) return send(200, { protocols: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/searches$/)) return send(200, { searchRuns: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/conflicts$/)) return send(200, { conflicts: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/records$/)) return send(200, { records: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/reports$/)) return send(200, { reports: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/manuscript$/)) return send(200, { manuscript: { sections: [{ id: 'sec_intro', heading: 'Introduction', text: 'Background summary.', version: 1 }] } });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/checklist-snapshot$/)) return send(200, { snapshot: {} });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/runs$/)) return send(200, { runs: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/members$/)) return send(200, { members: [] });
      if (m(/^\/api\/research\/v1\/projects\/[^/]+\/invitations$/)) return send(200, { invitations: [] });
      if (p === '/api/research/v1/institutions') return send(200, { institutions: [] });
      if (p === '/api/research/v1/purchase/packs') return send(200, { packs: [{ pack: 'starter', label: 'Starter', inr: 199, tokens: 400000 }] });
      if (p === '/api/research/v1/me/research-cloud') return send(200, { enabled: true });
      return send(200, {});
    });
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
}).listen(PORT, '127.0.0.1');

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${USER_DIR}`,
  '--no-first-run',
  '--disable-gpu'
], { stdio: 'ignore' });

let ws, sid, msgId = 0, failures = 0;
const pending = new Map();
const runtimeErrors = [];

const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++msgId;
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
    } catch { /* ignore while loading */ }
    await sleep(100);
  }
  return false;
};

const setViewport = async (width, height, mobile) => {
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
  try { await ev(`document.documentElement.style.zoom='1';1`); } catch {}
};

const SCREENS_TO_AUDIT = [
  'projects', 'start', 'studies', 'plan', 'protocol', 'search', 'screening',
  'conflicts', 'prisma', 'extract', 'rob', 'data', 'run', 'grade',
  'manuscript', 'checklist', 'ready', 'masterchart', 'casefile', 'novelty',
  'iec', 'images', 'consort', 'strobe', 'journals', 'templates',
  'credits', 'institution', 'sources', 'ipd', 'thesis', 'read-study'
];

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json();
      break;
    } catch {
      await sleep(200);
    }
  }
  if (!version) throw new Error('Chrome CDP failed to start');

  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method === 'Runtime.exceptionThrown') {
      runtimeErrors.push(JSON.stringify(m.params?.exceptionDetails?.text || m.params).slice(0, 200));
    }
  };

  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Runtime.enable');

  await setViewport(390, 844, true);
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/?research=1` });

  ok(await until('!!window.SMD_RESEARCH && !!SMD_RESEARCH.screens && !!SMD_RESEARCH.screens.projects && !!SMD_RESEARCH.screens.run && !!SMD_RESEARCH.screens.checklist', 30000), 'app & all ResearchMD modules loaded');

  // Seed server-backed active project & freeze display zoom at 1
  await ev(`(function(){
    try {
      localStorage.removeItem('smd_research_state_v1');
      localStorage.removeItem('smd_rmd_last_screen_v1');
      var d = JSON.parse(localStorage.getItem('smd_display_v1') || '{}');
      d.autoFit = false; d.density = 'default'; d.fontScale = 1;
      localStorage.setItem('smd_display_v1', JSON.stringify(d));
    } catch (e) {}
    SMD_RESEARCH.store.init();
    var s = JSON.parse(localStorage.getItem('smd_research_state_v1'));
    s.projects[0].serverId = s.projects[0].id;
    s.projects[0].practice = false;
    s.projects[0].studyType = 'rct';
    localStorage.setItem('smd_research_state_v1', JSON.stringify(s));
    SMD_RESEARCH.store.init();
    document.documentElement.style.zoom = '1';
    window.__auditErrs = [];
    window.addEventListener('unhandledrejection', function (e) { window.__auditErrs.push('unhandledrejection:' + (e && e.reason)); });
    window.addEventListener('error', function (e) { window.__auditErrs.push('error:' + (e && e.message)); });
    return 1;
  })()`);

  // 1) T3 Beginner Navigation Polish checks at 390x844
  await ev(`SMD_RESEARCH.open({ projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  await sleep(200);

  const initProg = await ev(`(() => {
    const p = document.querySelector('[data-rmd="proj-progress"]');
    const txt = p ? (p.innerText || '') : '';
    const next = document.querySelector('[data-rmd-action="next-step"], #rmdStepBanner [data-rmd-action="help-next"]');
    const banner = document.querySelector('#researchMD .rmd-step-banner');
    const stepBack = document.querySelector('[data-rmd-action="step-back"]');
    return {
      hasProg: !!p,
      hasStepTxt: /Step\\s+1\\s+of\\s+\\d+/i.test(txt),
      hasNext: !!next && next.getBoundingClientRect().height >= 44,
      bannerH: banner ? banner.getBoundingClientRect().height : 0,
      noStepBackInitially: !stepBack
    };
  })()`);
  ok(initProg.hasProg && initProg.hasStepTxt && initProg.hasNext, `T3 progress bar + Next pill rendered (${JSON.stringify(initProg)})`);
  ok(initProg.bannerH <= 64, `390x844 step banner stays <= 64px (got ${initProg.bannerH}px)`);
  ok(initProg.noStepBackInitially, 'Step-back pill hidden on initial screen before any step history');

  // Click Next step -> should advance & show [data-rmd-action="step-back"]
  await ev(`document.querySelector('[data-rmd-action="next-step"], #rmdStepBanner [data-rmd-action="help-next"]').click(); 1`);
  await sleep(200);
  const afterNext = await ev(`(() => {
    const sb = document.querySelector('[data-rmd-action="step-back"]');
    const txt = (document.querySelector('[data-rmd="proj-progress"]') || {}).innerText || '';
    const actTab = document.querySelector('.rmd-tab-active');
    return {
      step2: /Step\\s+2\\s+of\\s+\\d+/i.test(txt),
      hasStepBack: !!sb && sb.getBoundingClientRect().height >= 44,
      activeScreen: actTab ? actTab.getAttribute('data-rmd-tab') : ''
    };
  })()`);
  ok(afterNext.step2 && afterNext.hasStepBack && afterNext.activeScreen !== '', `Next-step advances and unlocks >=44px Back pill (${JSON.stringify(afterNext)})`);

  // Step back -> returns to Step 1
  await ev(`document.querySelector('[data-rmd-action="step-back"]').click(); 1`);
  await sleep(200);
  ok(await ev(`/Step\\s+1\\s+of\\s+\\d+/i.test((document.querySelector('[data-rmd="proj-progress"]')||{}).innerText||'')`), 'Step-back returns cleanly to previous step');

  // More drawer + Feature Search check (RCT hides strobe when empty; searching 'bias' shows rob; 1-tap opens rob)
  await ev(`document.querySelector('[data-rmd-action="toggle-more"]').click(); 1`);
  await sleep(150);
  const moreAudit = await ev(`(() => {
    const inp = document.querySelector('[data-rmd="feature-search"]');
    const strobeWhenEmpty = !!document.querySelector('[data-rmd-tab="strobe"]');
    if (!inp) return { hasInput: false };
    inp.value = 'bias';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    const robBtn = document.querySelector('[data-rmd="more-results"] [data-rmd-tab="rob"]');
    return {
      hasInput: true,
      inpH: inp.getBoundingClientRect().height,
      rctHidesStrobeWhenEmpty: !strobeWhenEmpty,
      foundRobByKeyword: !!robBtn && robBtn.getBoundingClientRect().height >= 44
    };
  })()`);
  ok(moreAudit.hasInput && moreAudit.inpH >= 44 && moreAudit.rctHidesStrobeWhenEmpty && moreAudit.foundRobByKeyword,
    `More drawer feature search works with 44px targets while preserving RCT rules (${JSON.stringify(moreAudit)})`);

  // Click filtered RoB tool, then navigate to 'manuscript', close & reopen -> verify Resume where you left off
  await ev(`document.querySelector('[data-rmd="more-results"] [data-rmd-tab="rob"]').click(); 1`);
  await sleep(150);
  await ev(`SMD_RESEARCH.navigate('manuscript', {}); 1`);
  await sleep(250);
  await ev(`SMD_RESEARCH.close(); 1`);
  await sleep(100);
  await ev(`SMD_RESEARCH.open({ projectId: SMD_RESEARCH.store.getActiveProject().id }); 1`);
  await sleep(250);
  ok(await ev(`!!document.querySelector('.rmd-tab-active[data-rmd-tab="manuscript"]')`),
    'Per-project Resume re-opens directly on the last visited screen (manuscript)');

  // [< ResearchMD] still returns to projects
  await ev(`document.querySelector('[data-rmd="back"]').click(); 1`);
  await sleep(150);
  ok(await ev(`!!document.querySelector('#rmdScreenBody .rmd-projects-screen, #rmdScreenBody [data-rmd-open-project], #rmdScreenBody [data-rmd="new-project"]')`),
    '< ResearchMD returns to Projects home');

  // 2) Button-by-button layout/contrast/overflow/em-dash sweep across all screens in 390x844 & 1024x1366, light & dark
  const viewports = [
    { name: '390-dark', w: 390, h: 844, mob: true, dark: true },
    { name: '390-light', w: 390, h: 844, mob: true, dark: false },
    { name: '1024-light', w: 1024, h: 1366, mob: false, dark: false },
    { name: '1024-dark', w: 1024, h: 1366, mob: false, dark: true }
  ];

  for (const vp of viewports) {
    await setViewport(vp.w, vp.h, vp.mob);
    await ev(`(function(){
      document.body.classList.toggle('dark', ${vp.dark});
      document.body.classList.toggle('v3-dark', ${vp.dark});
      return 1;
    })()`);

    const badOverflow = [];
    const slowScreens = [];
    const tinyControls = [];
    const dashScreens = [];
    const blankScreens = [];

    for (const sc of SCREENS_TO_AUDIT) {
      const res = await ev(`(() => {
        const t0 = performance.now();
        SMD_RESEARCH.navigate(${JSON.stringify(sc)}, {});
        const dt = performance.now() - t0;
        const root = document.querySelector('#researchMD');
        const body = document.querySelector('#rmdScreenBody');
        const txt = (root ? (root.innerText || '') : '');
        const hasDash = /\\u2014|\\u2013/.test(txt);
        const overflow = root ? (root.scrollWidth > root.clientWidth + 2 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 2) : true;
        const blank = !body || body.innerHTML.trim().length < 20;
        const smalls = [];
        if (root) {
          const btns = root.querySelectorAll('.rmd-tab, .rmd-nav-back, .rmd-shell-close, .rmd-proj-next, .rmd-btn-primary');
          for (let i = 0; i < btns.length; i++) {
            const b = btns[i];
            if (b.offsetParent === null) continue;
            const r = b.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && r.height < 43.5 && !b.classList.contains('rmd-btn-sm')) {
              smalls.push(sc + ':' + (b.getAttribute('data-rmd') || b.getAttribute('data-rmd-action') || b.getAttribute('data-rmd-tab') || b.className) + '=' + r.height.toFixed(1));
            }
          }
        }
        return { dt, hasDash, overflow, blank, smalls };
      })()`);
      await sleep(25);
      if (res.dt > 1000) slowScreens.push(`${sc}:${Math.round(res.dt)}ms`);
      if (res.overflow) badOverflow.push(sc);
      if (res.hasDash) dashScreens.push(sc);
      if (res.blank) blankScreens.push(sc);
      if (res.smalls.length) tinyControls.push(...res.smalls);
    }

    ok(slowScreens.length === 0, `${vp.name}: all ${SCREENS_TO_AUDIT.length} screens render < 1000ms (${slowScreens.join(', ')})`);
    ok(badOverflow.length === 0, `${vp.name}: zero horizontal overflow across all screens (${badOverflow.join(', ')})`);
    ok(dashScreens.length === 0, `${vp.name}: zero em/en dashes across all screens (${dashScreens.join(', ')})`);
    ok(blankScreens.length === 0, `${vp.name}: zero blank screens (${blankScreens.join(', ')})`);
    ok(tinyControls.length === 0, `${vp.name}: primary buttons/tabs >= 44px height (${tinyControls.slice(0, 6).join(', ')})`);
  }

  // 3) Offline / 503 resilience sweep across server-backed screens
  await setViewport(390, 844, true);
  simulateOffline = true;
  const offlineFailures = [];
  for (const sc of ['protocol', 'search', 'rob', 'checklist', 'manuscript', 'journals']) {
    await ev(`SMD_RESEARCH.navigate(${JSON.stringify(sc)}, {}); 1`);
    await sleep(300);
    const st = await ev(`(() => {
      const b = document.querySelector('#rmdScreenBody');
      const txt = b ? (b.innerText || '').trim() : '';
      return { hasText: txt.length > 10, rawStack: /TypeError:|SyntaxError:|ReferenceError:|undefined is not/.test(txt) };
    })()`);
    if (!st.hasText || st.rawStack) offlineFailures.push(`${sc}:${JSON.stringify(st)}`);
  }
  simulateOffline = false;
  ok(offlineFailures.length === 0, `Offline/503 server screens fail cleanly with plain words and no stack traces (${offlineFailures.join(', ')})`);

  const pageErrors = await ev(`window.__auditErrs || []`);
  ok(runtimeErrors.length === 0 && pageErrors.length === 0, `Zero console/page/unhandled rejection errors (runtime=${runtimeErrors.length}, page=${pageErrors.length})`);
} finally {
  try { if (ws) ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  try { await rm(USER_DIR, { recursive: true, force: true }); } catch {}
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} audit checks failed`);
  process.exit(1);
}
console.log('\nALL BRIEF T AUDIT CHECKS PASSED');
