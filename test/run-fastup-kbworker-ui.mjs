/* FASTUP 3.1 KB search worker (smd_fastup_kbworker, default ON) in the real app (Playwright Chromium, built bundle).
 *   - the worker starts once the KB is in, with the lite index, and loads the full text itself on the first search;
 *     the main thread stays lite (no full-text load for searching)
 *   - worker answers equal the main thread's kb-search.js over the same index (lite names first, then full text),
 *     for 16 queries including typos, abbreviations and body-only phrases
 *   - Knowledge Library search and universal search show the worker's hits (text hits join without retyping)
 *   - SMD_REASON.search (ICU) stays synchronous and exact
 *   - kill switch ?fastupkbworker=0: no worker, same lists
 * USAGE: bash scripts/build-www.sh && node test/run-fastup-kbworker-ui.mjs */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = createRequire('/opt/node-tools/node_modules/x.js')('playwright')); }
const repo = new URL('../', import.meta.url).pathname, root = repo + 'www/';
if (!existsSync(root + 'kb-search-worker.js')) { console.log('ERROR no www/kb-search-worker.js: run bash scripts/build-www.sh'); process.exit(1); }
const port = 9017;
const srv = spawn('node', [repo + 'test/serve.mjs', root, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const Q = ['dka', 'bronchitis', 'fever with rash', 'chest pain', 'pnuemonia', 'hyponatremia', 'se', 'sepsis', 'acute kidney injury',
  'headache vomiting', 'tb', 'dry cough', 'mi', 'hemoptysis weight loss', 'snake bite', 'ards'];

async function open(worker) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(`http://localhost:${port}/index.html?fastupkbworker=${worker}`, { waitUntil: 'load', timeout: 300000 });
  await p.waitForFunction(() => window.SMD_KB_READY && window.SMD_KBDATA && window.SMD_KB && window.SMD_KBSEARCH && window.openSearch, null, { timeout: 120000 });
  await p.evaluate(() => window.SMD_KB_READY);
  return { ctx, p, errs };
}
// main-thread reference: kb-search.js over an index of the KB as it is now (lite) or of the full KB
const ref = (p, qs, full) => p.evaluate(async ({ qs, full }) => {
  if (full) await SMD_KBDATA.full();
  const KS = SMD_KBSEARCH, idx = KS.buildIndex(KB_ENRICHMENT.byId, {}); while (!KS.warmStep(idx, 1e9)) {}
  return qs.map(q => KS.search(idx, q, { limit: 40 }).map(x => x.d.id).join(','));
}, { qs, full });
const viaWorker = (p, qs) => p.evaluate(async (qs) => { const o = []; for (const q of qs) o.push((await SMD_KB.searchAsync(q, 40)).map(d => d.id).join(',')); return o; }, qs);

try {
  // ---- worker ON
  {
    const { ctx, p, errs } = await open(1);
    await p.waitForFunction(() => window.SMD_KBW_STATE && SMD_KBW_STATE.gen >= 1, null, { timeout: 60000 });
    const st0 = await p.evaluate(() => SMD_KB._worker());
    ok(st0.state === 'ready' && st0.lite === true, 'worker ready with the lite index after launch ' + JSON.stringify(st0));
    // lite stage: worker answers = main thread over the lite KB
    const wLite = await viaWorker(p, Q.slice(0, 6));
    const st1 = await p.evaluate(() => SMD_KB._worker());
    if (st1.lite) {
      const mLite = await ref(p, Q.slice(0, 6), false);
      ok(JSON.stringify(wLite) === JSON.stringify(mLite), 'lite stage: worker hits = main-thread hits (6 queries)');
    } else console.log('  (worker already full before the lite comparison; skipped)');
    // UI: Knowledge Library, a body-only query: text hits join without retyping
    await p.evaluate(() => SB.openRef('syndromes'));
    await p.waitForSelector('#kblibQ', { timeout: 20000 });
    await p.fill('#kblibQ', 'dry cough');
    await p.waitForFunction(() => window.SMD_KBW_STATE && SMD_KBW_STATE.lite === false, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const libRows = await p.evaluate(() => [...document.querySelectorAll('#sbrefBody .kblib-row[data-kb]')].slice(0, 12).map(x => x.getAttribute('data-kb')).join(','));
    const mainLite = await p.evaluate(() => SMD_KBDATA.lite);
    ok(mainLite === true, 'main thread stayed lite: searching did not load the full text here');
    await p.evaluate(() => { try { SB.close(); } catch (e) {} });
    // universal search
    await p.evaluate(() => openSearch());
    await p.waitForSelector('#usInput');
    await p.fill('#usInput', 'bronchitis');
    await p.waitForTimeout(1500);
    const us = await p.evaluate(() => [...document.querySelectorAll('.us-row[data-cat="kb"]')].map(x => x.getAttribute('data-id')).join(','));
    await p.evaluate(() => closeSearch());
    // full stage: worker answers = main thread over the full KB
    const wFull = await viaWorker(p, Q);
    const reason = await p.evaluate(() => SMD_REASON.search('Sepsis', 6).map(d => d.id).join(','));
    const mFull = await ref(p, Q, true);
    let same = 0; Q.forEach((q, i) => { if (wFull[i] === mFull[i]) same++; else console.log(`    differs "${q}":\n      worker ${wFull[i]}\n      main   ${mFull[i]}`); });
    ok(same === Q.length, `full stage: worker hits = main-thread hits (${same}/${Q.length} queries)`);
    ok(wFull.every(x => x.length), 'every query has hits');
    // main-thread time for one fresh query, worker vs here (4x CPU)
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t = await p.evaluate(async () => {
      const qs = ['cough with blood', 'neck stiffness fever', 'painless jaundice', 'leg swelling'];
      let wMain = 0, mMain = 0;
      for (const q of qs) {
        const t0 = performance.now(); const pr = SMD_KB.searchAsync(q, 40); wMain += performance.now() - t0; await pr;
      }
      const KS = SMD_KBSEARCH, idx = KS.buildIndex(KB_ENRICHMENT.byId, {}); while (!KS.warmStep(idx, 1e9)) {}
      for (const q of qs) { const t0 = performance.now(); KS.search(idx, q + ' x', { limit: 40 }); mMain += performance.now() - t0; }
      return { worker: +(wMain / qs.length).toFixed(1), main: +(mMain / qs.length).toFixed(1) };
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    console.log('  main-thread ms per fresh query at 4x: worker path ' + t.worker + ', in-thread search ' + t.main);
    ok(t.worker < 5, 'worker path costs the main thread under 5 ms per query');
    ok(!errs.length, 'worker on: no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    globalThis.ON = { libRows, us, reason, wFull };
    await ctx.close();
  }
  // ---- kill switch
  {
    const { ctx, p, errs } = await open(0);
    await p.waitForTimeout(4000);
    const st = await p.evaluate(() => SMD_KB._worker());
    ok(st.state === 'off', 'kill switch: no worker');
    await p.evaluate(() => SB.openRef('syndromes'));
    await p.waitForSelector('#kblibQ', { timeout: 20000 });
    await p.fill('#kblibQ', 'dry cough');
    await p.waitForFunction(() => !SMD_KBDATA.lite, null, { timeout: 90000 });
    await p.waitForTimeout(5000);
    const libRows = await p.evaluate(() => [...document.querySelectorAll('#sbrefBody .kblib-row[data-kb]')].slice(0, 12).map(x => x.getAttribute('data-kb')).join(','));
    await p.evaluate(() => { try { SB.close(); } catch (e) {} });
    await p.evaluate(() => openSearch());
    await p.waitForSelector('#usInput');
    await p.fill('#usInput', 'bronchitis');
    await p.waitForTimeout(1500);
    const us = await p.evaluate(() => [...document.querySelectorAll('.us-row[data-cat="kb"]')].map(x => x.getAttribute('data-id')).join(','));
    await p.evaluate(() => closeSearch());
    const kb = await p.evaluate(async (Q) => { const o = []; for (const q of Q) o.push((await SMD_KB.searchAsync(q, 40)).map(d => d.id).join(',')); return o; }, Q);
    const reason = await p.evaluate(() => SMD_REASON.search('Sepsis', 6).map(d => d.id).join(','));
    console.log('  Library "dry cough": on [' + ON.libRows + '] off [' + libRows + ']');
    ok(ON.libRows && ON.libRows === libRows, 'Knowledge Library: same rows as without the worker (text hits included)');
    ok(ON.us && ON.us === us, `universal search: same KB rows (${us})`);
    ok(JSON.stringify(ON.wFull) === JSON.stringify(kb), 'searchAsync: same hits for 16 queries with and without the worker');
    ok(ON.reason === reason, 'SMD_REASON.search: same hits');
    ok(!errs.length, 'kill switch: no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
