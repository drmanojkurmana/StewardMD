/* Otós nose: the inside of the right side of the nose as a scope sees it, back to the nasopharynx. One sculpted surface with
   everything that can grow on it (otos/scope/nose-1.glb, made by tools/otos-nose.py), painted here. The left side is its mirror.
   Frame, mm: x to the patient's left (septum at x = 4), y up from the floor, z out of the nostril; the choana is at z = -66. */
import * as THREE from './vendor/three/three.module.min.js';
import { read, detailTile, TRI, PAINT_NORMAL, GLOW } from './otos-larynx.mjs';

const FILE = '/otos/scope/nose-1.glb', clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lin = (h) => { const n = parseInt(h.slice(1), 16); return new THREE.Vector3(...[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2))); };

/* ---------- where the landmarks are, and the way through at each level: [z, x, y] ---------- */
export const MARKS = {
  nf_vestibule: [-7, 9, -4], nf_littles: [3.9, 9, -13], nf_inf_meatus: [-7, 2.4, -25], nf_post_septum: [3.9, 8, -60], nf_eustachian: [-11.6, 12.6, -80.5], nf_rosenmuller: [-9.8, 18, -90], nf_adenoid: [5, 25, -86.5],
  nu_mid_turb_medial: [-2.8, 25, -40], nu_sup_turb: [-3, 34, -55], nu_ser: [-0.6, 36.5, -67], nu_sphenoid: [0.6, 32.7, -69], nm_axilla: [-6, 33.5, -28.5], nm_uncinate: [-8.8, 20.5, -34, -4.6, 19.2, -19.5], nm_hiatus: [-9.2, 19.2, -37.4, -6.9, 19.4, -27.5], nm_bulla: [-8.6, 23.6, -39.6, -7.0, 21, -27.2]   // the last three: where the tip stands, below and beside the middle turbinate
};
export const WAY = {
  'nose-floor': [[11, -3, 8.4], [0, -3, 8.2], [-10, -0.6, 7.6], [-20, 0.6, 6.4], [-40, 0.7, 6.4], [-64, 0.8, 8]],
  'nose-middle': [[11, -3, 8.6], [0, -3, 9], [-10, -0.6, 12.6], [-17, -2.2, 16.6], [-23, -2.6, 16.8], [-29, -0.4, 16], [-64, 0.4, 15]],
  'nose-upper': [[11, -3, 9], [0, -2.6, 10], [-10, 0.4, 13.6], [-16, 0.8, 20], [-23, 0.9, 27.6], [-32, 0.9, 30.6], [-50, 1.1, 32], [-64, 0.9, 32]]
};
const STOP = { polyps: -19, papilloma: -19.5, ac_polyp: -47, angiofibroma: -47, turbinate: -9, haematoma: -4.5, spur: -18, npc_mass: -64 };   // a scope stops where the way is blocked
export const depthOf = (z) => clamp((11 - z) / 75, 0, 1);
export const visitDepth = (p, stand) => depthOf(p.length > 3 ? p[5] : p[2] + (stand || (p[1] > 28 ? 19 : 15)));

