// The StewardMD opening: who are you, your branch, your tools, all the app can do. Pictures in plates.js, words here.
import { clamp, ease } from './base.js';
import { ROLES, TOOL, PLACES, SAMPLE, PLAIN, JOBS, PLACE_ROOM, roomOf } from './data.js';
import { KITS, SPECS, TOP } from './gen.js';
import { mount } from './try.js';
import { LOGO } from './logo.js';
import { createPlates } from './plates.js';
import { makeStory, trackOf, act as ACT } from './story.js';
import { HOST, hap, beats } from './touch.js';
const $ = (s, r = document) => r.querySelector(s), main = $('main'), canvas = $('canvas'), cap = $('#cap'), head = $('#head'), sheet = $('#sheet'), body = $('#body'), all = $('#all'), live = $('#live');
const RM = matchMedia('(prefers-reduced-motion:reduce)').matches, KEY = 'smd-room-demo', clock = () => performance.now() / 1000, PIC = 'onboard-3d/', TOTAL = PLACES.reduce((a, p) => a + p.tools.length, 0);
let S = { step: 0, role: 0, spec: null, tool: 0, first: 0, tried: {}, name: '', from: 3, list: false, q: '' }, saved = null;
const NEEDS = r => ['resident', 'consultant', 'clinic'].includes(ROLES[r].id), role = () => ROLES[S.role], kit = (r, s) => KITS[ROLES[r].id + '|' + (NEEDS(r) ? s : '')], tools = () => kit(S.role, S.spec || TOP[0]);
if (!HOST) try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && ROLES[s.id] && (!NEEDS(s.id) || SPECS.includes(s.spec))) saved = { id: s.id, spec: NEEDS(s.id) ? s.spec : null, tool: clamp(s.tool | 0, 0, 7) }; } catch (e) { /* a broken save is ignored */ }
const order = () => [S.first, ...tools().map((_, i) => i).filter(i => i !== S.first)];
const V = createPlates(canvas, PIC); V.still = RM;

/* ---------- which picture belongs to the screen ---------- */
const tid = n => 't-' + ACT[n], room = () => S.step >= 2 && NEEDS(S.role) && S.spec ? roomOf(S.spec) : PLACE_ROOM[[0, 1, 2, 3, 4, 5][S.role]];
const pictureOf = () => S.step === 0 ? 't-cap' : S.step === 7 ? tid(S.name) : S.step === 3 ? tid(tools()[S.tool]) : S.step === 4 ? tid(tools()[S.first]) : S.step === 6 ? null : room();
function near() { // fetched while you read, so the next touch never waits
  if (S.step === 0) return PLACE_ROOM.slice(0, 6); if (S.step === 1) return [PLACE_ROOM[(S.role + 1) % 6], PLACE_ROOM[(S.role + 5) % 6], ...(NEEDS(S.role) ? [roomOf(S.spec || TOP[0])] : [tid(tools()[0])])];
  if (S.step === 2) { const i = TOP.indexOf(S.spec); return [...(i < 0 ? [] : [roomOf(TOP[(i + 1) % TOP.length]), roomOf(TOP[(i + TOP.length - 1) % TOP.length])]), tid(tools()[0])]; }
  if (S.step === 3 || S.step === 7) { const K = tools(), n = K.length; return [tid(K[(S.tool + 1) % n]), tid(K[(S.tool + n - 1) % n])]; } if (S.step === 4) return [room()]; return [];
}
let nearT = 0; function pictures(dir) { const id = pictureOf(); if (!id) return Promise.resolve(); const p = V.show(id, { dir }).catch(() => {}); p.then(() => { clearTimeout(nearT); nearT = setTimeout(async () => { for (const x of near()) await V.get(x).catch(() => {}); }, 260); }); return p; }

