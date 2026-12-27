// Paints the EndoVision teaching view (stomach antrum, the pylorus, one ulcer with a raised vessel). Pure arithmetic, no patient image.
// Used by gen.mjs; U is where the ulcer sits, as a share of the picture from its centre.
export const ULCER = [.232, .155];
const { sin, cos, hypot, atan2, min, max, floor, pow, exp, abs, sqrt } = Math;
const hash = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + 1, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1103515245); n = Math.imul(n ^ n >>> 15, 668265263); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
const fbm = (x, y, s) => noise(x, y, s) * .5 + noise(x * 2.03, y * 2.03, s + 1) * .27 + noise(x * 4.1, y * 4.1, s + 2) * .15 + noise(x * 8.3, y * 8.3, s + 3) * .08;
const cell = (x, y, s) => { const i = floor(x), j = floor(y); let a = 9, b = 9; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const d = hypot(i + u + .15 + .7 * hash(i + u, j + v, s) - x, j + v + .15 + .7 * hash(i + u, j + v, s + 7) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }; // distance from the nearest seam between little cobbles
const turn = (x, y, k, s) => { const u = x * .79 - y * .61, v = x * .61 + y * .79, w = noise(u * k * .4, v * k * .4, s + 9) * 1.6; return fbm(u * k + w, v * k - w, s); }; // turned and bent, so its grid never shows
const st = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), G = (x, w) => exp(-(x / w) * (x / w));
const UX = ULCER[0] * 2, UY = ULCER[1] * 2, RU = .215;
const ulcer = (x, y) => { const ax = x - UX, ay = y - UY, dx = ax * .87 + ay * .5, dy = (ay * .87 - ax * .5) * 1.42, a = atan2(dy, dx); return hypot(dx, dy) / (RU * (1.12 + .07 * sin(2 * a + .6) + .045 * sin(3 * a + 2) + .2 * (noise(x * 9, y * 9, 31) - .5) + .08 * (noise(x * 26, y * 26, 32) - .5))); };
const VX = UX + .035, VY = UY + .006, vessel = (x, y) => { const ax = x - VX, ay = y - VY, u = ax * .86 - ay * .51, v = ax * .51 + ay * .86; return hypot(max(0, abs(u) - .013), v + .006 * sin(u * 70 + .6)) / (.0215 * (1 + .16 * max(-1, min(1, u / .03)) + .18 * (noise(x * 40, y * 40, 44) - .5))); }; // a short, slightly bent vessel lying proud of the base, thicker at one end
function height(x, y) {
  const r = hypot(x, y * 1.06), a = atan2(y, x), w = (noise(x * 2.2 + 9, y * 2.2, 3) - .5) * 1.5, far = st(.12, .7, r);
  let h = -.34 * exp(-r * 3.2); // the wall falls away into the pylorus
  const fold = pow(.5 + .5 * sin(a * 6 + w + 2.4 * r + 1.1), 2.2) * (.6 + .7 * noise(cos(a) * 1.6 + 20, sin(a) * 1.6 + 20, 5)); h += .085 * fold * st(.2, .62, r) * (1 - .4 * st(.9, 1.3, r)); // uneven folds running towards the opening
  const rr = r + .014 * sin(a * 2 + .8) + .07 * (noise(x * 3.4, y * 3.4, 7) - .5); h += .042 * G(rr - .19, .06) + .036 * G(rr - .38, .08) + .02 * G(rr - .95, .16); // the pyloric ring and two soft waves behind it
  h += .022 * (noise(x * 4, y * 4, 11) - .5) * far + .0011 * (turn(x, y, 22, 15) - .5);
  const e = ulcer(x, y); if (e < 2.1) { h += .03 * G(e - 1.22, .28) - .034 * st(1.1, .6, e) + (.006 * (turn(x, y, 13, 33) - .5) + .0022 * (turn(x, y, 60, 34) - .5)) * st(1, .7, e); const v = vessel(x, y); if (v < 3) h += .024 * sqrt(max(0, 1 - (v / 1.12) ** 2)) - .0018 * G(v - 1.35, .3); }
  const cob = e > .95 ? .00042 * st(0, .75, cell(x * 27 + 1.2 * noise(x * 8, y * 8, 62), y * 27 + 1.2 * noise(x * 8, y * 8, 63), 61)) * st(1, 1.35, e) * far : 0; h += cob; // the fine cobbled pattern of stomach lining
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
    if (e > 1) c = mix(c, [150, 44, 40], .1 * (1 - st(0, .6, cell(x * 27 + 1.2 * noise(x * 8, y * 8, 62), y * 27 + 1.2 * noise(x * 8, y * 8, 63), 61))) * st(1, 1.35, e) * st(.12, .5, r));
    if (e < 1.12) { const b = st(1.04, .93, e), f = turn(x, y, 11, 35), g = turn(x, y, 46, 36), u = x * .5 + y * .87, w = x * .87 - y * .5, thread = 1 - st(0, .16, abs(noise(u * 16 + 2 * noise(x * 9, y * 9, 71), w * 60, 70) - .5)); let s = mix([236, 224, 192], [208, 186, 138], st(.3, .72, f)); s = mix(s, [178, 150, 108], st(.5, .8, g) * .45); s = mix(s, [248, 242, 224], thread * .35); s = mix(s, [192, 92, 74], st(.72, 1.02, e + .25 * (f - .5)) * .75); c = mix(c, s, b); // fibrin: matte cream threads over a grainy buff base, red at the rim
      const v = vessel(x, y); c = mix(c, [168, 96, 72], .5 * st(2.2, 1.1, v)); c = mix(c, [96, 62, 44], .62 * st(1.5, .7, vessel(x - .012, y - .017)) * st(1, 1.25, v)); /* the shadow it throws, away from the lamp */ const up = ((VX - x) * .45 + (VY - y) * .9) / .024; c = mix(c, mix(mix([128, 18, 34], [182, 46, 52], st(-.1, 1, up)), [70, 8, 26], st(.1, -.9, up) * .8), st(1.14, .98, v)); c = mix(c, [255, 214, 206], .85 * G(hypot((x - VX + .012) * .8, (y - VY + .0135) * 1.5), .0052)); } // one raised dark red vessel, no blood
    const depth = st(-.02, .5, r), inU = st(1.1, .8, e), light = (.2 + .3 * inU + (.95 - .42 * inU) * dif ** 1.6) * (.05 + .95 * depth), k = light * (1.06 - .12 * st(.8, 1.4, r)); c = c.map((v, z) => v * k * (z ? 1 - .22 * (1 - depth) : 1)); c = mix(c, [16, 4, 5], st(.16, .03, r) * .96);
    const vv = e < 1 ? vessel(x, y) : 9, wet = pow(sp, 260) * (.15 + .8 * noise(x * 9, y * 9, 41)) * st(.14, .34, r) * (vv < 1.3 ? .3 : 1 - .72 * inU) + pow(sp, 30) * .07 * (1 - .6 * inU); c = c.map(v => v + 255 * wet);
    const o = (j * N + i) * 3; for (let z = 0; z < 3; z++) out[o + z] = max(0, min(255, c[z] + (hash(i, j, 50 + z) - .5) * 3));
  }
  return out;
}
