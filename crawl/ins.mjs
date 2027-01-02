/* What draws the two thin lines beside the Spectrum tab, and is the Pro strip on Home really empty? */
import { writeFileSync } from 'node:fs';
export default async ({ boot, load, settle, OUT, MODE, join }) => {
  const log = [], errs = []; const b = await boot(errs, 'home'), page = b.page;
  const open = (a) => page.evaluate((a) => { const f = document.querySelector('[data-fx]') || (() => { const b = document.createElement('button'); b.setAttribute('data-fx', '1'); b.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0'; document.body.appendChild(b); return b; })(); f.setAttribute('data-act', a); f.click(); }, a);
  try { await load(page, false); await settle(page, 1500, 'homeV2');
    for (const y of [0, 400, 800, 1200]) { await page.evaluate((y) => { const e = [...document.querySelectorAll('#homeV2, #homeV2 *')].find((x) => x.scrollHeight > x.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(x).overflowY)); (e || document.scrollingElement).scrollTop = y; }, y); await page.waitForTimeout(900); await page.screenshot({ path: join(OUT, 'home-' + y + '.jpg'), type: 'jpeg', quality: 80 }); }
    await open('antibiogram'); await page.waitForTimeout(2500); await page.screenshot({ path: join(OUT, 'abg.jpg'), type: 'jpeg', quality: 90 });
    log.push(await page.evaluate(() => { const o = []; const bar = document.querySelector('.abg-tabs'); for (const e of [bar, ...bar.querySelectorAll('*')].slice(0, 4)) for (const p of [null, '::before', '::after']) { const c = getComputedStyle(e, p); o.push([e.tagName + '.' + e.className + (p || ''), 'bd ' + c.border, 'bl ' + c.borderLeft, 'im ' + c.borderImageSource, 'ol ' + c.outline, 'sh ' + c.boxShadow, 'bg ' + c.backgroundImage.slice(0, 120), 'ct ' + c.content, 'fv ' + (!p && e.matches(':focus-visible')), 'act ' + (document.activeElement === e)].join(' | ')); } return document.documentElement.outerHTML.slice(0, 300) + '\n' + o.join('\n'); }));
    await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.waitForTimeout(500); await page.screenshot({ path: join(OUT, 'abg-blur.jpg'), type: 'jpeg', quality: 90 });
  } catch (e) { log.push('ERR ' + e.message); }
  writeFileSync(join(OUT, 'log.txt'), log.concat(errs).join('\n')); await b.ctx.close().catch(() => {});
};