/* ---------- layout: the picture fills what the panel leaves free ---------- */
let VW = 1, VH = 1, sheetH = 0;
function measure() {
  VW = main.clientWidth; VH = main.clientHeight; const short = VW > VH * 1.05 && VH < 500, wide = short || VW > VH * 1.05 && VW > 760; main.classList.toggle('wide', wide); main.classList.toggle('short', short); main.classList.remove('slim'); if (S.step === 7 && !wide && VH - sheetH - head.getBoundingClientRect().bottom < 116) main.classList.add('slim');
  const a = head.getBoundingClientRect(), b = sheet.getBoundingClientRect(), l = wide ? b.right + 10 : 0, top = short ? 8 : wide ? 0 : a.bottom - 8, bot = wide ? VH : VH - sheetH, cx = (l + VW) / 2, h = bot - top;
  { const under = !wide && b.width < VW - 2, floor = under ? VH : VH - sheetH + 44, side = Math.max(VW, wide ? VH : floor) * (wide ? 1.1 : 1), x = clamp(cx - side / 2, VW - side, 0), y = wide ? clamp((VH - side) / 2, VH - side, 0) : Math.min(0, (floor - side) * .62); V.rectOf.scene = [x, y, side, side]; }
  { const room = Math.max(h, 90), side = Math.min((VW - l) * (wide ? 1.0 : 1.12), room * (S.step === 7 ? 1.22 : 1.16), 1150); V.rectOf.tool = [cx - side / 2, top + room / 2 - side / 2, side, side]; }
  const r = V.rectOf.tool; cap.style.cssText = `left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px`;
}

