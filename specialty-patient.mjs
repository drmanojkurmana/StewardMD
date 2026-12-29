/* The shared patient: one realistic, posable person for every specialty module (Otós, Neûron). three.js, loaded on first use.
   The person is a made-up one, built from MakeHuman data (CC0) by tools/patient/*.py into patient/<who>.glb: skeleton,
   52 face shapes and separate eyes. Everything a module sets is PLAIN STATE, and right and left are always the PATIENT'S.
   patient.set({pose, head, face, eyes, arms}) draws it, patient.read() gives the same numbers back for tests. */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from './vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/three/addons/environments/RoomEnvironment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), D = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (k) => k * k * (3 - 2 * k);
// The files are not in the app: remote-media.js fetches each once for a signed-in user and keeps it on the phone. A changed file gets a
// new number in its name (VER), because a kept copy is never asked for again.
const VER = '1', files = {};
export const fileUrl = (name, ext) => { const p = '/patient/' + name + '-' + VER + '.' + ext, R = window.SMD_REMOTE_MEDIA; return Promise.resolve(R && R.resolve ? R.resolve(p) : p); };
// light: the same people with fewer corners (tools/patient/light.mjs). They ship inside the app, so there is a patient signed out and offline. man2 is man in another skin.
const LIGHT = '/neuron/people/', LV = '?v=2';
async function light(who) {
  const r = await fetch(LIGHT + (who === 'man2' ? 'man' : who) + '.glb' + LV); if (!r.ok) throw new Error('light ' + who + ' ' + r.status);
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await r.arrayBuffer(), ''); if (who !== 'man2') return g;
  const t = await new THREE.TextureLoader().loadAsync(LIGHT + 'man2-skin.webp' + LV); g.scene.traverse((n) => { if (n.isMesh && /body_m/.test(n.material.name)) { const o = n.material.map; t.flipY = false; t.colorSpace = o.colorSpace; t.wrapS = o.wrapS; t.wrapT = o.wrapT; o.dispose(); n.material.map = t; } }); return g;
}
function load(who) {
  if (!files[who]) files[who] = fileUrl(who, 'glb').then((u) => fetch(u)).then((r) => { if (!r.ok) throw new Error(who + ' ' + r.status); return r.arrayBuffer(); });
  files[who].catch(() => { delete files[who]; });
  return files[who].then((b) => new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(b.slice(0), '', ok, no)));
}

/* Where each limb points, in the patient's own axes: [towards the midline, to the crown, to the front]. Written once and
   mirrored; side lying gives the lower and the upper limb apart. ua, fa, ha: upper arm, forearm, hand. th, sh: thigh, shin.
   tw: forearm turn in degrees (plus is palm down when the forearm points forward). ft: foot down in degrees. */
