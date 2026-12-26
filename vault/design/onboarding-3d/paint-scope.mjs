// Paints the EndoVision teaching view (stomach antrum, the pylorus, one ulcer with a raised vessel). Pure arithmetic, no patient image.
// Used by gen.mjs; U is where the ulcer sits, as a share of the picture from its centre.
export const ULCER = [.232, .155];
const { sin, cos, hypot, atan2, min, max, floor, pow, exp, abs } = Math;
const hash = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + 1, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1103515245); n = Math.imul(n ^ n >>> 15, 668265263); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
const fbm = (x, y, s) => noise(x, y, s) * .5 + noise(x * 2.03, y * 2.03, s + 1) * .27 + noise(x * 4.1, y * 4.1, s + 2) * .15 + noise(x * 8.3, y * 8.3, s + 3) * .08;
const st = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), G = (x, w) => exp(-(x / w) * (x / w));
const UX = ULCER[0] * 2, UY = ULCER[1] * 2, RU = .215;
const ulcer = (x, y) => { const ax = x - UX, ay = y - UY, dx = ax * .87 + ay * .5, dy = (ay * .87 - ax * .5) * 1.42, a = atan2(dy, dx); return hypot(dx, dy) / (RU * (1.12 + .07 * sin(2 * a + .6) + .045 * sin(3 * a + 2) + .2 * (noise(x * 9, y * 9, 31) - .5) + .08 * (noise(x * 26, y * 26, 32) - .5))); };
const VX = UX + .052, VY = UY + .012, vessel = (x, y) => { const ax = x - VX, ay = y - VY, u = ax * .8 - ay * .6, v = ax * .6 + ay * .8; return hypot(u * .68, v + 1.6 * u * u) / (.036 * (1 + .3 * (noise(x * 22, y * 22, 44) - .5))); }; // a short raised nub
function height(x, y) {
  const r = hypot(x, y * 1.06), a = atan2(y, x), w = (noise(x * 2.2 + 9, y * 2.2, 3) - .5) * 1.5, far = st(.12, .7, r);
  let h = -.34 * exp(-r * 3.2); // the wall falls away into the pylorus
  const fold = pow(.5 + .5 * sin(a * 6 + w + 2.4 * r + 1.1), 2.2) * (.6 + .7 * noise(cos(a) * 1.6 + 20, sin(a) * 1.6 + 20, 5)); h += .085 * fold * st(.2, .62, r) * (1 - .4 * st(.9, 1.3, r)); // uneven folds running towards the opening
  const rr = r + .014 * sin(a * 2 + .8) + .07 * (noise(x * 3.4, y * 3.4, 7) - .5); h += .042 * G(rr - .19, .06) + .036 * G(rr - .38, .08) + .02 * G(rr - .95, .16); // the pyloric ring and two soft waves behind it
  h += .022 * (noise(x * 4, y * 4, 11) - .5) * far + .0011 * (fbm(x * 22, y * 22, 15) - .5);
  const e = ulcer(x, y); if (e < 2.1) { h += .03 * G(e - 1.22, .28) - .034 * st(1.1, .6, e) + .005 * (fbm(x * 16, y * 16, 33) - .5) * st(1, .7, e); const v = vessel(x, y); if (v < 3) h += .03 * exp(-v * v * 1.15); }
  return h;
}
export function paintScope(N, M = N, cx = 0, cy = 0, span = 1) { // cx, cy, span: the window, as shares of the whole picture
  const out = Buffer.alloc(N * M * 3), q = .0009;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const x = (cx + (i / N - .5) * span) * 2, y = (cy + (j / M - .5) * span * M / N) * 2, r = hypot(x, y * 1.06), a = atan2(y, x), h = height(x, y), nx = (h - height(x + q, y)) / q, ny = (h - height(x, y + q)) / q, l = hypot(nx, ny, 1), nz = 1 / l;
    const lx = -.18 - x * .32, ly = -.34 - y * .3, ll = hypot(lx, ly, 1), dif = max(0, (nx * lx + ny * ly + 1) / (l * ll)), hx = lx / ll, hy = ly / ll, hz = 1 / ll + 1, hl = hypot(hx, hy, hz), sp = max(0, (nx * hx + ny * hy + hz) / (l * hl));
    const t = fbm(x * 4 + 3, y * 4, 21), ves = 1 - st(0, .05, abs(noise(x * 9 + 2.5 * noise(x * 3, y * 3, 25), y * 9, 23) - .5)), e = ulcer(x, y);
    let c = mix([214, 118, 98], [196, 88, 74], st(.3, .7, t)); c = mix(c, [232, 150, 126], st(.52, .75, fbm(x * 7, y * 7, 28)) * .4); c = mix(c, [168, 48, 46], ves * .07 * st(.3, .7, r)); // salmon mucosa, faint vessels
    c = mix(c, [186, 58, 48], .62 * G(e - 1.22, .3)); // sore red edge
    if (e < 1.12) { const b = st(1.07, .9, e), f = fbm(x * 17, y * 17, 35); let s = mix([246, 236, 208], [226, 206, 158], st(.32, .7, f)); s = mix(s, [196, 168, 128], st(.62, .8, noise(x * 30, y * 30, 37)) * .4); s = mix(s, [205, 112, 88], st(.7, 1.05, e) * .6); c = mix(c, s, b); const v = vessel(x, y); c = mix(c, [186, 112, 88], .4 * st(2.4, 1.0, v)); c = mix(c, mix([112, 20, 30], [162, 40, 42], st(.2, .8, noise(x * 60, y * 60, 39))), st(1.3, .72, v)); c = mix(c, [226, 150, 140], .55 * G(hypot(x - VX + .014, y - VY + .016), .0095)); } // pale base, one raised dark red vessel, no blood
    const depth = st(-.02, .5, r), inU = st(1.1, .8, e), light = (.2 + .3 * inU + (.95 - .42 * inU) * dif ** 1.6) * (.05 + .95 * depth), k = light * (1.06 - .12 * st(.8, 1.4, r)); c = c.map((v, z) => v * k * (z ? 1 - .22 * (1 - depth) : 1)); c = mix(c, [16, 4, 5], st(.16, .03, r) * .96);
    const wet = pow(sp, 260) * (.15 + .8 * noise(x * 9, y * 9, 41)) * st(.14, .34, r) + pow(sp, 30) * .07; c = c.map(v => v + 255 * wet);
    const o = (j * N + i) * 3; for (let z = 0; z < 3; z++) out[o + z] = max(0, min(255, c[z] + (hash(i, j, 50 + z) - .5) * 3));
  }
  return out;
}
