// Painted skin: what a dermoscope sees, the cut face, and the surface. Drawn here in code, so no patient photo is used.
const { PI, sin, cos, min, max, floor, hypot, atan2, abs } = Math;
const hash = (x, y, s = 0) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + 1, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1103515245); n = Math.imul(n ^ n >>> 15, 668265263); return ((n ^ n >>> 16) >>> 0) / 4294967296; }; // whole numbers in, 0 to 1 out
const noise = (x, y, s) => { const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
const fbm = (x, y, s) => noise(x, y, s) * .55 + noise(x * 2.1, y * 2.1, s + 1) * .3 + noise(x * 4.3, y * 4.3, s + 2) * .15;
const step = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// outline of the mole, radius by angle, shared by the lens, the picture and the 3D surface
export const edge = a => 1 + .17 * sin(2 * a + .5) + .11 * sin(3 * a + 1.1) + .06 * sin(5 * a + 2) + .035 * sin(9 * a);
// painting is cut into small slices, about 9 ms at a time, so opening the skin never freezes the phone
const jobs = []; let timer = 0, since = 0; const loop = () => { timer = 0; const late = performance.now() - since; pump(late > 900 ? 60 : late > 450 ? 28 : 9); // a busy phone gets bigger slices, so the detail never keeps you waiting
  if (jobs.length) timer = setTimeout(loop, 6); }; export const paint = (gen, done) => { if (!jobs.length) since = performance.now(); jobs.push([gen, done]); timer ||= setTimeout(loop, 6); }, busy = () => jobs.length; // busy: jobs left
export function pump(ms) { if (!jobs.length) return; const t = performance.now(); do { const [g, done] = jobs[0]; if (g.next().done) { jobs.shift(); done && done(); } } while (jobs.length && performance.now() - t < ms); }
// field of view 14 mm. FIELD is the mean radius as a share of the picture; WIDTH is the true side-to-side width in mm of the outline drawn
export const FIELD = .25, MM = 14, SPAN = (() => { let a = 9, b = -9, c = -9; for (let i = 0; i < 720; i++) { const t = i / 360 * PI, q = FIELD * edge(t); a = min(a, q * cos(t)); b = max(b, q * cos(t)); c = max(c, q * sin(t)); } return { left: .5 + a, right: .5 + b, bottom: .5 + c, mm: Math.round((b - a) * MM) }; })();
const SIZE = 360, cv = document.createElement('canvas'); cv.width = cv.height = SIZE; let started = false, url = '';
export function dermoscopy(done) { if (!started) { started = true; const c = cv.getContext('2d'); c.fillStyle = '#dfa88b'; c.fillRect(0, 0, SIZE, SIZE); paint(mole(c, SIZE), () => { url = cv.toDataURL('image/jpeg', .9); document.querySelectorAll('.derm img').forEach(i => { i.src = url; }); }); } if (done) url ? done() : paint((function* () {})(), done); return cv; }
export const dermURL = () => { dermoscopy(); return url || 'data:image/gif;base64,R0lGODlhAQABAIAAAN+oiwAAACwAAAAAAQABAAACAkQBADs='; };
function* mole(c, W) {
  const im = c.createImageData(W, W), D = im.data, cell = 11.6 * W / 420, R = W * FIELD;
  for (let y = 0; y < W; y++) { if (y % 5 === 4) yield; for (let x = 0; x < W; x++) {
    const dx = x - W / 2, dy = y - W / 2, r = hypot(dx, dy), a = atan2(dy, dx), f = fbm(x / 46, y / 46, 3), g = fbm(x / 9, y / 9, 7), bd = R * edge(a) + (noise(x / 13, y / 13, 5) - .5) * 9, d = bd - r;
    let col = lerp([232, 178, 150], [214, 152, 122], f * .9 + (g - .5) * .35); // skin
    const inn = step(-7, 9, d); if (inn > 0) {
      let F1 = 9, F2 = 9; const px = x / cell + noise(x / 30, y / 30, 11) * .9, py = y / cell + noise(x / 30, y / 30, 13) * .9, ci = floor(px), cj = floor(py);
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const qx = ci + i + .5 + (hash(ci + i, cj + j, 21) - .5) * .62, qy = cj + j + .5 + (hash(ci + i, cj + j, 22) - .5) * .62, q = hypot(qx - px, qy - py); if (q < F1) { F2 = F1; F1 = q; } else if (q < F2) F2 = q; }
      const net = 1 - step(.05, .3, F2 - F1), depth = step(0, R * .7, d), blot = step(.5, .1, hypot(dx - W * .073, (dy + W * .043) * 1.25) / (W * .23) + (f - .5) * .75), veil = step(.46, .12, hypot(dx + W * .086, dy - W * .073) / (W * .205) + (g - .5) * .3), side = .5 + .5 * sin(a * 1.5 + 1);
      let m = lerp([172, 112, 78], [112, 64, 42], depth * .55 + f * .6); m = lerp(m, [66, 34, 24], net * (.42 + .4 * side) * (1 - veil * .8)); m = lerp(m, [30, 16, 14], blot * .93); m = lerp(m, [126, 124, 140], veil * .62);
      if (d < 26 && d > 3 && a > -.7 && a < 1.1) { const q = hypot((x / 11) % 1 - .5 + (hash(floor(x / 11), floor(y / 11), 31) - .5) * .4, (y / 11) % 1 - .5); m = lerp(m, [48, 24, 18], (1 - step(.2, .34, q)) * .85); }
      col = lerp(col, m, inn);
    }
    const v = 1 - step(W * .36, W * .53, r) * .24, o = (y * W + x) * 4; D[o] = col[0] * v; D[o + 1] = col[1] * v; D[o + 2] = col[2] * v; D[o + 3] = 255;
  } }
  c.putImageData(im, 0, 0); c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const x = hash(i, 1) * W, y = hash(i, 2) * W, a = hash(i, 3) * 6, l = W * (.07 + hash(i, 4) * .08); c.strokeStyle = 'rgba(92,52,36,.5)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + cos(a) * l * .6, y + sin(a) * l * .6 + 6, x + cos(a) * l, y + sin(a) * l); c.stroke(); }
}