/* ---------- loop ---------- */
let last = clock(); const manual = /[?&#]manual/.test(location.href);
function frame() { requestAnimationFrame(frame); if (document.hidden || main.dataset.step === '6' && !V.layers.length) { last = clock(); return; } const t = clock(), dt = Math.min(.05, t - last); last = t; if (S.step !== 6) V.draw(t, dt); }

/* ---------- words ---------- */
const I = { back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', go: '<path d="M4 12h15M13 6l6 6-6 6"/>', tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', up: '<path d="M12 19V6M6 11l6-6 6 6"/>', key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3.5M15 12v2.5"/>', grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>' }, ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const cta = (t, act = 'next') => `<button class="cta" data-act="${act}"><span>${t}</span>${ic('go')}</button>`, whole = `<button class="ghost all53" data-act="look">${ic('grid')}See all ${TOTAL} tools</button>`;
const soft = s => s.replace('Otorhinolaryngology', 'Otorhino\u00adlaryngology').replace('Gastroenterology', 'Gastro\u00adenterology'), smp = n => SAMPLE.includes(n) ? '<em class="smp">Sample</em>' : '';
const thumb = n => `<img src="${PIC}s-${ACT[n]}.webp" alt="" loading="lazy" decoding="async">`;
// the tool's own line, only when it adds to the plain words
const more = n => { const d = TOOL[n].replace('CHA2DS2-VASc', '<span class="nb">CHA2DS2-VASc</span>'); return TOOL[n].toLowerCase() === PLAIN[n].toLowerCase() ? '' : d.startsWith(PLAIN[n] + '. ') ? d.slice(PLAIN[n].length + 2) : d; };
const LOCK = { student: ['NMC eLOGBook', 'Dictate', 'Documents', 'Review content', 'Colleagues', 'Hospital', 'ICU and Ward', 'Ward Sync', 'AgentConnect', 'Bedside dosing', 'Insulin', 'FollowCare', 'MAiTRI', 'OPD Queue'], intern: ['NMC eLOGBook', 'Review content', 'Colleagues', 'Ward Sync', 'AgentConnect', 'Hospital', 'FollowCare', 'MAiTRI', 'OPD Queue'] }, lockNote = n => (LOCK[role().id] || []).includes(n) ? `Example only. Opens for you after ${role().id === 'student' ? 'graduation' : 'registration'}.` : ''; // same list as role-features.js
const stepper = (ct, h, p, a, b, what) => `<div class="who"><button class="rnd" data-act="${a}" aria-label="Previous ${what}">${ic('back')}</button><div class="wt" aria-live="polite"><span class="ct">${ct}</span><h2>${h}</h2>${p ? `<p>${p}</p>` : ''}</div><button class="rnd" data-act="${b}" aria-label="Next ${what}">${ic('next')}</button></div>`;
const chip = (k, on, act, v, t) => `<button role="radio" aria-checked="${on}" class="chip" data-act="${act}" data-v="${v}">${t}</button>`;
const specList = () => { const q = S.q.trim().toLowerCase(), L = [...TOP, ...SPECS.filter(s => !TOP.includes(s)).sort()].filter(s => s.toLowerCase().includes(q)); return L.length ? L.map(s => chip(s, s === S.spec, 'spec', s, soft(s))).join('') : '<p class="none">No specialty by that name. Try a shorter word.</p>'; };
const VIEWS = [
  () => [`<h1>Welcome to StewardMD</h1><p>Built for doctors and medical students.</p>`, `<p class="hint1">Ask a question, check a dose, run your ward, pass your exam. ${TOTAL} tools in one app.</p>${cta('Get started')}${whole}`],
  () => [`<h1>Who are you?</h1><p>${role().sub}</p>`, `<div class="grid" role="radiogroup" aria-label="Who are you">${ROLES.map((r, i) => chip(r.id, i === S.role, 'role', i, r.label)).join('')}</div>${cta('This is me')}`],
  () => { if (S.list) return [`<h1>Your specialty</h1><p>All ${SPECS.length}, or type to find yours.</p>`, `<label class="find">${ic('find')}<input id="q" type="search" placeholder="Search, like nephro" aria-label="Search specialties" autocomplete="off" value="${S.q.replace(/"/g, '')}"></label><div class="grid long" role="radiogroup" aria-label="Specialty">${specList()}</div>`]; const i = TOP.indexOf(S.spec); return [`<h1>Your specialty?</h1><p>${role().label}. Your tools change with it.</p>`, `${stepper(i < 0 ? 'Your choice' : `${i + 1} of ${TOP.length} common ones`, soft(S.spec), '', 'specprev', 'specnext', 'specialty')}<button class="find as" data-act="list">${ic('find')}<span>Find another of ${SPECS.length}</span></button>${cta('Show my tools')}`]; },
  () => { const K = tools(), n = K[S.tool], c = K.filter(x => S.tried[x]).length, m = more(n); return [`<h1>Your toolkit</h1><p>${c ? `You have tried ${c} of ${K.length}.` : `${K.length} tools chosen for you. Try any one.`}</p>`, `${stepper(`${n}${S.tried[n] ? ', tried' : ''}`, PLAIN[n] + smp(n), m, 'toolprev', 'cycle', 'tool')}<div class="row" role="radiogroup" aria-label="Your tools">${K.map((x, i) => `<button role="radio" class="th" aria-checked="${i === S.tool}" data-act="jump" data-v="${i}" aria-label="${x}. ${PLAIN[x]}">${thumb(x)}</button>`).join('')}</div>${cta('Try it', 'try')}<div class="lnk"><button class="ghost" data-act="next">Set what opens first</button><button class="ghost" data-act="look">All ${TOTAL} tools</button></div>`]; },
  () => [`<h1>Make it yours</h1><p>Which one should open first?</p>`, `<ol class="ord">${order().slice(0, 3).map((i, k) => `<li>${thumb(tools()[i])}<span class="ot"><b>${PLAIN[tools()[i]]}</b><small>${tools()[i]}</small></span>${k ? `<button class="sm" data-act="first" data-v="${i}" aria-label="Open ${tools()[i]} first">${ic('up')}First</button>` : '<span class="opens">Opens first</span>'}</li>`).join('')}</ol><div class="row" aria-label="Pick from all">${order().slice(3).map(i => `<button class="th" data-act="first" data-v="${i}" aria-label="Open ${tools()[i]} first">${thumb(tools()[i])}</button>`).join('')}</div><button class="slide" data-act="save" aria-label="Save my setup"><span class="st">Slide to save</span><span class="knob">${ic('key')}</span></button>`],
  () => [`<h1>Your place is ready</h1><p>${role().label}${NEEDS(S.role) ? `, ${S.spec}` : ''}</p>`, `<ul class="done">${[['Opens first', S.first], ...order().slice(1, 3).map((x, k) => [k ? 'Then' : 'Next', x])].map(([a, i], k) => `<li style="--i:${k}"><span class="tk">${ic('tick')}</span><span>${a}</span><b>${tools()[i]}</b></li>`).join('')}</ul>${HOST ? cta('Continue', 'finish') : cta('Back to my toolkit', 'return')}<div class="lnk"><button class="ghost" data-act="look">All ${TOTAL} tools</button>${HOST ? '' : '<button class="ghost" data-act="reset">Replay</button>'}</div>`],
  () => ['', ''],
  () => { const n = S.name; return [`<h1>${PLAIN[n]}</h1><p><b>${n}</b>${smp(n)}${lockNote(n) || more(n) ? ` <span>${lockNote(n) || more(n)}</span>` : ''}</p>`, null]; }
];
const STEPS = () => NEEDS(S.role) ? [1, 2, 3, 4] : [1, 3, 4];
function nav() { const n = S.step, D = STEPS(); return `<div class="nav">${n > 5 ? `<button class="rnd" data-act="back" aria-label="Back">${ic('back')}</button>` : n && n < 5 ? `<button class="rnd" data-act="back" aria-label="Back">${ic('back')}</button><div class="dots" role="img" aria-label="Step ${D.indexOf(n) + 1} of ${D.length}">${D.map(i => `<i class="${n > i ? 'on' : n === i ? 'on cur' : ''}"></i>`).join('')}</div>` : `<div class="logo"><img src="${LOGO}" alt=""><span>Steward<b>MD</b></span></div>`}${n === 5 ? '<span></span>' : n === 0 ? (saved ? '<button class="pill" data-act="restore">My setup</button>' : '<span></span>') : (HOST ? '<button class="pill" data-act="quit">Skip</button>' : '<button class="pill" data-act="reset">Restart</button>')}</div>`; }

/* ---------- "What StewardMD can do": the whole app on one page ---------- */
function paintAll() {
  if (!all.firstChild) all.innerHTML = `<header><div class="nav"><button class="rnd" data-act="back" aria-label="Back">${ic('back')}</button></div><h1>What StewardMD can do</h1><p>${TOTAL} tools for seven jobs. Tap any one to try it.</p><div class="jobs">${JOBS.map((j, i) => `<button class="c1" data-act="job" data-v="${i}">${j}</button>`).join('')}</div></header>${PLACES.map((p, i) => `<section id="job${i}"><h2>${JOBS[i]}</h2><span class="cnt">${p.tools.length} tools</span><div class="cards">${p.tools.map(([, n]) => `<button class="card" data-act="open" data-v="${n}">${thumb(n)}<b>${PLAIN[n]}</b><small>${n}</small></button>`).join('')}</div></section>`).join('')}`;
  all.querySelectorAll('.card').forEach(c => { const n = c.dataset.v; c.classList.toggle('did', !!S.tried[n]); c.setAttribute('aria-label', `${PLAIN[n]}. ${n}. ${lockNote(n) || TOOL[n]}`); });
}

let run = null; const listOf = () => S.from === 6 ? PLACES[S.job || 0].tools.map(x => x[1]) : tools(), nextTry = () => { const L = listOf(), i = L.indexOf(S.name); return L[i + 1] || null; };
function fit() {
  if (S.step !== 7) return; const cs = main.classList, sh = cs.contains('short'), src = $('.src', body), ft = body.lastElementChild, max = () => parseFloat(getComputedStyle(body).maxHeight), over = () => sh ? Math.max(...['.wid', '.two:last-child', '.sit'].map(q => { const e = $(q, body); return e.offsetTop + e.offsetHeight; }), $('.out', body).offsetTop + $('.out', body).offsetHeight + src.offsetHeight + ft.offsetHeight + 14) - body.offsetTop + 8 > max() : /* layout sizes, not scrollHeight: the entry animation moves the children */ src.offsetTop + src.offsetHeight - body.offsetTop + ft.offsetHeight + 6 > max();
  if (cs.contains('wide') && !sh) return; for (const c of ['f1', 'f2', 'f3', 'f4', 'f5']) { if (!over()) return; body.classList.add(c); cs.toggle('tight', /[345]/.test(c)); }
}
function resheet() { fit(); if (main.classList.contains('wide')) { if (main.classList.contains('short')) measure(); return; } const old = sheetH; sheet.style.height = 'auto'; const h = sheet.offsetHeight; if (Math.abs(h - old) < 2) { sheet.style.height = old + 'px'; measure(); return; } sheetH = h; sheet.style.height = old + 'px'; void sheet.offsetHeight; sheet.style.height = h + 'px'; measure(); }
function paint(dir = 1, quiet = false) {
  const [h, b] = VIEWS[S.step](); main.dataset.step = S.step; main.classList.toggle('listing', S.list); all.hidden = S.step !== 6; if (run) { run.stop(); run = null; } if (S.step === 6) { paintAll(); head.innerHTML = body.innerHTML = ''; return; }
  const keep = $('.row', body)?.scrollLeft; head.innerHTML = nav() + `<div class="ttl">${h}</div>`; const old = sheetH; if (b === null) run = mount(body, S.name, `<div class="two"><button class="ghost2" data-act="show">Show me</button><button class="cta" data-act="trynext"><span>${nextTry() ? 'Next: ' + nextTry() : 'Done'}</span>${ic('go')}</button></div>`, { touch: d => { if (d && S.name === 'Neûron') V.show('t-neuronlit'); }, done: () => { S.tried[S.name] = 1; setTimeout(() => hap($('.op.no', body) ? 'warning' : 'success'), 40); }, size: resheet }); else body.innerHTML = b; body.style.setProperty('--dir', dir); if (!quiet) { body.classList.remove('in'); head.classList.remove('in'); void body.offsetWidth; body.classList.add('in'); head.classList.add('in'); }
  body.classList.remove('f1', 'f2', 'f3', 'f4', 'f5'); main.classList.remove('tight'); sheet.style.height = 'auto'; fit(); sheetH = sheet.offsetHeight; if (old && !RM && !main.classList.contains('wide')) { sheet.style.height = old + 'px'; void sheet.offsetHeight; sheet.style.height = sheetH + 'px'; } else sheet.style.height = main.classList.contains('wide') ? 'auto' : sheetH + 'px';
  const row = $('.row', body), on = row && $('[aria-checked=true]', row); if (row) { row.scrollLeft = keep || 0; if (on) { const x = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; row.scrollTo({ left: x, behavior: RM || !keep && keep !== 0 ? 'auto' : 'smooth' }); } }
  bindSlide(); measure();
}

/* ---------- the capsule: closed on the welcome screen, it opens only when you say so, and it never changes your role ---------- */
const CAPN = 20; let frames = null, opening = false;
const loadCap = () => frames ||= Promise.all(Array.from({ length: CAPN }, (_, i) => new Promise((ok, no) => { const m = new Image(); m.onload = () => (m.decode ? m.decode() : Promise.resolve()).then(() => ok(m), () => ok(m)); m.onerror = no; m.src = `${PIC}cap-${String(i).padStart(2, '0')}.webp`; }))).catch(() => null);
async function start() {
  if (opening || S.step) return; opening = true; const b = $('.cta', body); if (b) { b.disabled = true; b.querySelector('span').textContent = 'Opening'; }
  beats(['medium', 0], ['medium', 160], ['heavy', 320], ['heavy', 560], ['success', 900]); const L = RM ? null : await loadCap(); if (!L) { opening = false; return go(1); }
  const c = cap.getContext('2d'), n = Math.min(1000, Math.round(cap.offsetWidth * Math.min(2, devicePixelRatio || 1))); cap.width = cap.height = n; const t0 = clock(), D = 1.15; let gone = false; cap.classList.add('on'); head.classList.add('hush'); V.get(PLACE_ROOM[S.role]).catch(() => {});
  await new Promise(done => { const f = () => { const t = (clock() - t0) / D, x = ease(clamp(t)) * (CAPN - 1), i = Math.floor(x), k = x - i; c.globalAlpha = 1; c.drawImage(L[i], 0, 0, n, n); if (k > .02 && L[i + 1]) { c.globalAlpha = k; c.drawImage(L[i + 1], 0, 0, n, n); } cap.style.transform = `scale(${1 + 1.5 * ease(clamp((t - .55) / .6))})`; if (t > .78 && !gone) { gone = true; cap.classList.add('off'); go(1); } if (t < 1.35) requestAnimationFrame(f); else done(); }; f(); });
  cap.classList.remove('on', 'off'); cap.style.transform = ''; cap.width = cap.height = 1; frames = null; opening = false;
}

/* ---------- actions ---------- */
function go(n) {
  const o = S.step; n = clamp(n, 0, 7); if (n === 2 && !NEEDS(S.role)) n = o > 2 ? 1 : 3; if (n === o) return; if (n === 7) { if (o !== 7) S.from = o; } if (n === 6 && o !== 7) S.back = o; S.step = n; S.list = false; S.q = ''; if (n >= 2 && NEEDS(S.role) && !S.spec) S.spec = TOP[0]; head.classList.remove('hush'); V.zoom = n === 5 ? 1.06 : 1;
  paint(n > o ? 1 : -1); pictures(n > o ? 1 : -1); live.textContent = n === 6 ? 'What StewardMD can do' : $('h1', head).textContent; if (n === 6 && o !== 7) all.scrollTop = 0; if (n === 6 && S.y != null && o === 7) all.scrollTop = S.y;
}
const back = () => { if (S.list) { S.list = false; S.q = ''; paint(-1); } else go(S.step === 7 ? S.from : S.step === 6 ? S.back ?? 0 : S.step - 1); };
function setRole(i, d = 1) { i = (i + 6) % 6; if (i === S.role) return; S.role = i; S.spec = null; S.tool = S.first = 0; hap('medium'); if (S.step === 1) { const f = document.activeElement?.matches?.('.chip'); paint(d, true); f && $('.chip[aria-checked=true]', body).focus({ preventScroll: true }); pictures(d); } }
function setSpec(k, d = 1) { S.list = false; S.q = ''; if (k !== S.spec) { S.spec = k; S.tool = S.first = 0; hap('medium'); } paint(d); pictures(d); }
const specBy = d => { const i = TOP.indexOf(S.spec); setSpec(TOP[(Math.max(0, i) + d + TOP.length) % TOP.length], d); };
function focusTool(i, d = 1) { S.tool = i; hap('light'); paint(d, true); const w = $('.wt', body); if (w && !RM) { w.classList.remove('slidein'); void w.offsetWidth; w.style.setProperty('--dir', d); w.classList.add('slidein'); } pictures(d); }
const toolBy = d => { const n = tools().length; focusTool((S.tool + d + n) % n, d); };
function makeFirst(i) { if (i !== S.first) hap('heavy'); S.first = i; paint(1, true); pictures(1); }
function openTry(n) { S.name = n; if (S.step === 7) { paint(1); pictures(1); } else go(7); V.get('t-neuronlit').catch(() => {}); }
// Try: first the tool's own swarm story, then the working example. Tools without a story open the example at once.
let tell = null;
async function tryTool(n, open = () => openTry(n)) {
  const track = trackOf(n); if (S.tale) return; if (!track) return open(); if (S.step === 6) S.y = all.scrollTop;
  tell ||= makeStory({ hero: () => { const l = V.layers[V.layers.length - 1]; return l && l.id.startsWith('t-') && S.step !== 6 && l.e.img ? { id: l.id, img: l.e.img, rect: V.rectOf.tool } : null; }, still: () => RM });
  const prep = n === 'PrepNucleus', from = S.step; S.tale = n; const story = tell(track, [prep ? 'Next tool' : 'Try it yourself', prep ? 'Try one question' : from === 6 ? 'Back to all tools' : 'Next tool']); main.classList.add('tale'); main.inert = true; V.get(tid(n)).catch(() => {});
  const r = await story; S.tale = null; main.inert = false; main.classList.remove('tale');
  if (r.skipped || prep === !!r.answers.more) return open(); // skipped, or the reader chose to try it
  S.tried[n] = 1; if (from === 7) go(S.from); if (S.step === 3) toolBy(1); else paint(1);
}
function tryNext() { const n = nextTry(); if (!n) return go(S.from); if (S.from !== 6) S.tool = tools().indexOf(n); openTry(n); }
function save() { saved = { id: S.role, spec: S.spec, tool: S.first }; if (!HOST) try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* private mode: still works for this visit */ } hap('success'); window.dispatchEvent(new CustomEvent('smd:onboard3d', { detail: { role: role().id, specialty: S.spec, first: tools()[S.first], tools: order().map(i => tools()[i]) } })); go(5); }
function restore() { S.role = saved.id; S.spec = saved.spec; S.first = S.tool = Math.min(saved.tool, tools().length - 1); go(5); }
function reset() { S.role = 0; S.spec = null; S.tool = S.first = 0; S.tried = {}; go(0); }
const DO = { next: () => S.step ? go(S.step + 1) : start(), back, role: v => setRole(+v, +v > S.role ? 1 : -1), list: () => { S.list = true; paint(1); }, spec: v => setSpec(v), specprev: () => specBy(-1), specnext: () => specBy(1), toolprev: () => toolBy(-1), cycle: () => toolBy(1), jump: v => +v === S.tool ? tryTool(tools()[S.tool]) : focusTool(+v, +v > S.tool ? 1 : -1), try: () => tryTool(tools()[S.tool]), first: v => makeFirst(+v), look: () => go(6), open: v => { S.job = PLACES.findIndex(p => p.tools.some(t => t[1] === v)); tryTool(v); }, job: v => { const e = $('#job' + v); all.scrollTo({ top: e.offsetTop - 12, behavior: RM ? 'auto' : 'smooth' }); },
  trynext: () => { const n = nextTry(); n ? tryTool(n, tryNext) : go(S.from); }, show: () => run.show(), reset, restore, return: () => go(3), quit: () => HOST.done(null), finish: () => HOST.done({ role: role().id, specialty: NEEDS(S.role) ? S.spec : null, first: ACT[tools()[S.first]], tools: order().map(i => ACT[tools()[i]]) }) };
main.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'save') { if (e.detail === 0) save(); return; } DO[b.dataset.act]?.(b.dataset.v); });
main.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; $('.grid', body).innerHTML = specList(); } });
// slide to save: a gold knob on a leather bar; a key press works too
function bindSlide() { const s = $('.slide'); if (!s) return; const k = $('.knob', s); let x0 = null, x = 0; const max = () => s.clientWidth - k.offsetWidth - 12, set = v => { x = clamp(v, 0, max()); s.style.setProperty('--x', x + 'px'); s.style.setProperty('--p', x / max()); }; s.onpointerdown = e => { x0 = e.clientX - x; s.setPointerCapture(e.pointerId); s.classList.add('drag'); s.classList.remove('nudge'); }; s.onpointermove = e => { if (x0 !== null) set(e.clientX - x0); }; const end = () => { if (x0 === null) return; x0 = null; s.classList.remove('drag'); if (x > max() * .86) { set(max()); hap('heavy'); s.classList.add('ok'); setTimeout(save, 260); } else { const small = x < 8; set(0); if (small) { void s.offsetWidth; s.classList.add('nudge'); } } }; s.onpointerup = end; s.onpointercancel = end; }

