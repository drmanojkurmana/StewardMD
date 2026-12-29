// The app's own labs, played inside the sheet: not a copy and not a quiz. Neûron: neuron-loader.js brings the real Lesion Lab (its brain, its patient, its
// rules for which sign follows which lesion). Nothing medical is written here: every sign, name and question comes from those files.
import { hap } from './touch.js'; import { REAL, real, before } from './own-tools.js';
const add = (u, m) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => no(new Error(u)); document.head.append(s); });
let nr = null, bm = null;
const BRAIN = '/neuron-brain.mjs', calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
// called early, while the tool's moment is told, so the lab is there when the doctor arrives
export const LAB = { 'Neûron': neuron }; for (const n in REAL) if (!REAL[n].wip || window.WIP) LAB[n] = (root, foot, hooks) => real(REAL[n], root, foot, hooks);
export function early(n) { if (REAL[n]?.wip && !window.WIP) return; if (REAL[n]) { before(REAL[n]); return REAL[n].load().catch(e => console.warn(e)); } if (n !== 'Neûron') return; nr ||= (window.NEURON_LOADER ? Promise.resolve() : add('/neuron-loader.js')).then(() => window.NEURON_LOADER.load()).then(() => { if (!window.NEURON?._labs?.words) throw new Error('no lab'); }); nr.catch(() => { nr = null; }); bm ||= import(BRAIN); bm.catch(() => { bm = null; }); return Promise.all([nr, bm]); }

