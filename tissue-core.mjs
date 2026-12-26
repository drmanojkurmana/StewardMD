/* The living-tissue recipe without a copy of three.js in it, so a scene that brings its own copy (Probe Lab) can wear it too.
   detailCanvas: one tileable picture of fine vessels (r), mottling (g) and grain (b). dress: puts a recipe on a physical material. */
export function detailCanvas() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); let sd = 77; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgb(0,128,128)'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter';
  const wrap = (x, y, r, f) => { for (const i of [-N, 0, N]) for (const j of [-N, 0, N]) if (x + i > -r && x + i < N + r && y + j > -r && y + j < N + r) f(x + i, y + j); };
  const spot = (x, y, r, col, a) => wrap(x, y, r, (X, Y) => { const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(X - r, Y - r, 2 * r, 2 * r); });
  for (let i = 0; i < 260; i++) spot(R() * N, R() * N, 14 + R() * 60, '0,90,0', 0.16); for (let i = 0; i < 2600; i++) spot(R() * N, R() * N, 3 + R() * 7, '0,0,120', 0.22);
  g.globalCompositeOperation = 'difference'; for (let i = 0; i < 160; i++) spot(R() * N, R() * N, 14 + R() * 50, '0,60,0', 0.2); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  const grow = (x, y, a, len, w) => { if (len < 7 || w < 0.4) return; const p = [[x, y]]; for (let i = 0; i < 7; i++) { a += (R() - 0.5) * 0.6; x += Math.cos(a) * len / 7; y += Math.sin(a) * len / 7; p.push([x, y]); }
    for (const i of [-N, 0, N]) for (const j of [-N, 0, N]) { g.beginPath(); p.forEach((q, k) => (k ? g.lineTo(q[0] + i, q[1] + j) : g.moveTo(q[0] + i, q[1] + j))); g.lineWidth = w * 2.6; g.strokeStyle = 'rgba(60,0,0,.35)'; g.stroke(); g.lineWidth = w; g.strokeStyle = `rgba(${Math.round(120 + 50 * w)},0,0,.8)`; g.stroke(); }
    grow(x, y, a + 0.35 + R() * 0.5, len * 0.74, w * 0.7); if (R() < 0.8) grow(x, y, a - 0.35 - R() * 0.5, len * 0.66, w * 0.62); };
  for (let i = 0; i < 20; i++) grow(R() * N, R() * N, R() * 6.28, 42 + R() * 46, 1.3 + R() * 1.5);
  return c;
}
export const TRI = /* glsl */`
vec3 tri(vec3 p, vec3 n, float k) { vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; return texture2D(uTile, p.yz * k).rgb * w.x + texture2D(uTile, p.xz * k + 0.37).rgb * w.y + texture2D(uTile, p.xy * k + 0.71).rgb * w.z; }`;
/* a, b: the two colours it varies between. vein: colour and strength of the small vessels in its surface. cell: size (per cm) and strength of a
   lobule pattern. fib: strength of muscle streaks. fat: how much fat lies along its vessels. rough, coat: how wet it looks. bump: relief. */