/* the cut face. Top of the canvas is the skin surface. Not to scale: the top layers are drawn thicker so they can be read. */
export function* section(c, w, h, seed = 1, front = true) {
  let k = seed * 100; const R = (a = 0, b = 1) => a + hash(k++, seed, 9) * (b - a), line = (pts, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); pts.forEach((p, i) => { if (!i) c.moveTo(...p); else { const q = pts[i - 1]; c.quadraticCurveTo(q[0], q[1], (q[0] + p[0]) / 2, (q[1] + p[1]) / 2); } }); c.lineTo(...pts[pts.length - 1]); c.stroke(); };
  c.lineCap = c.lineJoin = 'round'; const ef = x => h * (.155 + .02 * sin(x / w * 9 + seed)), rete = x => { const u = x / w * (w / h) * 9.5 + seed, s = .5 + .5 * sin(u * 2 + sin(u * .7) * 1.6); return ef(x) + h * (.008 + .058 * s * s * (.55 + .6 * noise(u * .8, 1, 4))); }, df = x => h * (.6 + .035 * sin(x / w * 6.3 + seed * 2) + .018 * sin(x / w * 17 + 1));
  // fat: packed lobules with thin walls
  let g = c.createLinearGradient(0, h * .55, 0, h); g.addColorStop(0, '#e9b75c'); g.addColorStop(1, '#d99f45'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const P = []; for (let n = 0; n < 2600 && P.length < 420; n++) { if (n % 90 === 89) yield; const r = h * R(.026, .05), x = R(-10, w + 10), y = R(h * .56, h * 1.04); if (P.every(q => hypot(q[0] - x, q[1] - y) > (q[2] + r) * .86)) P.push([x, y, r]); }
  let pn = 0; for (const [x, y, r] of P) { if (++pn % 40 === 0) yield; g = c.createRadialGradient(x - r * .3, y - r * .35, r * .1, x, y, r); g.addColorStop(0, '#fdeebb'); g.addColorStop(.6, '#f6d588'); g.addColorStop(1, '#e3ab50'); c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r, r * R(.84, 1), R(0, 3), 0, 7); c.fill(); c.strokeStyle = 'rgba(178,112,48,.5)'; c.lineWidth = 1.4; c.stroke(); }
  for (let i = 0; i < 5; i++) { const x = w * (i + R(.2, .8)) / 5; line([[x, df(x) - 4], [x + R(-20, 20), h * .74], [x + R(-34, 34), h * .87], [x + R(-30, 30), h * 1.02]], 'rgba(233,160,128,.75)', R(3, 6)); }
  // dermis: pink, woven collagen
  const area = (lo, hi, fill) => { c.beginPath(); for (let x = 0; x <= w; x += 4) x ? c.lineTo(x, hi(x)) : c.moveTo(x, hi(x)); for (let x = w; x >= 0; x -= 4) c.lineTo(x, lo(x)); c.closePath(); c.fillStyle = fill; c.fill(); };
  g = c.createLinearGradient(0, h * .16, 0, h * .64); g.addColorStop(0, '#f3b8a6'); g.addColorStop(.35, '#e99a8b'); g.addColorStop(1, '#d98478'); area(df, ef, g); c.save(); c.beginPath(); for (let x = 0; x <= w; x += 4) c.lineTo(x, ef(x)); for (let x = w; x >= 0; x -= 4) c.lineTo(x, df(x) - 2); c.closePath(); c.clip();
  for (let i = 0; i < w * .95; i++) { if (i % 150 === 149) yield; const x = R(-20, w), y = R(h * .24, h * .64), l = R(14, 46), a = R(-.38, .38), b = R(-5, 5); c.strokeStyle = i % 2 ? `rgba(255,222,206,${R(.1, .34)})` : `rgba(168,72,66,${R(.06, .2)})`; c.lineWidth = R(1, 3.4); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * .5, y + a * l * .5 + b, x + l, y + a * l); c.stroke(); } c.restore();
  yield; // vessels: a deep pair, a few branches, a fine upper net with loops of uneven height
  const tube = (pts, dk, md, lt, r) => { line(pts, dk, r); line(pts, md, r * .72); line(pts.map(([x, y]) => [x, y - r * .16]), lt, r * .2); }, ves = [['#7d2320', '#bf4138', '#ec9a88'], ['#38466f', '#6074a8', '#b3bfdc']], deep = (o, s) => { const q = []; for (let i = 0; i <= 14; i++) { const x = w * i / 14; q.push([x, df(x) - h * o + h * .012 * sin(i * 1.3 + s)]); } return q; };
  [[.075, 0], [.035, 2]].forEach(([o, s], i) => tube(deep(o, s), ...ves[i], h * .02)); const up = x => ef(x) + h * .115 + 5 * sin(x / 37);
  for (let i = 0; i < 6; i++) { const x = w * (i + R(.25, .75)) / 6, t = i % 2, e = x + R(-26, 26); tube([[x, df(x) - h * (t ? .035 : .075)], [x + R(-12, 12), h * .45], [e + R(-8, 8), h * .36], [e, up(e)]], ...ves[t], h * R(.0075, .0105)); }
  for (const t of [0, 1]) { const q = []; for (let x = 0; x <= w; x += w / 26) q.push([x, up(x) + t * 6 + R(-3, 3)]); line(q, t ? 'rgba(82,100,152,.7)' : 'rgba(176,54,48,.75)', 2.8); }
  for (let x = 12; x < w; x += R(22, 54)) { const y = rete(x), top = y + h * R(.012, .03), l = R(4, 7); if (y > ef(x) + h * .045) continue; line([[x - l, up(x)], [x - l * .8, (up(x) + top) / 2], [x, top]], 'rgba(184,58,50,.72)', 2.1); line([[x, top], [x + l * .8, (up(x) + top) / 2], [x + l, up(x) + 5]], 'rgba(86,104,156,.66)', 2.1); }
  yield; if (front) { // hair units: sheath, bulb seated deep, oil gland, small muscle; then one sweat gland
    for (const [x0, s] of [[.2, 1], [.79, -1]]) { const x = w * x0, X = t => x + s * t * h * .2, Y = t => h * .02 + (1 - t) * h * .56, pt = (n, o = 0) => [...Array(n)].map((_, i) => { const t = 1 - i / (n - 1); return [X(t) + o, Y(t)]; });
      line([[X(.32) - s * 6, Y(.32)], [X(.55) - s * h * .09, h * .33], [X(.8) - s * h * .2, h * .235]], 'rgba(172,78,72,.85)', h * .02); line([[X(.32) - s * 6, Y(.32)], [X(.55) - s * h * .09, h * .33], [X(.8) - s * h * .2, h * .235]], 'rgba(226,150,136,.8)', h * .008);
      for (const [a, b, r] of [[.05, .02, .03], [.085, .045, .034], [.05, .07, .031], [.1, .085, .026]]) { const gx = X(.66) + s * h * a * .9, gy = Y(.66) + h * b, q = h * r; g = c.createRadialGradient(gx - q * .3, gy - q * .3, 1, gx, gy, q); g.addColorStop(0, '#fff3d2'); g.addColorStop(1, '#ecc58b'); c.fillStyle = g; c.beginPath(); c.arc(gx, gy, q, 0, 7); c.fill(); c.strokeStyle = 'rgba(190,122,76,.6)'; c.lineWidth = 1.5; c.stroke(); }
      const p = pt(16); line(p, '#a85f4c', h * .046); line(p, '#dba088', h * .036); line(p, '#f0cbb4', h * .02); const [bx, by] = p[15]; g = c.createRadialGradient(bx, by - 3, 2, bx, by, h * .046); g.addColorStop(0, '#7a4031'); g.addColorStop(.75, '#a8604b'); g.addColorStop(1, '#8a4a3a'); c.fillStyle = g; c.beginPath(); c.ellipse(bx, by, h * .034, h * .044, -s * .3, 0, 7); c.fill(); c.fillStyle = '#f0b3a2'; c.beginPath(); c.ellipse(bx - s * 2, by + h * .028, h * .013, h * .02, -s * .3, 0, 7); c.fill();
      line(p.slice(0, 15), '#3a221a', h * .0125); }
    const sx = w * .55, sy = h * .55; for (let i = 0; i < 15; i++) { const a = i * 2.4, x = sx + cos(a) * h * .032 * (i % 4) / 2.2, y = sy + sin(a) * h * .024 * (i % 4) / 2.2; for (const [col, lw] of [['#a65a52', 7.5], ['#e8aa98', 5.2], ['#f7d6c6', 1.8]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, h * .0165, a, a + 4.4); c.stroke(); } }
    const du = []; for (let i = 0; i <= 18; i++) du.push([sx + 4.5 * sin(i * 1.1) * (i > 12 ? 1.5 : .8), sy - h * .03 - (sy - h * .045) * i / 18]); line(du, '#a65a52', 6); line(du, '#efbcaa', 3.6);
  }
  yield; // epidermis over everything, with its deeper brown lower row and a pale horny top
  c.save(); c.globalAlpha = front ? .94 : 1; g = c.createLinearGradient(0, 0, 0, h * .24); g.addColorStop(0, '#ecc7a8'); g.addColorStop(.4, '#d9a585'); g.addColorStop(1, '#b0705a'); area(rete, () => 0, g); c.restore(); { const q = []; for (let x = 0; x <= w; x += 5) q.push([x, rete(x) - 2]); line(q, 'rgba(112,58,38,.8)', 4.5); }
  c.save(); c.beginPath(); c.moveTo(0, 0); for (let x = 0; x <= w; x += 5) c.lineTo(x, rete(x) - 4); c.lineTo(w, 0); c.closePath(); c.clip(); for (let i = 0; i < w * .9; i++) { if (i % 200 === 199) yield; const x = R(0, w), y = R(h * .045, h * .23); c.fillStyle = `rgba(126,66,46,${R(.12, .34)})`; c.beginPath(); c.arc(x, y, R(1.3, 2.4), 0, 7); c.fill(); } c.restore();
  if (front) for (const [x0, s] of [[.2, 1], [.79, -1]]) { const x = w * x0, q = [[x + s * h * .2 * .62, h * .24], [x + s * h * .2 * .8, h * .14], [x + s * h * .2, 0]]; line(q, '#b97f62', h * .034); line(q, '#3a221a', h * .0125); }
  c.fillStyle = '#f4dcb8'; c.fillRect(0, 0, w, h * .03); for (let i = 0; i < 4; i++) { const q = []; for (let x = 0; x <= w; x += 14) q.push([x, h * (.006 + i * .009) + R(-1.2, 1.2)]); line(q, `rgba(190,138,98,${.5 - i * .06})`, 1.3); }
  g = c.createLinearGradient(0, h * .8, 0, h); g.addColorStop(0, 'rgba(90,44,20,0)'); g.addColorStop(1, 'rgba(90,44,20,.3)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
}
export function* surface(c, w, h) { // fine skin lines and pores, seen from above
  c.fillStyle = '#dba88c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { if (i % 150 === 149) yield; c.fillStyle = `rgba(${i % 2 ? '255,222,192' : '176,110,78'},.045)`; c.beginPath(); c.arc(hash(i, 1) * w, hash(i, 2) * h, 6 + hash(i, 3) * 22, 0, 7); c.fill(); }
  c.lineWidth = 1.1; for (let i = 0; i < 1500; i++) { if (i % 250 === 249) yield; const x = hash(i, 5) * w, y = hash(i, 6) * h, a = (i % 3) * PI / 3 + (hash(i, 7) - .5) * .5, l = 9 + hash(i, 8) * 15; c.strokeStyle = 'rgba(150,88,62,.24)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + cos(a) * l, y + sin(a) * l); c.stroke(); }
}
