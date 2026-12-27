// Real objects for the live scene. Shapes and light are made in Blender (render/bake.py); here they are true 3D that the camera moves round.
import { AT } from './touch.js';
import { T, PI } from './kit.js';
import { unzip } from './walk.js';
const BASE = AT + 'models/', RANGE = 2, ENVK = 4; // the texture holds light up to 2; the surroundings were saved two stops down
const buf = u => fetch(BASE + u).then(r => { if (!r.ok) throw Error(u); return r.arrayBuffer(); }).then(unzip);
const pic = async (u, srgb = true) => { const im = await createImageBitmap(new Blob([await buf(u)], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new T.Texture(im); t.flipY = false; if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; }; // read like every other file: a picture tag is refused where the page runs in a closed frame
export const missing = []; // names of files that did not arrive
const open = b => { const n = new DataView(b).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), at: 4 + n, b }; };
const turn = new T.Matrix4().makeRotationX(-PI / 2); // Blender is z up, the page is y up
const shine = m => { m.onBeforeCompile = s => { for (const [k, n] of [['vertexShader', 'uv_pars_vertex'], ['fragmentShader', 'uv_pars_fragment']]) s[k] = s[k].replace(`#include <${n}>`, T.ShaderChunk[n].replace(/varying vec2/g, 'centroid varying vec2')); /* never reads the picture outside its own piece: no white specks at the edges */ s.vertexShader = 'attribute float ro; varying float vRo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRo = ro;'); s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif (dot(normalize(normalMatrix * normal), mvPosition.xyz) > 0.) gl_Position.z += .0009 * gl_Position.w;'); /* a sheet of paper or cloth has a dark underside a hair below its top: the side that faces away steps back, so the top always wins */ s.fragmentShader = 'varying float vRo;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vRo, .05, 1.);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.); reflectedLight.directDiffuse = vec3(0.); reflectedLight.indirectDiffuse = vec3(0.);'); }; return m; };
const MAT = {
  // light and colour are baked; only the shine is live, so it slides over the surface as the view turns
  dull: (map, env) => shine(new T.MeshStandardMaterial({ color: '#000', metalness: 0, emissive: '#fff', emissiveMap: map, emissiveIntensity: RANGE, envMap: env, envMapIntensity: ENVK * .8, side: 2 })),
  metal: (map, env) => shine(new T.MeshStandardMaterial({ vertexColors: true, metalness: 1, envMap: env, envMapIntensity: ENVK * 2.2, side: 2 })),
  glass: (map, env) => { // clear when you look through it, bright and solid at its edges, so a vial shows where it ends
    const m = new T.MeshStandardMaterial({ color: '#dfeef0', roughness: .05, metalness: 0, transparent: true, opacity: .07, depthWrite: false, envMap: env, envMapIntensity: ENVK, side: 2 });
    m.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', 'float rim = 1. - abs(dot(normalize(normal), normalize(vViewPosition))); diffuseColor.a = mix(.07, .62, rim * rim * rim); outgoingLight = mix(outgoingLight, outgoingLight * .55 + vec3(.10, .13, .13), rim * rim);\n#include <opaque_fragment>'); }; return m; },
  glow: () => new T.MeshBasicMaterial({ vertexColors: true, side: 2 })
};
export async function island(name, scale, around) {
  const [b, map, env] = await Promise.all([buf(name + '2.bin'), pic(name + '.webp'), pic(around || name + '_env.webp')]), { h, at } = open(b), g = new T.Group(), mats = [];
  env.mapping = T.EquirectangularReflectionMapping;
  for (const [w, q] of Object.entries(h.groups)) {
    const n = q.nv, o = at + q.at, a = new Uint16Array(b.slice(o, o + n * 10)), oc = new Int8Array(b, o + n * 10, n * 2), mi = new Uint8Array(b, o + n * 12, n), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), ro = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * 5, m = q.mats[mi[i]], e = w === 'glow' ? Math.min(m[4], 1.15) : 1; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q.lo[k] + (q.hi[k] - q.lo[k]) * a[p + k] / 65535; col[i * 3 + k] = m[k] * e; } let x = oc[i * 2] / 127, y = oc[i * 2 + 1] / 127; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = x; x = (1 - Math.abs(y)) * (t < 0 ? -1 : 1); y = (1 - Math.abs(t)) * (y < 0 ? -1 : 1); } const l = Math.hypot(x, y, z) || 1; nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l; ro[i] = m[3]; uv[i * 2] = a[p + 3] / 65535; uv[i * 2 + 1] = a[p + 4] / 65535; }
    const ib = new Uint8Array(b, o + n * 13 + (n * 13) % 2, q.ib), idx = new Uint32Array(q.ni); let c = 0, last = 0; for (let i = 0; i < q.ni; i++) { let x = 0, sh = 0, y; do { y = ib[c++]; x += (y & 127) * 2 ** sh; sh += 7; } while (y & 128); last += x & 1 ? -(x + 1) / 2 : x / 2; idx[i] = last; } // points first, then the triangles as small steps
    const e = new T.BufferGeometry(), set = (n, v, k) => e.setAttribute(n, new T.BufferAttribute(v, k)); set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 3); set('ro', ro, 1); e.setIndex(new T.BufferAttribute(idx, 1)); e.applyMatrix4(turn); e.scale(scale, scale, scale);
    const m = new T.Mesh(e, MAT[w](map, env)); m.userData.k = w; if (w === 'glass') m.renderOrder = 5; if (w === 'dull' || w === 'metal' || w === 'glass') mats.push(m.material); g.add(m);
  }
  // reflections belong to the room, so they turn with it
  const M = new T.Matrix4(); g.userData.face = () => { g.updateWorldMatrix(true, false); M.copy(g.matrixWorld); const e = M.elements, y = Math.atan2(-e[2], e[0]) + PI / 2; for (const m of mats) m.envMapRotation.y = y; };
  return g;
}