export const R = {
  heart: { a: 0x6e211a, b: 0x8f3427, vein: [0x4a0a0a, 0.55], fib: 0.30, fat: 0.95, rough: 0.46, coat: 0.44, bump: 0.42 },
  atrium: { a: 0x7c3029, b: 0x9a463b, vein: [0x4a0a0a, 0.55], fib: 0.22, fat: 0.80, rough: 0.46, coat: 0.44, bump: 0.42 },
  artery: { a: 0xb9675a, b: 0xcb8571, vein: [0x8c2a22, 0.45], fib: 0.22, rough: 0.46, coat: 0.38, bump: 0.45 },
  blood: { a: 0x2c0506, b: 0x4a0b0c, rough: 0.22, coat: 0.9, bump: 0.05 },
  mucosa: { a: 0xa9473f, b: 0xcf7467, vein: [0x7c1512, 0.35], rough: 0.30, coat: 0.8, bump: 0.4 },
  cut: { a: 0xd9ab9b, b: 0xebc9ba, rough: 0.55, coat: 0.25, bump: 0.2 },
  coronary: { a: 0x8c1411, b: 0xc0392b, rough: 0.30, coat: 0.9, bump: 0.1 },
  pulmArtery: { a: 0x66719a, b: 0x858cae, vein: [0x5c2a3a, 0.40], fib: 0.22, rough: 0.46, coat: 0.38, bump: 0.45 },
  vein: { a: 0x3e4d7c, b: 0x586894, vein: [0x2a1230, 0.30], fib: 0.18, rough: 0.44, coat: 0.42, bump: 0.4 },
  leaflet: { a: 0xc7a68a, b: 0xeadcc4, vein: [0xb0503c, 0.12], rough: 0.34, coat: 0.8, bump: 0.25 },
  membrane: { a: 0xb06a86, b: 0xe3aebb, vein: [0xa03048, 0.22], rough: 0.22, coat: 1.0, bump: 0.1 },
  lung: { a: 0xb5686a, b: 0xe0a5a0, vein: [0x6a2c34, 0.25], cell: [1.25, 0.55], rough: 0.46, coat: 0.6, bump: 0.55 },
  airway: { a: 0xc79f8a, b: 0xe8d2bf, vein: [0xb04a40, 0.30], rough: 0.40, coat: 0.6, bump: 0.3 },
  cartilage: { a: 0xb9b3a4, b: 0xe6e2d4, vein: [0xa86a5a, 0.12], rough: 0.42, coat: 0.5, bump: 0.25, dry: 1 },
  liver: { a: 0x4d1710, b: 0x7d2c1c, vein: [0x2e0806, 0.18], cell: [7.0, 0.16], rough: 0.32, coat: 0.95, bump: 0.18 },
  bile: { a: 0x2c4224, b: 0x5c7a42, vein: [0x6a2a1c, 0.35], rough: 0.28, coat: 1.0, bump: 0.15 },
  spleen: { a: 0x3a1226, b: 0x6b2a42, vein: [0x240614, 0.2], rough: 0.36, coat: 0.85, bump: 0.25 },
  pancreas: { a: 0xb98a55, b: 0xe2bd86, vein: [0xa03a2c, 0.35], cell: [2.6, 0.55], rough: 0.46, coat: 0.6, bump: 1.0 },
  stomach: { a: 0xc07a6c, b: 0xd6998a, vein: [0x96302a, 0.65], fib: 0.30, rough: 0.48, coat: 0.34, bump: 0.45 },
  bowel: { a: 0xb86a5e, b: 0xe2a593, vein: [0x90201e, 0.75], rough: 0.32, coat: 0.9, bump: 0.35 },
  colon: { a: 0xa86a58, b: 0xd8a38c, vein: [0x842019, 0.60], fat: 0.0, rough: 0.34, coat: 0.85, bump: 0.35 },
  kidney: { a: 0x5a1c16, b: 0x8e3a2a, vein: [0x300808, 0.3], rough: 0.34, coat: 0.9, bump: 0.2 },
  gland: { a: 0xb98a4a, b: 0xe0b873, vein: [0x9c3a28, 0.3], rough: 0.44, coat: 0.6, bump: 0.5 },
  skin: { a: 0xb98468, b: 0xddb396, vein: [0xa85a48, 0.12], rough: 0.55, coat: 0.15, bump: 0.3 },
  hair: { a: 0x1d1410, b: 0x3a2a20, fib: 0.6, rough: 0.6, coat: 0.2, bump: 0.4 },
  thyroid: { a: 0x74301f, b: 0xa35846, vein: [0x4a1010, 0.35], rough: 0.38, coat: 0.8, bump: 0.35 },
  testis: { a: 0xc6b4ae, b: 0xe9dfda, vein: [0xa4444c, 0.30], rough: 0.30, coat: 0.9, bump: 0.12 },
  acinar: { a: 0xb08672, b: 0xdab8a2, vein: [0x9c3a34, 0.28], rough: 0.46, coat: 0.6, bump: 0.5 },
  cortex: { a: 0x9c5a4e, b: 0xd49a8a, vein: [0x5c0a10, 0.95], rough: 0.36, coat: 0.85, bump: 0.35 },
  white: { a: 0xb99a80, b: 0xe6d2b8, vein: [0x9c3a34, 0.20], fib: 0.18, rough: 0.42, coat: 0.6, bump: 0.3 },
  nucleus: { a: 0x7a4438, b: 0xa9705c, vein: [0x5c0a10, 0.30], rough: 0.42, coat: 0.55, bump: 0.35 },
  nerve: { a: 0xb08a4a, b: 0xe6cc8e, vein: [0x9c3a34, 0.15], fib: 0.25, rough: 0.36, coat: 0.7, bump: 0.3 },
  tendon: { a: 0xbfae93, b: 0xdcd0ba, fib: 0.5, rough: 0.32, coat: 0.7, bump: 0.35, dry: 1 },
  fat: { a: 0xc4924f, b: 0xe3bd7c, vein: [0x9c3a28, 0.20], cell: [7.0, 0.10], rough: 0.50, coat: 0.40, bump: 0.35 },
  csf: { a: 0x4c7f96, b: 0x9cc6d2, rough: 0.18, coat: 1.0, bump: 0.05 },
  bone: { a: 0xcbb68e, b: 0xe0cfa8, vein: [0x8a4a34, 0.14], rough: 0.58, coat: 0.2, bump: 0.5, dry: 1 },
  tooth: { a: 0xc2a878, b: 0xefe6d0, rough: 0.22, coat: 0.9, bump: 0.08, dry: 1 },
  eye: { a: 0xcfc4b8, b: 0xf2ece4, vein: [0xb04038, 0.22], cell: [-1, 0], rough: 0.12, coat: 1.0, bump: 0.02 },
  muscle: { a: 0x4a0d0b, b: 0x8c2c22, vein: [0x3c0507, 0.2], fib: 0.8, rough: 0.44, coat: 0.55, bump: 0.8 }
};
const KIND = {
  fat: 'fat', cut: 'cut', blood: 'blood', mucosa: 'mucosa', opened: 'stomach', rv: 'heart', lv: 'heart', heart: 'heart', ra: 'atrium', la: 'atrium', papillary: 'heart', aorta: 'artery', hepaticArtery: 'artery', artbranch: 'coronary', coronaryArteries: 'coronary', cardiacVeins: 'vein', svc: 'vein', ivc: 'vein', veins: 'vein', portal: 'vein', gutVeins: 'vein', veinbranch: 'vein',
  pulmonaryArtery: 'pulmArtery', pulmonaryArteries: 'pulmArtery', pulmart: 'pulmArtery', pulmonaryVeins: 'artery', pulmvein: 'artery', tricuspid: 'leaflet', mitral: 'leaflet', pulmonary: 'leaflet', aorticValve: 'leaflet',
  rul: 'lung', rml: 'lung', rll: 'lung', lul: 'lung', lll: 'lung', lungs: 'lung', trachea: 'cartilage', larynx: 'cartilage', bronchi: 'airway', diaphragm: 'muscle', ribs: 'bone', sternum: 'bone', skull: 'bone', skeleton: 'bone', vertebrae: 'bone', teeth: 'tooth',
  liver: 'liver', rightLobe: 'liver', leftLobe: 'liver', gallbladder: 'bile', spleen: 'spleen', pancreas: 'pancreas', stomach: 'stomach', esophagus: 'stomach', duodenum: 'bowel', jejunum: 'bowel', ileum: 'bowel', smallint: 'bowel', colon: 'colon', appendix: 'colon', rectum: 'colon', kidneys: 'kidney', adrenals: 'gland',
  frontal: 'cortex', parietal: 'cortex', temporal: 'cortex', occipital: 'cortex', motor: 'cortex', sensory: 'cortex', cingulate: 'cortex', insula: 'cortex', cerebellum: 'cortex', callosum: 'white', fornix: 'white', midbrain: 'white', pons: 'white', medulla: 'white', cord: 'white', vision: 'white', thalamus: 'nucleus', hypothalamus: 'nucleus', basal: 'nucleus', hippocampus: 'nucleus', amygdala: 'nucleus', pituitary: 'gland', pineal: 'gland', choroid: 'coronary', ventricles: 'csf', eyes: 'eye', costalCartilage: 'cartilage', caudateLobe: 'liver', brainstem: 'white', discs: 'cartilage', bladder: 'stomach', nasalcart: 'cartilage', muscles: 'muscle', bileDuct: 'bile', taeniae: 'white', arteries: 'artery', renalVessels: 'vein', ureters: 'white'
};
export const recipe = (key) => R[KIND[key]] ? KIND[key] : 'white';
export const HEAD = /* glsl */`
uniform sampler2D uTile; uniform float uPick;
#ifdef FIBRES
varying vec4 vFib;
#endif
 uniform vec3 uA, uB, uVeinC, uTeach; uniform vec4 uP, uQ; uniform float uUnit, uTeachK, uAlone; varying vec3 vRest, vRestN; varying vec4 vLitC; float gH, gFat;
#ifdef FIBRES
#define SHADE vLitC.r
#else
#define SHADE mix(vLitC.r, vLitC.a, uAlone)
#endif

${TRI}
// fine grain from one side only, broad mottling without a picture: a third of the picture reads, which were most of a frame
vec3 tri1(vec3 p, vec3 n, float k) { vec3 a = abs(n); vec2 u = a.x > a.y && a.x > a.z ? p.yz : a.y > a.z ? p.xz + 0.37 : p.xy + 0.71; return texture2D(uTile, u * k).rgb; }
vec3 mot(vec3 q) { float a = sin(q.x * 0.83 + 1.7 * sin(q.y * 0.57)) * sin(q.y * 0.71 + 1.3 * sin(q.z * 0.63)), b = sin(q.z * 0.91 + 1.5 * sin(q.x * 0.49)) * sin(q.y * 1.13 + 0.7); return vec3(0.0, 0.5 + 0.26 * a + 0.14 * b, 0.5 + 0.3 * b); }
vec2 cell3(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 g = vec3(float(x), float(y), float(z)), q = i + g; vec3 o = fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 43758.5453); float d = length(g + 0.15 + 0.7 * o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(a, b - a); }`;
// uP: vessels, lobule size, lobule strength, streaks. uQ: fat, roughness, coat, relief.
export const SKIN = /* glsl */`
{ vec3 p = vRest * uUnit, n = normalize(vRestN), d = mot(p), f = tri(p, n, 0.37), e = tri1(p, n, 1.10); float ao = SHADE, cv = vLitC.b * 2.0 - 1.0, m = smoothstep(0.26, 0.74, d.g * 0.55 + f.g * 0.45); vec3 c = mix(uA, uB, m); gH = f.b * 0.30 + e.b * 0.12;
#ifdef FIBRES
  vec2 fq = vec2(vFib.x + 0.7 * vFib.y, vFib.y - 0.6 * vFib.x); vec3 s1 = texture2D(uTile, vec2(fq.x * 0.30, vFib.z * 0.0165)).rgb * 0.55 + texture2D(uTile, vec2(fq.y * 0.30 + 0.37, vFib.z * 0.0144)).rgb * 0.45, s2_ = texture2D(uTile, vec2(fq.x * 0.85, vFib.z * 0.0468)).rgb * 0.55 + texture2D(uTile, vec2(fq.y * 0.85 + 0.37, vFib.z * 0.0408)).rgb * 0.45; float g_ = s1.b * 0.55 + s2_.b * 0.45, tn = smoothstep(0.34, 0.66, vLitC.g + (g_ - 0.5) * 0.62);
  vec3 red = mix(vec3(0.075, 0.005, 0.006), vec3(0.215, 0.026, 0.021), smoothstep(0.34, 0.66, s1.g * 0.45 + s2_.g * 0.55)) * (0.84 + 0.32 * vLitC.a); red = mix(red, vec3(0.34, 0.085, 0.062), 0.50 * smoothstep(0.50, 0.72, g_)); red = mix(red, vec3(0.46, 0.24, 0.19), 0.14 * smoothstep(0.55, 0.80, f.g)); c = mix(red, mix(vec3(0.40, 0.30, 0.205), vec3(0.69, 0.605, 0.48), smoothstep(0.32, 0.66, g_)), tn); gH = (s1.b * 0.35 + s2_.b * 0.26) * (1.0 - 0.35 * tn);
#else
  if (uP.w > 0.0) { vec3 ax = normalize(vec3(0.55, -0.72, 0.42) + 0.35 * (d - 0.5)), q = p - ax * dot(p, ax) * 0.93; float s = tri1(q, n, 0.62).g * 0.5 + tri1(q, n, 1.5).g * 0.5; c *= 1.0 + uP.w * 0.9 * (s - 0.5); gH += (s - 0.5) * uP.w * 0.8; }
#endif
  if (uP.z > 0.0 && uP.y > 0.0) { vec3 w = p * uP.y + (d - 0.5) * 0.9; vec2 k = cell3(w); float px = fwidth(w.x) + fwidth(w.y) + fwidth(w.z), on = 1.0 - smoothstep(0.5, 1.5, px), line = 1.0 - smoothstep(0.02, 0.16, k.y); c = mix(c, uVeinC, line * uP.z * 0.55 * on); c *= 1.0 + uP.z * 0.30 * (k.x - 0.45) * on; gH += (smoothstep(0.0, 0.45, k.y) - 0.5) * uP.z * 1.1 * on; }
  float v1 = f.r * smoothstep(0.30, 0.62, d.g), v2 = e.r * smoothstep(0.35, 0.65, f.g) * 0.7, v0 = d.r; c = mix(c, uVeinC, clamp((v1 * 0.8 + v2 * 0.6 + v0 * 0.45) * uP.x, 0.0, 0.85));
  gFat = uP.y < 0.0 || uQ.x <= 0.0 ? 0.0 : smoothstep(0.22, 0.86, vLitC.g * (0.55 + 0.75 * f.g) + 0.22 * (d.g - 0.5)) * uQ.x; vec3 fat = mix(vec3(0.52, 0.255, 0.075), vec3(0.80, 0.52, 0.205), smoothstep(0.28, 0.74, e.g * 0.5 + f.g * 0.5)); vec2 fk = vec2(0.0, 1.0); if (gFat > 0.01) fk = cell3(p * 7.0 + d); c = mix(c, fat * (0.90 + 0.14 * smoothstep(0.0, 0.35, fk.y)), gFat * 0.92); gH += gFat * (0.40 + 0.10 * smoothstep(0.0, 0.4, fk.y));
  if (uP.y < 0.0) { vec3 q = normalize(vRestN); float off = degrees(acos(clamp(q.z, -1.0, 1.0))), ir = 1.0 - smoothstep(27.0, 29.5, off), pu = 1.0 - smoothstep(10.5, 12.0, off), an = atan(q.y, q.x); c = mix(c, mix(vec3(0.10, 0.045, 0.018), vec3(0.26, 0.130, 0.055), 0.5 + 0.28 * sin(an * 60.0 + 9.0 * d.g) + 0.22 * sin(an * 23.0)) * mix(0.45, 1.0, smoothstep(29.0, 24.0, off)), ir); c = mix(c, vec3(0.006), pu); gFat = 0.0; ao = 1.0; cv = 0.0; }
  c = mix(c, c * 1.18 + 0.012, clamp(cv * 0.9, 0.0, 0.5)); if (uTeachK > 0.0) { float l = dot(c, vec3(0.30, 0.59, 0.11)); c = mix(c, uTeach * (0.42 + 1.55 * l / max(0.06, dot(mix(uA, uB, 0.5), vec3(0.30, 0.59, 0.11))) * 0.5), uTeachK); }
  float s2 = mix(1.0, ao, 0.94); vec3 sh_ = uQ.x < -0.5 ? s2 * vec3(1.0, 0.94 + 0.06 * s2, 0.87 + 0.13 * s2) : vec3(s2 * 0.52 + 0.48 * s2 * s2, s2 * s2, s2 * s2); c *= mix(sh_, vec3(1.0), smoothstep(0.55, 1.0, s2)); /* wet flesh throws red light into its own creases; bone, tendon and cartilage (uQ.x -1) do not */
#ifdef FIBRES
  if (uPick >= 0.0) { float on = step(abs(vFib.w - uPick), 0.4); c = mix(c * 0.42, mix(vec3(0.02, 0.30, 0.24), vec3(0.10, 0.72, 0.58), smoothstep(0.30, 0.70, g_)) * s2, on); }
#endif
  diffuseColor.rgb = c; }`;
