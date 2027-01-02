/* Knowledge Base opened before the diseases have loaded, and the ICU filter and Add data menu. */
import { writeFileSync } from 'node:fs';
export default async ({ boot, load, openAct, settle, OUT, MODE, W, H, CHROME_BITS, join }) => {
  const errs = [], log = []; const say = (...a) => { const s = a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); log.push(s); console.log(MODE, s); };
  const { ctx, page } = await boot(errs, 'home');
  const shot = async (n) => { await page.evaluate(CHROME_BITS).catch(() => {}); await page.screenshot({ path: join(OUT, `${n}.jpg`), type: 'jpeg', quality: 85 }); await page.evaluate(() => document.getElementById('__uicbar')?.remove()); };
  const step = async (n, f) => { try { await f(); } catch (e) { say('FAILED', n, String(e).slice(0, 300)); await shot(n + '-failed').catch(() => {}); } };
  const read = () => page.evaluate(() => ({ intro: (document.querySelector('.kblib-intro p') || {}).innerText, n: document.querySelectorAll('.kblib-tiles [data-br]').length, rows: document.querySelectorAll('#kblibGrid .kblib-row').length, q: (document.getElementById('kblibQ') || {}).value, typing: document.activeElement && document.activeElement.id }));
  await step('k1-kb', async () => {
    let go; const gate = new Promise((r) => { go = r; });
    await ctx.route(/\/kb\/dist\/(enrich|kb\.enrichment)/, async (r) => { await gate; await r.continue(); });
    await load(page, false); await page.waitForTimeout(600);
    await page.evaluate(() => { const b = document.createElement('button'); b.setAttribute('data-act', 'syndromes'); document.getElementById('homeV2').appendChild(b); b.click(); });
    await settle(page, 1500, 'homeV2'); await page.focus('#kblibQ'); say('early', await read()); await shot('k1-early');
    go(); await page.waitForTimeout(9000); say('later', await read()); await shot('k1-later');
  });
  await step('k2-icu', async () => {
    await load(page, false); await openAct(page, 'icuboard'); await settle(page, 1200); await shot('k2-board');
    await page.evaluate(() => { const b = [...document.querySelectorAll('#icuRoot button,#icuRoot [role=button]')].find((x) => /add.*(data|patient)|import/i.test(x.innerText)); if (b) b.click(); }); await page.waitForTimeout(900); await shot('k2-add');
  });
  await step('k3-icupt', async () => {
    await load(page, false); await openAct(page, 'icupt'); await settle(page, 1200); await shot('k3-patient');
    await page.evaluate(() => { const b = [...document.querySelectorAll('#icuRoot button,#icuRoot [role=button]')].find((x) => /add \/ update data/i.test(x.innerText)); if (b) b.click(); }); await page.waitForTimeout(900); await shot('k3-add');
  });
  say('errs', errs.slice(0, 8)); writeFileSync(join(OUT, 'log.txt'), log.join('\n')); await ctx.close();
};