// A tool as a real object: it stands on a table in the room, or large on its plinth. wide: how many metres across it is
const shade = tex => new T.ShaderMaterial({ uniforms: { m: { value: tex }, c: { value: null }, hc: { value: 0 } }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D m, c; uniform float hc; void main(){ vec2 e = min(u, 1. - u); float d = (1. - texture2D(m, u).r) * smoothstep(0., .22, min(e.x, e.y)); if (hc > .5) d = max(d, .62 * (1. - texture2D(c, u).r)); gl_FragColor = vec4(vec3(.035, .018, .01), min(.9, 1. - pow(1. - min(d, .999), 1.25))); }' }); // the true shadow the object drops on the table, worked out beforehand
// Clear glass lets the light through, so its own shadow is faint and a vial seems to float: a soft dark touch is added right where the glass meets the table
const touchDown = (o, K) => {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, S, S); const b = document.createElement('canvas'); b.width = b.height = 26; const r = b.getContext('2d'), a = r.createRadialGradient(13, 13, 0, 13, 13, 13); a.addColorStop(0, '#000a'); a.addColorStop(.5, '#0005'); a.addColorStop(1, '#0000'); r.fillStyle = a; r.fillRect(0, 0, 26, 26);
  o.updateMatrixWorld(true); const v = new T.Vector3(), done = new Set(); let n = 0; o.traverse(m => { if (!m.isMesh || !m.material.transparent) return; const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); if (v.y > .012 * K) continue; const x = Math.round((v.x / K + .5) * S), y = Math.round((v.z / K + .5) * S), k = (x >> 2) * 1000 + (y >> 2); if (done.has(k)) continue; done.add(k); q.drawImage(b, x - 13, y - 13); n++; } });
  return n ? new T.CanvasTexture(c) : null;
};
export const realTool = (file, wide, tall, deep, cx = 0, cz = 0) => () => {
  const big = Math.max(wide, tall, deep), K = 1.95 / Math.max(wide, tall * .95, deep * .9), g = new T.Group(), sh = new T.Mesh(new T.PlaneGeometry(K, K), shade(null)); sh.visible = false; sh.rotation.x = -PI / 2; sh.position.set(-cx * K, -.006, -cz * K); pic('t-' + file + '_sh.webp', false).then(t => { sh.material.uniforms.m.value = t; }).catch(() => { sh.scale.setScalar(0); }); sh.userData.k = 'glow'; sh.renderOrder = 1; g.add(sh); let O = null;
  island('t-' + file, K, 'room_env.webp').then(o => { const c = touchDown(o, K); if (c) { sh.material.uniforms.c.value = c; sh.material.uniforms.hc.value = 1; } o.position.set(-cx * K, 0, -cz * K); g.add(o); O = o; }).catch(() => missing.push(file));
  return { g, real: 1, K, rs: Math.min(1, .42 / big) * Math.max(1, .23 / big), seat(v) { sh.visible = v; }, top: tall * K, fit: 1, wait: () => !O, u() { if (O) O.userData.face(); } };
};

// A real small place. Its first version stands there until the real one has arrived, and stays if it never does: a place is never empty.
// Crisp lettering over a painted sign, for the buildings the camera flies right up to: words, width, height, middle (metres), board and letter colours
const SIGN = { clinic: ['FAMILY CLINIC', 5.2, .9, 0, 3.42, .575, '#12705c', '#fdf3da'] };
const signOf = ([t, w, h, x, y, z, a, b], sc) => { const c = document.createElement('canvas'), k = 1024 / w; c.width = 1024; c.height = Math.round(h * k); const q = c.getContext('2d'); q.fillStyle = a; q.fillRect(0, 0, c.width, c.height); q.fillStyle = b; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `800 ${c.height * .62}px "Atkinson Hyperlegible Next", sans-serif`; q.fillText(t, 512, c.height * .53, 900); const m = new T.CanvasTexture(c); m.colorSpace = T.SRGBColorSpace; m.anisotropy = 4; const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: m, toneMapped: false })); o.position.set(x * sc, y * sc, z * sc); o.scale.setScalar(sc); return o; };
export const realPlace = (name, scale, top, old) => () => {
  const g = new T.Group(), o = old(); g.add(o.g); let R = null; const w = { ...o, g, bare: 1, k: scale, root: () => R, u(t, dt, h) { if (R) R.userData.face(); else o.u(t, dt, h); }, tap(t) { if (!R) o.tap(t); } };
  w.ready = island(name, scale).then(r => { if (SIGN[name]) r.add(signOf(SIGN[name], scale)); r.traverse(m => m.layers.set(1)); g.remove(o.g); g.add(r); R = r; w.top = top; delete w.floors; return true; }).catch(e => { console.error(e); missing.push(name); return false; }); return w;
};
