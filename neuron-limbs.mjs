/* Neûron single nerves: the dissected body of the "Where is the lesion?" picture. One mesh, neuron/brain/limbs-1.glb, made by tools/neuron-limbs.py
   from Z-Anatomy (CC BY-SA 4.0): the left half, drawn again as a mirror image for the right. What its corners carry is written there.
   Muscle streaks follow the fibres, bellies run into pearly tendons, and the muscles over a chosen nerve are lifted off. mm: x left, y up, z front. */
import * as THREE from './vendor/three/three.module.min.js';
import { TRI } from './otos-larynx.mjs';
/* Where each lesion of the lab sits on its nerve (left side): the spiral groove, the wrist, behind the elbow, the neck of the fibula; the facial nerve where it leaves the skull. */
export const SITE = { facial: [46, 1536, -4], radial: [225, 1201, -43], median: [257, 862, 28], ulnar: [185, 1095, -43], peroneal: [117, 393, -52] };
export const NERVES = ['facial', 'radial', 'median', 'ulnar', 'peroneal'];            // tone * 8 - 1 on a nerve corner, and the bit of the muscles that cover it
const VERT = /* glsl */`
attribute vec4 bake; attribute vec2 fib, len; uniform float uCover, uFat, uOn, uOk; uniform vec3 uSite; varying vec3 vRest, vRestN, vFib; varying vec4 vBake; varying float vKind, vTone;`;
const VERT2 = /* glsl */`
{ float k = floor(bake.w * 255.0 + 0.5), bits = mod(k, 32.0); vKind = floor(k / 32.0 + 0.001); vTone = len.y; vRest = position; vRestN = normal; vBake = bake; vFib = vec3((fib - 0.5) * 400.0, len.x * 640.0);
  if (vKind > 1.5 && vKind < 2.5) { float z = floor(vTone * 8.0 + 0.5) - 1.0, me = step(abs(z - max(uOn, uOk)), 0.1); transformed += normal * (step(z, 4.5) * uFat + me * 1.3 * exp(-dot(position - uSite, position - uSite) / 260.0)); }
  if (uCover >= 0.0 && mod(floor(bits / exp2(uCover) + 0.001), 2.0) > 0.5) transformed = vec3(0.0, -9000.0, 0.0); }`;
const HEAD = /* glsl */`
uniform sampler2D uTile; uniform float uPulse, uOn, uOk; uniform vec3 uSite; varying vec3 vRest, vRestN, vFib; varying vec4 vBake; varying float vKind, vTone; float gRough, gH, gAmp, gCoat; vec3 gGlow;
${TRI}
vec3 streak(float k) { vec2 q = vec2(vFib.x + 0.7 * vFib.y, vFib.y - 0.6 * vFib.x) * k; return texture2D(uTile, vec2(q.x, vFib.z * k * 0.055)).rgb * 0.55 + texture2D(uTile, vec2(q.y + 0.37, vFib.z * k * 0.048)).rgb * 0.45; }`;
const SKIN = /* glsl */`
{ vec3 p = vRest, n = normalize(vRestN), d = tri(p, n, 0.0060), f = tri(p, n, 0.021); float ao = vBake.x, cv = (vBake.z - 0.5) * 2.0; vec3 c; gH = 0.0; gAmp = 0.0; gRough = 0.46; gCoat = 0.55; gGlow = vec3(0.0); float s = mix(1.0, ao, 0.96);
  if (vKind < 0.5) { vec3 a = streak(0.030), b = streak(0.085); float w = 1.0 - smoothstep(0.35, 1.3, fwidth(vFib.x * 0.085 + vFib.y * 0.05) * 6.0), g = a.b * 0.55 + b.b * 0.45, t = smoothstep(0.34, 0.66, vBake.y + (g - 0.5) * 0.62);
    vec3 red = mix(vec3(0.085, 0.006, 0.007), vec3(0.270, 0.034, 0.028), smoothstep(0.34, 0.66, a.g * 0.45 + b.g * 0.55)); red *= 0.84 + 0.32 * vTone; red = mix(red, vec3(0.420, 0.120, 0.090), 0.55 * smoothstep(0.50, 0.72, g)); red = mix(red, vec3(0.46, 0.24, 0.19), 0.16 * smoothstep(0.55, 0.80, f.g) + 0.10 * smoothstep(0.2, 0.7, cv));   // the thin sheet of fascia on top
    vec3 ten = mix(vec3(0.400, 0.300, 0.205), vec3(0.690, 0.605, 0.480), smoothstep(0.32, 0.66, g)); c = mix(red, ten, t); gH = (a.b * 0.35 + b.b * 0.26) * (1.0 - 0.35 * t); gAmp = 0.35 + 0.65 * w; gRough = mix(0.44, 0.34, t); gCoat = mix(0.55, 0.75, t); }
  else if (vKind < 1.5) { c = mix(vec3(0.430, 0.320, 0.205), vec3(0.680, 0.570, 0.400), smoothstep(0.30, 0.70, f.g * 0.6 + d.g * 0.4)); c = mix(c, vec3(0.42, 0.11, 0.08), clamp(f.r * 0.40, 0.0, 0.4)); gH = f.b * 0.12; gAmp = 0.8; gRough = 0.55; gCoat = 0.25; }
  else if (vKind < 2.5) { float z = floor(vTone * 8.0 + 0.5) - 1.0, on = step(abs(z - uOn), 0.1), ok = step(abs(z - uOk), 0.1), five = step(z, 4.5); c = mix(vec3(0.70, 0.53, 0.27), vec3(0.93, 0.80, 0.50), smoothstep(0.30, 0.70, f.g)); c = mix(c * 0.86, c, five);
    float all = step(max(uOn, uOk), 0.5), site = max(exp(-dot(p - uSite, p - uSite) / 700.0), 0.0), past = max(all, smoothstep(6.0, -16.0, p.y - uSite.y));      // the lesion itself, and the nerve beyond it
    vec3 sick = mix(vec3(0.30, 0.020, 0.018), vec3(0.62, 0.075, 0.050), smoothstep(0.32, 0.68, f.g)), good = mix(vec3(0.05, 0.30, 0.13), vec3(0.16, 0.58, 0.30), smoothstep(0.32, 0.68, f.g));
    c = mix(c, sick, on * max(past, site)); c = mix(c, vec3(0.90, 0.030, 0.020), on * site); gGlow = on * (vec3(0.45, 0.030, 0.015) * past * (0.22 + 0.30 * uPulse) + vec3(1.0, 0.09, 0.04) * site * (0.55 + 0.9 * uPulse));
    c = mix(c, good, ok * max(past, site) * (1.0 - on * 0.5)); gGlow += ok * (vec3(0.02, 0.40, 0.16) * past * (0.25 + 0.3 * uPulse) + vec3(0.05, 0.9, 0.4) * site * (0.45 + 0.7 * uPulse)); gRough = 0.30; gCoat = 0.9; s = mix(1.0, ao, 0.55); }
  else if (vKind < 3.5) { c = mix(vec3(0.30, 0.008, 0.012), vec3(0.50, 0.032, 0.030), smoothstep(0.3, 0.7, f.g)); gRough = 0.30; gCoat = 0.9; }
  else { vec3 e = tri(p, n, 0.045); c = mix(vec3(0.380, 0.285, 0.205), vec3(0.650, 0.560, 0.445), smoothstep(0.30, 0.68, f.g * 0.5 + e.g * 0.5)); c = mix(c, vec3(0.50, 0.17, 0.13), 0.30 * smoothstep(0.45, 0.75, d.g)); gH = e.b * 0.10; gAmp = 0.7; gRough = 0.38; gCoat = 0.65; }
  c *= mix(vec3(s * 0.50 + 0.50 * s * s, s * s * s, s * s * s), vec3(1.0), smoothstep(0.55, 1.0, s)); diffuseColor.rgb = c; }`;
