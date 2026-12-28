// One unbroken camera move through real places: outside, through the door, along the corridor, through the next door, to the table.
// Every place keeps its own shapes and light. The place behind an opening is drawn first, and the place in front leaves the opening free.
import * as T from 'three';
const V = (a, b, c) => new T.Vector3(a, b, c), cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = u => u * u * (3 - 2 * u), Z = V(0, 0, 1);
export const DOORS = ['er', 'ward', 'med', 'paed', 'surg', 'anaes', 'ob', 'ortho', 'icu', 'ct', 'cath', 'eye', 'ent', 'duty'], CORP = ['er', 'med', 'surg', 'anaes', 'paed', 'ob', 'ortho', 'icu', 'ct', 'cath', 'eye', 'ent'], ONCO = ['chemo', 'linac', 'petct', 'proton'];
const WX = 1.75, WY = 1.9, BAY = 3.6, LEAF = .72, DH = 2.34, FZ = 1, EYE = 1.62, doorY = i => WY + 3.1 + (i >> 1) * BAY, side = i => i % 2 ? 1 : -1;
// where each building opens, in its own metres: the plane of the door, its size, and the spot behind it where the next place begins
export const OPEN = {
  tower: { y: 17.35, x: [-1.35, 1.35], z: [0, 2.9], at: [0, 17.4, 0], leave: 6.9 }, onco: { y: 17.35, x: [-1.35, 1.35], z: [0, 2.9], at: [0, 17.4, 0], leave: 6.9 },
  'gh-gold': { y: 1.95, x: [-1.62, 1.62], z: [1.0, 5.1], at: [0, 1.9, 1], leave: 4.95 }, 'gh-night': { y: 1.95, x: [-1.62, 1.62], z: [1.0, 5.1], at: [0, 1.9, 1], leave: 4.95 },
  phc: { y: .30, x: [-.78, .78], z: [.4, 2.95], at: [0, .32, .5], leave: 3 }, 'clinic-out': { y: 15.27, x: [-.74, .44], z: [-.24, 2.25], at: [-.15, 15.3, -.16], leave: 2.35 },
};
// how the small building in the bowl answers to the full-size one: a shared spot (front of the middle, at floor level) in both, and the size ratio across and up. from: where on the road the camera comes in
export const TWIN = {
  tower: { a: [0, -1.6, 0], s: [0, -1.168, 0], f: [1.37, 1.37], from: 0, sky: ['#7fa0c4', '#c3cdd8', '#f0dcc0'], pane: { y: 6.5, x: [-2.4, 2.4], z: [0, 3.2] } }, onco: { a: [0, -1.6, 0], s: [0, -1.168, 0], f: [1.37, 1.37], from: 0, sky: ['#86abc4', '#d5d8d8', '#f6e6d8'] },
  phc: { door: -.26, a: [0, 0, .48], s: [0, 1.2, .48], f: [1, 1], from: .9, sky: ['#7f9cc0', '#b9c8d6', '#e6dcc8'] }, 'clinic-out': { door: -.225, a: [-.15, 15, -.16], s: [-1.7, -.2, .3], f: [.9, 1], from: 1.8, sky: ['#1a2036', '#3a3548', '#6a5148'] },
  college: { door: -.415, pane: { y: 1.95, x: [-1.62, 1.62], z: [1, 5.1] }, a: [0, -1.8, 1], s: [0, 2.7, .5], f: [1.78, 1.36], from: 3.5, sky: ['#7fa6cf', '#bcd0e0', '#e8e2d2'] }, 'gh-gold': { door: -.415, a: [0, -1.8, 1], s: [0, 2.7, .5], f: [1.78, 1.36], from: 2.3, sky: ['#8fa9c9', '#c3cbd6', '#ecdcc4'] }, 'gh-night': { door: -.415, a: [0, -1.8, 1], s: [0, 2.7, .5], f: [1.78, 1.36], from: 2.3, sky: ['#0b1430', '#1a2747', '#2c3a58'] },
};
const rectY = (o, d = 0) => [[o.x[0], o.y + d, o.z[0]], [o.x[1], o.y + d, o.z[0]], [o.x[1], o.y + d, o.z[1]], [o.x[0], o.y + d, o.z[1]]];
export function makeShot(R) {
  let DR = DOORS;
  let ext = null, wing = null, room = null, old = null, MW = new T.Matrix4(), track = [], total = 0; const v = new T.Vector3(), inv = new T.Matrix4(), hinge = {};
  const put = (m, a) => a.clone().applyMatrix4(m), turn = (m, a) => a.clone().transformDirection(m);
  // the room's own ground plan turned and set down behind its door
  const roomFrame = (w, name) => { const [p] = w.pose(0, 0, 0), m = new T.Matrix4(); if (wing) { const i = DR.indexOf(name), s = side(i); m.makeRotationZ(-s * Math.PI / 2).setPosition(s * (WX + .01), doorY(i), FZ).multiply(new T.Matrix4().makeTranslation(-p.x, -(p.y - .25), 0)); return MW.clone().multiply(m); } const o = OPEN[ext.name]; return m.makeTranslation(o.at[0] - p.x, o.at[1] - (p.y - .25), o.at[2]); };
  const add = (L, zone, M, w, s, p, d) => L.push({ zone, s, p: put(M, p), d: turn(M, d), w });
  const own = (L, zone, M, w, a, b, st) => { const n = Math.max(1, Math.round(Math.abs(b - a) / st)); for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, [p, q] = w.pose(s, 0, 0), d = q.sub(p).normalize(); add(L, zone, M, w, s, p, d); } };
  function bridge(L, pts, zoneOf) { // a smooth road through the given stops, looking along with them
    const c = new T.CatmullRomCurve3(pts.map(q => q[0]), false, 'centripetal'), n = pts.length - 1, N = n * 14; let q0 = 0; for (let i = 1; i < N; i++) { const u = i / N, k = Math.min(n - 1, Math.floor(u * n)), f = u * n - k, D = [-1, 0, 1, 2].map(j => pts[cl(k + j, 0, n)][1]), d = V(0, 0, 0); ['x', 'y', 'z'].forEach(a => { const [p0, p1, p2, p3] = D.map(e => e[a]); d[a] = .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3); }); const p = c.getPoint(u); L.push({ ...zoneOf(p, u), p, d: d.normalize() }); } }
  const W = (x, y, z, dx, dy, dz = -.045) => [put(MW, V(x, y, FZ + EYE + (z || 0))), turn(MW, V(dx, dy, dz).normalize())];
  const inWing = p => { inv.copy(MW).invert(); return v.copy(p).applyMatrix4(inv); };
  function through(i) { const s = side(i), y = doorY(i); return [W(-s * .28, y - 1.75, 0, s * .22, 1), W(-s * .30, y - .75, 0, s * .8, .62), W(s * .35, y - .14, 0, s, .12)]; }
  const into = (i, w) => p => { const q = inWing(p); return Math.abs(q.x) > WX - .1 ? { zone: 2, s: 0, w } : { zone: 1, s: 0, w }; };
  // the stops become one even, curved road: samples a hand apart, then rounded, so neither the way nor the view has a corner
  function rounded(L) {
    const n = L.length, D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + L[i].p.distanceTo(L[i - 1].p) + .3 * L[i].d.angleTo(L[i - 1].d)); const tot = D[n - 1], m = Math.max(12, Math.round(tot / .06)), O = []; let k = 0;
    for (let i = 0; i <= m; i++) { const x = tot * i / m; while (k < n - 2 && D[k + 1] < x) k++; const a = L[k], b = L[k + 1], f = D[k + 1] > D[k] ? cl((x - D[k]) / (D[k + 1] - D[k])) : 0, q = f < .5 ? a : b; O.push({ zone: q.zone, w: q.w, s: a.w === b.w ? a.s + (b.s - a.s) * f : q.s, p: a.p.clone().lerp(b.p, f), d: a.d.clone().lerp(b.d, f).normalize() }); }
    const soft = (key, r) => { const src = O.map(q => q[key]); O.forEach((q, i) => { const h = Math.min(r, i, m - i); if (!h) return; const v = V(0, 0, 0); let a = 0; for (let j = -h; j <= h; j++) { const w = 1 + Math.cos(Math.PI * j / (h + 1)); v.addScaledVector(src[i + j], w); a += w; } q[key] = v.divideScalar(a); }); };
    soft('p', 8); soft('d', 16); soft('d', 12); O.forEach(q => q.d.normalize()); return O;
  }
  function timed(L0, v0 = 0, want = 7.6) { // one steady speed from the first step to the last, with a soft start and a long, soft stop. Turning counts as way, so the view never whips round
    const L = rounded(L0), n = L.length, D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + Math.max(1e-4, L[i].p.distanceTo(L[i - 1].p) + 1.05 * L[i].d.angleTo(L[i - 1].d))); const tot = D[n - 1], C = cl(tot / want, 1.7, 6);
    // like a car on a bend: it slows before a sharp turn and picks up after it, and never jerks
    const slope = (key, i, h) => { const a = Math.max(0, i - h), b = Math.min(n - 1, i + h); return L[b][key].clone().sub(L[a][key]).divideScalar(D[b] - D[a]); }, bend = (key, i) => { const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4); return slope(key, b, 3).sub(slope(key, a, 3)).length() / (D[b] - D[a]); };
    const lim = D.map((x, i) => Math.min(C, Math.sqrt(7.5 / Math.max(1e-3, bend('p', i))), Math.sqrt(6.5 / Math.max(1e-3, bend('d', i))), 1.85 / Math.max(1e-3, slope('d', i, 3).length()))), v = lim.map((x, i) => { let a = 0, w = 0; for (let k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) { const m = Math.min(...lim.slice(Math.max(0, k - 5), k + 6)); a += m; w++; } return a / w; });
    v.forEach((x, i) => { v[i] = x * Math.min(1, v0 ? 1 : Math.sqrt(.02 + D[i] / 2.4)) * Math.min(1, Math.sqrt(.003 + (tot - D[i]) / 3.4)); }); for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 9 * (D[i] - D[i - 1]))); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 9 * (D[i + 1] - D[i])));
    let t = 0; L.forEach((q, i) => { if (i) t += (D[i] - D[i - 1]) / ((v[i] + v[i - 1]) / 2); q.t = t; }); track = L; total = t; return t;
  }
  function doorSet(i) { // the two leaves of this door, cut out of the corridor and hung on their hinges
    if (!wing || i < 0) return null; if (hinge[i]) return hinge[i]; const s = side(i), y = doorY(i), a = s * (WX + .0205), b = s * (WX + .073), x0 = Math.min(a, b), x1 = Math.max(a, b), o = s * (WX + .17);
    return hinge[i] = { s, lo: V(Math.min(s * (WX + .019), s * (WX + .08)), y - LEAF + .001, FZ + .003), hi: V(Math.max(s * (WX + .019), s * (WX + .08)), y + LEAF - .001, FZ + DH - .004), L: wing.leaf([x0, y - LEAF + .004, FZ + .008], [x1, y - .003, FZ + DH - .008], [b, y - LEAF]), Rr: wing.leaf([x0, y + .003, FZ + .008], [x1, y + LEAF - .004, FZ + DH - .008], [b, y + LEAF]), g: wing.gate([[o, y - LEAF - .12, FZ - .02], [o, y + LEAF + .12, FZ - .02], [o, y + LEAF + .12, FZ + DH + .12], [o, y - LEAF - .12, FZ + DH + .12]]) };
  }
  const wide = x => 1.62 + .5 * ease(cl((x - WX + .9) / 1.1)); // the leaves give way a little more as the camera passes, so it never brushes one
  let extGate = null, k0 = 0;
  const api = {
    get total() { return total; }, get track() { return track; }, get room() { return room; }, get wing() { return wing; },
    set(e, w, r) { ext = e; DR = e?.name === 'onco' ? ONCO : e?.name === 'tower' ? CORP : DOORS; if (wing !== w) for (const k in hinge) delete hinge[k]; wing = w; room = r; old = null; extGate = null; const o = e && OPEN[e.name]; MW.identity(); if (o && w) MW.makeTranslation(o.at[0], o.at[1] - WY, o.at[2] - FZ); if (r && (o || w)) r.M = roomFrame(r, r.name); },
    way(from = 0, v0 = 0) { // from outside to the table
      const L = [], I = new T.Matrix4(), o = OPEN[ext.name]; if (!o || !room) { own(L, 0, I, ext, from, ext.END, .05); return timed(L, v0); } own(L, 0, I, ext, from, o.leave, .05); const out = L.at(-1), P = [[out.p, out.d]], [p, q] = room.pose(0, 0, 0), i = DR.indexOf(room.name), r0 = [put(room.M, p), turn(room.M, q.sub(p).normalize())]; L.pop();
      if (wing) { P.push(W(0, WY + .6, 0, 0, 1)); const y = doorY(i); if (y > WY + 6) for (let a = WY + 3.6; a < y - 2.9; a += 3.6) P.push(W(0, a, 0, 0, 1)); P.push(...through(i), r0); } else P.push([out.p.clone().lerp(r0[0], .55), out.d.clone().lerp(r0[1], .4).normalize()], r0);
      const z = into(i, room), go = Math.max(0, doorY(i) - WY - 6) / 6; bridge(L, P, a => a.y < o.y - .24 ? { zone: 0, s: o.leave, w: ext } : wing ? { ...z(a), run: go } : { zone: 2, s: 0, w: room }); own(L, 2, room.M, room, 0, room.END, .05); return timed(L, v0);
    },
    change(next) { // out of one door, along the corridor, in at the next: the camera draws back and never cuts
      const a = room, i = DR.indexOf(a.name), j = DR.indexOf(next.name), L = []; next.M = roomFrame(next, next.name); old = a; own(L, 2, a.M, a, a.END, 0, .05); const f = L.at(-1), y1 = doorY(i), y2 = doorY(j), s = side(i), P = [[f.p, f.d], W(s * .4, y1 - .1, 0, s, .15), W(-s * .1, y1 - .75, 0, s * .75, .7)]; L.pop();
      const ya = y1 - 1.5, yb = y2 - 2.9; if (Math.abs(yb - ya) > 1.2) for (let n = Math.max(1, Math.round(Math.abs(yb - ya) / 3.6)), q = 0; q <= n; q++) P.push(W(0, ya + (yb - ya) * q / n, 0, 0, 1)); else P.push(W(0, Math.min(ya, yb) - .3, 0, 0, 1));
      const [p, q] = next.pose(0, 0, 0); P.push(...through(j), [put(next.M, p), turn(next.M, q.sub(p).normalize())]); const m = P.length - 3, go = Math.abs(y2 - y1) / 5; let half = 0; const T0 = []; bridge(T0, P, (c, u) => { const w = u * (P.length - 1) < m - 1.2 ? a : next, r = Math.abs(inWing(c).x) > WX - .1 ? 2 : 1; return { zone: r, s: 0, w, run: go }; }); L.push(...T0); own(L, 2, next.M, next, 0, next.END, .05); room = next; return timed(L, 0, 5.6);
    },
    back(from = 0) { this.way(from, 1); const n = total; track = [...track].reverse().map(q => ({ ...q, t: n - q.t })); return n; },
    at(t) { t = cl(t, 0, total); if (k0 >= track.length || track[k0].t > t) k0 = 0; while (k0 < track.length - 2 && track[k0 + 1].t < t) k0++; const a = track[k0], b = track[k0 + 1] || a, f = b.t > a.t ? cl((t - a.t) / (b.t - a.t)) : 0; return { zone: f < .5 ? a.zone : b.zone, w: f < .5 ? a.w : b.w, s: a.w === b.w ? a.s + (b.s - a.s) * f : f < .5 ? a.s : b.s, p: a.p.clone().lerp(b.p, f), d: a.d.clone().lerp(b.d, f).normalize() }; },
    // how far the camera may go now: it waits in front of a door until the room behind it is ready
    hold(t) { const q = this.at(t); return q.zone < 2 && q.w !== ext && q.w && !q.w.ready; },
    doorAt: null,
    draw(q, yaw, pitch, t, out = null) {
      const d = q.d.clone().applyAxisAngle(Z, yaw * Math.PI / 180); d.z += Math.tan(pitch * Math.PI / 180) * Math.hypot(d.x, d.y); const see = (w, M, o = {}) => { inv.copy(M).invert(); const p = put(inv, q.p), e = p.clone().add(turn(inv, d).multiplyScalar(5)); if (w.free3) w.nearP(p, e.clone().sub(p).normalize()); w.draw(w === q.w && q.zone !== 1 ? q.s : 0, 0, 0, t, out, { cam: [p, e], ...o }); }, I = new T.Matrix4();
      if (q.zone === 2) { // in the doorway the corridor is gone already, but its two open door leaves stay until they are passed
        const i = wing ? DR.indexOf(q.w.name) : -1, x = i < 0 ? 9 : Math.abs(inWing(q.p).x); if (x > WX + .8 || !wing.ready) { see(q.w, q.w.M); return; }
        const h = doorSet(i); for (const k in hinge) { const b = hinge[k]; b.L.visible = b.Rr.visible = b.g.visible = false; } h.L.visible = h.Rr.visible = true; h.L.rotation.z = -h.s * wide(x); h.Rr.rotation.z = h.s * wide(x); wing.cut.ca.value.set(-1e5, -1e5, -1e5); wing.cut.cb.value.set(1e5, 1e5, 1e5); see(q.w, q.w.M); see(wing, MW, { over: true }); return;
      }
      if (q.zone === 1) { const w = q.w, i = DR.indexOf(w.name), h = doorSet(i), c = inWing(q.p), far = Math.hypot(c.x - side(i) * WX, c.y - doorY(i)), open = w.ready ? ease(cl((2.55 - far) / 1.25)) : 0; for (const k in hinge) { const b = hinge[k]; b.L.visible = b.Rr.visible = b.g.visible = false; } wing.cut.ca.value.set(1, 1, 1); wing.cut.cb.value.set(0, 0, 0); this.open = open;
        if (open > 0) { see(w, w.M); wing.cut.ca.value.copy(h.lo); wing.cut.cb.value.copy(h.hi); h.L.visible = h.Rr.visible = h.g.visible = true; h.L.rotation.z = -h.s * open * wide(Math.abs(c.x)); h.Rr.rotation.z = h.s * open * wide(Math.abs(c.x)); } see(wing, MW, { over: open > 0 }); return; }
      const o = OPEN[ext.name], nx = wing || room; if (o && nx?.ready) { extGate ||= ext.gate(rectY(o)); extGate.visible = true; if (wing) { wing.cut.ca.value.set(1, 1, 1); wing.cut.cb.value.set(0, 0, 0); for (const k in hinge) hinge[k].L.visible = hinge[k].Rr.visible = hinge[k].g.visible = false; } see(nx, wing ? MW : room.M); see(ext, I, { over: true }); } else { if (extGate) extGate.visible = false; see(ext, I); }
    },
    near(q) { if (q.zone === 0) return ext.near(q.s); if (q.zone === 2) return q.w.near(q.s); }
  };
  return api;
}
