/* FASTUP 1.4 CSS split (smd_fastup_css, default OFF) in the real app (Playwright Chromium).
 *   For each screen (Home, ICU patient on three tabs, Knowledge Library, Insulin) every element's computed style
 *   (colour, font, box, display, position...) is the same with the flag on as off. With the flag on rules are set
 *   aside after launch, ICU tab switches spend less time in style recalc (4x CPU), and restoreAll() puts every rule
 *   back (sheet rule counts equal the flag-off ones).
 * USAGE: node test/run-fastup-css-ui.mjs   (serves the repo itself)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn } from 'node:child_process';
const port = 9006;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, new URL('../', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch(); const out = {};
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PROPS = ['display', 'position', 'color', 'background-color', 'background-image', 'font-family', 'font-size', 'font-weight', 'line-height',
  'padding-top', 'padding-left', 'margin-top', 'margin-left', 'border-top-width', 'border-top-color', 'border-radius', 'opacity', 'transform',
  'box-shadow', 'flex-direction', 'gap', 'text-align', 'visibility', 'z-index', 'overflow-x', 'grid-template-columns'];
function seed() {
  const now = Date.now(), v = [], tr = [];
  for (let i = 0; i < 48; i++) v.push({ ts: now - i * 3600e3, hr: 90 + i % 10, sbp: 110, dbp: 70, map: 83, rr: 20, spo2: 95, temp: 37.8, uop: 40, lactate: 2.1 });
  for (let i = 0; i < 20; i++) tr.push({ ts: now - i * 6 * 3600e3, na: 138, k: 4.1, creat: 1.4 + i * 0.02, hb: 10, wbc: 14, plt: 180 });
  window.__seed = { patient: { name: 'Test', age: 60, sex: 'M', weightKg: 70, diagnosis: 'Sepsis' }, vitals: v,
    labs: { recent: { na: 138, k: 4.1, cl: 100, hco3: 20, creat: 1.6, glu: 180, hb: 10, wbc: 14, plt: 180, inr: 1.3, alb: 3 }, trends: tr },
    abg: { ts: now, ph: 7.31, paco2: 34, pao2: 80, hco3: 17, fio2: 0.4, lactate: 2.4 }, ventilator: { mode: 'VC', fio2: 0.4, peep: 8, tv: 450, rr: 18 },
    infusions: [{ drug: 'Noradrenaline', dose: 0.1, unit: 'mcg/kg/min' }] };
}
async function fp(p, rootSel) {
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 50))));
  return p.evaluate(([sel, props]) => {
    const root = document.querySelector(sel); if (!root) return { n: 0, sig: [] };
    const anims = document.getAnimations(); anims.forEach(a => { try { a.pause(); a.currentTime = 0; } catch (e) {} });   // compare at rest, not mid-pulse
    const els = [root, ...root.getElementsByTagName('*')].filter(e => !e.closest('script,style,svg defs,#hrfBanner'));   // the Home banner flips faces on a timer
    const sig = els.map(e => { const cs = getComputedStyle(e); return e.tagName + '.' + (typeof e.className === 'string' ? e.className.replace(/\bhv-still\b/, '').trim() : '') + '|' + props.map(k => cs.getPropertyValue(k)).join('|'); });   // hv-still: Home's idle-animation state, set by a timer
    anims.forEach(a => { try { a.play(); } catch (e) {} });
    return { n: els.length, sig };
  }, [rootSel, PROPS]);
}
const click = (p, act) => p.evaluate(a => { const e = [...document.querySelectorAll('[data-icu-act="' + a + '"]')].find(x => x.getClientRects().length); if (e) e.click(); return !!e; }, act);
try {
  for (const on of [0, 1]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(seed);
    const p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto(`http://localhost:${port}/index.html?icugroups=0&fastupcss=${on}`, { waitUntil: 'load', timeout: 300000 });
    if (on) await p.waitForFunction(() => window.SMD_FASTUP_CSS && SMD_FASTUP_CSS.stats.parked > 0 && !SMD_FASTUP_CSS.busy(), null, { timeout: 90000 });
    else await p.waitForTimeout(9000);
    await p.evaluate(() => ['introPoster', 'splash', 'accountGate', 'introOverlay', 'smdBootSplash', 'disclaimerModal'].forEach(k => document.getElementById(k)?.remove()));
    await p.waitForTimeout(800);
    const R = out[on] = { fp: {} };
    R.parked = await p.evaluate(() => window.SMD_FASTUP_CSS ? SMD_FASTUP_CSS.parked() : 0);
    R.fp.home = await fp(p, '#homeV2');
    // ICU: admit, load the seeded patient, three tabs
    await p.evaluate(() => ICU.open()); await p.waitForTimeout(1200);
    await click(p, 'icuadmit'); await p.waitForTimeout(800);
    await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(e => e.offsetParent && /^Skip for now/.test(e.textContent.trim())); b && b.click(); });
    await p.waitForTimeout(800);
    await p.evaluate(() => { const S = window.ICU_STATE, R = window.__seed; ['patient', 'vitals', 'labs', 'abg', 'ventilator', 'infusions'].forEach(k => { S[k] = R[k]; }); });
    await p.waitForTimeout(1200);
    await click(p, 'openpt:cur'); await p.waitForTimeout(1200);
    for (const a of ['tab:overview', 'ws:monitoring', 'ws:careplan']) { await click(p, a); await p.waitForTimeout(900); R.fp['icu ' + a] = await fp(p, '#icuRoot'); }
    // style recalc over four tab switches at 4x
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const ev = []; cdp.on('Tracing.dataCollected', d => ev.push(...d.value)); const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
    for (const a of ['ws:monitoring', 'tab:overview', 'ws:careplan', 'tab:rounds']) { await click(p, a); await p.waitForTimeout(700); }
    await cdp.send('Tracing.end'); await done; await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    R.recalc = Math.round(ev.filter(e => e.ph === 'X' && e.name === 'UpdateLayoutTree').reduce((s, e) => s + e.dur, 0) / 1000);
    await p.evaluate(() => { try { ICU.close(); } catch (e) {} }); await p.waitForTimeout(600);
    await p.evaluate(() => SMD_KB.open()); await p.waitForTimeout(2500);
    R.fp.library = await fp(p, '#sbrefOverlay');
    await p.evaluate(() => { try { SB.closeRef && SB.closeRef(); } catch (e) {} const o = document.getElementById('sbrefOverlay'); if (o) o.classList.remove('open'); });
    await p.evaluate(() => INSULIN.open()); await p.waitForTimeout(3000);
    R.fp.insulin = await fp(p, '#insScreen');
    if (on) { R.before = await p.evaluate(() => SMD_FASTUP_CSS.parked()); await p.evaluate(() => SMD_FASTUP_CSS.restoreAll()); }
    R.rules = await p.evaluate(() => [...document.styleSheets].filter(s => s.href && s.ownerNode && s.ownerNode.nodeName === 'LINK' && !/fastup|smdNoBlur/.test(s.href)).map(s => { try { return s.cssRules.length; } catch (e) { return -1; } }).reduce((a, c) => a + c, 0));
    R.stats = await p.evaluate(() => window.SMD_FASTUP_CSS ? JSON.stringify(SMD_FASTUP_CSS.stats) : '');
    console.log('  fastupcss=' + on, 'parked at start', R.parked, 'recalc', R.recalc, 'ms', 'rules', R.rules, R.stats, Object.entries(R.fp).map(([k, v]) => k + ':' + v.n).join(' '));
    await ctx.close();
  }
  const A = out[0], B = out[1];
  ok(B.parked > 1000, `flag on: ${B.parked} rules set aside after launch`);
  ok(A.parked === 0, 'flag off: nothing set aside');
  const st = JSON.parse(B.stats);
  ok(st.maxSlice <= 40, `set aside in ${st.slices} idle slices, longest ${st.maxSlice} ms (no long task)`);
  for (const k of Object.keys(A.fp)) {
    const x = A.fp[k], y = B.fp[k];
    let diff = -1; if (x.n === y.n) diff = x.sig.findIndex((s, i) => s !== y.sig[i]);
    ok(x.n > 5 && x.n === y.n && diff < 0, `${k}: same computed style on all ${x.n} elements` + (diff >= 0 ? ` (first difference: ${x.sig[diff].split('|').map((v, i) => v === y.sig[diff].split('|')[i] ? '' : (i ? PROPS[i - 1] : 'el') + ': ' + v + ' -> ' + y.sig[diff].split('|')[i]).filter(Boolean).join('; ')} on ${x.sig[diff].split('|')[0]})` : x.n !== y.n ? ` (element count ${x.n} vs ${y.n})` : ''));
  }
  ok(B.recalc < A.recalc, `ICU tab switches, style recalc at 4x: ${B.recalc} ms on vs ${A.recalc} ms off`);
  ok(B.rules === A.rules, `restoreAll: every rule back (${B.rules} vs ${A.rules})`);
} catch (e) { console.log('ERROR ' + e.message); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