const BUMP = /* glsl */`
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec2 dh = vec2(dFdx(gH), dFdy(gH)) * gAmp * 3.0; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - g); }`;
/* U: {uTile, uPulse} shared with the brain. near: mm by which nerves count as closer than they are (the whole body view shows them through the muscle). */
export function limbs(geo, U) {
  const own = { uTile: U.uTile, uPulse: U.uPulse, uCover: { value: -1 }, uNear: { value: 0 } }, G = new THREE.Group(), sides = {}; let ids = null;
  for (const s of ['L', 'R']) {
    const mine = { ...own, uOn: { value: -9 }, uOk: { value: -9 }, uCover: { value: -1 }, uNear: { value: 0 }, uFat: { value: 0 }, uSite: { value: new THREE.Vector3() } }, m = new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.30, specularIntensity: 0.55, side: THREE.DoubleSide });
    m.onBeforeCompile = (q) => { Object.assign(q.uniforms, mine);
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNear;' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT2).replace('#include <project_vertex>', '#include <project_vertex>\nif (vKind > 1.5 && vKind < 2.5) { vec4 nq = projectionMatrix * vec4(mvPosition.xyz + vec3(0.0, 0.0, uNear), 1.0); gl_Position.z = nq.z / nq.w * gl_Position.w; }');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', SKIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', BUMP).replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normalize(mix(normal, nonPerturbedNormal, 0.45));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= gCoat;'); };
    m.customProgramCacheKey = () => 'nrn-limbs'; const o = new THREE.Mesh(geo, m); o.frustumCulled = false; if (s === 'R') o.scale.x = -1; G.add(o); sides[s] = mine;
  }
  return { group: G, set(on, truth) { for (const s of ['L', 'R']) { const q = sides[s], k = (x) => (x && x.side === s ? NERVES.indexOf(x.spot) : -9), w = truth || on; q.uOn.value = k(on); q.uOk.value = k(truth); q.uCover.value = w && w.side === s ? NERVES.indexOf(w.spot) : -1; q.uNear.value = w ? 2.5 : 60; q.uFat.value = w ? 0 : 3.2; if (w) q.uSite.value.set(...SITE[w.spot]); } },
    // The corners of the five nerves, for a tap: see(position, zone) for each.
    nerves(see) { if (!ids) { ids = []; const b = geo.attributes.bake, l = geo.attributes.len; for (let i = 0; i < b.count; i++) if (Math.round(b.getW(i) * 255) >> 5 === 2) { const z = Math.round(l.getY(i) * 8) - 1; if (z < 5) ids.push(i, z); } } const P = geo.attributes.position, v = new THREE.Vector3(); for (const s of ['L', 'R']) for (let k = 0; k < ids.length; k += 6) see(v.set(P.getX(ids[k]) * (s === 'L' ? 1 : -1), P.getY(ids[k]), P.getZ(ids[k])), NERVES[ids[k + 1]], s); } };
}
/* The file's one mesh in mm, with the names the shader uses. */
export function limbGeo(m) { const g = new THREE.BufferGeometry(), A = m.geometry.attributes, src = m.geometry, n = A.position.count, a = new Float32Array(n * 3), v = new THREE.Vector3(); m.updateMatrixWorld(true); for (let i = 0; i < n; i++) v.fromBufferAttribute(A.position, i).applyMatrix4(m.matrixWorld).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('normal', A.normal); g.setAttribute('bake', A.color); g.setAttribute('fib', A.uv); g.setAttribute('len', A.uv1); g.setIndex(src.index); return g; }