const POSES = {
  standing: { ua: [-0.16, -0.98, 0.02], fa: [-0.02, -0.98, 0.14], ha: [0.04, -0.98, 0.12] },
  supine: { ua: [-0.24, -0.96, -0.12], fa: [-0.1, -0.99, 0.05], ha: [0.02, -0.99, -0.08], tw: 25, th: [-0.06, -1, 0.02], sh: [-0.02, -1, -0.02], ft: 14 },
  extension: { ua: [-0.18, -0.98, 0.0], fa: [-0.1, -0.99, 0.0], ha: [-0.08, -0.99, 0.0], tw: -105, uaTw: 40, wrBend: 62, th: [-0.06, -1, 0.0], sh: [-0.02, -1, 0.0], ft: 44, headPitch: 14 },
  sitting: { mid: { spine05: [-5, 0, 0], spine03: [9, 0, 0], spine02: [7, 0, 0] }, ua: [-0.2, -0.93, 0.3], fa: [0.1, -0.6, 0.79], ha: [0.06, -0.3, 0.95], tw: 70, th: [-0.1, 0.02, 1], sh: [-0.04, -0.08, 1], ft: 8 },
  chair: { ua: [-0.20, -0.97, 0.18], fa: [0.33, -0.33, 0.88], ha: [-0.02, -0.24, 0.97], tw: -48, th: [-0.12, -0.02, 1], sh: [0, -1, 0.05] }, // the hands rest on the thighs, palms down
  prone: { ua: [-0.34, -0.9, 0.2], fa: [-0.1, -0.97, 0.12], ha: [0, -1, 0.02], tw: 10, th: [-0.06, -1, 0], sh: [-0.02, -1, -0.03], ft: 46 },
  down: { ua: [0.05, -0.2, 0.98], fa: [0.12, 0.72, 0.68], ha: [0.05, 0.85, 0.5], tw: 20, th: [0.02, -0.8, 0.6], sh: [0.02, -0.72, -0.69], ft: 20 },
  up: { ua: [0.2, -0.72, 0.66], fa: [0.62, -0.1, 0.78], ha: [0.55, 0.1, 0.83], tw: 40, th: [0.2, -0.62, 0.76], sh: [0.12, -0.72, -0.68], ft: 20 }
};
// How the whole body lies: where the patient's left, crown and front point in the room (x to the foot of the couch, y up).
const LIE = { sitting: [V(0, 0, -1), V(0, 1, 0)], supine: [V(0, 0, -1), V(-1, 0, 0)], extension: [V(0, 0, -1), V(-1, 0, 0)], prone: [V(0, 0, 1), V(-1, 0, 0)], 'side-right': [V(0, 1, 0), V(-1, 0, 0)], 'side-left': [V(0, -1, 0), V(-1, 0, 0)] };
const NECK = [['neck01', 0.3], ['neck02', 0.2], ['neck03', 0.15], ['head', 0.35]];
const DERM_LV = ['C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3', 'S4', 'S5', 'V'];
const DERM_PATCH = ['radial', 'ulnar', 'median', 'peroneal', 'feet'];
const isOut = (v, s) => v === true || !!(v && v[s]);
let dermTex = null, dermLoad = null;
function loadDerm() {
  if (dermTex) return Promise.resolve(dermTex);
  if (!dermLoad) dermLoad = new Promise((ok, no) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tx = new THREE.Texture(img); tx.flipY = false; tx.colorSpace = THREE.NoColorSpace;
      tx.minFilter = tx.magFilter = THREE.NearestFilter; tx.generateMipmaps = false;
      tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping; tx.needsUpdate = true; dermTex = tx; ok(tx);
    };
    img.onerror = () => { dermLoad = null; no(new Error('derm.webp failed')); };
    img.src = LIGHT + 'derm.webp' + LV;
  });
  return dermLoad;
}
/* Skin lets light in: past the edge of the lit side red travels furthest, then green, then blue. The same wrap softens cotton a little. */
function soften(mat, w) {
  mat.onBeforeCompile = (sh) => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment, a = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
    if (!chunk.includes(a)) return; // another three.js version: plain shading
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk.replace(a, `vec3 wr = vec3(${w.map((x) => x.toFixed(3)).join(', ')});
      vec3 soft = saturate((vec3(dot(geometryNormal, directLight.direction)) + wr) / (1.0 + wr)); soft *= soft * (3.0 - 2.0 * soft) * 0.35 + 0.65;
      reflectedLight.directDiffuse += soft * directLight.color * BRDF_Lambert( material.diffuseColor );`));
  };
}
/* A tile of fine relief, made once: r pores, g uneven tone, b the small creases between them. */
let grainTex = null;
function grain() {
  if (grainTex) return grainTex; const n = 256, d = new Uint8Array(n * n * 4), pts = []; let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, G = 26; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) pts.push([(x + 0.15 + 0.7 * rnd()) * n / G, (y + 0.15 + 0.7 * rnd()) * n / G, 0.5 + 0.5 * rnd()]);
  const wave = [], tone = (x, y) => { let v = 0; for (const [a, b, c, k] of wave) v += k * Math.sin((a * x + b * y) * 2 * Math.PI / n + c); return v; }; for (let i = 0; i < 26; i++) wave.push([Math.round((rnd() - 0.5) * 14), Math.round((rnd() - 0.5) * 14), rnd() * 6.28, 0.1 + 0.1 * rnd()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const cx = Math.floor(x * G / n), cy = Math.floor(y * G / n); let a = 1e9, b = 1e9, w = 1; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = pts[((cy + j + G) % G) * G + (cx + i + G) % G]; let dx = Math.abs(o[0] - x), dy = Math.abs(o[1] - y); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); const e = Math.hypot(dx, dy); if (e < a) { b = a; a = e; w = o[2]; } else if (e < b) b = e; }
    const k = (y * n + x) * 4; d[k] = 255 * clamp(a / 3.2, 0, 1) * w + 255 * (1 - w); d[k + 1] = 255 * clamp(0.5 + tone(x, y) * 0.45, 0, 1); d[k + 2] = 255 * clamp((b - a) / 3.5, 0, 1); d[k + 3] = 255; }
  grainTex = new THREE.DataTexture(d, n, n); grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.minFilter = THREE.LinearMipmapLinearFilter; grainTex.magFilter = THREE.LinearFilter; grainTex.generateMipmaps = true; grainTex.anisotropy = 4; grainTex.needsUpdate = true; return grainTex;
}
/* Light that does not reach the folds (baked by tools/patient/light.mjs, r of the corner colour), pores, creases and uneven tone. */
function living(k, baked) {
  if (baked) k.userData.under = { value: 0 };
  const first = k.onBeforeCompile; k.onBeforeCompile = (sh, R) => { first.call(k, sh, R); sh.uniforms.uGrain = { value: grain() };
    if (baked) { sh.uniforms.uUnder = k.userData.under; sh.vertexShader = 'attribute vec4 color; varying vec2 vLit; uniform float uUnder;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLit = color.rg;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { float b = floor(color.b * 7.97 + 0.5), u = uUnder; if (mod(b, 2.0) * mod(u, 2.0) + mod(floor(b / 2.0), 2.0) * mod(floor(u / 2.0), 2.0) + mod(floor(b / 4.0), 2.0) * mod(floor(u / 4.0), 2.0) > 0.5) transformed *= 0.0 / 0.0; } // skin inside a garment that is worn is not drawn`); }
    sh.fragmentShader = 'uniform sampler2D uGrain; ' + (baked ? 'varying vec2 vLit;' : 'const vec2 vLit = vec2(1.0, 0.5);') + '\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 gA = texture2D(uGrain, vMapUv * 9.0).rgb, gB = texture2D(uGrain, vMapUv * 31.0).rgb, gC = texture2D(uGrain, vMapUv * 2.3 + 0.3).rgb, gP = texture2D(uGrain, vMapUv * 67.0).rgb; { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.30, 0.59, 0.11)); c = mix(vec3(l), c, 0.80); float m = gC.g - 0.5, f = gA.g - 0.5;
        c *= 1.0 + 0.10 * f + 0.16 * m; c = mix(c, c * vec3(1.07, 0.93, 0.90), clamp(0.5 + 1.6 * m, 0.0, 1.0) * 0.5); c *= 1.0 - 0.09 * (1.0 - gP.r) * (0.4 + gA.g); float ao = vLit.x, cv = vLit.y * 2.0 - 1.0; c *= mix(vec3(0.72 * ao + 0.28, 0.84 * ao + 0.16, 0.88 * ao + 0.12), vec3(1.0), ao); c = mix(c, c * vec3(1.05, 0.88, 0.82), clamp(cv * 1.4, 0.0, 0.5)); diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (0.86 + 0.26 * gA.g + 0.10 * (1.0 - gP.r));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float w = 1.0 - smoothstep(0.0010, 0.0040, fwidth(vMapUv.x) + fwidth(vMapUv.y)), h = (gP.r * 0.65 + gP.b * 0.35) * 0.000075 * w + gB.g * 0.00005; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g); }`)
      .replace('#include <aomap_fragment>', `{ float ao = vLit.x; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directSpecular *= mix(0.35, 1.0, ao); }`); };
  k.customProgramCacheKey = () => 'smd-living' + (baked ? 1 : 0); return k;
}
const looks = { // by part: MeshPhysicalMaterial settings
  skin: (m, baked) => { const k = new THREE.MeshPhysicalMaterial({ map: m.map, color: new THREE.Color(0.95, 1.03, 1.10), roughness: 0.50, specularIntensity: 0.62, sheen: 0.16, sheenRoughness: 0.55, sheenColor: new THREE.Color('#f0cbb8'), bumpMap: m.map, bumpScale: 1.1 }); soften(k, [0.40, 0.15, 0.09]); return living(k, baked); },
  // Cotton cut on the body (tools/patient/light-clothes.py): uneven dye, a fine twill, turned hems with a line of stitches.
  wear: (m) => { const dye = { shorts_m: 0x2d3f55, legs_m: 0x34434f, top_m: 0x7d9c9f }[m.name], k = new THREE.MeshPhysicalMaterial({ color: dye, roughness: 0.92, specularIntensity: 0.22, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(dye).lerp(new THREE.Color(0xffffff), 0.45), side: THREE.DoubleSide }); k.defines = { USE_UV: '' }; soften(k, [0.10, 0.10, 0.10]); const first = k.onBeforeCompile;
    k.onBeforeCompile = (sh, R) => { first.call(k, sh, R); sh.uniforms.uGrain = { value: grain() }; sh.vertexShader = 'attribute vec4 color; attribute vec2 uv1; varying vec3 vLit;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLit = vec3(color.rg, uv1.x * 0.1);');
      sh.fragmentShader = 'uniform sampler2D uGrain; varying vec3 vLit;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 gA = texture2D(uGrain, vUv * 7.0).rgb, gB = texture2D(uGrain, vUv * 44.0).rgb, gC = texture2D(uGrain, vUv * 2.1).rgb; float ao = vLit.x, cv = vLit.y * 2.0 - 1.0, hd = vLit.z, st = 1.0 - smoothstep(0.0005, 0.0013, abs(hd - 0.0165)), tw = fwidth(hd), seam = st * (1.0 - smoothstep(0.0008, 0.0030, tw)), edge = 1.0 - smoothstep(0.0155, 0.0175, hd);
        diffuseColor.rgb *= 0.90 + 0.14 * gA.g + 0.16 * (gC.g - 0.5) + 0.12 * (gB.r - 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + 0.010, clamp(cv * 1.2, 0.0, 0.6)); diffuseColor.rgb *= 1.0 - 0.38 * seam; diffuseColor.rgb *= 1.0 + 0.05 * edge; diffuseColor.rgb *= 0.30 + 0.70 * ao;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float w = 1.0 - smoothstep(0.002, 0.012, fwidth(vUv.x) + fwidth(vUv.y)), h = (gB.r + gB.b) * 0.00022 * w + gA.g * 0.0010 + edge * 0.0007 - seam * 0.0006; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g); }`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vLit.x; reflectedLight.indirectSpecular *= vLit.x * vLit.x;'); };
    k.customProgramCacheKey = () => 'smd-wear'; return k; },
  cloth: (m) => { const k = new THREE.MeshPhysicalMaterial({ map: m.map, color: m.map ? 0xffffff : m.color, roughness: 0.94, specularIntensity: 0.25, sheen: 0.55, sheenRoughness: 0.65, sheenColor: new THREE.Color('#dfeaec'), side: THREE.DoubleSide }); if (m.map) { k.bumpMap = m.map; k.bumpScale = 1.2; } soften(k, [0.12, 0.12, 0.12]); return k; }
};
function patchDerm(mat, useUv1, uni) {
  const first = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, R) => {
    if (first) first.call(mat, sh, R);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = (useUv1 ? '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n' : '') + 'varying vec2 vDermUv;\n' + sh.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\n  vDermUv = ' + (useUv1 ? 'uv1' : 'uv') + ';'
    );
    sh.fragmentShader =
      'uniform sampler2D uDermTex; uniform float uDermOn; uniform vec3 uDermLost; uniform vec3 uDermRed;\n' +
      'uniform float uDermVal[62]; uniform float uPatchVal[10]; varying vec2 vDermUv;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (uDermOn > 0.5) {
          vec4 dm = texture2D(uDermTex, vDermUv);
          if (dm.a > 0.5) {
            int dSide = dm.r > 0.5 ? 1 : 0;
            int dCode = int(floor(dm.g * 255.0 / 8.0 + 0.5));
            int dMask = int(floor(dm.b * 255.0 + 0.5));
            int dSev = 0;
            if (dCode >= 1 && dCode <= 30) {
              float dv = uDermVal[dSide * 31 + dCode];
              if (dv > 1.5) dSev = 2; else if (dv > 0.5) dSev = 1;
            }
            for (int pi = 0; pi < 5; pi++) {
              float dDiv = pi == 0 ? 1.0 : (pi == 1 ? 2.0 : (pi == 2 ? 4.0 : (pi == 3 ? 8.0 : 16.0)));
              if (mod(floor(float(dMask) / dDiv), 2.0) > 0.5) {
                float pv = uPatchVal[dSide * 5 + pi];
                int ps = pv > 1.5 ? 2 : (pv > 0.5 ? 1 : 0);
                if (ps > dSev) dSev = ps;
              }
            }
            if (dSev == 2) {
              diffuseColor.rgb = mix(diffuseColor.rgb, uDermLost, 0.58);
            } else if (dSev == 1) {
              float st = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) * 0.085));
              diffuseColor.rgb = mix(diffuseColor.rgb, uDermRed, 0.54 * st);
            }
          }
        }`
      );
  };
  const key = mat.customProgramCacheKey(); mat.customProgramCacheKey = () => 'smd-derm-' + (useUv1 ? 'uv1' : 'uv0') + (key.length < 40 ? key : '');
  mat.needsUpdate = true;
}

export async function createPatient(o = {}) { // o: {who, light}. A light person has dress('exam' or 'dressed')
  const gltf = await (o.light ? light : load)(o.who || 'man'), root = new THREE.Group(), body = gltf.scene, bones = {}, rest = {}, restW = {}, meshes = []; root.add(body);
  const pupilUni = { uPupilR: { value: 3.5 }, uPupilL: { value: 3.5 } };
  const dermUni = {
    uDermTex: { value: null }, uDermOn: { value: 0 },
    uDermLost: { value: new THREE.Color().setRGB(0.86, 0.29, 0.27, THREE.SRGBColorSpace) },
    uDermRed: { value: new THREE.Color().setRGB(0.94, 0.75, 0.27, THREE.SRGBColorSpace) },
    uDermVal: { value: new Float32Array(62) }, uPatchVal: { value: new Float32Array(10) }
  };
  body.updateMatrixWorld(true);
  body.traverse((n) => {
    if (n.isBone) { const k = n.name.replace(/[.]/g, ''); bones[k] = n; }
    if (n.isMesh) {
      n.castShadow = n.receiveShadow = true; n.frustumCulled = false; meshes.push(n);
      const m = n.material; m.side = THREE.FrontSide;
      if (/lash|brow|hair/i.test(n.name + m.name)) { m.transparent = false; m.depthWrite = true; m.alphaTest = 0.35; m.side = THREE.DoubleSide; n.castShadow = !/lash|brow/.test(n.name); }
      else m.transparent = false;
      if (/lash/i.test(n.name + m.name)) { m.transparent = true; m.depthWrite = false; m.alphaTest = 0.02; m.opacity = 0.62; n.renderOrder = 2; } // fine, soft hairs
      if (m.map) m.map.anisotropy = 4;
      if (/^crop/.test(m.name)) {
        const h = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.62, envMapIntensity: 0.6 }); h.name = m.name; h.defines = { USE_UV: '', USE_UV1: '' }; n.castShadow = false; n.material = h;
        h.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCrop; varying vec2 vRoot;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvCrop = vec2(uv1.x, 1.0 - uv1.y); vRoot = uv;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec2 vCrop; varying vec2 vRoot; float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`).replace('#include <map_fragment>', `
            float px = (fwidth(vRoot.x) + fwidth(vRoot.y)) * 700.0, far = smoothstep(0.7, 1.7, px), tq = 1050.0 / max(1.0, ceil(px * 1.5)), tuft = rnd(floor(vRoot * tq) + 5.0), tuft2 = rnd(floor(vRoot * tq * vec2(1.0, 0.45)) + 2.0); vec2 g = vRoot * 1050.0, c = floor(g); float len = rnd(c) * 0.75 + 0.25, off = length(fract(g) - 0.5 - (vec2(rnd(c + 7.0), rnd(c + 3.0)) - 0.5) * 0.4);
            if (far < 0.5 ? (rnd(c + 11.0) > vCrop.y * vCrop.y || vCrop.x > len * vCrop.y || off > 0.5 * (1.0 - 0.7 * vCrop.x / len)) : (vCrop.x > vCrop.y * (0.30 + 0.60 * tuft) || tuft > vCrop.y * vCrop.y * 2.4)) discard; float str = tuft2;
            diffuseColor.rgb = far < 0.5 ? mix(diffuseColor.rgb, vec3(0.20, 0.195, 0.19), step(${o.who === 'man2' ? '0.985' : '0.55'}, rnd(c + 5.0))) * (0.45 + 0.75 * vCrop.x) : mix(diffuseColor.rgb, vec3(0.115, 0.110, 0.106), ${o.who === 'man2' ? '0.05' : '0.30 + 0.55 * str'}) * (0.42 + 0.45 * vCrop.x + 0.42 * str);`);
        };
        h.customProgramCacheKey = () => 'smd-crop-' + o.who; return;
      }
      if (/eyes/.test(n.name) || /eyes/.test(m.name)) {
        const em = new THREE.MeshPhysicalMaterial({ map: m.map, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.08, envMapIntensity: 0.35 });
        em.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, pupilUni);
          sh.fragmentShader = 'uniform float uPupilR; uniform float uPupilL;\n' + sh.fragmentShader.replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec2 eUv = vMapUv;
              // Pupil centers and iris radius in eyes_tex.png (glTF v=0 top); eye.R is top-right, eye.L is bottom-left.
              vec2 cR = vec2(0.7001, 0.3032), cL = vec2(0.2842, 0.7152);
              float dR = length(eUv - cR), dL = length(eUv - cL);
              bool isR = dR < dL;
              vec2 ec = isR ? cR : cL;
              float er = isR ? dR : dL;
              float rIris = 0.1152; // ~118 px / 1024 = 5.9 mm radius (11.8 mm wide iris)
              float u = er / rIris;
              vec4 sampled = texture2D(map, eUv);
              if (u < 1.0 && er > 1e-5) {
                float pMm = clamp(isR ? uPupilR : uPupilL, 1.0, 8.0);
                float tP = (pMm * 0.5) / 5.9;
                float t0 = 0.285; // ~33.6 px / 118 px built-in pupil edge
                float uIris = t0 + clamp((u - tP) / max(1.0 - tP, 0.01), 0.0, 1.0) * (1.0 - t0);
                vec2 iUv = ec + (eUv - ec) * (uIris / u);
                vec4 irisCol = texture2D(map, iUv);
                float edge = smoothstep(tP - 0.015, tP + 0.015, u);
                sampled.rgb = mix(vec3(0.0), irisCol.rgb, edge);
              }
              diffuseColor *= sampled;
            #endif`
          );
        };
        em.customProgramCacheKey = () => 'smd-eye-pupil-v1';
        n.material = em; n.castShadow = false;
      } else if (/^base$/i.test(n.name) || /body_m/i.test(m.name)) {
        n.material = looks.skin(m, !!n.geometry.attributes.color); n.material.name = m.name; patchDerm(n.material, false, dermUni);
      } else if (/^wear/.test(n.name)) {
        n.material = looks.wear(m); n.material.name = m.name; n.castShadow = true; patchDerm(n.material, false, dermUni);
      } else if (/pants|shirt|legs|top/i.test(n.name + m.name)) {
        n.material = looks.cloth(m); n.material.name = m.name; if (n.geometry.attributes.uv1) patchDerm(n.material, true, dermUni);
      }
    }
  });
  // One outfit is shown, and the skin inside it is left out: 1 shorts, 2 T-shirt, 4 trousers.
  const dress = (k) => { const on = k === 'exam' ? (/woman/.test(o.who) ? 3 : 1) : 6; meshes.forEach((n) => { const w = /^wear-?_?(shorts|tee|trousers)/.exec(n.name); if (w) n.visible = !!(on & { shorts: 1, tee: 2, trousers: 4 }[w[1]]); if (n.material.userData.under) n.material.userData.under.value = on; }); };
  if (o.light) dress('dressed');
  // For each joint: its turn at rest, and its parent's turn in the room at rest, so a turn can be given in the patient's own axes.
  Object.keys(bones).forEach((k) => { const b = bones[k]; rest[k] = { q: b.quaternion.clone(), p: b.parent.getWorldQuaternion(Q()) }; restW[k] = b.getWorldQuaternion(Q()); });
  const put = (k, turn) => { const b = bones[k], r = rest[k]; if (b) b.quaternion.copy(r.p).invert().multiply(turn).multiply(r.p).multiply(r.q); };
  const addLocal = (k, axisW, deg) => { const b = bones[k]; if (!b || !deg) return; const ax = axisW.clone().applyQuaternion(restW[k].clone().invert()).normalize(); b.quaternion.multiply(Q().setFromAxisAngle(ax, deg * D)); };
  const euler = (a) => Q().setFromEuler(new THREE.Euler(a[0] * D, a[1] * D, a[2] * D, 'YXZ'));
  const shape = (n, v) => meshes.forEach((m) => { const i = m.morphTargetDictionary && m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; });

  const S = { pose: 'sitting', head: { yaw: 0, pitch: 0 }, face: {}, eyes: {}, arms: {}, legs: {}, hands: {}, feet: {}, amputee: null };
  let now = null, from = null, to = null, t = 1, dur = 1;
  const CHEST = ['breastR', 'breastL'].filter((k) => bones[k]).map((k) => ({ b: bones[k], p: bones[k].position.clone(), d: V(0, 0, 1).applyQuaternion(rest[k].p.clone().invert()).divideScalar(bones[k].parent.getWorldScale(V()).x || 1) }));
  // Which way each limb bone points at rest, from its joint to the next one, in the patient's axes.
  body.updateMatrixWorld(true); const LIMB = { upperarm01: 'lowerarm01', lowerarm01: 'wrist', wrist: 'finger3-1', upperleg01: 'lowerleg01', lowerleg01: 'foot' }, dir0 = {};
  Object.keys(LIMB).forEach((k) => { dir0[k] = bones[LIMB[k] + 'R'].getWorldPosition(V()).sub(bones[k + 'R'].getWorldPosition(V())).normalize(); });
  // Hand anatomical axes per side at rest, so wrist drop, finger spread and thumb lift stay pure in any arm pose.
  const handAx = {}, tipOff = {};
  ['R', 'L'].forEach((s) => {
    const m = s === 'R' ? 1 : -1, wp = bones['wrist' + s].getWorldPosition(V());
    const f1 = bones['finger1-1' + s].getWorldPosition(V()), f2 = bones['finger2-1' + s].getWorldPosition(V()), f3 = bones['finger3-1' + s].getWorldPosition(V()), f5 = bones['finger5-1' + s].getWorldPosition(V());
    const hDir = f3.clone().sub(wp).normalize();
    const palmN = V().crossVectors(f2.clone().sub(wp), f5.clone().sub(wp)).normalize();
    if (palmN.dot(V(m, 0, 0)) < 0) palmN.negate(); // palms face inward toward thighs at rest
    const rad = V().crossVectors(hDir, palmN).normalize();
    if (rad.dot(f1.clone().sub(f5)) < 0) rad.negate();
    const flexAx = V().crossVectors(hDir, palmN).normalize(); // +angle bends fingers/wrist toward palmN
    const tDir = bones['finger1-2' + s].getWorldPosition(V()).sub(f1).normalize();
    const tLiftAx = V().crossVectors(tDir, palmN).normalize(); // +angle lifts thumb out off the palm plane
    handAx[s] = { hDir, palmN, rad, flexAx, tLiftAx, sgn: (ax, tgt) => (V().crossVectors(hDir, tgt).dot(ax) > 0 ? 1 : -1) };
    // Estimate fingertip & toe tip offsets in bone-local frame from distal segment length.
    const f32 = bones['finger3-2' + s].getWorldPosition(V()), f33 = bones['finger3-3' + s].getWorldPosition(V());
    const fSeg = f33.clone().sub(f32);
    tipOff['f' + s] = fSeg.clone().multiplyScalar(0.95).applyQuaternion(restW['finger3-3' + s].clone().invert());
    const t32 = bones['toe3-2' + s].getWorldPosition(V()), t33 = bones['toe3-3' + s].getWorldPosition(V());
    const tSeg = t33.clone().sub(t32);
    tipOff['t' + s] = tSeg.clone().multiplyScalar(0.95).applyQuaternion(restW['toe3-3' + s].clone().invert());
  });
  // Below-knee amputation backup & precomputed geometry metadata per mesh and side (works with meshopt quantization).
  const ampMeshes = [], realShin = {
    R: bones.lowerleg01R.getWorldPosition(V()).distanceTo(bones.footR.getWorldPosition(V())),
    L: bones.lowerleg01L.getWorldPosition(V()).distanceTo(bones.footL.getWorldPosition(V()))
  };
  meshes.forEach((m) => {
    if (!m.isSkinnedMesh || !/body|base|pants|legs/i.test(m.name)) return;
    const pos = m.geometry.attributes.position, nrm = m.geometry.attributes.normal;
    if (!pos || !nrm) return;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    const bNames = m.skeleton.bones.map((b) => b.name.replace(/[.]/g, ''));
    const origP = new Float32Array(pos.count * 3), origN = new Float32Array(nrm.count * 3), tv = V();
    for (let i = 0; i < pos.count; i++) {
      tv.fromBufferAttribute(pos, i); origP[i * 3] = tv.x; origP[i * 3 + 1] = tv.y; origP[i * 3 + 2] = tv.z;
      tv.fromBufferAttribute(nrm, i); origN[i * 3] = tv.x; origN[i * 3 + 1] = tv.y; origN[i * 3 + 2] = tv.z;
    }
    const info = {};
    ['R', 'L'].forEach((s) => {
      const bi = bNames.indexOf('lowerleg01' + s), fi = bNames.indexOf('foot' + s);
      if (bi < 0 || fi < 0) return;
      const re = new RegExp('^(lowerleg0[12]|foot|toe).*' + s + '$');
      // Use boneInverses inverted to match the mesh's own (possibly meshopt-quantized) bind coordinate space.
      const K = V().setFromMatrixPosition(m.skeleton.boneInverses[bi].clone().invert());
      const A = V().setFromMatrixPosition(m.skeleton.boneInverses[fi].clone().invert());
      const axis = A.clone().sub(K), footDist = axis.length(); if (footDist < 1e-4) return; axis.normalize();
      const cutDist = footDist * (0.14 / realShin[s]);
      const bandTol = footDist * 0.08;
      const verts = [], bandPts = [];
      for (let i = 0; i < pos.count; i++) {
        let wsum = 0;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > 0 && re.test(bNames[si.getComponent(i, k)])) wsum += w; }
        if (wsum < 0.25) continue;
        const p = V(origP[i * 3], origP[i * 3 + 1], origP[i * 3 + 2]);
        const u = p.clone().sub(K).dot(axis);
        if (Math.abs(u - cutDist) < bandTol) bandPts.push(p.clone().sub(K).addScaledVector(axis, -u));
        if (u > cutDist) verts.push({ i, p, u });
      }
      if (!verts.length) return;                        // no skin at the cut (it is left out under the light trousers): what is below it goes to a point inside them
      const C = V(); bandPts.forEach((b) => C.add(b)); C.multiplyScalar(1 / Math.max(1, bandPts.length));
      let R = 0; bandPts.forEach((b) => { R += b.distanceTo(C); }); R = Math.max(footDist * 0.002, R / Math.max(1, bandPts.length));
      info[s] = { K, axis, C, R, cutDist, footDist, domeLen: R * 0.85, verts };
    });
    if (info.R || info.L) ampMeshes.push({ m, origP, origN, info, promoted: false });
  });
  let ampApplied = null;
  function applyAmpGeom(amp) {
    const key = amp && amp.level === 'below-knee' && (amp.side === 'R' || amp.side === 'L') ? amp.side : null;
    if (key === ampApplied) return;
    ampApplied = key;
    ampMeshes.forEach((entry) => {
      const { m, origP, origN, info } = entry;
      if (!entry.promoted && key) {
        m.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(origP), 3));
        m.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(origN), 3));
        entry.promoted = true;
      }
      if (!entry.promoted) return;
      const pos = m.geometry.attributes.position, nrm = m.geometry.attributes.normal;
      pos.array.set(origP); nrm.array.set(origN);
      const sd = key && info[key];
      if (sd) {
        const span = Math.max(1e-4, sd.footDist - sd.cutDist);
        const cWorld = sd.K.clone().addScaledVector(sd.axis, sd.cutDist).add(sd.C);
        sd.verts.forEach(({ i, p, u }) => {
          const t = clamp((u - sd.cutDist) / span, 0, 1);
          // Smooth rounded dome cap (closes trouser cuff cleanly and forms a rounded residual limb end).
          const th = Math.pow(t, 0.72) * (Math.PI * 0.5);
          const off = p.clone().sub(sd.K).addScaledVector(sd.axis, -u).sub(sd.C);
          const rl = off.length();
          const tgtR = rl > 1e-5 ? Math.min(rl, sd.R * 1.08) : 0;
          const rScale = Math.cos(th);
          const np = cWorld.clone().addScaledVector(sd.axis, Math.sin(th) * sd.domeLen);
          if (rl > 1e-5) np.addScaledVector(off, (tgtR * rScale) / rl);
          pos.setXYZ(i, np.x, np.y, np.z);
        });
        pos.needsUpdate = true;
        m.geometry.computeVertexNormals();
      } else {
        pos.needsUpdate = true; nrm.needsUpdate = true;
      }
    });
  }
  function lockAmpBones() {
    if (!ampApplied) return;
    const s = ampApplied;
    Object.keys(bones).forEach((k) => { if (new RegExp('^(lowerleg02|foot|toe).*' + s + '$').test(k)) bones[k].quaternion.copy(rest[k].q); });
  }
  // Turns for one limb: every bone gets the shortest turn that points it the right way, given how its parent has turned.
  function limb(j, s, l) {
    const m = s === 'R' ? 1 : -1, mir = (v) => V(v.x * m, v.y, v.z), chain = (list) => { const up = Q(); list.forEach(([k, d]) => { if (!d) return; const want = V(d[0] * m, d[1], d[2]).normalize().applyQuaternion(up.clone().invert()), turn = Q().setFromUnitVectors(mir(dir0[k]), want); j[k + s] = turn; up.multiply(turn); }); };
    chain([['upperarm01', l.ua], ['lowerarm01', l.fa], ['wrist', l.ha]]); chain([['upperleg01', l.th], ['lowerleg01', l.sh]]);
    if (l.uaTw) { const ax = mir(dir0.upperarm01); j['upperarm02' + s] = Q().setFromAxisAngle(ax, m * l.uaTw * D); }
    if (l.tw) { const ax = mir(dir0.lowerarm01), half = (a) => Q().setFromAxisAngle(ax, m * a * D); j['lowerarm02' + s] = half(l.tw); }
    if (l.ft) j['foot' + s] = euler([l.ft, 0, 0]);
  }
  // Joint turns for a pose: {bone: quaternion}.
  function joints(p, head) {
    const j = {}, set = POSES[p] || POSES.supine, down = p === 'side-right' ? 'R' : 'L';
    Object.keys(set.mid || {}).forEach((k) => { j[k] = euler(set.mid[k]); });
    ['R', 'L'].forEach((s) => limb(j, s, /^side/.test(p) ? POSES[s === down ? 'down' : 'up'] : set));
    // The head: turned to the patient's right by yaw, then tipped back by pitch; shared out along the neck.
    const pitch = (head.pitch || 0) + (set.headPitch || 0);
    const whole = Q().setFromAxisAngle(V(0, 1, 0), -head.yaw * D).multiply(Q().setFromAxisAngle(V(-1, 0, 0), pitch * D));
    NECK.forEach(([k, w]) => { j[k] = Q().slerp(whole, w); });
    return j;
  }
  const tmp = V(), hip0 = bones.upperleg01R.getWorldPosition(V()).add(bones.upperleg01L.getWorldPosition(V())).multiplyScalar(0.5);
  const skinPts = []; // some points of the trunk and legs, to rest the body on the couch
  meshes.forEach((m) => { if (!m.isSkinnedMesh || !/legs|top|pants|shirt|body|base/i.test(m.name)) return; const n = m.geometry.attributes.position.count, si = m.geometry.attributes.skinIndex, names = m.skeleton.bones.map((b) => b.name); for (let i = 0; i < n; i += 9) if (/spine|pelvis|leg|foot|breast|clavicle/.test(names[si.getX(i)])) skinPts.push([m, i]); });
  function lay(p) { // room turn and place of the whole body for a pose
    const [left, crown] = LIE[p] || LIE.sitting, q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, crown, V(0, 0, 0).crossVectors(left, crown)));
    return q;
  }
  function apply(s) {
    root.quaternion.copy(s.q); root.position.copy(s.at); Object.keys(rest).forEach((k) => { if (s.j[k]) put(k, s.j[k]); else if (!/^eye/.test(k)) bones[k].quaternion.copy(rest[k].q); });
  }
  function solve(p, head) { // rest the body on y = 0 with the hips at x = 0
    const s = { q: lay(p), at: V(0, 0, 0), j: joints(p, head) }, keep = now; apply(s); root.updateMatrixWorld(true); let low = 1e9;
    skinPts.forEach(([m, i]) => { m.getVertexPosition(i, tmp); tmp.applyMatrix4(m.matrixWorld); if (tmp.y < low) low = tmp.y; });
    const hip = bones.upperleg01R.getWorldPosition(V()).add(bones.upperleg01L.getWorldPosition(V())).multiplyScalar(0.5);
    s.at.set(-hip.x, -low - 0.012, -hip.z); s.hip = hip.add(s.at); if (keep) apply(keep); return s;
  }
  const blend = (a, b, k) => { const j = {}; new Set([...Object.keys(a.j), ...Object.keys(b.j)]).forEach((n) => { j[n] = (a.j[n] || Q()).clone().slerp(b.j[n] || Q(), k); }); const q = a.q.clone().slerp(b.q, k), hip = a.hip.clone().lerp(b.hip, k); return { q, hip, at: hip.clone().sub(hip0.clone().applyQuaternion(q)), j }; }; // turns about the hips, so the body stays on the couch

  /* Face, 0 to 1 on each side: brow, shut, smile, corner (droops), lid (hangs), tongue. A weak side does not follow an action. */
  function face(f) {
    const act = f.act || 'rest', weak = f.weak || {}, lid = f.lid || {};
    ['R', 'L'].forEach((s) => {
      const W = s === 'R' ? 'Right' : 'Left', w = weak[s] || {}, lo = clamp(w.lower || 0, 0, 1), up = clamp(w.upper || 0, 0, 1);
      shape('browOuterUp' + W, act === 'brows' ? 1 - up : 0); shape('browDown' + W, up * 0.55);
      shape('mouthSmile' + W, act === 'teeth' ? 0.85 * (1 - lo) : 0.06 * (1 - lo)); shape('mouthUpperUp' + W, act === 'teeth' ? 0.7 * (1 - lo) : 0); shape('mouthLowerDown' + W, act === 'teeth' ? 0.55 * (1 - lo) : 0);
      shape('cheekSquint' + W, act === 'teeth' ? 0.5 * (1 - lo) : 0); shape('mouthFrown' + W, lo * 0.75); shape('mouthStretch' + W, 0);
      const shut = act === 'shut' ? 1 - up * 0.75 : Math.max(clamp(lid[s] || 0, 0, 1), S.blink ? 1 - up * 0.6 : 0); S['shut' + s] = shut; shape('eyeBlink' + W, shut * 0.88); shape('eyeWide' + W, act === 'shut' ? 0 : up * 0.35);
      shape('eyeSquint' + W, act === 'teeth' ? 0.25 * (1 - lo) : 0);
    });
    // Browinner needs both sides working; the mouth is pulled towards the strong side.
    const wr = (weak.R || {}).lower || 0, wl = (weak.L || {}).lower || 0, pull = (act === 'teeth' ? 0.5 : 0.16);
    shape('browInnerUp', act === 'brows' ? 0.7 * (1 - Math.max((weak.R || {}).upper || 0, (weak.L || {}).upper || 0) * 0.6) : 0);
    shape('mouthLeft', clamp(wr - wl, 0, 1) * pull); shape('mouthRight', clamp(wl - wr, 0, 1) * pull);
    shape('jawOpen', act === 'tongue' ? 0.45 : act === 'ah' ? 0.8 : act === 'teeth' ? 0.06 : 0); shape('tongueOut', act === 'tongue' ? 1 : 0); shape('tongueR', act === 'tongue' ? clamp((f.tongue || {}).R || 0, 0, 1) : 0); shape('tongueL', act === 'tongue' ? clamp((f.tongue || {}).L || 0, 0, 1) : 0);
  }
  // Eyes in degrees: x to the patient's right, y up, t torsion (top of the eye towards the patient's right). Pupil in mm (1..8, default 3.5).
  function eyes(e) {
    ['R', 'L'].forEach((s) => {
      const a = e[s] || {}, W = s === 'R' ? 'Right' : 'Left', y = a.y || 0;
      put('eye' + s, Q().setFromAxisAngle(V(0, 1, 0), -(a.x || 0) * D).multiply(Q().setFromAxisAngle(V(-1, 0, 0), y * D)).multiply(Q().setFromAxisAngle(V(0, 0, 1), (a.t || 0) * D)));
      shape('eyeLookDown' + W, clamp(-y / 30, 0, 1) * (1 - (S['shut' + s] || 0))); shape('eyeLookUp' + W, clamp(y / 30, 0, 1) * (1 - (S['shut' + s] || 0)));
      const pMm = clamp(a.pupil == null ? 3.5 : a.pupil, 1, 8);
      if (s === 'R') pupilUni.uPupilR.value = pMm; else pupilUni.uPupilL.value = pMm;
    });
  }
  // Arms held out: sitting/chair at 90 deg in front, lying at 45 deg above the couch. palm "down" stays down; "up" turns down as it drops.
  function arms(a) {
    if (!a || !a.out) return; const j = {}, palm = a.palm === 'down' ? 'down' : 'up';
    const lying = !/^(sitting|chair|standing)$/.test(S.pose);
    ['R', 'L'].forEach((s) => {
      if (!isOut(a.out, s)) return;
      const d = clamp((a.drop || {})[s] || 0, 0, 1);
      // In MakeHuman's forearm rest frame, positive tw supinates (palm up) and negative tw pronates (palm down).
      const tw = palm === 'down' ? -80 : 108 - 188 * d;
      if (lying) {
        const ang = (45 - 45 * d) * D, cy = -Math.cos(ang), cz = Math.sin(ang), x = -0.08 - 0.14 * d;
        limb(j, s, { ua: [x, cy, cz], fa: [x + 0.04, cy - 0.04 * d, cz], ha: [x + 0.05, cy - 0.06 * d, cz], tw });
      } else {
        const y = 0.06 - 0.62 * d;
        limb(j, s, { ua: [-0.04, y, 1], fa: [-0.02 + 0.06 * d, y - 0.12 * d, 1], ha: [0, y - 0.2 * d, 1], tw });
      }
    });
    Object.keys(j).forEach((k) => put(k, j[k]));
  }
  // Straight leg raise (supine only): held 30 deg above the couch; drop 1 = back on the couch.
  function legs(l) {
    if (!l || !l.out || S.pose !== 'supine') return; const j = {};
    ['R', 'L'].forEach((s) => {
      if (!isOut(l.out, s)) return;
      const d = clamp((l.drop || {})[s] || 0, 0, 1), ang = 30 * (1 - d) * D, cy = -Math.cos(ang), cz = Math.sin(ang);
      limb(j, s, { th: [-0.06, cy, cz + 0.02 * d], sh: [-0.03, cy, cz - 0.02 * d], ft: 14 * (0.4 + 0.6 * d) });
    });
    Object.keys(j).forEach((k) => put(k, j[k]));
  }
  // Hand & foot distal overrides applied in bone-rest space so they stay pure in every pose.
  const drawn = { wristDeg: { R: 0, L: 0 }, footDeg: { R: 0, L: 0 } };
  function handsFeet(h, ft) {
    const pSet = POSES[S.pose] || POSES.supine;
    ['R', 'L'].forEach((s) => {
      const ax = handAx[s], wd = clamp(((h || {}).wristDrop || {})[s] || 0, 0, 1), sp = clamp(((h || {}).fingerSpread || {})[s] || 0, 0, 1), tl = clamp(((h || {}).thumbLift || {})[s] || 0, 0, 1);
      const wDeg = (pSet.wrBend || 0) + 68 * wd;
      drawn.wristDeg[s] = wDeg;
      if (wDeg) addLocal('wrist' + s, ax.flexAx, wDeg);
      if (wd) {
        [2, 3, 4, 5].forEach((fi) => { addLocal('finger' + fi + '-1' + s, ax.flexAx, 16 * wd); addLocal('finger' + fi + '-2' + s, ax.flexAx, 18 * wd); });
      }
      if (sp) {
        const sgn = ax.sgn(ax.palmN, ax.rad);
        addLocal('finger1-1' + s, ax.palmN, sgn * 16 * sp);
        addLocal('finger2-1' + s, ax.palmN, sgn * 18 * sp);
        addLocal('finger4-1' + s, ax.palmN, -sgn * 14 * sp);
        addLocal('finger5-1' + s, ax.palmN, -sgn * 26 * sp);
      }
      if (tl) addLocal('finger1-1' + s, ax.tLiftAx, 48 * tl);
      const fd = clamp(((ft || {}).footDrop || {})[s] || 0, 0, 1);
      const fBase = pSet.ft || 0;
      const fDeg = fBase + 42 * fd;
      drawn.footDeg[s] = fDeg;
      if (fd && ampApplied !== s) {
        const m = s === 'R' ? 1 : -1;
        addLocal('foot' + s, V(m, 0, 0), 42 * fd);
      }
    });
  }
  function applyExtras() {
    eyes(S.eyes); arms(S.arms); legs(S.legs); handsFeet(S.hands, S.feet); lockAmpBones();
  }
  const P = {
    root, bones,
    // s may hold any part of the state; what is left out stays. instant: no movement between body positions.
    set(s, instant) {
      if (s.face) S.face = s.face;
      if (s.arms !== undefined) S.arms = s.arms || {};
      if (s.eyes) S.eyes = s.eyes;
      if (s.legs !== undefined) S.legs = s.legs || {};
      if (s.hands !== undefined) S.hands = s.hands || {};
      if (s.feet !== undefined) S.feet = s.feet || {};
      if (s.amputee !== undefined) { S.amputee = s.amputee || null; applyAmpGeom(S.amputee); }
      if (s.pose || s.head) {
        S.pose = s.pose || S.pose; S.head = { ...S.head, ...(s.head || {}) }; const first = !now, was = now; to = solve(S.pose, S.head); from = was || to; t = instant || first ? 1 : 0;
        dur = s.sec || 1.15; now = t ? to : from; apply(now);
      } else if (now) {
        apply(now);
      }
      face(S.face); applyExtras();
    },
    dress,
    setSkin(map, colours) {
      if (!map) { dermUni.uDermOn.value = 0; dermUni.uDermVal.value.fill(0); dermUni.uPatchVal.value.fill(0); return Promise.resolve(P); }
      const dv = dermUni.uDermVal.value, pv = dermUni.uPatchVal.value; dv.fill(0); pv.fill(0);
      ['R', 'L'].forEach((s, si) => {
        const sm = map[s]; if (sm) DERM_LV.forEach((lv, li) => { const v = sm[lv]; if (v) dv[si * 31 + li + 1] = clamp(+v, 0, 2); });
        const pm = (map.patches || {})[s]; if (pm) DERM_PATCH.forEach((pn, pi) => { const v = pm[pn]; if (v) pv[si * 5 + pi] = clamp(+v, 0, 2); });
      });
      if (colours && colours.lost) dermUni.uDermLost.value.setRGB(colours.lost[0] / 255, colours.lost[1] / 255, colours.lost[2] / 255, THREE.SRGBColorSpace);
      if (colours && colours.reduced) dermUni.uDermRed.value.setRGB(colours.reduced[0] / 255, colours.reduced[1] / 255, colours.reduced[2] / 255, THREE.SRGBColorSpace);
      return loadDerm().then((tx) => { dermUni.uDermTex.value = tx; dermUni.uDermOn.value = 1; return P; });
    },
    tick(dt) { if (t >= 1) return false; t = Math.min(1, t + dt / dur); now = t >= 1 ? to : blend(from, to, ease(t)); apply(now); applyExtras(); return t < 1; },
    turn(deg) { const j = now.j.head || Q(); put('head', Q().setFromAxisAngle(V(0, 1, 0), deg * D).multiply(j)); }, // a quick turn on top of the pose, to the patient's left
    // Quiet breathing, 14 a minute: the front of the chest rises about 4 mm (sec: room time).
    breathe(sec) { const v = 0.5 - 0.5 * Math.cos(sec * 2 * Math.PI * 14 / 60); CHEST.forEach((c) => c.b.position.copy(c.p).addScaledVector(c.d, 0.004 * v)); },
    blink(on) { S.blink = on; face(S.face); },
    // The numbers as drawn: nose/crown, active face shapes, eye angles and pupil mm, hand/foot world positions and drop angles.
    read() {
      root.updateMatrixWorld(true);
      const h = bones.head, q = h.getWorldQuaternion(Q()).multiply(Q().copy(rest.head.q).premultiply(rest.head.p).invert());
      const nose = V(0, 0, 1).applyQuaternion(q), crown = V(0, 1, 0).applyQuaternion(q);
      const shapes = {};
      meshes.forEach((m) => {
        if (!m.morphTargetDictionary || !m.morphTargetInfluences) return;
        Object.keys(m.morphTargetDictionary).forEach((k) => {
          const v = m.morphTargetInfluences[m.morphTargetDictionary[k]];
          if (v > 0.001) shapes[k] = Math.max(shapes[k] || 0, +v.toFixed(4));
        });
      });
      const eyeOut = {};
      ['R', 'L'].forEach((s) => {
        const a = (S.eyes || {})[s] || {};
        eyeOut[s] = { x: a.x || 0, y: a.y || 0, t: a.t || 0, pupil: s === 'R' ? pupilUni.uPupilR.value : pupilUni.uPupilL.value };
      });
      const wPos = (k, off) => {
        const b = bones[k], p = off ? off.clone().applyQuaternion(b.getWorldQuaternion(Q())).add(b.getWorldPosition(V())) : b.getWorldPosition(V());
        return p.toArray().map((x) => +x.toFixed(4));
      };
      const handsOut = {
        wrists: { R: wPos('wristR'), L: wPos('wristL') },
        tips: { R: wPos('finger3-3R', tipOff.fR), L: wPos('finger3-3L', tipOff.fL) },
        wristDrop: { R: +drawn.wristDeg.R.toFixed(2), L: +drawn.wristDeg.L.toFixed(2) },
        fingerSpread: { R: clamp(((S.hands || {}).fingerSpread || {}).R || 0, 0, 1), L: clamp(((S.hands || {}).fingerSpread || {}).L || 0, 0, 1) },
        thumbLift: { R: clamp(((S.hands || {}).thumbLift || {}).R || 0, 0, 1), L: clamp(((S.hands || {}).thumbLift || {}).L || 0, 0, 1) }
      };
      const feetOut = {
        ankles: { R: wPos('footR'), L: wPos('footL') },
        toes: { R: wPos('toe3-3R', tipOff.tR), L: wPos('toe3-3L', tipOff.tL) },
        footDrop: { R: +drawn.footDeg.R.toFixed(2), L: +drawn.footDeg.L.toFixed(2) }
      };
      return { pose: S.pose, nose: nose.toArray(), crown: crown.toArray(), moving: t < 1, face: S.face, eyes: eyeOut, shapes, hands: handsOut, feet: feetOut };
    },
    at(k) { return bones[k].getWorldPosition(V()); },
    dispose() { meshes.forEach((m) => { m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); }); }
  };
  P.set({ pose: o.pose || 'sitting', head: { yaw: 0, pitch: 0 } }, true);
  return P;
}

