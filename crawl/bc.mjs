/* BugCompass Start war: put drugs in the cart, drag the swords with a real finger, and see whether the prescription opens. */
export default async ({ boot, load, openAct, settle, OUT, MODE, W, H, CHROME_BITS, join }) => {
  const errs = []; const { ctx, page } = await boot(errs, 'antibiogram'); const cdp = await ctx.newCDPSession(page);
  const shot = async (n) => { await page.evaluate(CHROME_BITS).catch(() => {}); await page.screenshot({ path: join(OUT, `bc-${n}.jpg`), type: 'jpeg', quality: 80 }); await page.evaluate(() => document.getElementById('__uicbar')?.remove()); };
  const start = async (cart) => {
    await load(page); await openAct(page, 'antibiogram');
    await page.evaluate(() => { const t = document.querySelector('.abg-tab[data-tab="compass"]'); t && t.click(); }); await settle(page, 1200);
    await page.evaluate((c) => { const s = window.BC_UI && window.BC_UI._state; if (!s) return; s.introOpen = false; s.cart = c; s.screen = 'battle'; s.door = 'armoury'; document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('.abg-tab[data-tab="compass"]').click(); }, cart); await settle(page, 1000);
  };
  const info = () => page.evaluate(() => { const b = document.querySelector('.bc-swipe'); if (!b) return { none: true, keys: window.BC_UI && Object.keys(window.BC_UI._state || {}).length, txt: (document.querySelector('#abgBody') || document.body).innerText.slice(0, 200) }; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), t = b.querySelector('.bc-swipe-thumb').getBoundingClientRect(); const ta = []; for (let e = b; e; e = e.parentElement) ta.push((e.id || String(e.className).split(' ')[0] || e.tagName) + ':' + getComputedStyle(e).touchAction + ':' + getComputedStyle(e).overflowX); const h = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); return { b: [r.left, r.top, r.width, r.height].map(Math.round), t: [t.left, t.top, t.width, t.height].map(Math.round), hit: h && (h.className.baseVal ?? h.className), ta: ta.slice(0, 8).join(' '), html: document.documentElement.className.slice(0, 200) }; });
  const ids = await (async () => { await load(page); await openAct(page, 'antibiogram'); return page.evaluate(() => { const s = window.BC_SAFETY; const m = s && (s.META || s._META || s.DRUGS); return { api: s ? Object.keys(s).slice(0, 40) : null, ui: window.BC_UI ? Object.keys(window.BC_UI) : null, n: m ? Object.keys(m).slice(0, 12) : null }; }); })();
  console.log(MODE, 'ids', JSON.stringify(ids));
  const CART = (process.env.CART || 'piptazo,vancomycin').split(',');
  await start(CART); let i = await info(); console.log(MODE, 'info', JSON.stringify(i)); await shot('ready'); if (i.none) { await ctx.close(); return; }
  for (const f of [0.35, 0.5, 0.65, 0.8, 1]) {
    await start(CART); i = await info(); await page.waitForTimeout(300); i = await info();
    await page.evaluate(() => { window.__ev = []; ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'click'].forEach((t) => document.addEventListener(t, (e) => { const l = window.__ev; if (l.length && l[l.length - 1].startsWith(t + ' ')) return; l.push(t + ' ' + (e.cancelable ? 'c' : '-')); }, true)); });
    const x = i.t[0] + i.t[2] / 2, y = i.t[1] + i.t[3] / 2, d = i.b[2] * f - (f === 1 ? i.t[2] : 0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 20; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + d * k / 20, y: y + Math.sin(k) * 3 }] }); await page.waitForTimeout(16); if (k === 12 && f === 0.8) await shot('drag'); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(2200);
    const r = await page.evaluate(() => ({ rx: !!document.querySelector('dialog[open]'), rxId: [...document.querySelectorAll('dialog[open]')].map((d) => d.id + '.' + d.className).join(), ev: window.__ev.join(',') }));
    console.log(MODE, 'drag', f, Math.round(d) + 'px', JSON.stringify(r)); if (r.rx) await shot('rx-' + f);
  }
  // A thumb-sized drag in px, a quick flick, two taps, then the prescription screen itself.
  const drag = async (d, steps, gap) => { await start(CART); i = await info(); await page.waitForTimeout(300); i = await info(); const x = i.t[0] + 26, y = i.t[1] + 26;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= steps; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + d * k / steps, y: y + k / 2 }] }); await page.waitForTimeout(gap); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(2200); return page.evaluate(() => !!document.querySelector('dialog[open]')); };
  console.log(MODE, 'px60', await drag(60, 10, 30), 'px240', await drag(240, 20, 16), 'flick130', await drag(130, 6, 8));
  await start(CART); i = await info(); const tap = () => page.touchscreen.tap(i.b[0] + i.b[2] / 2, i.b[1] + i.b[3] / 2);
  await tap(); await page.waitForTimeout(700); await shot('hint'); const one = await page.evaluate(() => !!document.querySelector('dialog[open]')); await tap(); await page.waitForTimeout(2200);
  console.log(MODE, 'tap once', one, 'twice', await page.evaluate(() => !!document.querySelector('dialog[open]')));
  const dlg = () => page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.id + '|' + d.innerText.slice(0, 90).replace(/\s+/g, ' ')).join(' ## '));
  const btns = await page.evaluate(() => { const d = document.querySelector('#bcRxDlg'); return d ? [...d.querySelectorAll('button,[role=button]')].map((b) => (b.getAttribute('data-rx') || b.getAttribute('data-act') || '') + ':' + (b.getAttribute('aria-label') || b.innerText).slice(0, 30).replace(/\s+/g, ' ')) : 0; });
  console.log(MODE, 'rx buttons', JSON.stringify(btns));
  for (let n = 0; n < (btns ? btns.length : 0) && n < 16; n++) {
    const r = await page.evaluate((n) => { const d = document.querySelector('#bcRxDlg'); if (!d || !d.open) return 'closed'; const b = [...d.querySelectorAll('button,[role=button]')][n]; if (!b) return 'gone'; window.__h0 = document.body.innerHTML.length + ':' + d.innerHTML; const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, n: (b.getAttribute('aria-label') || b.innerText).slice(0, 30) }; }, n);
    if (!r.x) { console.log(MODE, 'rx', n, r); await start(CART); await page.evaluate((c) => window.BC_RX.open({ drugs: c }), CART); await page.waitForTimeout(800); continue; }
    await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(900);
    const ch = await page.evaluate(() => { const d = document.querySelector('#bcRxDlg'); return (document.body.innerHTML.length + ':' + (d ? d.innerHTML : '')) !== window.__h0; });
    console.log(MODE, 'rx', n, JSON.stringify(r.n), 'changed', ch, '=>', (await dlg()).slice(0, 260)); await shot('rxb-' + n);
    await page.evaluate(() => { [...document.querySelectorAll('dialog[open]')].reverse().forEach((d) => { if (d.id !== 'bcRxDlg') d.close(); }); });
  }
  console.log(MODE, 'errors', JSON.stringify(errs.slice(0, 8))); await ctx.close();
};
