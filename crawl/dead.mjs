/* Dead controls: on each module's first screen, touch every visible control with a real finger tap and note the ones after which nothing at all changes. */
import { writeFileSync } from 'node:fs';
const LIST = `(${function () {
  const W = innerWidth, H = innerHeight, out = [], seen = new Set(); window.__dc = [];
  const vis = (e) => !e.checkVisibility || e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=switch],[role=menuitem],[onclick],[data-act],summary,input[type=checkbox],input[type=radio]').forEach((e) => {
    if (e.disabled || e.getAttribute('aria-disabled') === 'true' || !vis(e)) return; const r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return;
    const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 1 || y < 1 || x > W - 1 || y > H - 1) return;
    const h = document.elementFromPoint(x, y); if (!h) return; if (!(e === h || e.contains(h) || h.closest('label,button,a,[role=button]') === e)) return; if (h !== e) { const inner = h.closest('button,a[href],[role=button],[role=tab],input'); if (inner && inner !== e && e.contains(inner)) return; }
    const on = e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') && e.getAttribute('aria-current') !== 'false' || e.getAttribute('aria-pressed') === 'true' || /(^|[\s_-])(on|active|sel|selected|current|is-on)($|\s)/.test(String(e.className && e.className.baseVal === undefined ? e.className : ''));
    const label = (e.getAttribute('aria-label') || e.innerText || e.title || e.id || e.className || '').toString().replace(/\s+/g, ' ').trim().slice(0, 60); const sel = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    window.__dc.push(e); out.push({ i: window.__dc.length - 1, x, y, label, sel, on, key: sel + '|' + label });
  }); return out;
}})()`;
const WATCH = `(${function () {
  if (window.__mo) window.__mo.disconnect(); window.__mut = new Map(); window.__ext = []; window.__phase = 0;
  const key = (m) => { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; return t; };
  window.__base = new Set(); window.__new = [];
  window.__mo = new MutationObserver((l) => { for (const m of l) { const t = key(m), k = m.type + (m.attributeName || ''); if (window.__phase === 0) { let s = window.__mut.get(t); if (!s) window.__mut.set(t, s = new Set()); s.add(k); } else { const s = window.__mut.get(t); if (s && s.has(k)) continue; if (m.type === 'attributes' && m.oldValue === m.target.getAttribute(m.attributeName)) continue; window.__new.push((t ? t.tagName + '.' + String(t.className).slice(0, 30) : '?') + ':' + k); } } });
  window.__mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true });
  if (!window.__wrapped) { window.__wrapped = 1; const x = (n) => (...a) => { window.__ext.push(n); }; const wo = window.open; window.open = (...a) => { window.__ext.push('open'); return null; };
    try { const f = window.fetch; window.fetch = function (...a) { window.__ext.push('fetch'); return f.apply(this, a); }; } catch (e) {}
    ['alert', 'confirm', 'prompt', 'print'].forEach((n) => { try { window[n] = x(n); } catch (e) {} });
    try { const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__ext.push('play'); return p.apply(this, arguments); }; } catch (e) {}
    try { const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { window.__ext.push('inputclick'); return c.apply(this, arguments); }; } catch (e) {}
    try { const s = window.speechSynthesis; s && (s.speak = x('speak')); } catch (e) {}
    try { const ac = (window.AudioContext || window.webkitAudioContext).prototype, co = ac.createOscillator; ac.createOscillator = function () { window.__ext.push('audio'); return co.apply(this, arguments); }; } catch (e) {}
    try { navigator.vibrate = () => true; } catch (e) {} document.addEventListener('scroll', () => { if (window.__phase) window.__ext.push('scroll'); }, true); document.addEventListener('focusin', (e) => { if (window.__phase && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) window.__ext.push('focus'); }, true);
    document.addEventListener('change', () => { if (window.__phase) window.__ext.push('change'); }, true); }
}})()`;
export default async ({ boot, load, openAct, settle, OUT, MODE, acts, join }) => {
  const T0 = Date.now(), BUD = +(process.env.BUDGET || 1300) * 1000, res = []; const q = acts.filter((a) => a !== 'welcome'); const CAP = +(process.env.CAP || 30);
  const one = async (act) => {
    const errs = []; const { ctx, page } = await boot(errs, act); const t0 = Date.now(); let nav = 0; page.on('framenavigated', (f) => { if (f === page.mainFrame()) nav++; }); page.on('filechooser', () => { nav++; }); page.on('popup', (p) => { nav++; p.close().catch(() => {}); });
    const cdp = await ctx.newCDPSession(page); let fresh = false, n = 0; const dead = []; const done = new Set();
    const open = async () => { await load(page, false); await openAct(page, act); await page.waitForTimeout(500); fresh = true; };
    try {
      await open(); const all = await page.evaluate(LIST); const sig0 = all.map((c) => c.key).join('~');
      for (const c0 of all.slice(0, CAP)) {
        if (done.has(c0.key) || Date.now() - T0 > BUD || Date.now() - t0 > 200000) continue; done.add(c0.key);
        let list = await page.evaluate(LIST).catch(() => []); if (!fresh || list.map((c) => c.key).join('~') !== sig0) { await open(); list = await page.evaluate(LIST); }
        const c = list.find((z) => z.key === c0.key); if (!c) continue;
        const tap = async () => { await page.evaluate(WATCH); await page.waitForTimeout(700); await page.evaluate(() => { window.__phase = 1; }); nav = 0; errs.length = 0;
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] }); await page.waitForTimeout(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await page.waitForTimeout(900); return page.evaluate(() => ({ n: window.__new.length, e: window.__ext.slice(0, 5), s: window.__new.slice(0, 3) })).catch(() => ({ n: 99, e: ['nav'], s: [] })); };
        let r = await tap(); n++; const nothing = (r) => r.n === 0 && !r.e.length && !nav;
        if (nothing(r)) { const e1 = errs.slice(); await open(); const l2 = await page.evaluate(LIST); const c2 = l2.find((z) => z.key === c0.key); if (c2) { c.x = c2.x; c.y = c2.y; r = await tap(); if (nothing(r)) dead.push({ label: c.label, sel: c.sel, on: c.on, errs: e1.concat(errs).slice(0, 2) }); } }
        else if (errs.length) dead.push({ label: c.label, sel: c.sel, throws: errs.slice(0, 2), on: c.on });
        fresh = nothing(r);
      }
      res.push({ act, controls: all.length, tried: n, dead });
      console.log(MODE, act, 'tried', n, 'of', all.length, 'dead', JSON.stringify(dead.filter((d) => !d.on)));
    } catch (e) { res.push({ act, failed: String(e.message).slice(0, 200), dead }); console.log(MODE, act, 'FAILED', e.message.slice(0, 200)); }
    await ctx.close().catch(() => {});
  };
  await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
  writeFileSync(join(OUT, `dead-${(process.env.SHARD || '0/1').split('/')[0]}.json`), JSON.stringify(res));
};
