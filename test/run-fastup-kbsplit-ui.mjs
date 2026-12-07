/* FASTUP 1.1b per-disease KB (smd_fastup_kbsplit, default ON) in the real app (Playwright Chromium).
 *   Launch loads only the lite KB (no disease bucket, no full chunk); the app shows the SAME content as with the
 *   split off: a disease reader (with Related topics) opened from the lite state, the universal search (names at
 *   once, then the text hits join without retyping), the Knowledge Library search, iPathway, Onco search, and
 *   MaiK's retrieval (StewardRAG.ready() waits for the full text). Kill switch: smd_fastup_kbsplit=0.
 * Needs the built bundle (chunks live only there): bash scripts/build-www.sh
 * The search worker (FASTUP 3.1) is pinned off here: this test checks the main-thread 1.1b path; the worker has
 *   its own test (run-fastup-kbworker-ui.mjs).
 * USAGE: node test/run-fastup-kbsplit-ui.mjs [--root www]
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const repo = new URL('../', import.meta.url).pathname;
const ri = process.argv.indexOf('--root'), root = repo + (ri > 0 ? process.argv[ri + 1] : 'www') + '/';
if (!existsSync(root + 'kb/dist/enrich/manifest.json')) { console.log('ERROR no ' + root + 'kb/dist/enrich: run bash scripts/build-www.sh'); process.exit(1); }
const port = 9013;
const srv = spawn('node', [repo + 'test/serve.mjs', root, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const IDS = ['ACUTE_BRONCHITIS', 'MALARIA', 'CAP', 'dka', 'pancreatitis'];

async function run(split) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = [], got = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('request', r => { const m = /\/kb\/dist\/enrich\/([a-z])\d+\./.exec(r.url()); if (m) got.push(m[1]); });
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(`http://localhost:${port}/index.html?fastupkbsplit=${split}&fastupkbworker=0`, { waitUntil: 'load', timeout: 300000 });
  await p.waitForFunction(() => window.SMD_KB_READY && window.SMD_KBDATA && window.KB_ENRICHMENT && Object.keys(KB_ENRICHMENT.byId || {}).length > 5000, null, { timeout: 120000 });
  await p.evaluate(() => window.SMD_KB_READY);
  await p.waitForFunction(() => window.SMD_KB && window.DX && DX.openRef && window.openSearch && window.SMD_ONCOHOME && window.SMD_IPATHWAY, null, { timeout: 60000 });
  await p.waitForTimeout(2500);
  const r = { errs };
  r.launch = await p.evaluate(() => ({ lite: SMD_KBDATA.lite, loaded: Object.keys(SMD_KBDATA.loaded).length }));
  r.launchFiles = got.slice();
  const ids = await p.evaluate((L) => L.filter(id => KB_ENRICHMENT.byId[id]), IDS);
  // 1. readers opened from the lite state: full article text (Related topics included)
  r.readers = {};
  for (const id of ids) {
    await p.evaluate((id) => { DX.openRef(id, { from: 'search', standalone: true }); }, id);
    await p.waitForFunction(() => { const m = document.querySelector('#dxMgmt'); return m && !m.getAttribute('aria-busy') && m.innerText.length > 200; }, null, { timeout: 20000 });
    // pictures are placed after the article by their own fetch (SMD_IMGLIB.inline): wait until the text settles
    let prev = -1;
    for (let k = 0; k < 40; k++) { await p.waitForTimeout(400); const n = await p.evaluate(() => document.querySelector('#dxMgmt').innerText.length); if (n === prev) break; prev = n; }
    // compared without the pictures: image-library.js places them by its own fetches, and which one lands in the
    // strip varies run to run with the split off too
    r.readers[id] = await p.evaluate(() => { const c = document.querySelector('#dxMgmt').cloneNode(true); c.querySelectorAll('.igl-strip, figure.igl-inl').forEach(x => x.remove()); document.body.appendChild(c); const t = c.innerText.replace(/\s+/g, ' ').trim(); c.remove(); return t; });
    r['rel_' + id] = await p.evaluate(() => [...document.querySelectorAll('#dxMgmt [data-kbrel]')].map(x => x.getAttribute('data-kbrel')).join(','));
  }
  r.afterReaders = await p.evaluate(() => ({ lite: SMD_KBDATA.lite, loaded: Object.keys(SMD_KBDATA.loaded).length }));
  await p.evaluate(() => { try { document.querySelector('#dxMgmtBack') && document.querySelector('#dxMgmtBack').click(); } catch (e) {} });
  // 2. Knowledge Library search, a query matched only in disease text: names at once, text hits join when the
  //    full text arrives, without retyping
  await p.evaluate(() => SB.openRef('syndromes'));
  await p.waitForSelector('#kblibQ', { timeout: 20000 });
  await p.fill('#kblibQ', 'dry cough');
  await p.waitForTimeout(500);
  const libRows = () => p.evaluate(() => [...document.querySelectorAll('#sbrefBody .kblib-row[data-kb]')].slice(0, 12).map(x => x.getAttribute('data-kb')).join(','));
  r.libFirst = await libRows();
  await p.waitForFunction(() => !SMD_KBDATA.lite, null, { timeout: 60000 });
  await p.waitForTimeout(4000);
  r.libAfter = await libRows();
  await p.evaluate(() => { try { SB.close(); } catch (e) {} });
  // universal search ranks by title: the same rows from the lite KB and the full one
  await p.evaluate(() => openSearch());
  await p.waitForSelector('#usInput');
  await p.fill('#usInput', 'bronchitis');
  await p.waitForTimeout(1500);
  r.us = await p.evaluate(() => [...document.querySelectorAll('.us-row[data-cat="kb"]')].map(x => x.getAttribute('data-id')).join(','));
  await p.evaluate(() => closeSearch());
  // 3. every search surface, now complete
  r.kbSearch = await p.evaluate(() => ['dry cough', 'dka', 'hemoptysis weight loss', 'snake bite', 'ards'].map(q => SMD_KB.search(q, 12).map(d => d.id).join(',')));
  r.reasonSearch = await p.evaluate(() => SMD_REASON.search('Sepsis', 6).map(d => d.id).join(','));
  r.onco = await p.evaluate(() => { const s = SMD_ONCOHOME.search('night sweats'); return (s.diseases || []).map(d => d.id).join(','); });
  // 4. iPathway catalogue
  await p.evaluate(() => SMD_IPATHWAY.open());
  await p.waitForFunction(() => document.querySelectorAll('#ipList > *').length > 3 && !document.querySelector('#ipList [aria-busy]'), null, { timeout: 30000 }).catch(() => {});
  r.ipCount = await p.evaluate(() => (document.querySelector('#ipCount') || {}).textContent || '');
  // 5. MaiK retrieval waits for (and sees) the full KB
  r.rag = await p.evaluate(() => window.StewardRAG ? Promise.resolve(StewardRAG.ready()).then(() => ({ lite: SMD_KBDATA.lite, chunks: StewardRAG._deriveChunks().length })) : null);
  r.full = await p.evaluate(() => JSON.stringify(KB_ENRICHMENT).length);
  await ctx.close();
  return r;
}

try {
  out.off = await run(0);
  out.on = await run(1);
  const A = out.off, B = out.on;
  console.log('  on  launch', JSON.stringify(B.launch), 'files', [...new Set(B.launchFiles)].join(''), 'after readers', JSON.stringify(B.afterReaders));
  console.log('  off launch', JSON.stringify(A.launch));
  ok(B.launch.lite === true && B.launch.loaded === 0, 'on: launch holds only the lite KB');
  ok(!B.launchFiles.includes('c') && !B.launchFiles.includes('d'), 'on: no full chunk and no disease bucket fetched at launch');
  ok(A.launch.lite === false, 'off (kill switch): the whole KB at launch');
  for (const id of Object.keys(A.readers)) {
    const same = A.readers[id] && A.readers[id] === B.readers[id];
    if (!same && A.readers[id] && B.readers[id]) { let i = 0; while (A.readers[id][i] === B.readers[id][i]) i++; console.log('    off: ' + A.readers[id].slice(Math.max(0, i - 80), i + 120)); console.log('    on : ' + B.readers[id].slice(Math.max(0, i - 80), i + 120)); }
    ok(same, `reader ${id}: same article text (${(B.readers[id] || '').length} chars)`);
    ok(A['rel_' + id] === B['rel_' + id], `reader ${id}: same Related topics (${B['rel_' + id]})`);
  }
  ok(B.afterReaders.lite === true && B.afterReaders.loaded < 1000, `on: opening ${Object.keys(B.readers).length} diseases loaded ${B.afterReaders.loaded} entries, not the whole KB`);
  console.log('  Library "dry cough": on first [' + B.libFirst + '] then [' + B.libAfter + ']; off [' + A.libAfter + ']');
  ok(B.libAfter && B.libAfter === A.libAfter && B.libAfter !== B.libFirst, 'Library search: the text hits joined without retyping, same list as off');
  ok(B.us && B.us === A.us, `universal search: same disease rows (${B.us})`);
  ok(JSON.stringify(A.kbSearch) === JSON.stringify(B.kbSearch), 'KB search: same hits for 5 queries');
  ok(A.reasonSearch === B.reasonSearch, 'SMD_REASON.search: same hits');
  ok(A.onco === B.onco, `Onco search: same diseases (${B.onco.split(',').filter(Boolean).length})`);
  ok(A.ipCount && A.ipCount === B.ipCount, `iPathway: same catalogue (${B.ipCount})`);
  ok(B.rag && B.rag.lite === false && A.rag && B.rag.chunks === A.rag.chunks, `MaiK retrieval: full KB, same chunk count (${B.rag && B.rag.chunks})`);
  ok(A.full === B.full, 'after the full load the KB object is the same size as off');
  ok(!A.errs.length && !B.errs.length, 'no page errors' + (A.errs.concat(B.errs).length ? ': ' + A.errs.concat(B.errs).slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