/* ---------- touch: a finger tilts the view; a swipe moves on ---------- */
let g = null; const by = d => S.step === 1 ? setRole(S.role + d, d) : S.step === 2 && !S.list ? specBy(d) : S.step === 3 ? toolBy(d) : 0;
canvas.addEventListener('pointerdown', e => { if (g) return; canvas.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
canvas.addEventListener('pointermove', e => { if (g && g.id === e.pointerId) { V.tilt.tx = clamp((e.clientX - g.x) / VW * -2.6, -1.2, 1.2); V.tilt.ty = clamp((e.clientY - g.y) / VH * -2.2, -.9, .9); } else if (e.pointerType === 'mouse') { V.look.x = (e.clientX / VW - .5) * -.7; V.look.y = (e.clientY / VH - .5) * -.5; } });
const up = e => { if (!g || g.id !== e.pointerId) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; g = null; V.tilt.tx = V.tilt.ty = 0; if (e.type === 'pointercancel') return; if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) return by(dx < 0 ? 1 : -1); if (Math.hypot(dx, dy) < 9) { if (S.step === 0) start(); else if (S.step === 3) tryTool(tools()[S.tool]); else hap('light'); } };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
if (!RM && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission !== 'function') { let z = null; addEventListener('deviceorientation', e => { if (e.gamma == null) return; z ||= { b: e.beta, g: e.gamma }; z.b += (e.beta - z.b) * .01; z.g += (e.gamma - z.g) * .01; V.look.x = clamp((e.gamma - z.g) / 18, -.8, .8); V.look.y = clamp((e.beta - z.b) / 22, -.6, .6); }); } // tilting the phone, where no question has to be asked for it
window.addEventListener('keydown', e => { if (S.tale) return; if (e.key === 'Escape' && (S.list || S.step && S.step !== 5)) return back(); if (e.target.matches('input,.chip,.th') || S.step > 3) return; if (e.key === 'ArrowLeft') by(-1); else if (e.key === 'ArrowRight') by(1); });
sheet.addEventListener('keydown', e => { if (!e.target.matches('.chip,.th')) return; const k = [...document.querySelectorAll('#sheet .chip,#sheet .th')], i = k.indexOf(e.target), row = e.target.matches('.th'), d = { ArrowRight: 1, ArrowDown: row ? 0 : 2, ArrowLeft: -1, ArrowUp: row ? 0 : -2 }[e.key]; if (d && k[i + d]) { e.preventDefault(); k[i + d].focus(); } });
canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { V.restore(); pictures(0); });

