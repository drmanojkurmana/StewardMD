/* SurgX procedures: every tab, the foot of the page, the video box. */
import { writeFileSync, readFileSync } from 'node:fs';
export default async ({ boot, load, settle, OUT, MODE, W, H, CHROME_BITS, join }) => {
  const errs = [], log = []; const say = (...a) => { const s = a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); log.push(s); console.log(MODE, s); };
  const APP = process.env.APP; const { ctx, page } = await boot(errs, 'home'); const land = W > H;
  const shot = async (n) => { await page.evaluate(CHROME_BITS).catch(() => {}); await page.screenshot({ path: join(OUT, `${n}.jpg`), type: 'jpeg', quality: 85 }); await page.evaluate(() => document.getElementById('__uicbar')?.remove()); };
  await ctx.route(/https:\/\/([a-z0-9-]+\.)*(youtube\.com|ytimg\.com|googlevideo\.com|ggpht\.com)\//, (r) => r.continue());
  const rules = []; let cur = null; for (const l of readFileSync(join(APP, '_headers'), 'utf8').split('\n')) { if (/^\s*(#|$)/.test(l)) continue; if (/^\S/.test(l)) rules.push(cur = { p: l.trim(), set: [], un: [] }); else if (/^\s*!/.test(l)) cur.un.push(l.replace(/^\s*!\s*/, '').trim().toLowerCase()); else { const k = l.indexOf(':'); cur.set.push([l.slice(0, k).trim().toLowerCase(), l.slice(k + 1).trim()]); } }
  const hd = {}; for (const r of rules) { if (!new RegExp('^' + r.p.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$').test('/_site/yt')) continue; r.un.forEach((k) => delete hd[k]); r.set.forEach(([k, v]) => { hd[k] = hd[k] ? hd[k] + ', ' + v : v; }); }
  await load(page, false); const origin = new URL(page.url()).origin; const csp = (hd['content-security-policy'] || '').replace(/capacitor:/g, origin); say('video page policy', csp.match(/frame-ancestors[^;,]*/g));
  await ctx.route('https://stewardmd.in/_site/yt**', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: { 'content-security-policy': csp }, body: readFileSync(join(APP, '_site/yt.html'), 'utf8') }));
  const open = async (id) => { await page.evaluate((id) => { SMD_openRoute('surgx'); return 0; }, id); await page.waitForFunction(() => window.SMD_SURGX_SCREENS && document.querySelector('#surgxRoot.sgx-open'), null, { timeout: 20000 }); await page.evaluate((id) => SMD_SURGX_SCREENS.go('procedure/' + id), id); await page.waitForSelector('#surgxRoot .sgx-secbtn', { timeout: 20000 }); await page.waitForTimeout(700); };
  const tab = async (id) => { await page.evaluate((id) => document.querySelector(`#surgxRoot .sgx-secbtn[data-id="${id}"]`).click(), id); await page.waitForTimeout(500); };
  const top = (sel, dy = 90, n = 0) => page.evaluate(([sel, dy, n]) => { const e = document.querySelectorAll(sel)[n], s = document.getElementById('surgxScroll'); if (e) s.scrollTop += e.getBoundingClientRect().top - dy; }, [sel, dy, n]).then(() => page.waitForTimeout(1500));
  const bad = () => page.evaluate(() => { const o = [], W = innerWidth; for (const e of document.querySelectorAll('#surgxScroll > :not(.sgx-secbar) *')) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && !e.closest('.sgx-embed,svg') && (r.right > W + 1 || r.left < -1)) o.push(e.className + ' ' + Math.round(r.left) + '-' + Math.round(r.right)); } return o.slice(0, 4); });
  try {
    await load(page, false); await page.waitForTimeout(400); await open('appendicectomy'); await shot('01-first');
    const ids = await page.evaluate(() => [...document.querySelectorAll('#surgxRoot .sgx-secbtn')].map((b) => b.dataset.id));
    for (const id of ids) { await tab(id); await shot('tab-' + id); const b = await bad(); if (b.length) say('wide', id, b); }
    await tab('steps'); say('before step 1', await page.evaluate(() => Math.round(document.querySelector('#surgxRoot .sgx-step').getBoundingClientRect().top))); await shot('02-steps');
    if (await page.$('#surgxRoot .sgx-secall') && await page.isVisible('#surgxRoot .sgx-secall')) { await page.click('#surgxRoot .sgx-secall'); await page.waitForTimeout(300); await shot('03-all-sections'); await page.click('#surgxRoot .sgx-secall'); }
    await page.evaluate(() => { const s = document.getElementById('surgxScroll'); s.scrollTop = 1e6; }); await page.waitForTimeout(1500); await page.evaluate(() => { const s = document.getElementById('surgxScroll'); s.scrollTop = 1e6; }); await page.waitForTimeout(500); await shot('04-foot');
    await top('#surgxRoot .sgx-step .sgx-embed', land ? 120 : 260); await shot('05-video');
    if (await page.$('#surgxRoot .sgx-play')) { await page.evaluate(() => { window.__m = []; addEventListener('message', (e) => { if (e.data && (e.data.clinixYt || e.data.smdYt)) __m.push(JSON.stringify(e.data).slice(0, 160)); }); }); await page.click('#surgxRoot .sgx-play'); }
    for (const t of [1, 6, 14, 24]) { await page.waitForTimeout(t === 1 ? 700 : t === 6 ? 5000 : 8500); await shot('06-video-' + t); }
    say('messages', await page.evaluate(() => (window.__m || []).filter((x, i, a) => a.indexOf(x) === i).slice(0, 10)));
    say('frames', page.frames().map((f) => f.url().slice(0, 90)).slice(1));
    await page.setViewportSize({ width: H, height: W }); await page.waitForTimeout(1200); await shot('07-turned'); await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(600);
    // the video page cannot be reached at all
    if (await page.$('#surgxRoot .sgx-play')) { await ctx.route('https://stewardmd.in/_site/yt**', (r) => r.abort()); await tab('steps'); await top('#surgxRoot .sgx-step .sgx-embed', land ? 120 : 260); await page.click('#surgxRoot .sgx-play'); await page.waitForTimeout(13000); await shot('08-video-failed'); }
    if (process.env.ALLP && MODE === 'phone-light') { const list = JSON.parse(readFileSync(join(APP, 'surgx/manifest.json'), 'utf8')).procedures.map((p) => p.id || p); const refs = {}; let n = 0;
      for (const id of list) { try { await page.evaluate((id) => SMD_SURGX_SCREENS.go('procedure/' + id), id); await page.waitForSelector('#surgxRoot .sgx-secbtn', { timeout: 8000 }); const tabs = await page.evaluate(() => [...document.querySelectorAll('#surgxRoot .sgx-secbtn')].map((b) => b.dataset.id)); for (const t of tabs) { await page.evaluate((id) => document.querySelector(`#surgxRoot .sgx-secbtn[data-id="${id}"]`).click(), t); await page.waitForTimeout(60); const b = await bad(); if (b.length) say('wide', id, t, b); n++; }
        await tab('steps').catch(() => {}); const r = await page.evaluate(() => { const k = [...document.querySelectorAll('#surgxRoot .sgx-wrap > *')], i = k.findIndex((e) => e.querySelector('.sgx-step')), j = k.findIndex((e) => e.querySelector(':scope > h4')?.textContent === 'Reference'); return { s: i, r: j, t: j >= 0 ? k[j].querySelector('.txt').childNodes[1].textContent.trim() : '', v: document.querySelectorAll('#surgxRoot .sgx-play').length, sub: document.querySelector('#surgxRoot .sgx-hsub')?.textContent }; }); if (!(r.r > r.s && r.s >= 0)) say('ORDER', id, r); (refs[r.t] = refs[r.t] || []).push(r.sub); } catch (e) { say('FAILED', id, e.message.slice(0, 80)); } }
      say('procedures', list.length, 'tabs', n); for (const k of Object.keys(refs)) say('ref', refs[k].length, [...new Set(refs[k])].join('/'), '=>', k); }
  } catch (e) { say('FAILED', e.message.slice(0, 300)); }
  say('errs', errs.slice(0, 6)); writeFileSync(join(OUT, 'log.txt'), log.join('\n')); await ctx.close();
};
