import { T, B, M, mk, uni, PI, sin, cos, clamp, mix, ease, back, rnd, tickScreen, GOLD, IVORY, WHITE } from './kit.js';
import { ROLES, TOOL, PLACES, SAMPLE } from './data.js';
import { WORLDS, SHELL, shell } from './worlds.js';
import { TOOLS3D, look } from './tools.js';
import { KITS } from './gen.js';
import { mount, hasTry } from './try.js';
import { makePill } from './pill.js'; import { LOGO } from './logo.js';
import { loadSkin } from './skin.js';
import { createStage, setHour, sky } from './stage.js';
import { makeStory, trackOf, act as ACT } from './story.js';
import { HOST, hap, beats } from './touch.js';
const $ = (s, r = document) => r.querySelector(s), main = $('main'), canvas = $('canvas'), head = $('#head'), sheet = $('#sheet'), body = $('#body'), pins = $('#pins'), live = $('#live');
const RM = matchMedia('(prefers-reduced-motion:reduce)').matches, KEY = 'smd-room-demo', clock = () => performance.now() / 1000;
let S = { step: 0, role: 0, spec: 'General', tool: 0, hour: ROLES[0].hour, zoom: false, place: 0, pick: 0, first: 0, tried: {}, name: '' }, saved = null, auto = !RM;
if (!HOST) try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && ROLES[s.id] && ROLES[s.id].choices[s.spec]) saved = { ...s, tool: clamp(s.tool | 0, 0, 7), hour: clamp(+s.hour || 16, 8, 22) }; } catch (e) { /* a broken save is ignored */ }
const role = () => ROLES[S.role], tools = () => KITS[role().id + '|' + (S.spec === 'General' ? '' : S.spec)], order = () => [S.first, ...tools().map((_, i) => i).filter(i => i !== S.first)], top3 = () => order().slice(0, 3).map(i => tools()[i]), window3 = () => { const t = tools(), n = t.length; return [t[S.tool], t[(S.tool + 1) % n], t[(S.tool + n - 1) % n]]; }, buzz = ms => hap(ms < 10 ? 'medium' : 'heavy');

/* ---------- stage ---------- */
let G; try { G = createStage(canvas); } catch (e) { $('#boot').innerHTML = '<p>This phone cannot draw 3D right now. Close other apps and open StewardMD again.</p>'; throw e; }
const { scene, cam } = G, logo = new T.TextureLoader().load(LOGO); logo.colorSpace = T.SRGBColorSpace; logo.anisotropy = 4;
const worlds = [...ROLES.map(r => r.id), 'cancer'].map((id, i) => ({ i, id }));
let ringN = 6; // six places to choose from; the seventh joins when you look around
const near = (i, v) => { const n = ringN; return ((i - v) % n + n * 1.5) % n - n / 2; }, wrap = i => ((i % ringN) + ringN) % ringN, here = () => worlds[S.step === 6 ? S.place : S.role];
function buildWorld(i) { const w = worlds[i]; if (w.g) return w; w.g = new T.Group(); w.shell = shell(SHELL[w.id], logo); w.in = new T.Group(); w.w = WORLDS[w.id](); w.in.add(w.w.g); w.w.g.add(G.contact(w.w.g, 3)); w.signs = []; w.w.g.traverse(m => { if (m.userData.sign) w.signs.push(m); }); w.g.add(w.shell, w.in); w.g.traverse(m => m.layers.set(1)); w.cast = []; w.g.traverse(m => { if (m.castShadow) w.cast.push(m); }); w.lit = true; w.g.visible = false; scene.add(w.g); return w; }
// the opening: a capsule with a small living place inside
const pill = makePill(); pill.g.position.set(0, .55, 0); scene.add(pill.g); const PS = .382; // how small the place is while it is inside
// the tray: slides out of the capsule wall so the tools stand on something real
const ledge = h => { const s = new T.Shape(), r0 = 2.5, r1 = 4.12; s.absarc(0, 0, r1, -PI / 2 - h, -PI / 2 + h, false); s.absarc(0, 0, r0, -PI / 2 + h, -PI / 2 - h, true); const ge = new T.ExtrudeGeometry(s, { depth: .1, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 4, curveSegments: 60 }); ge.rotateX(-PI / 2); return mk(b => { b.add(ge, IVORY, 0, -.15, 0, { m: 'gloss', j: 0 }); b.tor(4.17, .022, GOLD, 0, -.1, 0, { m: 'metal', arc: h * 2, rz: PI / 2 - h, n: 90 }); }); }, tray = new T.Group(), wideLedge = ledge(.98), oneLedge = ledge(.32); tray.add(wideLedge, oneLedge); scene.add(tray);
const TY = -1.42, TA = [-.68, 0, .68], TR = 3.38;
const SKY = PLACES.map(p => p.sky.map(c => new T.Color(c))), BRAND = ['#04302e', '#24988d', '#ffdbad'].map(c => new T.Color(c)), tc = new T.Color();

/* ---------- springs ---------- */
class Sp { constructor(v, w = 7) { this.v = this.t = v; this.d = 0; this.w = w; } to(t) { this.t = t; } set(v) { this.v = this.t = v; this.d = 0; } u(dt) { if (RM) { this.v = this.t; return this.v; } const n = Math.ceil(dt / .012); dt /= n; for (let i = 0; i < n; i++) { this.d += ((this.t - this.v) * this.w * this.w - 2 * this.w * this.d) * dt; this.v += this.d * dt; } return this.v; } }
const C = { x: new Sp(0, 5.6), y: new Sp(1.2, 5.6), z: new Sp(0, 5.6), w: new Sp(8, 5.6), h: new Sp(9, 5.6), pit: new Sp(.1, 5.6), fx: new Sp(0, 7), fy: new Sp(0, 7), fw: new Sp(1, 7), fh: new Sp(.6, 7), dof: new Sp(4, 6) };
const P = { open: new Sp(0, 2.7), ring: new Sp(0, 8.5), away: new Sp(0, 6), back: new Sp(0, 5.6), tools: new Sp(0, 6), hour: new Sp(S.hour, 3.6), spin: new Sp(0, 4.4), zoom: new Sp(1, 9), tray: new Sp(0, 5.4), brand: new Sp(1, 3.2), mark: new Sp(0, 6) };
const turnOf = a => a - Math.round(a / (PI * 2)) * PI * 2; // same facing, shortest way round
let yaw = 0, yawV = 0, ringDrag = 0, stir = 0, swapT = -9, swapFrom = null;

/* ---------- tools ---------- */
const cache = {}, live3 = []; // live3: tools now on stage
const plinth = mk(b => { b.cyl(.98, .1, IVORY, 0, -.1, 0, { m: 'gloss', n: 64 }); b.tor(.98, .026, GOLD, 0, -.02, 0, { m: 'metal', n: 72 }); b.lat([[.0, -.9], [.7, -.86], [.62, -.7], [.78, -.24], [.92, -.1]], '#f0e3c8', 0, 0, 0, { m: 'gloss', n: 56 }); });
function tool3(name) { return cache[name] ||= (() => { const g = new T.Group(), t = TOOLS3D[name](), pl = plinth.clone(); t.u(1, 0); g.add(t.g, pl); const bx = new T.Box3(), b1 = new T.Box3(); for (const [a, b] of [[2.4, .9], [4, 0], [1, 0]]) { t.u(a, b); t.g.updateMatrixWorld(true); t.g.traverse(m => { if (m.isMesh && !m.isInstancedMesh && m.visible && !m.material.transparent) bx.union(b1.setFromObject(m)); }); } // measured moving as well as at rest, so nothing rises into the title
  const sz = bx.getSize(new T.Vector3()), fit = clamp(Math.min(2.0 / sz.y, 1.95 / Math.max(sz.x, sz.z * .9)), .82, 1.42); if (t.fit) return { name, g, t, pl, tap: -9, top: t.top }; t.g.scale.setScalar(fit); const box = { max: { y: bx.max.y * fit } }; return { name, g, t, pl, tap: -9, top: Math.min(2.8, box.max.y) }; })(); }
