// Real-browser test of the antibiogram rebuild: the full app in headless Chrome at 390px.
//   Antibiogram screen (v2): sources, strata chips, heatmap, cell sheet with its source, %R toggle,
//     pooled India view, Sources tab (census + a source's own consistency checks), My hospital
//     import (summary CSV, checked, saved on the device, used as a profile, removed)
//   one shared profile picker (reasoning, console, screen)
//   Stewardship console: syndrome-matched specimen (urine for pyelonephritis, blood for sepsis),
//     isolate numbers, AWaRe, provenance on tap
//   Syndrome reasoning: the resistance panel for the lead diagnosis, link to the full antibiogram
//   flag smd_abg_v2 = "0": the previous resistance view still works on the new data
//   kill switch smd_abg_data = "0": console and reasoning fall back to the built-in national summary
//   keyboard access to every figure, search feedback, breakpoint notes, CSV contents, print label,
//   a % resistant import caught before it is saved as % susceptible
//   no em dash in the new screens
//   redesign (flag smd_abg_pro): three one-line tabs, Sources beside the exports with a way back,
//     plain drug names; flag off restores the previous look
//   node test/run-antibiogram-ui.mjs      (CHROME=/path/to/chrome to override the browser)
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, readFile } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../', import.meta.url));
const CHROME = process.env.CHROME || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
const PORT = 9081, CDP = 9481, OUT = '/tmp/stewardmd-abg';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === '/' ? '/index.html' : p).replace(/^(\.\.[/\\])+/, ''));
  readFile(fp, (err, data) => { if (err) { res.writeHead(404); res.end('404'); return; } res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' }); res.end(data); });
}).listen(PORT);
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean), '--headless=new', '--no-sandbox', `--remote-debugging-port=${CDP}`, `--user-data-dir=/tmp/abg-chrome-${process.pid}`, '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--disable-gpu'], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = ''; chrome.stderr.on('data', (d) => { chromeErr += d; });
let ws, sid, id = 0, failures = 0; const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params, sessionId: sid })); });
const ev = async (expression) => { const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result?.result?.value; };
const ok = (pass, label) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { try { if (await ev(expr)) return true; } catch { /* page busy */ } await sleep(100); } return false; };
// A real key press through CDP (keyDown with its text fires keypress, which activates a button).
const key = async (k) => { const vk = k === 'Enter' ? 13 : 32, t = k === 'Enter' ? '\r' : ' '; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: t, unmodifiedText: t }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
const click = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true})()`);
const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||''`);
const armToasts = () => ev(`window.__toasts=[];if(!window.toast||!window.toast.__rec){const t0=window.toast;const f=function(m){window.__toasts.push(String(m));try{return t0&&t0.apply(this,arguments)}catch(e){}};f.__rec=1;window.toast=f;}1`);
async function shot(name) { await sleep(250); await mkdir(OUT, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')); }
const DOC_SHOTS = join(repo, 'docs/bugcompass/shots');
async function docShot(name) { await sleep(250); await mkdir(DOC_SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); await writeFile(join(DOC_SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64')); }
try {
  let version; for (let i = 0; i < 300; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }   // up to 60 s: a cold CI Chrome can take over 12
  if (!version) throw new Error('Chrome did not start within 60 s: ' + chromeErr.slice(-800));
  ws = new WebSocket(version.webSocketDebuggerUrl); await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call('Target.createTarget', { url: 'about:blank' });
  sid = (await call('Target.attachToTarget', { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Page.navigate', { url: `http://localhost:${PORT}/` + (process.env.SMD_QS ? "?" + process.env.SMD_QS : "") });
  ok(await until('!!(window.ABG&&window.ABG_V2&&window.ABG_STORE&&window.ABG_RULES&&window.HOSPITAL&&window.ASP&&window.DX)', 30000), 'app loaded with the antibiogram modules');
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());document.body.classList.remove('dark');1`);
  await armToasts();

  /* ---- data and profiles ---- */
  ok(await until('ABG_STORE.loaded()', 15000), 'the bundle loads (prefetched after start-up)');
  const ver = await ev('ABG_STORE.data().version'), idxVer = await ev('ABG_INDEX.version');
  ok(ver === idxVer, `bundle version matches the start-up index (${ver})`);
  ok(await until(`HOSPITAL.list.some(h=>h.id==='INDIA_POOLED')&&HOSPITAL.list.some(h=>h.abgScope==='inst:SKIMS_SRINAGAR')`), 'profiles: India pooled and every institution');
  const groups = await ev(`HOSPITAL.optionGroups().map(g=>g.label)`);
  ok(groups[0] === 'National' && groups.includes('Pooled') && groups.includes('North India'), 'shared picker groups: ' + groups.join(' | '));
  const skimsId = await ev(`HOSPITAL.profileForScope('inst:SKIMS_SRINAGAR')`);
  ok(skimsId === 'ABG_SKIMS_SRINAGAR', 'SKIMS has a stable profile id (the institution, not the edition): ' + skimsId);
  const oldId = await ev(`(function(){var k='stewardmd_hospital',p=localStorage.getItem(k);localStorage.setItem(k,'ABG_SKIMS_2025');var id=HOSPITAL.current().id;if(p==null)localStorage.removeItem(k);else localStorage.setItem(k,p);return id;})()`);
  ok(oldId === 'ABG_SKIMS_SRINAGAR', 'an id saved by an older build (one edition) resolves to its institution: ' + oldId);

  /* ---- Antibiogram screen, single source ---- */
  await ev(`localStorage.removeItem('smd_abg_view');ABG.open({tab:'resistance',scope:'inst:SKIMS_SRINAGAR'});1`);
  ok(await until(`!!document.querySelector('#abgOverlay .v2-t tbody tr')`), 'resistance table renders');
  ok(await ev(`document.querySelector('#v2Scope').value==='inst:SKIMS_SRINAGAR'`), 'the requested source is selected');
  const chips = await ev(`[...document.querySelectorAll('.v2-chips button[data-v2="spec"]')].map(b=>b.textContent)`);
  ok(chips.includes('Blood') && chips.includes('Urine'), 'specimen chips: ' + chips.join(', '));
  await click('.v2-chips button[data-v2="spec"][data-v="blood"]');
  ok(await until(`[...document.querySelectorAll('.v2-chips button[data-v2="set"]')].some(b=>b.textContent==='ICU')`), 'setting chips for blood include ICU');
  await click('.v2-chips button[data-v2="set"][data-v="icu"]');
  ok(await until(`/ICU/.test(document.querySelector('.v2-t caption').textContent)`), 'table caption follows the stratum');
  await shot('abg-skims-blood-icu');
  const CELL = '.v2-t td.v2-c:not(.v2-ir):not(.v2-x):not(.v2-na) button[data-v2="cell"]';
  const firstCell = await ev(`(()=>{const c=document.querySelector('${CELL}');return c?{t:c.textContent,org:c.dataset.org,drug:c.dataset.drug,label:c.getAttribute('aria-label')}:null})()`);
  ok(!!firstCell, 'a value cell is present: ' + JSON.stringify(firstCell));
  ok(/, .+: [\d.]+% susceptible/.test(firstCell.label || ''), 'each figure is a button named for screen readers: ' + firstCell.label);
  ok(await ev(`[...document.querySelectorAll('.v2-t td.v2-c:not(.v2-na)')].filter(td=>td.textContent.trim()).every(td=>td.querySelector('button[data-v2="cell"]'))`), 'every figure in the table is reachable by keyboard');
  await ev(`document.querySelector('${CELL}').focus();1`);
  await key('Enter');
  ok(await until(`document.querySelector('#abgV2Sheet').classList.contains('on')`), 'Enter on a focused figure opens its sheet (keyboard, through real key events)');
  const sheet = await text('#abgV2Sheet');
  ok(/SKIMS|Sher-i-Kashmir/i.test(sheet) && /isolates/.test(sheet), 'the sheet names the source and the isolates');
  ok(!/20\d\d\d+ isolates/.test(sheet), 'the edition year and the isolate count stay apart on screen (no "2025487 isolates")');
  await shot('abg-cell-sheet');
  await click('#abgV2Sheet [data-v2="sheet-close"]');
  const sVal = parseFloat(firstCell.t);
  await click('[data-v2="mode"][data-v="r"]');
  const rVal = await ev(`parseFloat(document.querySelector('.v2-t button[data-v2="cell"][data-org="${firstCell.org}"][data-drug="${firstCell.drug}"]').textContent)`);
  ok(Math.abs(rVal - (100 - sVal)) < 0.11, `% resistant toggle: ${sVal} susceptible shows as ${rVal} resistant`);
  await click('[data-v2="mode"][data-v="s"]');
  // Search: says what it matched, and says so when nothing matched instead of silently showing all.
  const typeQ = (q) => ev(`(()=>{const i=document.querySelector('#v2Q');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  await typeQ('kleb');
  ok(await until(`/Showing \\d+ of \\d+ organisms matching "kleb"/.test(document.querySelector('#abgBody').innerText)`), 'search says what it filtered');
  await typeQ('zzqq');
  ok(await until(`/Nothing in this table matches "zzqq"/.test(document.querySelector('#abgBody').innerText)`), 'a search that matches nothing says so');
  await click('[data-v2="q-clear"]');
  ok(await until(`document.querySelector('#v2Q').value===''&&!/matches "zzqq"/.test(document.querySelector('#abgBody').innerText)`), 'the search can be cleared in one tap');
  ok(await ev(`[...document.querySelectorAll('.v2-foot .v2-btn')].some(b=>b.textContent==='Print or save as PDF')`), 'on the web the export button says it prints (it does not save an .html file as a PDF)');
  const csv = await ev(`ABG_STORE.csv(ABG_STORE.table('inst:SKIMS_SRINAGAR','blood','icu'),{scope:'SKIMS'})`);
  ok(/^Antibiogram exported from StewardMD/.test(csv) && /\nPeriod,/.test(csv) && /\nCitation,/.test(csv) && /\nData version,[0-9a-f]{12}\n/.test(csv) && /Under 30 isolates/.test(csv), 'CSV export carries period, citation, data version and a low-count column');

  /* ---- the default national profile: the ICMR AMRSN report ---- */
  const icmrScope = await ev(`(HOSPITAL.list.find(h=>h.id==='ICMR')||{}).abgScope||''`);
  ok(/^src:ICMR_AMRSN_20\d\d$/.test(icmrScope), 'the ICMR profile reads the full ICMR AMRSN report: ' + icmrScope);
  await ev(`(()=>{const s=document.querySelector('#v2Scope');s.value=${JSON.stringify(icmrScope)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  ok(await until(`document.querySelectorAll('.v2-t tbody tr').length>5`), 'ICMR table renders with many organisms');
  const icmrChips = await ev(`[...document.querySelectorAll('.v2-chips button[data-v2="spec"]')].map(b=>b.textContent)`);
  ok(icmrChips.includes('All specimens except urine and stool') && icmrChips.includes('Urine'), 'ICMR strata include all-except-urine and urine: ' + icmrChips.join(', '));
  await shot('abg-icmr');
  /* ---- pooled ---- */
  await ev(`(()=>{const s=document.querySelector('#v2Scope');s.value='india';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  ok(await until(`/Pooled from/.test(document.querySelector('.v2-meta')?.innerText||'')`), 'India pooled view explains the pool');
  ok(await ev(`HOSPITAL.current().id==='INDIA_POOLED'`), 'choosing a source moves the app-wide profile');
  await click('.v2-chips button[data-v2="spec"][data-v="all"]');
  await until(`!!document.querySelector('.v2-wis')`);
  const wis = await text('.v2-wis');
  ok(/grew from any specimen/.test(wis) && !/specimens specimens/.test(await text('#abgBody')), 'coverage wording reads "grew from any specimen"');
  // A pooled aminoglycoside figure spans the 2023 CLSI revision: the sheet says so.
  const amk = await ev(`(()=>{ABG_V2.state.spec='all';ABG_V2.state.set='all';const h=ABG_V2._cellSheet('india','ecoli','','amikacin');const d=document.createElement('div');d.innerHTML=h;return d.innerText})()`);
  ok(/lowered the gentamicin, tobramycin and amikacin breakpoints/.test(amk) && /different CLSI editions/.test(amk), 'a pooled amikacin figure notes the 2023 breakpoint change');
  await shot('abg-india-pooled');

  /* ---- Sources: in the redesign (flag smd_abg_pro) it opens from the action row, not a tab ---- */
  ok(await ev(`[...document.querySelectorAll('#abgOverlay .abg-tab')].map(b=>b.dataset.tab).join(',')==='coverage,compass,resistance,mine'`), 'four tabs: Spectrum, BugCompass, Resistance, My hospital');
  ok(await ev(`(()=>{const t=[...document.querySelectorAll('#abgOverlay .abg-tab')];const one=b=>{const r=document.createRange();r.selectNodeContents(b);return r.getBoundingClientRect().height<1.7*parseFloat(getComputedStyle(b).fontSize)};return t.length===4&&t.every(b=>b.scrollWidth<=b.clientWidth+1&&one(b)&&b.offsetHeight>=44)})()`), 'each tab label fits on one line at 390 px, in a tab at least 44 px tall');
  ok(await ev(`[...document.querySelectorAll('#abgOverlay .v2-foot .v2-btn')].map(b=>b.textContent).join('|')==='Export CSV|Print or save as PDF|References'`), 'Sources sits beside the exports');
  await sleep(2500);   // drug-link decorates asynchronously (5 names here without the no-druglink class)
  ok(await ev(`!document.querySelector('#abgOverlay .smd-drug')`), 'drug names on this data screen are plain (drug-link leaves the overlay alone)');
  await click('#abgOverlay .v2-foot [data-tab="sources"]');
  ok(await until(`/Where the numbers come from/.test(document.querySelector('#abgBody').innerText)`), 'Sources explains the census');
  ok(await ev(`document.querySelector('#abgOverlay .abg-tab.on')?.dataset.tab==='resistance'&&!!document.querySelector('#abgBody .v2-back')`), 'in Sources the Resistance tab stays selected and a back link is offered');
  ok(await ev(`/checked twice against the document/.test(document.querySelector('#abgBody').innerText)`), 'verification counts are stated per source');
  await ev(`[...document.querySelectorAll('.v2-src button[data-v2="src"]')].find(b=>/SKIMS/.test(b.textContent))?.click()`);
  ok(await until(`/own tables disagree/i.test(document.querySelector('#abgV2Sheet').innerText)`), "a source's own inconsistencies are shown");
  ok(/Breakpoints: (CLSI|EUCAST|the reference does not state)/.test(await text('#abgV2Sheet')), 'the source sheet says which breakpoints the source used, or that it does not say');
  ok(await ev(`ABG_STORE.sourceById('SKIMS_2023').bp==='CLSI M100, 33rd edition'&&!ABG_STORE.sourceById('SKIMS_2025').bp`), 'the edition is recorded as each document states it (SKIMS 2023: CLSI M100 33rd; 2025: not stated)');
  // A sheet opened again after another closed must fill the screen (dialog-motion once left scale(0.97) on it).
  ok(await until(`(()=>{const o=document.querySelector('#abgV2Sheet'),s=o.querySelector('.v2-sh');return getComputedStyle(o).transform==='none'&&Math.abs(s.getBoundingClientRect().bottom-innerHeight)<2})()`), 'the reopened sheet is not scaled and reaches the bottom of the screen');
  // Review round 2: the sheet shows a short summary and the checking status; the long extraction
  // detail loads (from antibiogram-detail.json) into a collapsed section, and no script name shows.
  ok(await until(`/How the figures were read|Nothing further is recorded/.test(document.querySelector('#abgV2Sheet .v2-det')?.innerHTML||'')`), 'the collapsed detail loads on demand');
  ok(await ev(`!document.querySelector('#abgV2Sheet .v2-more').open`), 'the detail starts collapsed');
  ok(!/\.py\b|\.cjs\b|scratchpad/.test(await ev(`document.querySelector('#abgV2Sheet').textContent`)), 'no script or file names on the source sheet');
  ok(/Checking: read from the reference and re-read by a second, independent reader/.test(await text('#abgV2Sheet')), 'the checking line is a plain statement');
  await shot('abg-source-sheet');
  await click('#abgV2Sheet [data-v2="sheet-close"]');
  await click('#abgBody .v2-back');
  ok(await until(`!!document.querySelector('#abgBody .v2-t')`), 'the back link returns to the resistance table');
  // The meta panel's "Show them" opens the source's own sheet (its disagreements), not a tab.
  await ev(`(()=>{const s=document.querySelector('#v2Scope');s.value='inst:SKIMS_SRINAGAR';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until(`!!document.querySelector('.v2-meta [data-v2="src"]')`);
  await click('.v2-meta [data-v2="src"]');
  ok(await until(`/own tables disagree/i.test(document.querySelector('#abgV2Sheet').innerText)`), '"Show them" opens the source sheet with its disagreements');
  await click('#abgV2Sheet [data-v2="sheet-close"]');
  // A pooled figure from fewer than 3 institutions is a caution that names them.
  ok(await ev(`(()=>{const t=ABG_STORE.table('india','blood','all');return t.orgs.some(o=>Object.values(o.cells).some(c=>c.act==='caution'&&/a pooled figure needs at least 3/.test(c.why||'')))})()`), 'a one- or two-institution pooled figure is a caution');
  ok(await ev(`!ABG_STORE.scopes().some(x=>x.id==='region:south'||x.id==='region:east')`), 'regions with fewer than 3 institutions have no pooled view');

  /* ---- My hospital: import, check, save, use, remove ---- */
  await click('#abgOverlay .abg-tab[data-tab="mine"]');
  ok(await until(`!!document.querySelector('#v2Paste')`), 'My hospital tab renders');
  // A % resistant table pasted as % susceptible is caught before it is saved.
  await ev(`document.querySelector('#v2Paste').value='organism,specimen,setting,n,AMP,CRO,MEM\\nKlebsiella pneumoniae,blood,icu,120,100,80,45\\nPseudomonas aeruginosa,blood,icu,90,,98,40\\n';1`);
  await click('[data-v2="imp-check"]');
  ok(await until(`/look like % resistant figures/.test(document.querySelector('#abgBody').innerText)`), 'a % resistant file read as % susceptible is questioned');
  await click('[data-v2="imp-measure"][data-rerun="1"]');
  ok(await until(`/rows ready/.test(document.querySelector('#abgBody').innerText)&&!/look like % resistant/.test(document.querySelector('#abgBody').innerText)&&document.querySelector('[data-v2="imp-measure"][data-v="R"]').classList.contains('on')`), 'one tap re-reads it as % resistant');
  await click('[data-v2="imp-measure"][data-v="S"]');
  await ev(`document.querySelector('#v2Name').value='Test City Hospital';document.querySelector('#v2Paste').value=ABG_RULES.summaryTemplate();1`);
  await click('[data-v2="imp-check"]');
  ok(await until(`/rows ready/.test(document.querySelector('#abgBody').innerText)`), 'the pasted table is checked');
  await click('[data-v2="imp-save"]');
  ok(await until(`document.querySelector('#v2Scope')?.value==='local'`), 'saved on the device and shown');
  ok(await until(`HOSPITAL.list.some(h=>h.id==='LOCAL')`), 'it becomes a selectable profile');
  ok(!(await ev(`JSON.stringify(localStorage.getItem('smd_abg_local')||'').includes('patient')`)), 'nothing patient-identifying is stored');
  await click('#abgOverlay .abg-tab[data-tab="mine"]');
  await ev(`window.__confirm=window.confirm;window.confirm=()=>true;1`);
  await click('[data-v2="del-local"]');
  await ev(`window.confirm=window.__confirm;1`);
  ok(await until(`!localStorage.getItem('smd_abg_local')`), 'removed from the device');

  /* ---- no em dash on the new screens ---- */
  let dash = false;
  for (const t of ['resistance', 'sources', 'mine']) { await click(`#abgOverlay [data-tab="${t}"]`); await sleep(200); if (/—/.test(await text('#abgBody'))) dash = true; }
  ok(!dash, 'no em dash in the resistance, sources and my-hospital screens');
  // Dark mode: the table and sheets stay legible (text colour differs from its background).
  await ev(`document.body.classList.add('dark');1`);
  await click('#abgOverlay .abg-tab[data-tab="resistance"]');
  await until(`!!document.querySelector('.v2-t')`);
  const contrast = await ev(`(()=>{const o=document.querySelector('.v2-o button'),m=document.querySelector('.v2-meta');const c=(e)=>getComputedStyle(e);return !!o&&!!m&&c(o).color!==c(document.querySelector('.v2-tw')).backgroundColor&&c(m).color!==c(m).backgroundColor})()`);
  ok(contrast, 'dark mode: organism names and the meta panel keep contrast');
  await shot('abg-dark');
  await ev(`document.body.classList.remove('dark');1`);

  /* ---- Spectrum grid: sticky bug header + tap to highlight row/column ---- */
  await until(`!document.body.innerText.includes('Antibiogram removed')`, 7000);
  await ev(`localStorage.removeItem('smd_abg_tap_hint');ABG.open({tab:'coverage'});1`);
  await click('#abgOverlay [data-act="reset-all"]');
  ok(await until(`!!document.querySelector('#abgOverlay .abg-scroll .abg-grid')`), 'spectrum grid renders');
  const sticky = await ev(`(async()=>{
    const sc=document.querySelector('#abgOverlay .abg-scroll');
    sc.scrollTop=1500; sc.dispatchEvent(new Event('scroll'));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const sr=sc.getBoundingClientRect();
    const br=sc.querySelector('thead tr.abg-band th.abg-band-h:not([rowspan="2"])').getBoundingClientRect();
    const gr=sc.querySelector('thead tr.abg-grp th').getBoundingClientRect();
    const or=sc.querySelector('thead tr.abg-orgh th.abg-ch').getBoundingClientRect();
    const cr=sc.querySelector('th.abg-corner').getBoundingClientRect();
    sc.scrollLeft=360; sc.dispatchEvent(new Event('scroll'));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const crx=sc.querySelector('th.abg-corner').getBoundingClientRect();
    const rhx=sc.querySelector('tbody td.abg-rowh').getBoundingClientRect();
    const sy=sc.classList.contains('is-scrolled-y'), sx=sc.classList.contains('is-scrolled-x');
    sc.scrollLeft=0; sc.dispatchEvent(new Event('scroll'));
    return {
      st:sc.scrollTop, srTop:sr.top, brTop:br.top, grTop:gr.top, brBot:br.bottom, orTop:or.top, grBot:gr.bottom,
      orBot:or.bottom, srBot:sr.bottom, crTop:cr.top, crLeft:crx.left, rhLeft:rhx.left, srLeft:sr.left, sy, sx
    };
  })()`);
  ok(sticky.st >= 1400 && Math.abs(sticky.brTop - sticky.srTop) <= 2 && Math.abs(sticky.grTop - sticky.brBot) <= 2 && Math.abs(sticky.orTop - sticky.grBot) <= 2 && sticky.orBot < sticky.srBot && Math.abs(sticky.crTop - sticky.srTop) <= 2 && sticky.sy, 'spectrum: header stays stuck at top after scrolling 1500 px (' + JSON.stringify({st:sticky.st,srTop:Math.round(sticky.srTop),brTop:Math.round(sticky.brTop),orBot:Math.round(sticky.orBot)}) + ')');
  ok(Math.abs(sticky.crLeft - sticky.srLeft) <= 2 && Math.abs(sticky.rhLeft - sticky.srLeft) <= 2 && sticky.sx, 'spectrum: left antibiotic column and corner stay stuck on horizontal scroll');

  // First tap on MRSA header highlights the whole column and does NOT open dossier.
  await click('.abg-ch[data-org="mrsa"] .abg-ch-btn');
  const mrsa1 = await ev(`(()=>{
    const th=document.querySelector('.abg-ch[data-org="mrsa"]');
    const cells=[...document.querySelectorAll('.abg-cell[data-org-id="mrsa"]')];
    const sc=document.querySelector('#abgOverlay .abg-scroll');
    const tr=th?.getBoundingClientRect();
    return {
      sel:th?.classList.contains('sel'),
      aria:th?.getAttribute('aria-selected'),
      allCol:cells.length>20 && cells.every(c=>c.classList.contains('col')),
      dossier:!!document.querySelector('#abgOrgDossier.on'),
      hint:localStorage.getItem('smd_abg_tap_hint'),
      sum:/MRSA/i.test(document.querySelector('#abgSum')?.innerText||''),
      st:sc?.scrollTop||0,
      visibleOnPhone:!!tr && tr.bottom < window.innerHeight && tr.top >= 0
    };
  })()`);
  ok(mrsa1.sel && mrsa1.aria === 'true' && mrsa1.allCol && !mrsa1.dossier && mrsa1.hint === '1' && mrsa1.sum && mrsa1.st >= 1400 && mrsa1.visibleOnPhone, 'spectrum: first tap on MRSA highlights column (all cells + aria-selected + #abgSum), keeps scroll & header in view, does not open dossier');

  // Screenshots mid-list with MRSA column highlighted at 390x844 and 820x1180, light + dark.
  await ev(`document.querySelector('#abgOverlay .abg-scroll').scrollTop=900;document.querySelector('#abgOverlay .abg-scroll').dispatchEvent(new Event('scroll'));1`);
  await docShot('spectrum-390-light');
  await ev(`document.body.classList.add('dark');1`);
  await docShot('spectrum-390-dark');
  await call('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true });
  await ev(`document.querySelector('#abgBody').scrollTop=0;window.dispatchEvent(new Event('resize'));document.querySelector('#abgOverlay .abg-scroll').scrollTop=900;document.querySelector('#abgOverlay .abg-scroll').dispatchEvent(new Event('scroll'));1`);
  await docShot('spectrum-820-dark');
  await ev(`document.body.classList.remove('dark');1`);
  await docShot('spectrum-820-light');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await ev(`window.dispatchEvent(new Event('resize'));1`);

  // Second tap on MRSA opens its dossier; closing keeps highlight; tapping another header moves highlight.
  await click('.abg-ch[data-org="mrsa"] .abg-ch-btn');
  ok(await until(`document.querySelector('#abgOrgDossier.on')`), 'spectrum: second tap on MRSA header opens dossier');
  await click('#abgOrgDossier [data-act="dismiss-dossier"]');
  await sleep(250);
  ok(await ev(`document.querySelector('.abg-ch[data-org="mrsa"]')?.classList.contains('sel')`), 'spectrum: highlight remains after closing dossier');
  await click('.abg-ch[data-org="ecoli"] .abg-ch-btn');
  ok(await ev(`document.querySelector('.abg-ch[data-org="ecoli"]')?.classList.contains('sel')&&!document.querySelector('.abg-ch[data-org="mrsa"]')?.classList.contains('sel')&&!document.querySelector('#abgOrgDossier.on')`), 'spectrum: tapping another header moves highlight without opening');

  // Drug row: first tap highlights row + #abgSum without opening modal; second tap opens modal.
  await click('tr.abg-drow[data-drug="5"] .abg-agent-btn');
  const drug1 = await ev(`(()=>{
    const tr=document.querySelector('tr.abg-drow[data-drug="5"]');
    const cells=[...tr.querySelectorAll('td.abg-cell')];
    return {
      sel:tr.classList.contains('sel'),
      aria:tr.querySelector('.abg-rowh')?.getAttribute('aria-selected'),
      allRow:cells.length>10 && cells.every(c=>c.classList.contains('row')),
      modal:!!document.querySelector('#abgDrugModal.on'),
      sum:!!document.querySelector('#abgSum .abg-sum-title-text')
    };
  })()`);
  ok(drug1.sel && drug1.aria === 'true' && drug1.allRow && !drug1.modal && drug1.sum, 'spectrum: first tap on drug row highlights row + #abgSum without opening modal');
  await click('tr.abg-drow[data-drug="5"] .abg-agent-btn');
  ok(await until(`document.querySelector('#abgDrugModal.on')`), 'spectrum: second tap on drug row opens drug modal');
  await click('#abgDrugModal [data-act="dismiss-drug-modal"]');
  await sleep(250);

  // Keyboard: Enter/Space on focused header = same as tap.
  await ev(`document.querySelector('.abg-ch[data-org="kleb"] .abg-ch-btn').focus();1`);
  await key('Enter');
  ok(await ev(`document.querySelector('.abg-ch[data-org="kleb"]')?.getAttribute('aria-selected')==='true'&&!document.querySelector('#abgOrgDossier.on')`), 'spectrum: Enter on focused organism header highlights column');
  await key(' ');
  ok(await until(`document.querySelector('#abgOrgDossier.on')`), 'spectrum: Space on highlighted header opens dossier');
  await click('#abgOrgDossier [data-act="dismiss-dossier"]');
  await sleep(250);

  // Cell crosshair: first tap highlights row+col+hit without opening sheet; second tap opens cell action sheet.
  await click('tr.abg-drow[data-drug="5"] td.abg-cell[data-org-id="mrsa"]');
  const cell1 = await ev(`(()=>{
    const tr=document.querySelector('tr.abg-drow[data-drug="5"]');
    const td=tr.querySelector('td.abg-cell[data-org-id="mrsa"]');
    const th=document.querySelector('.abg-ch[data-org="mrsa"]');
    return {crossRow:tr.classList.contains('cross'),crossCol:th.classList.contains('cross'),hit:td.classList.contains('hit'),sheet:!!document.querySelector('#abgCellAction.on')};
  })()`);
  ok(cell1.crossRow && cell1.crossCol && cell1.hit && !cell1.sheet, 'spectrum: first tap on cell highlights crosshair without opening sheet');
  await click('tr.abg-drow[data-drug="5"] td.abg-cell[data-org-id="mrsa"]');
  ok(await until(`document.querySelector('#abgCellAction.on')`), 'spectrum: second tap on same cell opens cell action sheet');
  await click('#abgCellAction [data-act="dismiss-cell-action"]');
  await sleep(250);
  await click('#abgOverlay [data-act="clearcov"]');
  await ev('ABG.close();1');

  /* ---- Stewardship console ---- */
  await ev(`HOSPITAL.setProfile(${JSON.stringify(skimsId)});1`);
  await ev(`ASP.open('PYELONEPHRITIS');1`);
  ok(await until(`!!document.querySelector('.asp-region #aspRegionBody')`), 'console shows the antibiogram panel');
  ok(await until(`/urine/i.test(document.querySelector('#aspRegionBody').innerText)&&/isolates/.test(document.querySelector('#aspRegionBody').innerText)`), 'pyelonephritis uses urine figures, with isolate numbers');
  ok(await ev(`document.querySelector('#aspRegionSel').value===${JSON.stringify(skimsId)}`), 'the console picker shows the active profile');
  await ev(`document.querySelector('.asp-region').scrollIntoView({block:'start'});1`);
  await shot('console-pyelo');
  await ev(`window.__toasts=[];document.querySelector('.asp-region-row[data-drug]')?.click();1`);
  // Read the toast as it is ON SCREEN: the app-wide citation scrub must not delete "page N".
  ok(await until(`/(SKIMS|Sher-i-Kashmir).*page \\d+/i.test((document.querySelector('.abg-toast.on')||{}).textContent||'')`), 'tapping a value names its source and page, as shown on screen');
  console.log('  toast:', await ev(`(document.querySelector('.abg-toast')||{}).textContent||''`));
  await ev(`ASP.open('SEPSIS');1`);
  ok(await until(`/blood/i.test(document.querySelector('#aspRegionBody')?.innerText||'')`), 'sepsis uses blood figures');

  /* ---- Syndrome reasoning ---- */
  await ev(`try{ASP.close&&ASP.close()}catch(e){};DX.openWorkspace();DX.reset();1`);
  const ids = await ev(`(()=>{const keys=DX.findingCatalog().map(f=>f.key);return ['fever','feverGU','dysuria','flankPain','costovertebralTenderness','urinaryFrequency'].filter(k=>keys.includes(k))})()`);
  await ev(`DX.addFindings(${JSON.stringify(ids)});1`);
  const lead = await ev(`(DX._differential().inf||[])[0]?.id||''`);
  ok(/PYELO|UTI|CYSTITIS/.test(lead), `a UTI syndrome leads (${lead}) from findings ${ids.join(', ')}`);
  ok(await until(`!!document.querySelector('#dxPolicy .dx-region-abg')`, 12000), 'reasoning shows the resistance panel for the lead syndrome');
  const rp = await text('#dxPolicy .dx-region-abg');
  ok(/urine/i.test(rp) && /isolates/.test(rp) && !/—/.test(rp), 'the panel names the specimen and isolates, without an em dash');
  await ev(`document.querySelector('[data-dx-jump="dxReview"]')?.click();1`); await sleep(300);
  // The plain view (default on) folds the guideline box; the resistance figures must stay in view,
  // not only exist in the DOM (round 4: the screenshot showed no figures).
  ok(await ev(`(()=>{const p=document.querySelector('#dxPolicy .dx-region-abg');return !!p && !p.closest('details:not([open])') && p.getBoundingClientRect().height>20})()`), 'the resistance panel is visible, not folded into a closed section');
  await ev(`document.querySelector('#dxPolicy .dx-region-abg').scrollIntoView({block:'start'});1`);
  await shot('reasoning-panel');
  await click('#dxPolicy .dx-abg-open');
  ok(await until(`document.querySelector('#abgOverlay')?.classList.contains('on')`), 'the panel opens the full antibiogram');
  await ev('ABG.close();1');
  // Round 4: an indwelling catheter makes a UTI complicated; the lead (which picks the panel's
  // stratum) must never be "uncomplicated cystitis" with its outpatient urine figures.
  await ev(`DX.reset();1`);
  const ids2 = await ev(`(()=>{const keys=DX.findingCatalog().map(f=>f.key);return ['fever','indwellingCatheter','hospitalDay48','dysuria'].filter(k=>keys.includes(k))})()`);
  await ev(`DX.addFindings(${JSON.stringify(ids2)});1`);
  const lead2 = await ev(`(DX._differential().inf||[])[0]?.id||''`);
  ok(ids2.includes('indwellingCatheter') && lead2 !== 'CYSTITIS' && /UTI/.test(lead2), `a catheterised patient with dysuria is not uncomplicated cystitis (lead ${lead2})`);

  /* ---- flag off: previous view on the new data ---- */
  await ev(`localStorage.setItem('smd_abg_v2','0');HOSPITAL.setProfile('ICMR');ABG.close();document.getElementById('abgOverlay')?.remove();1`);
  await call('Page.reload');
  ok(await until('!!(window.ABG&&window.HOSPITAL)', 30000), 'reloaded with the flag off');
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await until('window.ABG_STORE&&ABG_STORE.loaded()', 15000);
  await ev(`ABG.open({tab:'resistance'});1`);
  ok(await until(`!!document.querySelector('#abgSrc')&&!document.querySelector('.v2-t')`), 'flag off: the previous resistance view renders');
  ok(await ev(`document.querySelectorAll('#abgBody .abg-oc').length>0`), 'flag off: it still lists organisms');
  await shot('abg-flag-off');
  await ev(`localStorage.removeItem('smd_abg_v2');1`);

  /* ---- redesign flag off (smd_abg_pro = 0): the previous look and its four tabs ---- */
  await ev(`localStorage.setItem('smd_abg_pro','0');ABG.close();1`);
  await call('Page.reload');
  ok(await until('!!(window.ABG&&window.ABG_V2&&window.HOSPITAL)', 30000), 'reloaded with the redesign flag off');
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await until('window.ABG_STORE&&ABG_STORE.loaded()', 15000);
  await ev(`ABG.open({tab:'resistance'});1`);
  ok(await until(`!!document.querySelector('#abgOverlay .v2-t')`), 'redesign off: the resistance table renders');
  ok(await ev(`!document.querySelector('#abgOverlay').classList.contains('abg-pro')&&document.querySelectorAll('#abgOverlay .abg-tab').length===5&&!!document.querySelector('#abgOverlay .abg-tab[data-tab="compass"]')&&!!document.querySelector('#abgOverlay .abg-tab[data-tab="sources"]')&&!document.querySelector('#abgOverlay .v2-foot [data-tab="sources"]')`), 'redesign off: the previous look, with Sources as a tab');
  await click('#abgOverlay .abg-tab[data-tab="coverage"]');
  ok(await until(`!!document.querySelector('#abgOverlay .abg-scroll .abg-grid')`), 'redesign off: spectrum grid renders');
  const oldSticky = await ev(`(async()=>{const sc=document.querySelector('#abgOverlay .abg-scroll');sc.scrollTop=1500;sc.dispatchEvent(new Event('scroll'));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const sr=sc.getBoundingClientRect(),or=sc.querySelector('thead tr.abg-orgh th.abg-ch').getBoundingClientRect();return {st:sc.scrollTop,ok:or.top>=sr.top&&or.bottom<sr.bottom}})()`);
  ok(oldSticky.st >= 1400 && oldSticky.ok, 'redesign off: spectrum header stays stuck on vertical scroll');
  await ev(`localStorage.removeItem('smd_abg_pro');ABG.close();1`);

  /* ---- kill switch smd_abg_data = 0: decision support uses the built-in national summary ---- */
  await ev(`localStorage.setItem('smd_abg_data','0');HOSPITAL.setProfile(${JSON.stringify(skimsId)});ABG.close();1`);
  await call('Page.reload');
  ok(await until('!!(window.ABG&&window.HOSPITAL&&window.ASP&&window.SMD_ABG_FLAGS)', 30000), 'reloaded with the data kill switch off');
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove());1`);
  await until('window.ABG_STORE&&ABG_STORE.loaded()', 15000);
  ok(await ev(`SMD_ABG_FLAGS.data()===false&&HOSPITAL.abgDataOn()===false`), 'the kill switch reads off');
  const ks = await ev(`JSON.stringify(HOSPITAL.getSusceptibility('Escherichia coli','meropenem'))`);
  ok(/"national":true/.test(ks || ''), 'figures come from the built-in national summary, marked national: ' + ks);
  await ev(`ASP.open('SEPSIS');1`); await sleep(800);
  ok(await ev(`!document.querySelector('.asp-region')`), 'the console keeps its own ICMR block (no rebuilt panel)');
  await ev(`try{ASP.close&&ASP.close()}catch(e){};localStorage.removeItem('smd_abg_data');HOSPITAL.setProfile('ICMR');1`);
} catch (e) {
  console.log('ERROR', e.message); failures++;
} finally {
  try { ws?.close(); } catch {}
  chrome.kill('SIGKILL'); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
}
