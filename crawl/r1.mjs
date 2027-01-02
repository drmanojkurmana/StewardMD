/* PrepReels on its own screen: the video's size in its box, and whether it starts by itself. Headers as Cloudflare sends them. */
import { writeFileSync, readFileSync } from 'node:fs';
export default async ({ boot, load, settle, OUT, MODE, CHROME_BITS, join }) => {
  const errs = [], log = []; const say = (...a) => { const s = a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); log.push(s); console.log(MODE, s); };
  const APP = process.env.APP; const { ctx, page } = await boot(errs, 'prephome');
  const shot = async (n) => { await page.evaluate(CHROME_BITS).catch(() => {}); await page.screenshot({ path: join(OUT, `${n}.jpg`), type: 'jpeg', quality: 88 }); await page.evaluate(() => document.getElementById('__uicbar')?.remove()); };
  try {
    const rules = []; let cur = null; for (const l of readFileSync(join(APP, '_headers'), 'utf8').split('\n')) { if (/^\s*(#|$)/.test(l)) continue; if (/^\S/.test(l)) rules.push(cur = { p: l.trim(), set: [], un: [] }); else if (/^\s*!/.test(l)) cur.un.push(l.replace(/^\s*!\s*/, '').trim().toLowerCase()); else { const k = l.indexOf(':'); cur.set.push([l.slice(0, k).trim().toLowerCase(), l.slice(k + 1).trim()]); } }
    const hd = {}; for (const r of rules) { if (!new RegExp('^' + r.p.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$').test('/_site/yt')) continue; r.un.forEach((k) => delete hd[k]); r.set.forEach(([k, v]) => { hd[k] = hd[k] ? hd[k] + ', ' + v : v; }); }
    await load(page, false); const origin = new URL(page.url()).origin;
    for (const k of Object.keys(hd)) if (!/^(content-security-policy|permissions-policy|referrer-policy|x-frame-options)$/.test(k)) delete hd[k];
    hd['content-security-policy'] = hd['content-security-policy'].replace(/capacitor:/g, origin); say('headers', hd);
    await ctx.route('https://stewardmd.in/_site/yt**', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: hd, body: readFileSync(join(APP, '_site/yt.html'), 'utf8') }));
    await ctx.route(/https:\/\/([a-z0-9-]+\.)*(youtube\.com|ytimg\.com|googlevideo\.com|ggpht\.com)\//, (r) => r.continue());
    await ctx.route('**/clinix/media/manifest.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"media":{}}' }));
    await page.evaluate(() => { try { localStorage.setItem('smd_prep_medigram', '1'); } catch (e) {} });
    await page.waitForFunction(() => window.PREP || window.SMD_openRoute, null, { timeout: 20000 }); await page.evaluate(() => { if (window.PREP && PREP.open) PREP.open(); else SMD_openRoute('prep'); });
    await page.waitForFunction(() => window.PREP_MEDIGRAM && window.PREP_MG_VIDEOS && document.querySelector('[data-act="mg-open"]'), null, { timeout: 30000 });
    await page.evaluate(() => { const v = PREP_MG_VIDEOS.filter((x) => x[0] === 'Bq4gdno-fVU'); PREP_MG_VIDEOS.length = 0; v.forEach((x) => PREP_MG_VIDEOS.push(x)); });
    await page.evaluate(() => document.querySelector('[data-act="mg-open"]').click()); await page.waitForSelector('#pnMgFeed .vf-c', { timeout: 30000 });
    say('cards', await page.evaluate(() => [...document.querySelectorAll('#pnMgFeed .vf-c')].map((c) => c.className.replace(/vf-c |pn-mg-c ?/g, '').trim() || '?').join(',')));
    await page.waitForSelector('#pnMgFeed .pn-mg-vid', { timeout: 20000, state: 'attached' });
    await page.evaluate(() => { const b = document.getElementById('pnMgFeed'), c = b.querySelector('.pn-mg-vid'); b.scrollTop += c.getBoundingClientRect().top - b.getBoundingClientRect().top; });
    const look = () => page.evaluate(() => { const h = document.querySelector('#pnMgFeed .pn-mg-vid .pn-mg-frame'), f = h.querySelector('iframe'), l = PREP_MG_MEDIA.current(); const b = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }; return { box: b(h), frame: b(f), zoom: f && f.style.zoom, allow: f && f.allow, htmlZoom: document.documentElement.style.zoom, dpr: devicePixelRatio, cls: h.className, state: l && l.state, muted: l && l.muted, acts: [...document.querySelectorAll('#pnMgFeed .pn-mg-vid .pn-mg-acts2 button')].map((x) => x.innerText.trim()) }; });
    for (const t of [600, 3000, 4000, 8000]) { await page.waitForTimeout(t); say('after', t, await look()); await shot('r1-' + t); }
    await page.evaluate(() => document.querySelector('#pnMgFeed .pn-mg-vid [data-act="mg-fs"]')?.click()); await page.waitForTimeout(900); say('full screen', await look()); await shot('r1-full'); await page.evaluate(() => document.querySelector('#pnMgFeed .pn-mg-vid [data-act="mg-fs"]')?.click()); await page.waitForTimeout(600); say('back', await look()); await shot('r1-back');
    for (const f of page.frames()) if (/youtube\.com\/embed/.test(f.url())) say('player', await f.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, text: document.body.innerText.slice(0, 160), autoplay: document.featurePolicy ? document.featurePolicy.allowsFeature('autoplay') : null, url: location.search })).catch(String));
  } catch (e) { say('FAILED', String(e).slice(0, 500)); await shot('failed').catch(() => {}); }
  say('errs', errs.slice(0, 8)); writeFileSync(join(OUT, 'log.txt'), log.join('\n')); await ctx.close();
};