function setTools(names) { // swap only what changed; leaving ones shrink, new ones pop in
  live3.forEach(o => { if (!names.includes(o.name)) o.gone = true; });
  names.forEach((n, i) => { let o = live3.find(l => l.name === n); if (!o) { const c = tool3(n); o = { ...c, name: n, c, px: new Sp(0, 7), py: new Sp(2, 7), pz: new Sp(0, 7), s: new Sp(0, 9), fresh: true, d: i * .09, born: clock() }; scene.add(c.g); live3.push(o); } o.gone = false; o.i = i; });
}
function placeTool(o, dt, t) {
  const n = S.step, i = o.i; let x = 0, y = 0, z = 0, s = 0;
  const tp = here().w ? here().w.top : 3; const on = a => [sin(a) * TR, TY, cos(a) * TR]; if (n === 6) { [x, y, z] = on(0); s = 1.16; } if (n === 2) { [x, y, z] = on(TA[i]); s = i === 1 ? .64 : .6; }
  if (n === 3) { const a = [0, 2.05, -2.05][i]; x = sin(a) * 1.62; z = 8.2 + cos(a) * 1.5; y = -1.35; s = i ? .74 : 1; }
  if (n === 7) { x = 0; z = 9.7; y = -1.35; s = S.tiny ? 0 : 1; } if (o.c.t.hero) o.c.t.hero(n === 7);
  if (n === 4) { const k = i; x = [0, -1.72, 1.72][k]; y = [-.35, -1.05, -1.3][k]; z = 8.2 + (k ? -.25 : .25); s = [.98, .74, .74][k]; }
  if (n === 5) { s = 0; x = o.px.t; y = o.py.t; z = o.pz.t; }
  if (o.gone || !s || S.tale) { s = 0; x = o.px.t; y = o.py.t + (o.gone ? 0 : 0); z = o.pz.t; }
  if (o.fresh) { o.fresh = false; o.px.set(x); o.py.set(y - .12); o.pz.set(z); }
  o.px.to(x); o.py.to(y); o.pz.to(z); if (t - o.born > o.d && !(o.c.t.wait && t - o.born < .9 && o.c.t.wait())) o.s.to(s); // decoded first, then shown
  const g = o.c.g, float = n === 2 || n === 5 || n === 6; g.position.set(o.px.u(dt), o.py.u(dt), o.pz.u(dt) - (float ? 1.7 * (1 - clamp(P.tray.v)) : 0)); const sc = Math.max(.0001, o.s.u(dt)); g.scale.setScalar(sc); g.visible = sc > .004; o.sc = sc;
  o.fl = (o.fl ?? 1) + ((float ? 1 : 0) - (o.fl ?? 1)) * Math.min(1, dt * 6); o.c.pl.scale.set(1 - o.fl * .25, Math.max(.001, 1 - o.fl), 1 - o.fl * .25); o.c.pl.visible = o.fl < .97 && !(n === 7 && o.c.t.hero);
  g.rotation.y = float ? sin(t * .5 + i) * .12 + x * .04 : ((n === 3 || n === 7) && i === 0 ? yaw * 1 : -x * .12);
  const k = t - o.c.tap, p = k < 1.5 ? (k < .28 ? ease(k / .28) : 1 - ease((k - .5) / 1)) : 0; if (g.visible) o.c.t.u(t, RM ? 0 : p);
  if (o.gone && sc < .005) { scene.remove(g); live3.splice(live3.indexOf(o), 1); }
}
const poke = o => { if (o) { o.c.tap = clock(); buzz(12); } };

/* ---------- camera framing: always fits the space the panels leave free ---------- */
let free = { x: 0, y: .1, w: 1, h: .6 }, VW = 1, VH = 1;
function measure() { VW = main.clientWidth; VH = main.clientHeight; const short = VW > VH * 1.05 && VH < 500, wide = short || VW > VH * 1.05 && VW > 760; main.classList.toggle('wide', wide); main.classList.toggle('short', short); main.classList.remove('slim'); if (S.step === 7 && !wide && VH - sheetH - head.getBoundingClientRect().bottom < 116) main.classList.add('slim'); const a = head.getBoundingClientRect(), b = sheet.getBoundingClientRect(), top = short ? 56 : wide ? 0 : a.bottom + 4, bot = wide ? VH : VH - sheetH - 6, l = wide ? b.right + 10 : 0; $('#shade').style.height = S.step === 5 || S.step === 7 ? a.bottom + 22 + 'px' : ''; const room = bot - top, h = Math.max(S.step === 7 ? 60 : 96, room); S.tiny = S.step === 7 && (short ? main.classList.contains('tight') : room < 74); // no room to read the object: it steps back instead of showing a cut-off sliver
  free = { x: ((l + VW) / 2 / VW) * 2 - 1, y: 1 - (top + h / 2) / VH * 2, w: (VW - l) / VW, h: h / VH }; C.fx.to(free.x); C.fy.to(free.y); C.fw.to(free.w); C.fh.to(free.h); }
function frameStep() {
  const n = S.step, q = (x, y, z, w, h, p, d) => { C.x.to(x); C.y.to(y); C.z.to(z); C.w.to(w); C.h.to(h); C.pit.to(p); C.dof.to(d); };
  if (n === 0) q(0, .55, 0, 5.1, 6.1, .1, 6); const tp = here().w ? here().w.top : 3, span = (a, b) => [(a + b) / 2, b - a]; if (n === 1) { const [y, h] = span(-2.5, tp + 1.25); q(0, y, 0, 6.75, h, .36, 4.2); } if (n === 6 || n === 2) { const [y, h] = span(-3.75, tp + .45); q(0, y, 0, 7.7, h, .34, 5); }
  if (n === 3) S.zoom ? q(0, -.35, 9.7, 2.7, 2.6, .2, 1.4) : q(0, -.2, 8.4, 4.7, 3.7, .24, 2.2); if (n === 7) { const o = live3.find(l => !l.gone && l.i === 0), tpp = o ? o.c.top : 2, vw = o && o.c.t.view; if (vw) { const lo = vw.lo * o.c.t.g.scale.x; const up = vw.up || 0; q(0, -1.35 + (lo + tpp + up) / 2, 9.7, vw.w, tpp - lo + .1 + up, vw.pit, 1.6); } else q(0, -1.42 + tpp / 2, 9.7, 2.35, tpp + .34, .16, 1.6); } if (n === 4) q(0, -.3, 8.3, 5.3, 3.9, .16, 2.6); if (n === 5) { const [y, h] = span(-.62, tp + .2); q(0, y, 0, 5.5, h, .17, 6); } // close: the place rises from behind the sheet
}
function applyCam() {
  const T2 = Math.tan(cam.fov * PI / 360), asp = VW / VH, z = P.zoom.v, dist = Math.max(C.h.v / 2 / T2 / C.fh.v, C.w.v / 2 / (T2 * asp) / C.fw.v) * z, pit = clamp(C.pit.v + tiltY, -.02, .95), y = S.step === 3 || S.step === 4 || S.step === 7 ? lean : 0;
  cam.position.set(C.x.v + sin(y) * dist * cos(pit), C.y.v + sin(pit) * dist, C.z.v + cos(y) * dist * cos(pit)); cam.lookAt(C.x.v, C.y.v, C.z.v); cam.near = Math.max(1, dist - 14); cam.far = dist + 46; cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] = -C.fx.v; cam.projectionMatrix.elements[9] = -C.fy.v; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
  G.comp.uniforms.fo.value.set(dist, C.dof.v, C.dof.v * 2.4);
}
let tiltY = 0, tiltV = 0, lean = 0, sheetH = 0;