/* ---------- paint ---------- */
const HEAD = /* glsl */`
uniform sampler2D uTile; uniform float uKind, uVes, uGloss, uBump; uniform vec3 uLA, uLB, uSpot; uniform vec4 uSore;
varying vec3 vRest, vRestN; varying vec4 vBake; float gRough, gRelief, gBlood;
${TRI}`;
const PAINT = /* glsl */`
{ vec3 p = vRest, n = normalize(vRestN), d = tri(p, n, 0.033), fine = tri(p, n, 0.105); float ao = vBake.x, w = uKind > 0.5 ? vBake.w : 0.0, curve = (vBake.y - 0.5) * 2.0 * (1.0 - w), sept = vBake.z, skin = smoothstep(-8.5, -3.0, p.z + 1.6 * (d.g - 0.5)), back = smoothstep(-64.0, -72.0, p.z);
  vec3 c = mix(vec3(0.66, 0.200, 0.195), vec3(0.87, 0.430, 0.400), smoothstep(0.30, 0.70, d.g));          // moist respiratory lining
  c = mix(c, vec3(0.88, 0.50, 0.42), 0.65 * smoothstep(0.05, 0.6, curve)); c = mix(c, vec3(0.40, 0.065, 0.06), 0.65 * smoothstep(0.05, 0.6, -curve));
  c = mix(c, mix(vec3(0.74, 0.31, 0.26), vec3(0.87, 0.50, 0.45), smoothstep(0.3, 0.7, d.g)), 0.65 * sept);     // thin over cartilage, so paler
  c = mix(c, vec3(0.70, 0.245, 0.205), 0.45 * back);
  float vs = d.r * (0.45 + 0.55 * smoothstep(0.35, 0.65, d.g)) + fine.r * 0.30; float plexus = sept * exp(-dot((p.yz - vec2(9.5, -13.0)) / vec2(5.0, 5.0), (p.yz - vec2(9.5, -13.0)) / vec2(5.0, 5.0))); vs = mix(vs, vs * 1.15 + fine.r * 0.65, plexus);
  gBlood = clamp(vs * (0.72 + 0.35 * sept), 0.0, 0.8); c = mix(c, vec3(0.44, 0.035, 0.04), gBlood * 0.52);
  c = mix(c, mix(vec3(0.58, 0.27, 0.185), vec3(0.74, 0.40, 0.29), smoothstep(0.3, 0.7, fine.g)), skin); gBlood *= 1.0 - skin;                                   // skin just inside the nostril
  gRough = mix(0.36, 0.62, skin); gRelief = mix(0.24, 0.22, skin); float gloss = 1.0 - 0.75 * skin;
  c = mix(c, uSpot, uSore.w * exp(-dot((p - uSore.xyz) / 4.6, (p - uSore.xyz) / 4.6)));                              // an inflamed place
  if (w > 0.0) { float k = vBake.y, m2 = smoothstep(0.32, 0.68, mix(d.g, fine.g, 0.55)), bl = clamp(fine.r * 0.8 + d.r * 0.8, 0.0, 1.0); vec3 l = mix(uLA, uLB, clamp(smoothstep(0.12, 0.66, k) + 0.5 * (m2 - 0.5), 0.0, 1.0));
    if (uKind > 3.5 && uKind < 4.5) l = mix(l, vec3(0.60, 0.09, 0.08), 0.30 * smoothstep(0.62, 0.84, k));             // each frond has a red core
    if (uKind > 5.5 && uKind < 6.5) { l = mix(l, vec3(0.62, 0.50, 0.24), 0.75 * smoothstep(0.62, 0.86, m2 * 0.6 + 0.4 * smoothstep(-6.5, -4.5, p.x) * smoothstep(21.0, 17.0, p.y))); l = mix(l, vec3(0.26, 0.012, 0.016), 0.8 * smoothstep(0.36, 0.10, k)); }
    if (uKind > 7.5 && uKind < 8.5) l = mix(l, vec3(0.13, 0.004, 0.006), smoothstep(8.0, 11.5, p.y) * (0.45 + 0.4 * m2));      // the clot is darker than the run
    l = mix(l, vec3(0.42, 0.02, 0.03), uVes * bl); c = mix(c, l, w); gRough = mix(gRough, uGloss, w); gRelief = mix(gRelief, uBump, w); gBlood *= 1.0 - w; ao = mix(ao, max(ao, 0.55), w * 0.5); }
  float shade = mix(1.0, ao, 0.90); vec3 dark = vec3(shade * shade * 0.86 + 0.14 * shade, shade * shade * shade, shade * shade * shade); diffuseColor.rgb = c * mix(dark, vec3(1.0), smoothstep(0.62, 1.0, shade)); gRelief *= 0.35 + 0.65 * ao; }`;
/* kind of paint, hollows, crowns, vessels, roughness, relief */
const LOOK = {
  deviation: [0], spur: [0], turbinate: [1, '#a55f69', '#cf979b', 0.30, 0.24, 0.30], haematoma: [2, '#96384a', '#cf6f78', 0.60, 0.20, 0.12], polyps: [3, '#bd8f7a', '#e2cdb6', 0.30, 0.12, 0.10], ac_polyp: [3, '#a48c80', '#dacdc2', 0.30, 0.12, 0.10],
  papilloma: [4, '#c4746a', '#f4c8bb', 0.14, 0.26, 0.25], angiofibroma: [5, '#a63542', '#e08388', 0.95, 0.16, 0.18], npc_mass: [6, '#a1433d', '#dc9080', 0.50, 0.30, 0.90], adenoid: [7, '#bb5a56', '#eeada3', 0.45, 0.26, 0.30],
  bleed: [8, '#7a0b12', '#b3202a', 0, 0.08, 0.05], pus: [9, '#cdb56c', '#f1e8b8', 0, 0.12, 0.10]
};
const SORE = { bleed: [4, 10, -13, 0.85, '#b3262b'], pus: [-9, 17.5, -33, 0.7, '#b5403c'] }, NEED = Object.keys(LOOK).concat('nose', 'perforation');