const BUMP = /* glsl */`
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec2 dh = vec2(dFdx(gH), dFdy(gH)) * uQ.w * 0.028 / uUnit; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - g); }`;
export const material = (key, kind) => { const r = R[kind || recipe(key)]; return { roughness: r.rough, clearcoat: r.coat, clearcoatRoughness: 0.24, specularIntensity: 0.5 }; };
/* T: the three.js the material belongs to. key: the part. tile: a repeating texture of detailCanvas in that three.js.
   opts: {unit: cm per model unit, teach: colour of the part when the teaching colours are on, fibres: the mesh has fibre data, kind: a recipe by name}. */
export function dress(T, m, key, tile, opts = {}) {
  const r = R[opts.kind || recipe(key)], v = r.vein || [0x000000, 0], cl = r.cell || [1, 0], u = { uTile: { value: tile }, uA: { value: new T.Color(r.a) }, uB: { value: new T.Color(r.b) }, uVeinC: { value: new T.Color(v[0]) }, uP: { value: new T.Vector4(v[1], cl[0], cl[1], r.fib || 0) }, uQ: { value: new T.Vector4(r.fat || (r.dry ? -1 : 0), r.rough, r.coat, r.bump) }, uUnit: { value: opts.unit || 1 }, uTeach: { value: new T.Color(opts.teach == null ? 0xffffff : opts.teach) }, uTeachK: { value: 0 }, uPick: { value: -1 }, uAlone: { value: 0 } };
  const before = opts.keep ? m.onBeforeCompile : null, was = opts.keep ? m.customProgramCacheKey() : '';
  m.onBeforeCompile = (s, r_) => { if (before) before.call(m, s, r_); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 lit; varying vec3 vRest, vRestN; varying vec4 vLitC;\n#ifdef FIBRES\nattribute vec4 fib; varying vec4 vFib;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vLitC = lit;\n#ifdef FIBRES\nvFib = fib;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', SKIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(uQ.y + 0.10 * gFat, 0.05, 1.0);').replace('#include <normal_fragment_maps>', BUMP).replace('#include <clearcoat_normal_fragment_maps>', '#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(normal, nonPerturbedNormal, 0.5));\n#endif').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 0.35 + 0.65 * SHADE;\n#endif'); };
  if (opts.fibres) m.defines.FIBRES = 1;
  m.customProgramCacheKey = () => 'organ-tissue' + (opts.fibres ? '-f' : '') + was; m.userData.pick = opts.fibres ? (k) => { u.uPick.value = k; } : null; m.userData.alone = (k) => { u.uAlone.value = k; }; /* 1: shown without its neighbours, so without their shade */ m.userData.teach = (on) => { u.uTeachK.value = on ? 0.74 : 0; }; return m;
}
/* Light worked out beforehand for a scene that is not ours (tools/kardia-tissue.py): a length, a JSON list, then bytes. */
export async function readLight(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('no tissue data');
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = new DataView(b.buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), at = 4 + n;
  return { parts: Array.isArray(h) ? h : null, meshes: new Map((h.meshes || []).map((m) => [m[0], m])), extra: h.extra, bytes: (o, c) => b.slice(at + o, at + o + c) };
}
export function litArray(rgb) { const n = rgb.length / 3, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) a[i * 4 + k] = rgb[i * 3 + k] / 255; a[i * 4 + 3] = 1; } return a; }