/* ---------- loop ---------- */
let last = clock(), textDark = null; const v3 = new T.Vector3();
function frame() {
  requestAnimationFrame(frame); if (document.hidden) { last = clock(); return; } const now = clock(), dt = Math.min(.05, now - last); if (spd) speed((now - last) * 1000); G.pace((now - last) * 1000); last = now; tick(now, dt);
}
const spd = /speed/.test(location.hash) ? document.createElement('div') : null; if (spd) { spd.id = 'spd'; main.appendChild(spd); G.R.info.autoReset = false; } const ft = [];
function speed(ms) { ft.push(ms); if (ft.length < 60) return; const a = ft.reduce((x, y) => x + y) / 60, w = [...ft].sort((x, y) => y - x)[2]; ft.length = 0; spd.textContent = `${Math.round(1000 / a)} frames a second, slowest ${Math.round(w)} ms, picture level ${G.tier + 1} of 4, ${G.R.info.render.calls} draws`; }
function tick(t, dt) { 
  if (spd) { G.R.info.reset(); }
  uni.time.value = t; tickScreen(t); for (const k in P) P[k].u(dt); for (const k in C) C[k].u(dt);
  if (!ptr.size) { yaw += yawV * dt; yawV *= Math.exp(-dt * 2.2); if (S.step === 0) yaw = turnOf(yaw) * Math.exp(-dt * 1.1); else if (S.step === 2) { const lim = clamp(yaw, -1.1, 1.1); yaw = lim + (yaw - lim) * Math.exp(-dt * 7); } else yaw *= Math.exp(-dt * 2.5); if (S.step === 3 || S.step === 4 || S.step === 7) yaw *= Math.exp(-dt * 1.5); tiltY *= Math.exp(-dt * 2); } lean += ((S.step === 3 || S.step === 7 ? yaw * .1 : 0) - lean) * Math.min(1, dt * 6);
  setHour(P.hour.v); { // each place owns its sky at its own hour; the opening keeps the first version's teal to sand gradient
    const v = P.ring.v, i0 = Math.floor(v), f = v - i0, pa = wrap(i0), pb = wrap(i0 + 1), hr = mix(PLACES[pa].hour, PLACES[pb].hour, f), k = .82 * clamp(1.35 - Math.abs(P.hour.v - hr) / 3.2); for (let j = 0; j < 3; j++) { tc.copy(SKY[pa][j]).lerp(SKY[pb][j], f); sky[j + 1].lerp(tc, k).lerp(BRAND[j], P.brand.v); } }
  const open = P.open.v; stir *= Math.exp(-dt * 1.1); G.dustS.stir = clamp(stir + Math.abs(yawV) * .25, 0, 2.2);
  if (auto && S.step === 0 && t - swapT > 5.2 && ready) swap(1);
  // worlds on their ring
  const away = P.away.v, bk = P.back.v, r1 = 7.5; let vis = 0;
  worlds.forEach(w => {
    if (!w.g) return; let d = near(w.i, P.ring.v); const act = Math.abs(d) < .5, a = d * PI / 3 * (1 + away * .5); const inJar = open < .2;
    let s = inJar ? (w.i === S.role ? 1 : 0) : act ? 1 : ease(clamp(open * 2.2 - .7 - Math.abs(d) * .15)) * .86 * (1 - away); if (Math.abs(d) > 1.75 || w.i >= ringN) s = 0; w.g.visible = s > .01; if (!w.g.visible) return; vis++; if (w.lit !== act) { w.lit = act; w.cast.forEach(m => { m.castShadow = act; }); }
    w.g.position.set(sin(a) * r1, -(1 - cos(a)) * 1.3 - bk * 3.1, -(1 - cos(a)) * r1 - bk * 3.6); const m = mix(s, act ? 1 : s, clamp(Math.abs(d) * 2)); w.g.scale.setScalar(act ? mix(1, .86, clamp(Math.abs(d) * 2) * (1 - 0)) * 1 : m); const gs = act && S.step < 2 ? mix(PS, 1, ease(clamp((open - .22) / .6))) : 1; if (gs < 1) { w.g.scale.multiplyScalar(gs); const k = 1 - ease(clamp((open - .22) / .6)); w.g.position.y += .2 * k; w.g.position.x += .05 * k; }
    w.g.rotation.y = (act ? yaw + (S.step === 2 ? sin(t * .25) * .16 : 0) : 0) - a * .55 + P.spin.v * (inJar || S.step === 0 ? 1 : 1);
    const gr = inJar || S.step === 0 ? clamp((t - swapT) / .75) : 1; w.in.scale.set(1, RM ? 1 : Math.max(.001, w.i === S.role && S.step === 0 ? back(gr) : 1), 1); w.w.u(t, dt, P.hour.v); const gl = uni.night.value; w.shell.children[w.shell.children.length - 1].material.opacity = .92 * (S.step === 0 ? 0 : clamp(open * 2 - .5)) * (1 - clamp(P.tray.v * 1.5)); w.signs.forEach(m => { m.material.emissiveIntensity = m.userData.sign * gl * .9; });
  });
  const aw = here(); if (aw.w) { const L = aw.w.lamp, g = aw.g, l = G.lamps[0]; v3.set(L[0], L[1], L[2]); g.localToWorld(v3); l.position.copy(v3); l.color.set(L[3]); l.intensity = L[4] * uni.night.value * (1 - bk * .5) * Math.pow(g.scale.x, 1.6); } // a small place needs a small light
  const l2 = G.lamps[1]; l2.position.set(-1.4, 2.2, 10.6); l2.color.set('#ffd9a6'); l2.intensity = P.tools.v * uni.night.value * 13; 
  P.mark.to(Math.tanh(yaw) * .42 + (RM ? 0 : sin(t * .6) * .07)); pill.u(S.step > 1 ? 1 : open, P.mark.v); // the place inside turns; the printed mark only leans, so it stays readable
  const grow = ease(clamp((open - .22) / .6)); G.jar(grow);
  const tk = P.tray.v; tray.visible = tk > .01 && bk < .6; wideLedge.visible = S.step < 6; oneLedge.visible = !wideLedge.visible; tray.position.set(0, TY - bk * 3, -1.7 * (1 - tk) - bk * 3.6); tray.scale.setScalar(mix(.9, 1, tk));
  G.dust(t, dt); for (const o of [...live3]) placeTool(o, dt, t);
  const fz = S.step === 3 || S.step === 4 || S.step === 7 ? 7 : 0; focusZ += (fz - focusZ) * Math.min(1, dt * 5); G.light(0, focusZ); applyCam(); G.back = bk; G.render(); pinsUpdate(); tone();
}
let focusZ = 0, ready = false;
const tint = new T.Color(), WH = new T.Color('#ffffff'), lum = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;
function tone() { const l = lum(sky[1]) * .85 + lum(sky[2]) * .15, d = 1.05 / (l + .05) > (l + .05) / .055; if (d !== textDark) { textDark = d; main.classList.toggle('night', d); } tint.copy(sky[1]); if (textDark) tint.multiplyScalar(l > .06 ? .5 : .9); else if (l < .45) tint.lerp(WH, .34); const k = tint.getHexString(); if (k !== main._k) { main._k = k; main.style.setProperty('--sky', '#' + k); } }