/* ---------- start ---------- */
new ResizeObserver(() => { V.resize(main.clientWidth, main.clientHeight); sheet.style.height = 'auto'; sheetH = 0; paint(1, true); }).observe(main);
const say = p => { try { HOST?.progress?.(p); } catch (e) { /* an older app side has no bar to fill */ } };
(async () => {
  try { await Promise.race([document.fonts.load('700 40px "Atkinson Hyperlegible Next"'), new Promise(r => setTimeout(r, 900))]); } catch (e) { /* system font */ } say(.3);
  V.resize(main.clientWidth, main.clientHeight); paint(1); const ok = await V.show('t-cap', { quick: true }).then(() => true, () => false); say(.8); if (!ok && HOST) return HOST.fail('pictures');
  await V.get(PLACE_ROOM[0]).catch(() => {}); say(1); if (!manual) requestAnimationFrame(frame); $('#boot').remove(); main.classList.add('ready'); if (HOST) HOST.ready(); window.__ready = true; pictures(0); setTimeout(() => S.step || loadCap(), 900);
})();
if (HOST) { // inside StewardMD
  document.body.classList.add('app'); if (HOST.pre) document.body.classList.add('pre'); const inset = () => { const i = HOST.insets(); document.documentElement.style.setProperty('--sat', i.top + 'px'); document.documentElement.style.setProperty('--sab', i.bottom + 'px'); }; inset(); addEventListener('resize', inset);
  window.SMD_OB3D_BACK = () => { if (S.tale) window.SMD_STORY.abort(); else if (S.step || S.list) back(); else return false; return true; }; // Android back
}
window.SMD_OB3D = { state: S, roles: ROLES, specs: SPECS, go, setRole, setSpec, openTry, focusTool, makeFirst, tools, plates: V, rooms: PLACE_ROOM, roomOf, get run() { return run; }, pictureOf,
  // test hook: waits for the picture this screen asks for, then draws one still frame
  async settle(tx = 0, ty = 0, t = 40) { const id = pictureOf(); if (id) await V.show(id, { quick: true }); V.tilt.tx = tx; V.tilt.ty = ty; V.snap(); for (let i = 0; i < 3; i++) V.draw(t + i, .5); V.tilt.tx = V.tilt.ty = 0; } };
