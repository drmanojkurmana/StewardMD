// Runs one working example at a time inside the sheet. mount() returns { stop, show } and calls hooks.touch / hooks.done.
import { TRY } from './tries.js'; import { live } from './kit.js'; import { LAB } from './labs.js';
export const hasTry = n => !!TRY[n] || !!LAB[n];
export function mount(root, name, foot, hooks) {
  if (LAB[name]) return LAB[name](root, foot, hooks);
  const d = TRY[name], s = {}, tm = new Set(); let dead = false, playing = false, told = false, ft = 0; const fin = ms => { if (told) return; clearTimeout(ft); ft = setTimeout(() => { if (dead || told || !s.done) return; told = true; hooks.done(); }, ms); }; // the way on shows once the result has been read, never under a moving finger
  const e = { later: (f, ms) => { const t = setTimeout(() => { tm.delete(t); if (!dead) f(); }, ms); tm.add(t); }, draw: () => { draw(); if (s.done && !told) { hooks.touch(true); fin(700); } hooks.size(); } };
  Object.keys(live).forEach(k => delete live[k]);
  root.innerHTML = `<p class="sit">${d.w}</p><div class="wid"></div><div class="out" role="status"></div><p class="src">${d.src}</p>${foot}`;
  const W = root.querySelector('.wid'), O = root.querySelector('.out');
  function out() { const r = d.res(s); O.innerHTML = r ? `<b class="${r.tone || ''}">${r.t}</b><p>${r.s || ''}</p>` : ''; O.classList.toggle('has', !!r); d.live && d.live(s); }
  function draw() { const f = document.activeElement, key = W.contains(f) && f.dataset ? [f.dataset.t, f.dataset.v] : null, pos = key && f.selectionStart; W.innerHTML = d.ui(s); if (!s.t || d.hint) { const h = d.hint ? d.hint(s, W) : W.querySelector('button,input[type=range],.hit,.scope'); h && h.classList.add('hint'); } if (key) { const n = [...W.querySelectorAll('[data-t]')].find(x => x.dataset.t === key[0] && (x.dataset.v ?? '') === (key[1] ?? '')); if (n) { n.focus({ preventScroll: true }); if (n.type === 'search') n.setSelectionRange(pos, pos); } } out(); }
  function act(k, v) { const was = s.done; s.t = 1; d.on(s, k, v, e); hooks.touch(!was && s.done); if (s.done) fin(k === 'pad' || W.querySelector(`input[data-t="${k}"]`) ? 1100 : 800); const el = W.querySelector(`input[type=range][data-t="${k}"]`); if (el && !d.redraw) { el.value = v; el.previousElementSibling.querySelector('b').textContent = v + el.dataset.u; W.querySelectorAll('.hint').forEach(x => x.classList.remove('hint')); out(); } else if (el) { const a = W.querySelector('.art'), t = document.createElement('div'); t.innerHTML = d.ui(s); a.replaceWith(t.querySelector('.art')); el.value = v; el.previousElementSibling.querySelector('b').textContent = v + el.dataset.u; W.querySelectorAll('.hint').forEach(x => x.classList.remove('hint')); out(); } else draw(); hooks.size(); }
  const onClick = ev => { const b = ev.target.closest('button[data-t]'); if (b && !b.disabled) { act(b.dataset.t, b.dataset.v); return; } const h = ev.target.closest('.hit'); if (h && !s.done) { const r = h.getBoundingClientRect(); act('hit', `${((ev.clientX - r.left) / r.width * 100).toFixed(1)},${((ev.clientY - r.top) / r.height * 100).toFixed(1)}`); } };
  const onInput = ev => { const t = ev.target.dataset.t; if (t) act(t, ev.target.value); };
  // the scope: drag moves the view, not the page
  let g = null; const down = ev => { const p = ev.target.closest('.scope'); if (!p || s.g) return; g = { x: ev.clientX, y: ev.clientY, sx: s.x ?? 26, sy: s.y ?? -20 }; root.setPointerCapture?.(ev.pointerId); }, move = ev => { if (!g) return; const c = v => Math.max(-34, Math.min(34, v)); act('pad', `${c(g.sx + (ev.clientX - g.x) * .5).toFixed(1)},${c(g.sy + (ev.clientY - g.y) * .5).toFixed(1)}`); }, up = () => { g = null; };
  W.addEventListener('click', onClick); W.addEventListener('input', onInput); W.addEventListener('pointerdown', down); root.addEventListener('pointermove', move); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    draw();
  return { state: s, act,
    // "Show me": plays the example by itself
    show(ms = 900) { if (playing) return; playing = true; for (const k of Object.keys(s)) delete s[k]; draw(); d.auto.forEach(([k, v], i) => e.later(() => { act(k, v); if (i === d.auto.length - 1) playing = false; }, ms * (i + .5))); },
    finish() { d.auto.forEach(([k, v]) => act(k, v)); },
    stop() { dead = true; clearTimeout(ft); tm.forEach(clearTimeout); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up); Object.keys(live).forEach(k => delete live[k]); } };
}
