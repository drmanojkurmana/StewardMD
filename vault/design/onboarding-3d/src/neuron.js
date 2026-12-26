// Neûron: a real cortex (BodyParts3D, see bake-brain.mjs) on four padded gold arms, seen from the patient's left. The lit patch is the lower motor strip and the back of the inferior frontal gyrus.
import { T, mk, live, sin, clamp, ease, uni, GOLD } from './kit.js'; import { mount } from './tools3.js';
import { BRAIN, GRID } from './brain.js'; import { triangles, points } from './mesh.js';
const MM = .0088, UP = .86, MT = { m: 'metal' }, SPOT = [58, 35, 21], TONE = [['#5c1a1f', '#dba39c'], ['#5a201f', '#c78c80'], ['#8d5548', '#ecd3bd']]; // millimetres; in the sulcus, on the gyrus: cortex, cerebellum, brainstem
// one mesh: the stored left half, then its mirror image. The fourth colour value says which part a point belongs to.
function geometry() {
  const D = BRAIN.map(d => ({ ...points(d.v, GRID), t: triangles(d.i, d.t) })), n = D.reduce((a, d) => a + d.l.length, 0), m = D.reduce((a, d) => a + d.t.length, 0), P = new Float32Array(n * 6), C = new Float32Array(n * 8), I = new Uint32Array(m * 2), c = new T.Color(); let v = 0, k = 0;
  D.forEach((d, part) => { const A = new T.Color(TONE[part][0]), B = new T.Color(TONE[part][1]); P.set(d.p, v * 3); d.l.forEach((l, i) => { c.copy(A).lerp(B, ease((l - .02) / .8)); C.set([c.r, c.g, c.b, part], (v + i) * 4); }); for (let i = 0; i < d.t.length; i++) I[k + i] = d.t[i] + v; v += d.l.length; k += d.t.length; });
  const N = new Float32Array(n * 6), X = I.subarray(0, m); // normals of the half
  for (let i = 0; i < m; i += 3) { const a = X[i] * 3, b = X[i + 1] * 3, q = X[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[q] - P[a], vy = P[q + 1] - P[a + 1], vz = P[q + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[b] += x; N[q] += x; N[a + 1] += y; N[b + 1] += y; N[q + 1] += y; N[a + 2] += z; N[b + 2] += z; N[q + 2] += z; }
  const unit = () => { for (let i = 0; i < n * 3; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; } }; unit();
  // reducing the mesh left flat facets: share each normal with its neighbours, but never across a sulcus
  for (let r = 0; r < 2; r++) { const F = N.slice(0, n * 3); for (let i = 0; i < m; i++) { const a = X[i] * 3, b = X[i % 3 === 2 ? i - 2 : i + 1] * 3, w = clamp((F[a] * F[b] + F[a + 1] * F[b + 1] + F[a + 2] * F[b + 2]) * 2 - .9) * .5; if (!w) continue; N[a] += F[b] * w; N[a + 1] += F[b + 1] * w; N[a + 2] += F[b + 2] * w; N[b] += F[a] * w; N[b + 1] += F[a + 1] * w; N[b + 2] += F[a + 2] * w; } unit(); }
  C.copyWithin(n * 4, 0, n * 4); for (const A of [P, N]) for (let i = 0; i < n * 3; i++) A[n * 3 + i] = i % 3 ? A[i] : -A[i]; for (let i = 0; i < m; i += 3) { I[m + i] = X[i] + n; I[m + i + 1] = X[i + 2] + n; I[m + i + 2] = X[i + 1] + n; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('tone', new T.BufferAttribute(C, 4)); g.setIndex(new T.BufferAttribute(I, 1)); return g;
}
export function brain() {
  const g = new T.Group(), Q = new T.Group(), lit = { value: 0 }; Q.position.y = UP; Q.scale.setScalar(MM); g.add(Q);
  const m = new T.MeshPhysicalMaterial({ roughness: .5, clearcoat: .45, clearcoatRoughness: .34 }); m.onBeforeCompile = s => { s.uniforms.uLit = lit; s.uniforms.uTime = uni.time;
    s.vertexShader = 'attribute vec4 tone; varying vec4 vTone; varying vec3 vMm;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMm = position; vTone = tone;');
    s.fragmentShader = 'varying vec4 vTone; varying vec3 vMm; uniform float uLit, uTime;\n' + s.fragmentShader
      // the lesion stops at the Sylvian fissure. Folia are fine ridges that fan out from the middle peduncle, faded where they would be thinner than a pixel.
      .replace('#include <color_fragment>', `float le = step(vTone.w, .5) * uLit * smoothstep(27., 18., length((vMm - vec3(${SPOT.join('., ')}.)) * vec3(.8, 1., 1.))) * smoothstep(4., 7., vMm.y - 16. + .35 * vMm.z);
        float fa = atan(vMm.y + 38., 12. - vMm.z) * 92. + sin(vMm.x * .16) * 1.6; diffuseColor.rgb = vTone.rgb * mix(vec3(1.), vec3(.9, .16, .07), clamp(le, 0., 1.)) * (1. - step(.5, vTone.w) * step(vTone.w, 1.5) * .5 * pow(.5 - .5 * cos(fa), 5.) * (1. - smoothstep(.9, 2.6, fwidth(fa))));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.1, .16, .01) * le * (.82 + .18 * sin(uTime * 3.)) * diffuseColor.r;'); };
  const o = new T.Mesh(geometry(), m); o.castShadow = o.receiveShadow = true; Q.add(o);
  // arms: two under the temporal lobes, two under the occipital lobes. They turn with the brain.
  const W = new T.Group(); W.add(mk(b => { mount(b); for (const s of [-1, 1]) for (const [x, y, z, r] of [[46, -36, 14, .085], [26, -31, -66, .07]]) { const X = s * x * MM, Y = UP + y * MM, Z = z * MM; b.tube([[X * .5, .1, Z * .45], [X * 1.02, .2, Z * .8], [X * 1.14, Y - .2, Z * 1.02], [X, Y - .03, Z]], .021, GOLD, { ...MT, n: 24 }); b.sph(r, GOLD, X, Y - .02, Z, { ...MT, s: [1, .34, 1], n: 24 }); } })); g.add(W); let on = 0;
  return { g, view: { lo: .1, pit: .1, w: 1.7, up: .06 }, u(t, q) { on += ((live.a == null || live.a ? 1 : 0) - on) * .08; lit.value = on * (1 + q * .8); Q.rotation.y = W.rotation.y = -1.24 + sin(t * .45) * .2; } };
}