/* ---------- labels that ride on the model ---------- */
let pinList = [];
function setPins(list) { pins.innerHTML = list.map((p, i) => p.act ? `<button class="pin ${p.cls || ''}" data-act="${p.act}" aria-label="${p.aria || p.text}">${p.text}</button>` : `<span class="pin ${p.cls || ''}">${p.text}${p.cls === 'note' ? '<i></i>' : ''}</span>`).join(''); pinList = list.map((p, i) => ({ ...p, el: pins.children[i] })); }
function pinsUpdate() {
  const wide = main.classList.contains('wide'), left = wide ? sheet.getBoundingClientRect().right : 0, top = wide ? 20 : head.offsetTop + head.offsetHeight + 24, floor = (wide ? VH : VH - sheetH) - 24, tags = [];
  const set = (p, x, y, on) => { if (on) p.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; p.el.classList.toggle('off', !on); };
  if (pinList[0]?.cls === 'note') return notesUpdate(left, top - 18, floor + 12);
  for (const p of pinList) { const at = p.at(); if (!at) { set(p, 0, 0, false); continue; } v3.set(...at).project(cam); const w = p.el.offsetWidth / 2 + 6, x = clamp((v3.x + 1) / 2 * VW, w + left, VW - w), y = (1 - v3.y) / 2 * VH - (p.up ?? 0), on = v3.z < 1 && Math.abs(v3.x) < 1.02; if (p.cls === 'tag') tags.push({ p, x, y, w, on }); else set(p, x, Math.max(top, y), on && (wide || y < floor + 10)); }
  if (tags.length) { // side labels share one line; the middle one drops below them only when they would touch
    const [a, m, b] = tags, base = Math.min(a.y, b.y), hit = Math.abs(m.x - a.x) < m.w + a.w - 4 || Math.abs(m.x - b.x) < m.w + b.w - 4, y = Math.min(base, floor - (hit ? 40 : 0)); set(a.p, a.x, y, a.on); set(b.p, b.x, y, b.on); set(m.p, m.x, hit ? y + 40 : y, m.on); }
}
// anatomy labels: two even columns beside the object, each tied by a fine line to a point measured on the surface. No room, no labels.
function notesUpdate(left, top, floor) {
  const room = floor - top > 100 && VW - left > 318 && !S.tiny, cx = (left + VW) / 2, half = Math.min(VW - left, Math.max(390, (floor - top) * 1.9)) / 2 - (VW - left < 350 ? 7 : 16), show = { [-1]: [], 1: [] };
  for (const p of pinList) { const at = room && p.at(cam); p.el.classList.toggle('off', !at); if (!at) continue; at.project(cam); show[p.side].push({ el: p.el, x: (at.x + 1) / 2 * VW, y: (1 - at.y) / 2 * VH }); }
  const gap = Math.min(Math.max(56, (floor - top) / 4), (floor - top - 26) / 2), mid = (top + floor) / 2;
  for (const side of [-1, 1]) show[side].sort((a, b) => a.y - b.y).forEach((q, i, all) => { const w = q.el.offsetWidth, x = side < 0 ? cx - half : cx + half - w, y = mid + (i - (all.length - 1) / 2) * gap, x0 = side < 0 ? x + w : x, dx = q.x - x0, dy = q.y - y; q.el.style.transform = `translate(${x.toFixed(1)}px,${(y - 13).toFixed(1)}px)`; const l = q.el.lastElementChild; l.style.left = side < 0 ? '100%' : 0; l.style.width = Math.hypot(dx, dy).toFixed(1) + 'px'; l.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`; });
}
const trayTag = a => () => P.tray.v > .8 ? [sin(a) * 4.0, TY - .2, cos(a) * 4.2] : null;
const toolTop = i => { const o = live3.find(l => l.i === i && !l.gone); if (!o || o.sc < .25) return null; const g = o.c.g; return [g.position.x, g.position.y + (o.c.top + .26) * o.sc, g.position.z]; };

/* ---------- panels ---------- */
const I = { back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', go: '<path d="M4 12h15M13 6l6 6-6 6"/>', tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', up: '<path d="M12 19V6M6 11l6-6 6 6"/>', key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3.5M15 12v2.5"/>', light: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.400 5.600L17 7M7 17l-1.400 1.400"/>' }, ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const clockText = h => { const m = Math.round((h % 1) * 60), H = Math.floor(h); return `${(H + 11) % 12 + 1}:${String(m).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
const roll = s => `<span class="roll" aria-hidden="true">${[...String(s)].map(c => /\d/.test(c) ? `<i style="--d:${c}"><b>0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9</b></i>` : `<em>${c === ' ' ? '&nbsp;' : c}</em>`).join('')}</span>`;
function setRoll(el, s) { const n = el.children, cs = [...String(s)]; if (n.length !== cs.length || cs.some((c, i) => /\d/.test(c) !== (n[i].tagName === 'I'))) { el.outerHTML = roll(s); return; } cs.forEach((c, i) => { if (n[i].tagName === 'I') n[i].style.setProperty('--d', c); else n[i].innerHTML = c === ' ' ? '&nbsp;' : c; }); }
const cta = (t, act = 'next') => `<button class="cta" data-act="${act}"><span>${t}</span>${ic('go')}</button>`;
const lightRow = () => `<label class="light"><span class="lt">Light at <span class="sr">${clockText(S.hour)}</span>${roll(clockText(S.hour))}</span><input id="hour" type="range" min="8" max="22" step="0.25" value="${S.hour}" aria-label="Time of day" aria-valuetext="${clockText(S.hour)}"></label>`;
const VIEWS = [
  () => [`<h1>Welcome to StewardMD</h1><p>Built for doctors and medical students.</p>`, `<p class="hint">Spin the capsule to see who is inside.</p>${cta('Get started')}`],
  () => [`<h1>Who are you?</h1><p>Swipe to walk around. Tap a place to wake it up.</p>`, `<div class="who"><button class="rnd" data-act="prev" aria-label="Previous">${ic('back')}</button><div class="wt" aria-live="polite"><span class="ct">${roll(S.role + 1)} <span>of 6</span></span><h2>${role().label}</h2><p>${role().sub}</p></div><button class="rnd" data-act="nextrole" aria-label="Next">${ic('next')}</button></div>${cta('This is me')}`],
  () => { const g = S.spec === 'General', K = Object.keys(role().choices), i = K.indexOf(S.spec); if (S.list) return [`<h1>${role().label}</h1><p>Pick your specialty.</p>`, grid(K, S.spec, 'spec', 'Specialty') + (HOST ? '<button class="all" data-act="other">Another specialty</button>' : '')]; return [`<h1>${role().label}</h1><p>${g ? 'Three tools to start with. Tap one to try it.' : 'Your tools change with your specialty.'}</p>`, `${g ? '' : stepper(S.spec, `${roll(i + 1)} <span>of ${K.length}</span>`, '', 'specprev', 'specnext', 'specialty', `<button class="all" data-act="list">See all ${K.length}</button>`)}${lightRow()}${cta('Show my tools')}`]; },
  () => { const K = tools(), n = K[S.tool], c = K.filter(x => S.tried[x]).length; if (S.list) return [`<h1>Your toolkit</h1><p>${K.length} tools, in the order that suits you.</p>`, grid(K, n, 'jump', 'Your tools')]; return [`<h1>Your toolkit</h1><p>${c ? `You have tried ${c} of ${K.length}.` : 'Each one has a working example. Try it.'}</p>`, `${stepper(n + smp(n), `${roll(S.tool + 1)} <span>of ${K.length}${S.tried[n] ? ', tried' : ''}</span>`, desc(n), 'toolprev', 'cycle', 'tool', `<button class="all" data-act="list">See all ${K.length}</button>`)}${cta('Try ' + n, 'try')}<button class="ghost" data-act="next">Choose what opens first</button>`]; },
  () => { if (S.list) return [`<h1>Make it yours</h1><p>Pick the one that opens first.</p>`, grid(tools(), tools()[S.first], 'first', 'Opens first')]; return [`<h1>Make it yours</h1><p>Which one should open first?</p>`, `<ol class="ord">${order().slice(0, 3).map((i, k) => `<li><span class="no">${k + 1}</span><b>${tools()[i]}</b>${k ? `<button class="sm" data-act="first" data-v="${i}" aria-label="Open ${tools()[i]} first">${ic('up')}Make first</button>` : '<span class="opens">Opens first</span>'}</li>`).join('')}</ol><button class="all" data-act="list">Pick from all ${tools().length}</button><button class="slide" data-act="save" aria-label="Save my setup"><span class="st">Slide to save</span><span class="knob">${ic('key')}</span></button>`]; },
  () => [`<h1>Your place is ready</h1><p>${role().label}${S.spec === 'General' ? '' : `, ${S.spec}`}</p>`, `<ul class="done">${[['Opens first', tools()[S.first]], ...order().slice(1, 3).map((x, k) => [k ? 'Then' : 'Next', tools()[x]])].map(([a, b], i) => `<li style="--i:${i}"><span class="tk">${ic('tick')}</span><span>${a}</span><b>${b}</b></li>`).join('')}</ul>${HOST ? cta('Continue', 'finish') : cta('Return to workspace', 'return')}<div class="lnk"><button class="ghost" data-act="look">See where every tool lives</button>${HOST ? '' : '<button class="ghost" data-act="reset">Replay</button>'}</div>`],
  () => { const p = PLACES[S.place], T1 = p.tools.map(x => x[1]), n = T1[S.pick]; if (S.list) return [`<h1>${p.place}</h1><p>All ${T1.length} tools here.</p>`, grid(T1, n, 'pick', 'Tools here')]; return [`<h1>${p.place}</h1><p>Place ${S.place + 1} of ${PLACES.length}. Swipe for the next.</p>`, `${stepper(n + smp(n), `${roll(S.pick + 1)} <span>of ${T1.length} tools</span>`, desc(n), 'pickprev', 'picknext', 'tool', T1.length > 1 ? `<button class="all" data-act="list">See all ${T1.length}</button>` : '')}${cta('Try ' + n, 'try')}`]; },
  () => { const n = S.name, who = lockNote(n); return [`<h1>${n}${smp(n)}</h1><p>${who || desc(n)}</p>`, null]; }
];
const desc = n => TOOL[n].replace('CHA2DS2-VASc', '<span class="nb">CHA2DS2-VASc</span>');
const grid = (K, cur, act, label) => `<div class="grid" role="radiogroup" aria-label="${label}">${K.map((k, i) => `<button role="radio" aria-checked="${k === cur}" class="chip" data-act="${act}" data-v="${act === 'pick' ? i : k}">${k.replace('Otorhinolaryngology', 'Otorhino\u00adlaryngology')}</button>`).join('')}</div>`;
const stepper = (t, ct, sub, a, b, what, more) => `<div class="who"><button class="rnd" data-act="${a}" aria-label="Previous ${what}">${ic('back')}</button><div class="wt" aria-live="polite"><span class="ct">${ct}</span><h2>${t.replace('Otorhinolaryngology', 'Otorhino\u00adlaryngology')}</h2>${sub ? `<p>${sub}</p>` : ''}${more}</div><button class="rnd" data-act="${b}" aria-label="Next ${what}">${ic('next')}</button></div>`;
const LOCK = { student: ['NMC eLOGBook', 'Dictate', 'Documents', 'Review content', 'Colleagues', 'Hospital', 'ICU and Ward', 'Ward Sync', 'AgentConnect', 'Bedside dosing', 'Insulin', 'FollowCare', 'MAiTRI', 'OPD Queue'], intern: ['NMC eLOGBook', 'Review content', 'Colleagues', 'Ward Sync', 'AgentConnect', 'Hospital', 'FollowCare', 'MAiTRI', 'OPD Queue'] }, lockNote = n => (LOCK[role().id] || []).includes(n) ? `Example only. Opens for you after ${role().id === 'student' ? 'graduation' : 'registration'}.` : ''; // same list as role-features.js
const smp = n => SAMPLE.includes(n) ? '<em class="smp">Sample</em>' : '';
function nav() { const n = S.step; return `<div class="nav">${n > 5 ? `<button class="rnd" data-act="back" aria-label="Back">${ic('back')}</button>` : n && n < 5 ? `<button class="rnd" data-act="back" aria-label="Back">${ic('back')}</button><div class="dots" role="img" aria-label="Step ${n} of 4">${[1, 2, 3, 4].map(i => `<i class="${n > i ? 'on' : n === i ? 'on cur' : ''}"></i>`).join('')}</div>` : `<div class="logo"><img src="${LOGO}" alt=""><span>Steward<b>MD</b></span></div>`}${n === 5 ? '<span></span>' : n === 0 ? (saved ? '<button class="pill" data-act="restore">My setup</button>' : '<span></span>') : (HOST ? '<button class="pill" data-act="quit">Skip</button>' : '<button class="pill" data-act="reset">Restart</button>')}</div>`; }
let run = null; const nextTry = () => { const L = S.from === 6 ? PLACES[S.place].tools.map(x => x[1]) : tools(), i = L.indexOf(S.name); return L[i + 1] || null; };
function fit() {
  if (S.step !== 7) return; const cs = main.classList, sh = cs.contains('short'), src = $('.src', body), ft = body.lastElementChild, max = () => parseFloat(getComputedStyle(body).maxHeight), over = () => sh ? Math.max(...['.wid', '.two:last-child', '.sit'].map(q => { const e = $(q, body); return e.offsetTop + e.offsetHeight; }), $('.out', body).offsetTop + $('.out', body).offsetHeight + src.offsetHeight + ft.offsetHeight + 14) - body.offsetTop + 8 > max() : /* layout sizes, not scrollHeight: the entry animation moves the children */ src.offsetTop + src.offsetHeight - body.offsetTop + ft.offsetHeight + 6 > max();
  if (cs.contains('wide') && !sh) return; for (const c of ['f1', 'f2', 'f3', 'f4', 'f5']) { if (!over()) return; body.classList.add(c); cs.toggle('tight', /[345]/.test(c)); }
}
function resheet() { fit(); if (main.classList.contains('wide')) { if (main.classList.contains('short')) measure(); return; } const old = sheetH; sheet.style.height = 'auto'; const h = sheet.offsetHeight; if (Math.abs(h - old) < 2) { sheet.style.height = old + 'px'; measure(); return; } sheetH = h; sheet.style.height = old + 'px'; void sheet.offsetHeight; sheet.style.height = h + 'px'; measure(); }
function paint(dir = 1, soft = false) {
  const [h, b] = VIEWS[S.step](); main.dataset.step = S.step; head.innerHTML = nav() + `<div class="ttl">${h}</div>`; const old = sheetH; if (run) { run.stop(); run = null; } if (b === null) run = mount(body, S.name, `<div class="two"><button class="ghost2" data-act="show">Show me</button><button class="cta" data-act="trynext"><span>${nextTry() ? 'Next: ' + nextTry() : 'Done'}</span>${ic('go')}</button></div>`, { touch: d => { const o = live3.find(l => l.name === S.name && !l.gone); if (o && (d || clock() - o.c.tap > 1.6)) o.c.tap = clock(); }, done: () => { S.tried[S.name] = 1; setTimeout(() => hap($('.op.no', body) ? 'warning' : 'success'), 40); }, size: resheet }); else body.innerHTML = b; body.style.setProperty('--dir', dir); if (!soft) { body.classList.remove('in'); head.classList.remove('in'); void body.offsetWidth; body.classList.add('in'); head.classList.add('in'); }
  body.classList.remove('f1', 'f2', 'f3', 'f4', 'f5'); main.classList.remove('tight'); sheet.style.height = 'auto'; fit(); sheetH = sheet.offsetHeight; if (old && !RM && !main.classList.contains('wide')) { sheet.style.height = old + 'px'; void sheet.offsetHeight; sheet.style.height = sheetH + 'px'; } else sheet.style.height = main.classList.contains('wide') ? 'auto' : sheetH + 'px';
  edges(S.step === 6 && !S.list); bindSlide(); measure(); frameStep(); labels();
}
function edges(on) { let e = $('#edges'); if (!on) { if (e) e.remove(); return; } if (e) return; e = document.createElement('div'); e.id = 'edges'; e.innerHTML = `<button class="rnd" data-act="prev" aria-label="Previous place">${ic('back')}</button><button class="rnd" data-act="nextrole" aria-label="Next place">${ic('next')}</button>`; $('#ui').appendChild(e); }
const n5 = () => S.step === 5;
function labels() {
  const n = S.step; if (n === 6) return setPins([{ text: PLACES[S.place].tools[S.pick][1], cls: 'one', up: -18, at: trayTag(0) }]); if (n === 1) setPins([{ text: role().place, at: () => Math.abs(P.ring.v - P.ring.t) < .3 && P.open.v > .8 ? [0, worlds[S.role].w.top + .45, 0] : null }]);
  else if (n === 2) setPins(top3().map((x, i) => ({ text: x, cls: 'tag', up: -16, act: 'peek' + order()[i], aria: 'Try ' + x, at: trayTag(TA[i]) })));
  else if (n === 3) { const K = tools(), m = K.length; setPins([0, 1, m - 1].map((d, i) => { const j = (S.tool + d) % m; return { text: String(j + 1), cls: 'num' + (i ? '' : ' on'), up: 22, act: 'pin' + j, aria: `${j + 1}, ${K[j]}`, at: () => toolTop(i) }; })); }
  else if (n === 4) setPins(order().slice(0, 3).map((j, i) => ({ text: String(i + 1), cls: 'num' + (i ? '' : ' on'), up: 22, act: 'first' + j, aria: `Open ${tools()[j]} first`, at: () => toolTop(i) }))); else setPins(n === 7 ? (tool3(S.name).t.notes || []).map(x => ({ ...x, cls: 'note' })) : []);
}

/* ---------- actions ---------- */
let opening = false;
function start() { // welcome: capsule stays closed until Get started (or a tap on it), then opens before the next step
  if (opening || S.step !== 0) return; opening = true; auto = false;
  const b = $('[data-act="next"]', body); if (b) { b.disabled = true; b.querySelector('span').textContent = 'Opening…'; }
  P.open.to(1); G.burst('burst'); worlds[S.role].w.tap(clock() + .5);
  beats(['medium', 0], ['medium', 110], ['heavy', 240], ['heavy', 420], ['success', 660]);
  setTimeout(() => { go(1); opening = false; }, RM ? 60 : 1150);
}
function go(n) {
  const o = S.step; n = clamp(n, 0, 7); if (n === 7) S.from = o; if (n === o) return; if (n === 6) { ringN = 7; P.ring.set(o === 7 ? S.place : S.role); if (o !== 7) { S.place = S.role; S.pick = 0; } } else if (n < 3 && ringN === 7) { P.ring.set(S.role); ringN = 6; } S.step = n; yaw = turnOf(yaw); S.zoom = false; auto = false; P.zoom.to(1); yawV = 0; for (let i = 0; i < 7; i++) if (n && (i < 6 || n > 4)) buildWorld(i);
  if (o === 0 && n && !opening) { G.burst('burst'); worlds[S.role].w.tap(clock() + .5); beats(['medium', 0], ['medium', 110], ['heavy', 240], ['heavy', 420], ['success', 660]); } // the twist, the pop, the halves letting go
  P.open.to(n ? 1 : 0); if (!n) { G.burst('jar'); P.hour.to(role().hour); S.hour = role().hour; swapT = clock() - 2; }
  P.away.to(n >= 2 && n !== 6 ? 1 : 0); if (o === 6 && n < 6) { P.ring.to(P.ring.t + near(S.role, P.ring.t)); P.hour.to(S.hour); } P.back.to(n === 3 || n === 4 || n === 7 ? 1 : 0); P.tray.to(n === 2 || n === 6 ? 1 : 0); P.brand.to(n ? 0 : 1); S.list = false; P.tools.to(n === 3 || n === 4 || n === 7 ? 1 : 0); if (n >= 2) { showTools(); warm(n === 6 ? PLACES[S.place].tools.map(x => x[1]) : tools()); } else live3.forEach(l => { l.gone = true; }); if (n === 5) { G.burst('fall'); setTimeout(() => S.step === 5 && worlds[S.role].w.tap(clock()), 900); } else if (o === 5 && n) G.dustS.mode = 'burst'; if (o === 6 && n === 5) G.dustS.mode = 'fall';
  paint(n > o ? 1 : -1); live.textContent = $('h1', head).textContent;
}
function showTools() { const n = S.step; setTools(n === 7 ? [S.name] : n === 6 ? [PLACES[S.place].tools[S.pick][1]] : n === 3 ? window3() : top3()); }
let warmT = 0; function warmShader() { const x = document.createElement('canvas'); x.width = x.height = 4; const m = new T.Mesh(new T.PlaneGeometry(.1, .1), new T.MeshPhysicalMaterial({ map: new T.CanvasTexture(x), roughness: .5, clearcoat: .3 })); m.material.map.colorSpace = T.SRGBColorSpace; m.castShadow = m.receiveShadow = true; m.position.y = -50; m.frustumCulled = false; scene.add(m); setTimeout(() => scene.remove(m), 1200); } // the glossy, textured material of the arm and the skin: made ready during the welcome screen
function warm(list) { clearTimeout(warmT); const q = list.filter(n => !cache[n]); const f = () => { const n = q.shift(); if (!n) return; const o = tool3(n); if (!o.g.parent) G.prep(o.g); warmT = setTimeout(f, 220); }; warmT = setTimeout(f, 700); } // builds the next tools while you read
function openTry(n) { S.name = n; go(7); }
// Try: first the tool's own swarm story, then the working example. Tools without a story open the example at once.
let tell = null;
async function tryTool(n, open = () => openTry(n)) {
  const track = trackOf(n); if (S.tale) return; if (!track) return open();
  tell ||= makeStory({ cam, hero: () => live3.find(l => !l.gone && l.i === 0), still: () => RM });
  const prep = n === 'PrepNucleus', more = prep ? 'Try one question' : 'Next tool', from = S.step; S.tale = n; const story = tell(track, [prep ? 'Next tool' : 'Try it yourself', more]); main.classList.add('tale'); main.inert = true; P.hour.to(23);
  const r = await story; S.tale = null; main.inert = false; main.classList.remove('tale'); P.hour.to(S.hour);
  if (r.skipped || prep === !!r.answers.more) return open(); // skipped, or the reader chose to try it
  S.tried[n] = 1; if (from === 7) go(S.from); if (S.step === 6) pickBy(1); else if (S.step === 3) toolBy(1); else paint(1);
}
function tryNext() { const n = nextTry(); if (!n) return go(S.from); S.name = n; if (S.from === 6) S.pick++; else S.tool = tools().indexOf(n); showTools(); paint(1); }
function setRole(i, keepHour) { const d = near(i, P.ring.t); S.role = ((i % 6) + 6) % 6; S.spec = Object.keys(role().choices)[0]; S.tool = S.first = 0; buildWorld(S.role); P.ring.to(P.ring.t + d); if (!keepHour) { S.hour = role().hour; P.hour.to(S.hour); } return d; }
function setPlace(i) { S.place = wrap(i); S.pick = 0; P.ring.to(P.ring.t + near(S.place, P.ring.t)); P.hour.to(PLACES[S.place].hour); setTools([PLACES[S.place].tools[0][1]]); }
const specBy = d => { const K = Object.keys(role().choices); setSpec(K[(K.indexOf(S.spec) + d + K.length) % K.length], d); }, pickBy = d => { const n = PLACES[S.place].tools.length; pick((S.pick + d + n) % n, d); };
function pick(i, d = 1) { S.list = false; S.pick = i; const n = PLACES[S.place].tools[i][1]; setTools([n]); poke(live3.find(l => l.name === n && !l.gone)); paint(d); }
function turn(d) { if (S.step === 6) { setPlace(Math.round(P.ring.t) + d); buzz(8); paint(d); here().w.tap(clock() + .45); return; } if (S.step !== 1) return; setRole(Math.round(P.ring.t) + d); buzz(8); paint(d, false); const at = clock() + .45; worlds[S.role].w.tap(at); }
function swap(d) { swapT = clock(); const r = ((S.role + d) % 6 + 6) % 6; buildWorld(r); S.role = r; S.spec = Object.keys(role().choices)[0]; S.tool = S.first = 0; P.ring.set(r); S.hour = role().hour; P.hour.to(S.hour); P.spin.v = turnOf(yaw) + d * PI * 2; P.spin.d = 0; yaw = yawV = 0; stir = 1.8; worlds[r].w.tap(clock() + .7); }
function setSpec(k, d = 1) { S.list = false; if (k === S.spec) return paint(1); S.spec = k; S.tool = S.first = 0; showTools(); paint(d); buzz(8);
  const w = worlds[S.role].w; if (w.floors) w.focusFloor = ({ 'Emergency Medicine': 0, 'Orthopaedics': 1, 'Cardiology': 3 })[k] ?? null; }
function focusTool(i) { const same = i === S.tool; S.list = false; S.zoom = same ? !S.zoom : false; S.tool = i; showTools(); poke(live3.find(l => l.i === 0 && !l.gone)); yaw = 0; paint(1, same); }
const toolBy = d => { const n = tools().length; S.zoom = false; focusTool((S.tool + d + n) % n); };
function makeFirst(i) { S.list = false; if (i === S.first) { poke(live3.find(l => l.i === 0)); paint(1, true); return; } S.first = i; showTools(); poke(live3.find(l => l.i === 0)); paint(1, true); buzz(15); }
function save() { saved = { id: S.role, spec: S.spec, tool: S.first, hour: S.hour }; if (!HOST) try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* private mode: still works for this visit */ } hap('success'); window.dispatchEvent(new CustomEvent('smd:onboard3d', { detail: { role: role().id, specialty: S.spec, first: tools()[S.first], tools: order().map(i => tools()[i]), hour: S.hour } })); go(5); }
function restore() { setRole(saved.id, true); P.ring.set(S.role); swapT = clock(); S.spec = saved.spec; S.first = Math.min(saved.tool, tools().length - 1); S.tool = S.first; S.hour = saved.hour; P.hour.to(S.hour); go(5); }
function reset() { live3.forEach(l => { l.gone = true; }); setRole(0); go(0); auto = !RM; }
const setClock = h => { S.hour = h; P.hour.to(h); const l = $('.light'); if (l) { setRoll($('.roll', l), clockText(h)); $('.sr', l).textContent = clockText(h); $('input', l).setAttribute('aria-valuetext', clockText(h)); } };
main.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act, v = b.dataset.v;
  if (a === 'next') { if (S.step === 0) start(); else go(S.step + 1); } else if (a === 'back') { if (S.list) { S.list = false; paint(-1); } else go(S.step === 7 ? S.from : S.step - 1); } else if (a === 'prev') turn(-1); else if (a === 'nextrole') turn(1); else if (a === 'reset') reset(); else if (a === 'restore') restore(); else if (a === 'return') go(3); else if (a === 'finish') HOST.done({ role: role().id, specialty: S.spec === 'General' ? null : S.spec, first: ACT[tools()[S.first]], tools: order().map(i => ACT[tools()[i]]) }); else if (a === 'other') HOST.done({ role: role().id, specialty: null, other: true }); else if (a === 'quit') HOST.done(null); else if (a === 'look') go(6); else if (a === 'list') { S.list = true; paint(1); $('.chip[aria-checked=true]').focus({ preventScroll: true }); } else if (a === 'specprev') specBy(-1); else if (a === 'specnext') specBy(1); else if (a === 'pickprev') pickBy(-1); else if (a === 'picknext') pickBy(1); else if (a === 'pick') pick(+v); else if (a === 'spec') setSpec(v); else if (a === 'cycle') toolBy(1); else if (a === 'toolprev') toolBy(-1); else if (a === 'jump') focusTool(tools().indexOf(v)); else if (a === 'try') tryTool(S.step === 6 ? PLACES[S.place].tools[S.pick][1] : tools()[S.tool]); else if (a === 'trynext') { const n = nextTry(); n ? tryTool(n, tryNext) : tryNext(); } else if (a === 'show') run.show(); else if (a === 'first') makeFirst(isNaN(v) ? tools().indexOf(v) : +v); else if (/^first\d/.test(a)) makeFirst(+a[5]); else if (/^pin\d/.test(a)) focusTool(+a[3]); else if (/^peek\d/.test(a)) { S.tool = +a[4]; tryTool(tools()[S.tool], () => { openTry(tools()[S.tool]); S.from = 3; }); } else if (a === 'save' && e.detail === 0) save(); });
main.addEventListener('input', e => { if (e.target.id === 'hour') setClock(+e.target.value); });
// slide to save: a gold knob on a leather bar; a key press works too
function bindSlide() { const s = $('.slide'); if (!s) return; const k = $('.knob', s); let x0 = null, x = 0; const max = () => s.clientWidth - k.offsetWidth - 12, set = v => { x = clamp(v, 0, max()); s.style.setProperty('--x', x + 'px'); s.style.setProperty('--p', x / max()); }; s.onpointerdown = e => { x0 = e.clientX - x; s.setPointerCapture(e.pointerId); s.classList.add('drag'); s.classList.remove('nudge'); }; s.onpointermove = e => { if (x0 !== null) set(e.clientX - x0); }; const end = () => { if (x0 === null) return; x0 = null; s.classList.remove('drag'); if (x > max() * .86) { set(max()); buzz([12, 40, 24]); s.classList.add('ok'); setTimeout(save, 260); } else { const small = x < 8; set(0); if (small) { void s.offsetWidth; s.classList.add('nudge'); } } }; s.onpointerup = end; s.onpointercancel = end; }

/* ---------- touch ---------- */
const ptr = new Map(); let g0 = null; const span = () => { const [a, b] = [...ptr.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); auto = false; g0 = { x: e.clientX, y: e.clientY, yaw, tilt: tiltY, ring: P.ring.t, t: clock(), lx: e.clientX, lt: clock(), pinch: ptr.size === 2 ? span() : 0, z: P.zoom.v, moved: g0 && ptr.size === 2 }; yawV = 0; });
canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); look.x = ((e.clientX - r.left) / r.width) * 2 - 1; look.y = ((e.clientY - r.top) / r.height) * 2 - 1; if (!g0 || !ptr.has(e.pointerId)) return; ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 2 && g0.pinch) { P.zoom.to(clamp(g0.z * g0.pinch / span(), .72, 1.24)); g0.moved = true; return; } const dx = e.clientX - g0.x, dy = e.clientY - g0.y; if (Math.hypot(dx, dy) > 9) g0.moved = true; const n = clock(); yawV = mix(yawV, clamp((e.clientX - g0.lx) / Math.max(.008, n - g0.lt) * .006, -9, 9), .4); g0.lx = e.clientX; g0.lt = n; if (S.step === 1 || S.step === 6) { P.ring.v = P.ring.t = g0.ring - dx / Math.min(VW, 520) * 1.15; P.ring.d = 0; const a = Math.round(P.ring.t), f = P.ring.t - a, A = PLACES[wrap(a)].hour, Bh = PLACES[wrap(a + Math.sign(f))].hour; P.hour.to(mix(A, Bh, Math.abs(f))); } else { yaw = g0.yaw + dx * .0085; if (S.step === 2) yaw = clamp(yaw, -1.5, 1.5); tiltY = clamp(g0.tilt + dy * .002, -.2, .4); } });
const up = e => { ptr.delete(e.pointerId); if (!g0) return; const g = g0, dx = e.clientX - g.x; if (ptr.size) { return; } g0 = null; if (g.pinch) return; if ((S.step === 1 || S.step === 6) && g.moved) { yawV = 0; const f = clamp(-dx / 60, -1, 1), d = Math.abs(dx) > 34 ? Math.sign(-dx) : 0; const n = Math.round(g.ring) + d; P.ring.t = g.ring; P.ring.to(g.ring); if (d) turn(d); else { P.ring.to(n); P.hour.to(S.step === 6 ? PLACES[S.place].hour : S.hour); } return; } if (S.step === 0 && g.moved && Math.abs(yawV) > 4.2) { swap(Math.sign(-yawV) || 1); return; } if (!g.moved) tap(e); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); g0 = null; if (S.step === 1 || S.step === 6) P.ring.to(Math.round(P.ring.t)); });
canvas.addEventListener('wheel', e => { e.preventDefault(); P.zoom.to(clamp(P.zoom.t + e.deltaY * .001, .72, 1.24)); }, { passive: false });
function hitTool(e) { let best = null, bd = 1e9; const r = canvas.getBoundingClientRect(); for (const o of live3) { if (o.gone || o.sc < .1) continue; const g = o.c.g; v3.set(g.position.x, g.position.y + o.sc, g.position.z).project(cam); const a = [(v3.x + 1) / 2 * VW, (1 - v3.y) / 2 * VH]; v3.set(g.position.x, g.position.y + o.sc * 2.1, g.position.z).project(cam); const rad = Math.abs((1 - v3.y) / 2 * VH - a[1]) * 1.12, d = Math.hypot(e.clientX - r.left - a[0], e.clientY - r.top - a[1]); if (d < rad && d < bd) { bd = d; best = o; } } return best; }
function tap(e) { const n = S.step; if (n === 0) return start(); const o = hitTool(e); if ((n === 6 || n === 7) && o) return poke(o); if (n === 7) return; if (n === 1 || n === 6) { const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / VW * 2 - 1 - free.x) / free.w; if (Math.abs(x) > .8) return turn(Math.sign(x)); here().w.tap(clock()); buzz(10); return; } if (n === 2) { if (o) poke(o); else { worlds[S.role].w.tap(clock()); buzz(10); } return; } if (n === 3) { if (o) focusTool((S.tool + [0, 1, tools().length - 1][o.i]) % tools().length); else if (S.zoom) { S.zoom = false; paint(1, true); } return; } if (n === 4) { if (o) makeFirst(order()[o.i]); return; } if (o) poke(o); else worlds[S.role].w.tap(clock()); }
window.addEventListener('keydown', e => { if (e.key === 'Escape' && S.list) { S.list = false; return paint(-1); } if (e.key === 'Escape' && S.step && S.step !== 5) return go(S.step === 7 ? S.from : S.step - 1); if (e.target.matches('input,.chip') || S.step === 7) return; if ((S.step === 1 || S.step === 6) && ['ArrowLeft', 'ArrowDown'].includes(e.key)) turn(-1); else if ((S.step === 1 || S.step === 6) && ['ArrowRight', 'ArrowUp'].includes(e.key)) turn(1); else if (S.step === 3 && ['ArrowLeft', 'ArrowRight'].includes(e.key)) toolBy(e.key === 'ArrowRight' ? 1 : -1); });
$('#sheet').addEventListener('keydown', e => { if (!e.target.classList.contains('chip')) return; const k = [...document.querySelectorAll('.chip')], i = k.indexOf(e.target), d = { ArrowRight: 1, ArrowDown: 2, ArrowLeft: -1, ArrowUp: -2 }[e.key]; if (d && k[i + d]) { e.preventDefault(); k[i + d].focus(); } });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 400); });