/* The room light, one renderer and any number of screens of the same patient: view(canvas, cam) copies its picture into a
   plain canvas, so a couch view and a close-up of the eyes cost one 3D context. */
export function studio() {
  const own = document.createElement('canvas'), R = new THREE.WebGLRenderer({ canvas: own, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.02; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = env.texture; scene.environmentIntensity = 0.42; pm.dispose();
  const key = new THREE.DirectionalLight(0xfffaf6, 2.0), fill = new THREE.DirectionalLight(0xdfeaf2, 0.55), sc = key.shadow.camera; key.castShadow = true; key.shadow.mapSize.set(2048, 2048); sc.left = sc.bottom = -1.4; sc.right = sc.top = 1.4; sc.near = 0.5; sc.far = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 5; scene.add(key, key.target, fill, fill.target);
  const G = { scene, views: [], tick: null, dead: false }; let queued = 0, last = 0, wait = 0, fine = 1, slow = 0;
  const frame = (n) => {
    queued = 0; if (G.dead) return; const t0 = performance.now(); G.views = G.views.filter((v) => v.canvas.isConnected); if (!G.views.length) return G.dispose();
    const dt = Math.min(0.25, (n - last) / 1000 || 0.016); last = n; const more = G.tick ? G.tick(n / 1000, dt) : false; // a slow phone keeps real time
    G.views.forEach((v) => {
      const r = v.canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(r.width * d), h = Math.round(r.height * d); if (!w || !h) return;
      if (v.canvas.width !== w || v.canvas.height !== h) { v.canvas.width = w; v.canvas.height = h; } const ow = Math.round(w * fine), oh = Math.round(h * fine); if (own.width !== ow || own.height !== oh) R.setSize(ow, oh, false);
      const c = v.aim(w / h); v.cam.position.copy(c.from); v.cam.up.copy(c.up || V(0, 1, 0)); v.cam.fov = c.fov; v.cam.aspect = w / h; v.cam.updateProjectionMatrix(); v.cam.lookAt(c.at);
      key.position.copy(c.key); key.target.position.copy(c.at); fill.position.copy(c.fill || c.from); fill.target.position.copy(c.at); if (v.before) v.before(c); if (v.hide) v.hide(true); R.shadowMap.needsUpdate = !v.scene; R.render(v.scene || scene, v.cam); if (v.hide) v.hide(false); // a view may bring its own scene
      const g = v.canvas.getContext('2d'); g.clearRect(0, 0, w, h); g.drawImage(own, 0, 0, w, h); if (v.over) v.over(g, w, h, v.cam);
    });
    // A weak phone gets fewer dots instead of a jerky picture; a patient who only breathes is drawn 15 times a second.
    slow = performance.now() - t0 > 45 ? slow + 1 : 0; if (slow > 3 && fine > 0.5) { fine = Math.max(0.5, fine * 0.75); slow = 0; }
    if (more === 'idle') { if (!wait) wait = setTimeout(() => { wait = 0; G.draw(); }, 66); } else if (more) G.draw();
  };
  G.draw = () => { if (!queued && !G.dead) queued = requestAnimationFrame(frame); };
  G.view = (canvas, aim, more) => { const v = { canvas, aim, cam: new THREE.PerspectiveCamera(28, 1, 0.05, 30), ...more }; G.views = G.views.filter((x) => x.canvas !== canvas); G.views.push(v); if (window.ResizeObserver) { v.ro = new ResizeObserver(G.draw); v.ro.observe(canvas); } G.draw(); return v; };
  G.dispose = () => { if (G.dead) return; G.dead = true; clearTimeout(wait); if (queued) cancelAnimationFrame(queued); G.views.forEach((v) => v.ro && v.ro.disconnect()); env.dispose(); if (G.patient) G.patient.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) { /* gone */ } };
  return G;
}

/* Otós Vertigo: the patient on the couch and the same patient's eyes. o: {who, couch, eyes: canvases, now(): eyes for this frame}. */
export async function vertigoView(o) {
  // The welcome tour runs before sign-in and says so (SMD_LIGHT_PATIENT): it takes the light patient that ships inside the app.
  const P = await createPatient({ who: o.who, light: window.SMD_LIGHT_PATIENT }), G = studio(), bed = couch(), k = { side: 1, ear: null }; let now = null, blink = 2.5, base = null, canal = null; G.patient = P; G.scene.add(P.root, bed);
  const mark = new THREE.Mesh(new THREE.SphereGeometry(0.013, 20, 14), new THREE.MeshStandardMaterial({ color: '#17b49a', emissive: '#0b6b5e', roughness: 0.4 })); mark.visible = false; P.bones.head.add(mark);
  const face = () => { const r = P.read(); return { mid: P.at('eyeR').add(P.at('eyeL')).multiplyScalar(0.5), nose: V(...r.nose), crown: V(...r.crown) }; };
  // A blurred examination room behind the couch, cut to the shape of the screen, and the couch's soft shadow on the floor.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.22 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.74; floor.receiveShadow = true; G.scene.add(floor);
  let back = null; fileUrl('room', 'webp').then((u) => new THREE.TextureLoader().setCrossOrigin('anonymous').loadAsync(u)).then((x) => { x.colorSpace = THREE.SRGBColorSpace; back = x; if (G.dead) x.dispose(); else G.draw(); }, () => {}); // without it the plain background stays
  const roomBehind = (c) => { G.scene.background = back; if (!back) return; const fit = c.aspect / (back.image.width / back.image.height), rx = Math.min(1, fit), ry = Math.min(1, 1 / fit); back.repeat.set(rx, ry); back.offset.set((1 - rx) / 2, (1 - ry) / 2); };
  const couchCam = (a) => { const f = Math.max(1, 1.62 / a); return { from: V(0.62, 1.22, 2.72 * k.side).multiplyScalar(f), at: V(0.13, 0.27, 0), fov: 27, key: V(-0.9, 2.9, 2.2 * k.side), fill: V(2.6, 0.9, 1.6 * k.side) }; };
  // The examiner looks straight at the face as it is held, so a quick turn of the head is seen as a turn.
  const eyeCam = (a) => { const f = base || face(), up = f.crown, at = f.mid.clone().addScaledVector(up, -0.003), left = V(0, 0, 0).crossVectors(up, f.nose), from = at.clone().addScaledVector(f.nose, 0.62); return { from, at, up, fov: 2 * Math.atan(0.064 / a / 0.62) / D, key: at.clone().addScaledVector(f.nose, 1.5).addScaledVector(up, 0.8).addScaledVector(left, -0.6), fill: from.clone().addScaledVector(left, 1.2) }; };
  const cover = (g, w, h) => { if (!now || !now.cover) return; const x = w * (now.cover === 'R' ? 0.25 : 0.75), r = Math.min(w * 0.17, h * 0.44); g.fillStyle = '#15191b'; g.beginPath(); g.arc(x, h * 0.44, r, 0, 7); g.fill(); g.fillRect(x - r * 0.1, h * 0.44 + r * 0.9, r * 0.2, h); };
  const attach = (c, e) => { if (c) { const v = G.view(c, couchCam, { before: () => roomBehind(v.cam), hide: (on) => { mark.visible = on && !!k.ear; if (!on) G.scene.background = null; } }); } if (e) G.view(e, eyeCam, { hide: (on) => { bed.visible = !on; }, over: cover }); };
  // The eyes come as seen on the SCREEN by someone facing the patient: x to the right, y down, both -1 to 1; rot clockwise.
  const toEye = (e) => ({ x: -(e.x || 0) * 34, y: -(e.y || 0) * 26, t: -(e.rot || 0) * 0.32 / D });
  G.tick = (t, dt) => {
    const turning = !!canal && canal.tick(dt), moving = P.tick(dt), live = o.now ? o.now() : null; if (moving || !base || !live) { P.turn(0); base = face(); }
    if (live) { P.set({ eyes: { R: toEye(live.R), L: toEye(live.L) } }); P.turn((live.head || 0) * 21); } else if (now) P.set({ eyes: {} });
    now = live; blink -= dt; if (!live && !o.still) { if (blink < -0.14) { P.blink(false); blink = 2.5 + Math.random() * 3; } else if (blink < 0) P.blink(true); } else if (blink < 0) { P.blink(false); blink = 2.5; }
    if (!o.still) P.breathe(t); return moving || !!live || turning || (o.still ? false : 'idle');
  };
  attach(o.couch, o.eyes);
  // The inner ear beside the patient (otos-labyrinth.mjs), turning as his head turns. s: see canalView.set.
  let asked = null, last = null;
  const showCanal = (canvas, s, jump, m) => {
    last = s; if (canal) { if (canal.view.canvas !== canvas) { canal.view.canvas = canvas; if (!G.views.includes(canal.view)) G.views.push(canal.view); } canal.set(s, jump); return Promise.resolve(true); }
    asked = asked || import('./otos-labyrinth.mjs').then((x) => x.canalView(G, { canvas, file: fileUrl('labyrinth', 'glb'), read: P.read, side: () => k.side, ...m })); return asked.then((c) => { if (!c) return false; canal = c; if (c.view.canvas !== canvas && !c.view.canvas.isConnected) c.view.canvas = canvas; c.set(last, true); return true; });
  };
  return {
    attach, showCanal, canalState: () => canal && canal.state(), pose(s, instant) { P.set({ pose: s.body, head: { yaw: s.yaw, pitch: s.pitch }, sec: s.body === 'sitting' && s.yaw && !s.pitch ? 0.7 : 1.3 }, instant); base = null; G.draw(); },
    // The tested ear is marked, and the couch is seen from that side, so the left is the mirror of the right.
    ear(side) { k.ear = side; k.side = side === 'L' ? -1 : 1; if (side) { const f = face(), left = V(0, 0, 0).crossVectors(f.crown, f.nose).multiplyScalar(side === 'L' ? 1 : -1), p = P.at('eye' + side).addScaledVector(left, 0.05).addScaledVector(f.nose, -0.088).addScaledVector(f.crown, -0.052); mark.position.copy(P.bones.head.worldToLocal(p)); } G.draw(); },
    read: P.read, dispose: G.dispose, alive: () => !G.dead
  };
}

/* One canvas with the room light. view: {couch} */
export function room(canvas, o = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }), dark = o.dark;
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.02; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(o.fov || 28, 1, 0.05, 30), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = env.texture; scene.environmentIntensity = 0.42; pm.dispose();
  const key = new THREE.DirectionalLight(0xfffaf6, 2.0), fill = new THREE.DirectionalLight(0xdfeaf2, 0.55); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = key.shadow.camera.bottom = -1.4; key.shadow.camera.right = key.shadow.camera.top = 1.4; key.shadow.camera.near = 0.5; key.shadow.camera.far = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 5; scene.add(key, key.target, fill, fill.target);
  const G = { R, scene, cam, key, fill, tick: null, dead: false }; let queued = 0, last = 0;
  const frame = (n) => { queued = 0; if (G.dead || !canvas.isConnected) return G.dispose(); const dt = Math.min(0.25, (n - last) / 1000 || 0.016); last = n; const more = G.tick ? G.tick(n / 1000, dt) : false; R.render(scene, cam); if (more) G.draw(); };
  G.draw = () => { if (!queued && !G.dead) queued = requestAnimationFrame(frame); };
  G.resize = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); G.draw(); };
  G.look = (from, at, keyAt) => { cam.position.copy(from); cam.lookAt(at); key.target.position.copy(at); key.position.copy(keyAt || V(from.x - 1.2, at.y + 2.6, from.z * 0.8)); fill.target.position.copy(at); fill.position.set(from.x + 2.5, at.y + 0.8, from.z * 0.6); G.draw(); };
  G.dispose = () => { if (G.dead) return; G.dead = true; if (queued) cancelAnimationFrame(queued); if (G.ro) G.ro.disconnect(); env.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) { /* gone */ } };
  if (window.ResizeObserver) { G.ro = new ResizeObserver(G.resize); G.ro.observe(canvas); } G.resize();
  return G;
}
// An examination couch: padded top in two parts with a paper sheet, on a steel frame. The top is y = 0, its head end at x = -head.
export function couch(head = 0.56) {
  const g = new THREE.Group(), len = 1.62, m = (c, r, met = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: met }), box = (w, h, d, r, mat, x, y, z) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), mat); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  const pad = m('#5d8f93', 0.62), sheet = m('#eef1f0', 0.92), steel = m('#c3cbce', 0.32, 0.85), x0 = -head;
  box(len, 0.085, 0.66, 0.035, pad, x0 + len / 2, -0.05, 0); box(len - 0.05, 0.012, 0.52, 0.005, sheet, x0 + len / 2, -0.006, 0); box(len - 0.06, 0.035, 0.56, 0.01, steel, x0 + len / 2, -0.112, 0);
  [[0.16, 1], [len - 0.16, 1], [0.16, -1], [len - 0.16, -1]].forEach(([a, k]) => { box(0.036, 0.62, 0.036, 0.012, steel, x0 + a, -0.43, k * 0.23); });
  [1, -1].forEach((k) => box(len - 0.32, 0.026, 0.026, 0.009, steel, x0 + len / 2, -0.56, k * 0.23));
  return g;
}
/* The exam stool and the reflex hammer, designed in 3D Builds: {stool, hammer}, metres. The stool's seat is at 0.5; the hammer has its head at the
   origin, the handle along -z and the rubber that strikes towards +x. */
export async function tools() {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(LIGHT + 'props.glb' + LV), out = { stool: new THREE.Group(), hammer: new THREE.Group() };
  g.scene.updateMatrixWorld(true); [...g.scene.children].forEach((n) => n.traverse((m) => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; const k = /^hammer/.test(n.name || m.name) ? 'hammer' : 'stool'; m.material = new THREE.MeshPhysicalMaterial({ color: m.material.color, roughness: m.material.roughness, metalness: m.material.metalness, clearcoat: /vinyl/.test(m.material.name) ? 0.25 : 0, clearcoatRoughness: 0.4, envMapIntensity: m.material.metalness ? 1.9 : 1 }); out[k].add(n); }));
  return out;
}
export { THREE };