function neuron(root, foot, hooks) {
  let dead = false, B = null, timers = [], n = 0, taps = 0, seen = {}, told = 0; const later = (f, ms) => timers.push(setTimeout(() => dead || f(), ms));
  root.innerHTML = `<p class="sit">Opening the Lesion Lab</p><p class="lt"></p><div class="lab wait"><div id="smdNeuron"><div class="lb"></div><div class="lp"><div class="lf"></div><q class="lq" hidden></q></div></div><p class="ask"></p><ul class="sg" role="status"><li class="mo">No signs yet.</li></ul></div><p class="src"></p>${foot}`;
  const $ = q => root.querySelector(q), sit = $('.sit'), lab = $('.lab'), fig = $('.lf'), ask = $('.ask'), sg = $('.sg'), q = $('.lq'), tag = $('.lt');
  const M = () => window.NEURON_MODELS.lesion, PT = () => window.NEURON_PATIENT, tr = x => window.NEURON._internal.t(x);
  // the figures and what the examiner asks: the plans of the Lesion Lab
  const RL = [{ en: 'Right', hi: 'दायाँ' }, { en: 'Left', hi: 'बायाँ' }], who = 'man';
  function limbs(X, t) { const PS = PT().state, st = PS.power(X, t), z = PS.power(M().normal(), t), zero = { R: 0, L: 0 }, bed = t === 'legs';
    return { who: who + '-exam', kind: 'power' + t, cls: 'np-wide', prop: bed ? 'couch' : 'stool', st, from: bed ? { legs: { out: st.legs.out, drop: zero } } : { arms: { out: st.arms.out, palm: 'up', drop: zero } }, sec: 2.2,
      views: [{ cam: bed ? { on: ['crown', 'foot', 'toe3-3', 'wrist'], dir: [.55, .42, 1], all: [st, z] } : { on: ['crown', 'lowerarm01', 'wrist', 'finger3-3', 'lowerleg01'], dir: [1, .42, .62], all: [st, z] }, label: 'The patient', rl: bed ? null : RL }] }; }
  function face(X, act) { const PS = PT().state; return { who, kind: 'face', cls: 'np-face', st: PS.full({ face: PS.face(X, act), eyes: PS.eyes(X, M().eyes(X, 'C')) }), views: [{ cam: 'face', label: 'The face of the patient', rl: RL }] }; }
  function show(plan, say) { fig.innerHTML = PT().box(plan, ''); fig.classList.remove('flat'); PT().mount(); ask.textContent = say; }
  // the parts of the examination that this lesion changes, the one that shows most first
  function scenes(X) { const S = [], weak = m => ['R', 'L'].some(s => X.power[s][m] < 4), O = X.other;
    if (weak('shoulderAbd')) S.push(() => show(limbs(X, 'arms'), 'You ask for both arms out, palms up, with the eyes shut.')); else if (weak('hipFlex')) S.push(() => show(limbs(X, 'legs'), 'You ask for both legs up.'));
    if (X.face.R !== 'none' || X.face.L !== 'none') S.push(() => show(face(X, 'teeth'), 'You ask to see the teeth.'));
    if (X.fields.R.length || X.fields.L.length) S.push(() => { PT().free(); fig.classList.add('flat'); fig.innerHTML = '<div class="nl-fl">' + window.NEURON_LESION_ART.fields(X, { R: 'Right eye', L: 'Left eye', label: 'What each eye still sees' }) + '</div>'; ask.textContent = 'What each eye still sees. The dark part is lost.'; });
    if (!S.length) S.push(() => show(face(X, 'rest'), 'You examine the patient.'));
    const w = O.includes('broca') ? '"Water... me... water."' : O.includes('wernicke') ? '"The table went blue for the running, you know, all of them."' : ''; q.hidden = !w; q.textContent = w; return S; } // the two lines are the Lesion Lab's own
  function cut(x) {
    const m = M(); if (dead || !m.SPOTS[x.spot]) return; timers.forEach(clearTimeout); timers = []; hap('heavy'); lab.classList.add('hit'); root.classList.add('labhit');
    B.show({ level: 'cortex', side: x.side, on: x, truth: null, tap: true }); const X = m.lesion(x.spot, x.side, 'late'), W = window.NEURON._labs.words(X), S = scenes(X); taps++; if (!seen[x.spot]) { seen[x.spot] = 1; n++; }
    tag.textContent = NAME[x.spot] + ', ' + (x.side === 'L' ? 'left' : 'right') + ' side';
    sg.innerHTML = W.slice(0, 3).map((w, i) => `<li style="--i:${i}">${tr(w.t)}</li>`).join('') + (W.length > 3 ? `<li class="mo" style="--i:3">and ${W.length - 3} more sign${W.length > 4 ? 's' : ''}</li>` : '');
    sit.textContent = n < 2 ? 'See what he lost? Now touch another place.' : 'Each place takes away something else.'; hooks.touch(false);
    S[0](); S.slice(1).forEach((f, i) => later(f, 3600 * (i + 1))); hooks.size(); if (!told) later(() => { told = 1; hooks.done(); }, (n >= 2 || taps > 2 ? 2600 : 11000) + 3600 * (S.length - 1)); // one lesion and a rest is enough: nobody is kept here
  }
  const NAME = { 'mca-sup': 'Middle cerebral artery, upper division', aca: 'Anterior cerebral artery', parietal: 'Parietal lobe', temporal: 'Temporal lobe, back part', occipital: 'Occipital lobe' }; // as in the lab
  const slow = setTimeout(() => { if (!dead && !B) fail(); }, 25000);
  function fail() { if (dead || told) return; told = 1; sit.textContent = 'The Lesion Lab did not open here. It is inside the app, under Neûron.'; lab.hidden = true; hooks.done(); }
  Promise.resolve(early('Neûron')).then(([, m]) => m.brain({ still: calm, pick: cut, lost: fail })).then(b => { if (dead) { b.dispose(); return; }
    clearTimeout(slow); B = b; window.NEURON._internal.root(); B.attach($('.lb')); const up = B.show({ level: 'cortex', side: 'L', on: null, truth: null, tap: true }); show(limbs(M().normal(), 'arms'), 'You ask for both arms out, palms up, with the eyes shut.');
    return Promise.resolve(up).then(() => { if (dead) return; lab.classList.remove('wait'); sit.textContent = 'Touch the brain to make a lesion.'; $('.src').textContent = 'The real Lesion Lab from Neûron. ' + (tr(window.NEURON._internal.STR?.draft || { en: 'To be verified, draft' }) || ''); hooks.size(); }); }).catch(e => { console.warn(e); fail(); });
  hooks.cover(true);
  return { state: {}, act() {}, show() {}, cut, finish() { cut({ spot: 'mca-sup', side: 'L' }); cut({ spot: 'occipital', side: 'L' }); timers.forEach(clearTimeout); told = 1; hooks.done(); },
    stop() { dead = true; clearTimeout(slow); timers.forEach(clearTimeout); hooks.cover(false); try { PT().free(); } catch (e) { /* never opened */ } if (B) B.dispose(); } };
}
