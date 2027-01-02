/* Round 3 before and after: one scene per fault, same steps on both versions. */
import { writeFileSync } from 'node:fs';
export default async ({ boot, load, openAct, settle, OUT, MODE, W, H, CHROME_BITS, join }) => {
  const errs = [], log = []; const say = (...a) => { const s = a.join(' '); log.push(s); console.log(MODE, s); };
  let { page } = await boot(errs, 'home'); const mode = MODE; const size = (w, h) => page.setViewportSize({ width: w, height: h }).then(() => page.waitForTimeout(800));
  const shot = async (n) => { await page.evaluate(CHROME_BITS).catch(() => {}); await page.screenshot({ path: join(OUT, `${n}.jpg`), type: 'jpeg', quality: 84 }); await page.evaluate(() => document.getElementById('__uicbar')?.remove()); say('ok', n); };
  // press the front-most visible control whose text matches
  const tap = async (re, nth = 0) => { let ok = 0; for (let k = 0; k < 12 && !ok; k++) { if (k) await page.waitForTimeout(900); ok = await page.evaluate(([re, nth]) => { const R = new RegExp(re, 'i'); const l = [...document.querySelectorAll('button,a,[role=button],[role=tab],[data-act],li[tabindex],summary,label')].filter((e) => { const t = ((e.innerText || '') + ' ' + (e.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim(); if (!R.test(t)) return false; const r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false; if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; return true; }).filter((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + r.height / 2); return h && (e === h || e.contains(h)); }); const e = l[nth]; if (!e) return 0; e.scrollIntoView({ block: 'center' }); e.click(); return 1; }, [re, nth]); } if (!ok) say('NO CONTROL', re); await settle(page, 1000); return ok; };
  const route = async (a, ms = 1500) => { await page.evaluate((a) => SMD_openRoute(a), a); await settle(page, ms, 'homeV2'); };
  const scrollTo = (sel, y) => page.evaluate(([sel, y]) => { const e = document.querySelector(sel); if (!e) return 0; let p = e; while (p && !(p.scrollHeight > p.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; (p || document.scrollingElement).scrollTop = y; return 1; }, [sel, y]);
  const S = {
    'ipadl-light': { 
      'keyboard-antibiogram': async () => { await openAct(page, 'antibiogram'); await page.focus('.abg-search-input'); await size(1180, 422); await shot('keyboard-antibiogram'); await size(1180, 820); },
      'turn-icd': async () => { await openAct(page, 'icdsearch'); await tap('^E11$'); await tap('ketoacidosis'); await page.waitForTimeout(900); await size(820, 1180); await shot('turn-icd'); await size(1180, 820); },
      'drugs': async () => { await openAct(page, 'drugs'); await page.waitForTimeout(1500); await shot('drugs'); },
      'behind-search': async () => { await route('docs'); await route('search', 2500); await shot('behind-search'); },
      'behind-drugs': async () => { await route('docs'); await route('cases', 2500); await shot('behind-cases'); },
      'behind-interactions': async () => { await route('dosecalc'); await route('interactions', 6000); await shot('behind-interactions'); },
      'shared-case': async () => { await route('cases', 2000); await tap('Find shared case'); await shot('shared-case'); },
      'behind-recent': async () => { await route('cases', 2000); await tap('Recent Cases'); await page.waitForTimeout(900); await shot('behind-recent'); },
      'behind-start-case': async () => { await route('docs'); await route('reasoning', 3000); await shot('behind-start-case'); },
      'logbook': async () => { await openAct(page, 'pglog'); await page.waitForTimeout(1500); await shot('logbook'); },
      'icu-empty': async () => { await openAct(page, 'icu'); await page.waitForTimeout(2500); await shot('icu-empty'); } },
    'iprol-light': {
      'ward-list': async () => { await openAct(page, 'demoward'); await shot('ward-list'); },
      'electrolytes-labs': async () => { await openAct(page, 'electrolytes'); await tap('Add more lab values'); await shot('electrolytes-labs'); },
      'anatomotion': async () => { await openAct(page, 'anatomotion'); await page.waitForTimeout(900); await shot('anatomotion'); },
      'oncotree': async () => { await openAct(page, 'oncotree'); await shot('oncotree'); await tap('Lung Cancer'); await page.waitForTimeout(800); await shot('oncotree-step'); },
      'icu-settings': async () => { await openAct(page, 'icuboard'); await tap('^(Settings )?Unit settings|^Settings'); await shot('icu-settings'); },
      'icd-list': async () => { await openAct(page, 'icdsearch'); await tap('^E11$'); await shot('icd-list'); },
      'help': async () => { await openAct(page, 'menu'); await tap('^App tour'); await page.waitForTimeout(1200); await shot('help'); },
      'prep-home': async () => { await openAct(page, 'prephome'); await shot('prep-home'); },
      'osteon-tools': async () => { await openAct(page, 'osteon'); await tap('^Tools'); await shot('osteon-tools'); },
      'lessons': async () => { await openAct(page, 'ophthalmos'); await tap('^Learn'); await page.waitForTimeout(700); await page.evaluate(() => { const e = document.querySelector('.ln-find') || [...document.querySelectorAll('.ln-home *')].find((x) => /^Start here$/.test((x.innerText || '').trim()) && !/BUTTON/.test(x.tagName)); e && e.scrollIntoView({ block: 'start' }); let p = e; while (p && !(p.scrollHeight > p.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; if (p) p.scrollTop -= 90; }); await page.waitForTimeout(500); if (await page.$('.ln-find-in')) { await page.fill('.ln-find-in', 'retina'); await page.waitForTimeout(600); } await shot('lessons'); },
      'kb-list': async () => { await openAct(page, 'syndromes'); await page.waitForFunction(() => document.querySelectorAll('#kblibGrid .kblib-row').length > 4, null, { timeout: 15000 }).catch(() => {}); await page.evaluate(() => { const b = document.getElementById('sbrefBody'), g = document.getElementById('kblibGrid'); b.scrollTop += g.getBoundingClientRect().top - 150; }); await page.waitForTimeout(700); await shot('kb-list'); } },
    'iminil-dark': {
      'drug-dark': async () => { await openAct(page, 'drugs'); await tap('^Amiodarone'); await page.waitForTimeout(1200); await page.evaluate(() => { const e = document.querySelector('.gd-pearls') || document.querySelector('.gd-sev'); e && e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(700); await shot('drug-dark'); },
      'drug-dark-2': async () => { await openAct(page, 'drugs'); await tap('^Amiodarone'); await page.waitForTimeout(1200); await page.evaluate(() => { const e = document.querySelector('.gd-sev.red') || document.querySelector('.gd-sev'); e && e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(700); await shot('drug-dark-2'); },
      'anatoscale-dark': async () => { await openAct(page, 'atlas'); await tap('AnatoScale'); await page.waitForTimeout(4000); await shot('anatoscale-dark'); },
      'ecg-dark': async () => { await openAct(page, 'kxlearn'); await tap('ECG'); await page.waitForTimeout(600); await tap('lesson|Lesson', 0); await page.waitForTimeout(900); await shot('ecg-dark'); } },
    'split-light': {
      'maik-split': async () => { await openAct(page, 'askai'); await shot('maik-split'); },
      'lesson-split': async () => { await openAct(page, 'ophthalmos'); await tap('^Learn'); await shot('lesson-split'); },
      'lesson-split-2': async () => { await openAct(page, 'otos'); await tap('^Learn'); await shot('lesson-split-2'); } },
    'iminil-light': {
      'turn-settings': async () => { await openAct(page, 'settings'); await tap('^Profile'); await page.waitForTimeout(600); await size(744, 1133); await shot('turn-settings'); await size(1133, 744); },
      'keyboard-cme': async () => { await openAct(page, 'cme'); await tap('Log CME'); await page.evaluate(() => { const l = [...document.querySelectorAll('#cmeRoot textarea,#cmeRoot input')].filter((e) => e.offsetHeight > 20); const e = l.find((x) => x.tagName === 'TEXTAREA') || l[l.length - 1]; e.scrollIntoView({ block: 'end' }); e.focus(); }); await size(1133, 346); await page.waitForTimeout(700); await shot('keyboard-cme'); await size(1133, 744); } },
  }[mode] || {};
  for (const n of Object.keys(S)) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(n)) continue; try { await size(W, H); await load(page, false); await page.waitForTimeout(500); await S[n](); } catch (e) { say('FAILED', n, String(e.message).slice(0, 200)); await shot(n + '-failed').catch(() => {}); } }
  say('errs', JSON.stringify(errs.slice(0, 6))); writeFileSync(join(OUT, 'log.txt'), log.join('\n'));
};