export async function sculptedNose(S) {
  const G = await read(FILE); if (S.dead) return null; for (const k of NEED) if (!G[k]) throw new Error('nose: no ' + k); // without the growths a sick nose would look healthy
  const f1 = (v) => ({ value: v }), tile = detailTile(), root = new THREE.Group(), was = S.dispose; S.scene.add(root); S.dispose = () => { tile.dispose(); was(); };
  const U = { uTile: f1(tile), uSpot: f1(new THREE.Vector3()), uSore: f1(new THREE.Vector4()) }, zero = new THREE.Vector3();
  function skin(name) {
    const g = G[name], L = LOOK[name], q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); q.setAttribute('normal', new THREE.BufferAttribute(g.nor, 3)); q.setAttribute('bake', new THREE.BufferAttribute(g.bake, 4)); q.setIndex(new THREE.BufferAttribute(g.index, 1));
    const own = Object.assign({}, U, L && L[0] ? { uKind: f1(L[0]), uLA: f1(lin(L[1])), uLB: f1(lin(L[2])), uVes: f1(L[3]), uGloss: f1(L[4]), uBump: f1(L[5]) } : { uKind: f1(0), uLA: f1(zero), uLB: f1(zero), uVes: f1(0), uGloss: f1(0), uBump: f1(0) });
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.18, specularIntensity: 0.6, side: THREE.DoubleSide }); if (L) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; }
    mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bake; varying vec3 vRest, vRestN; varying vec4 vBake;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvRest = position; vRestN = normal; vBake = bake;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', PAINT).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', PAINT_NORMAL).replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normalize(mix(normal, nonPerturbedNormal, 0.82));').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= smoothstep(0.62, 0.36, gRough);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLOW); };
    mat.customProgramCacheKey = () => 'otos-nose'; const m = new THREE.Mesh(q, mat); m.frustumCulled = false; root.add(m); return m;
  }
  // The hairs of the vestibule: thin, curved, pointing out of the nostril.
  function hairs() {
    const g = G.nose, P = [], I = []; let sd = 11, made = 0; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 6000 && made < 64; t++) { const i = Math.floor(R() * g.n) * 3, z = g.pos[i + 2]; if (z > 3.6 || z < -6.5 || g.nor[i] < -0.6 && R() < 0.75) continue; made++;
      const a = new THREE.Vector3(g.pos[i], g.pos[i + 1], z), n = new THREE.Vector3(g.nor[i], g.nor[i + 1], g.nor[i + 2] + 0.5 + R() * 0.7).normalize(), len = 2.2 + R() * 2.4, side = new THREE.Vector3(R() - 0.5, R() - 0.5, 0.2).normalize(), base = P.length / 3;
      for (let k = 0; k <= 5; k++) { const u = k / 5, c = a.clone().addScaledVector(n, len * u).add(new THREE.Vector3((R() - 0.5) * 0.05, -0.5 * u * u * len * 0.3, u * u * len * 0.45)), w = 0.055 * (1 - u * 0.85); for (const s of [-1, 1]) P.push(c.x + side.x * w * s, c.y + side.y * w * s, c.z + side.z * w * s); if (k) I.push(base + k * 2 - 2, base + k * 2 - 1, base + k * 2, base + k * 2 - 1, base + k * 2 + 1, base + k * 2); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); root.add(new THREE.Mesh(q, new THREE.MeshStandardMaterial({ color: 0x1c100b, roughness: 0.7, side: THREE.DoubleSide })));
  }
  const parts = { nose: skin('nose') }; hairs(); const part = (k) => parts[k] || (parts[k] = skin(k));
  const lamp = new THREE.PointLight(0xfff4e6, 60, 220, 1.2), amb = new THREE.AmbientLight(0xffe2d6, 0.22); lamp.position.set(0.5, 0.6, 0.4); S.camera.add(lamp); S.scene.add(S.camera, amb); Object.assign(S.camera, { near: 0.25, far: 200, fov: 66 }); S.camera.updateProjectionMatrix();
  let depth = 0, depthTo = 0, way = 'nose-floor', from = 'nose-floor', blend = 1, look = [0, 0], lookTo = [0, 0], target = null, spot = 0, tip = null, side = 'R', stop = -64, shift = null;
  const at = (r, z) => { const K = WAY[r]; let i = 0; while (i < K.length - 2 && z < K[i + 1][0]) i++; const t = clamp((z - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1), s = t * t * (3 - 2 * t); return [lerp(K[i][1], K[i + 1][1], s), lerp(K[i][2], K[i + 1][2], s)]; };
  const now = new THREE.Vector3(), eye = new THREE.Vector3();
  function goal(z, m) { if (target) return now.set(target[0] * m, target[1], target[2]); const p = at(way, z), q = at(way, z - 12), s = smooth(4, -8, z); return now.set((lerp(p[0], q[0], 0.7) + look[0] * 13 * m) * m, lerp(p[1], q[1], 0.7) + 0.5 * s + look[1] * 13, z - 17); }
  S.tick = (t, dt) => {
    const k = 1 - Math.exp(-dt * 5), q = 1 - Math.exp(-dt * 9), d0 = depth; depth = lerp(depth, depthTo, k); blend = lerp(blend, 1, k); look = [lerp(look[0], lookTo[0], q), lerp(look[1], lookTo[1], q)];
    const z = Math.max(lerp(11, -64, depth), stop), m = side === 'L' ? -1 : 1, a = at(from, z), b = at(way, z), x = lerp(a[0], b[0], blend), y = lerp(a[1], b[1], blend); const by = target && target.length > 3; if (by) tip = target; spot = lerp(spot, by ? 1 : 0, k); eye.set((x + (shift ? shift(y, z) : 0)) * m, y, z); if (tip && spot > 0.002) eye.lerp(now.set(tip[3] * m, tip[4], tip[5]), spot); S.camera.position.copy(eye);
    const T = goal(z, m); S.look = S.look || T.clone(); S.look.lerp(T, target ? k : Math.max(k, q)); S.camera.lookAt(S.look);
    lamp.intensity = lerp(56, 74, smooth(-50, -64, z)) * lerp(1.15, 1, smooth(8, -6, z)); return Math.abs(d0 - depth) > 0.0004 || blend < 0.998 || Math.abs(spot - (by ? 1 : 0)) > 0.002 || Math.hypot(look[0] - lookTo[0], look[1] - lookTo[1]) > 0.003 || S.look.distanceTo(T) > 0.05;
  };
  return {
    set(d, o) {
      side = o.side; root.scale.x = side === 'L' ? -1 : 1; const L = d.lesion, k = L && (L.side === 'both' || L.side === side) ? L.kind : null, on = [k === 'perforation' ? 'perforation' : 'nose'];
      if (k && LOOK[k]) on.push(k); if (d.septum > 0.4 && side === 'R') on.push('deviation'); on.forEach(part); for (const n in parts) parts[n].visible = on.includes(n);
      const s = SORE[k]; U.uSore.value.set(...(s ? s.slice(0, 4) : [0, 0, 0, 0])); if (s) U.uSpot.value.copy(lin(s[4])); stop = STOP[k] || -64;
      shift = on.includes('deviation') ? (y, z) => -3.1 * Math.exp(-(((y - 17) / 11.5) ** 2 + ((z + 27) / 14) ** 2)) : null; S.look = null; S.resize(); S.draw();
    },
    route(r) { if (r !== way) { from = way; way = r; blend = 0; } S.draw(); }, depth(v) { depthTo = clamp(v, 0, 1); target = null; S.draw(); }, steer(a, b) { lookTo = [clamp(a, -1, 1), clamp(b, -1, 1)]; target = null; S.draw(); },
    visit(id, stand) { const p = MARKS[id]; target = p; lookTo = [0, 0]; depthTo = visitDepth(p, stand); S.draw(); return depthTo; },   // stop in front of a landmark and turn towards it
    where(id) { const p = MARKS[id], v = new THREE.Vector3(p[0] * (side === 'L' ? -1 : 1), p[1], p[2]); S.camera.updateMatrixWorld(); v.project(S.camera); return v.z < 1 ? { x: (v.x + 1) / 2, y: (1 - v.y) / 2 } : null; },
    snap() { for (let i = 0; i < 90; i++) S.tick(0, 0.05); S.draw(); }, resize: S.resize, dispose: () => S.dispose()
  };
}