/* ---------- start ---------- */
new ResizeObserver(() => { G.resize(main.clientWidth, main.clientHeight); sheet.style.height = 'auto'; sheetH = 0; paint(1, true); }).observe(main);
(async () => { try { await Promise.race([document.fonts.load('700 40px "Atkinson Hyperlegible Next"'), new Promise(r => setTimeout(r, 900))]); } catch (e) { /* system font */ } buildWorld(0); swapT = clock(); G.resize(main.clientWidth, main.clientHeight); paint(1); for (const k in C) C[k].v = C[k].t; ready = true; if (!manual) requestAnimationFrame(frame); $('#boot').remove(); main.classList.add('ready'); if (HOST) HOST.ready(); let i = 1; const idle = () => { if (i < 7) { buildWorld(i++); setTimeout(idle, 160); } else if (!manual) { warmShader(); loadSkin(t => G.R.initTexture(t)); } }; setTimeout(idle, 700); window.__ready = true; })();
let manual = /[?&#]manual/.test(location.href);
if (HOST) { // inside StewardMD
  document.body.classList.add('app'); if (HOST.pre) document.body.classList.add('pre'); const inset = () => { const i = HOST.insets(); document.documentElement.style.setProperty('--sat', i.top + 'px'); document.documentElement.style.setProperty('--sab', i.bottom + 'px'); }; inset(); addEventListener('resize', inset);
  canvas.addEventListener('webglcontextlost', () => { const t = setTimeout(() => HOST.fail('context'), 4000); canvas.addEventListener('webglcontextrestored', () => clearTimeout(t), { once: true }); });
  window.SMD_OB3D_BACK = () => { if (S.tale) window.SMD_STORY.abort(); else if (S.step) $('[data-act=back]')?.click() ?? go(S.step - 1); else return false; return true; }; // Android back
}
window.SMD_OB3D = { loadSkin, state: S, roles: ROLES, show: n => setTools(n), go, tick, setRole: i => { setRole(i); P.ring.set(S.role); if (S.step === 1) paint(1); }, setSpec, openTry, focusTool, get run() { return run; }, makeFirst, setClock, stage: G, worlds, P, C, live3, tools3d: Object.keys(TOOLS3D), tap: () => worlds[S.role].w.tap(clock()),
  // test hook: settle all springs and draw one frame
  settle(n = 60, dt = .03) { let t = clock(); const sh = G.render; G.render = () => {}; for (let i = 0; i < n; i++) tick(t += dt, dt); G.render = sh; tick(t + dt, dt); } };
