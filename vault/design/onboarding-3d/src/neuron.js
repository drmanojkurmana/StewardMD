// Neûron: a real cortex (BodyParts3D, see bake-brain.mjs) on four padded gold arms, seen from the patient's left. The lit patch is the lower motor strip and the back of the inferior frontal gyrus.
import { T, mk, live, sin, cos, clamp, ease, uni, GOLD } from './kit.js'; import { mount } from './tools3.js';
import { BRAIN, GRID } from './brain.js'; import { triangles, points } from './mesh.js';
const MM = .0088, UP = .86, MT = { m: 'metal' }, SPOT = [58, 35, 21], TONE = [['#5c1a1f', '#dba39c'], ['#5a201f', '#c78c80'], ['#8d5548', '#ecd3bd']]; // millimetres; in the sulcus, on the gyrus
const half = (d, [dark, pale]) => { // the stored left half and its mirror image, as one mesh
  const { p, l } = points(d.v, GRID), t = triangles(d.i, d.t), n = l.length, P = new Float32Array(n * 6), C = new Float32Array(n * 6), I = new Uint32Array(t.length * 2), A = new T.Color(dark), B = new T.Color(pale), c = new T.Color();
  for (let i = 0; i < n; i++) { c.copy(A).lerp(B, ease((l[i] - .02) / .8)); for (const m of [0, n]) { const k = (i + m) * 3; P[k] = m ? -p[i * 3] : p[i * 3]; P[k + 1] = p[i * 3 + 1]; P[k + 2] = p[i * 3 + 2]; C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b; } }
  for (let i = 0; i < t.length; i += 3) { I.set([t[i], t[i + 1], t[i + 2]], i); I.set([t[i] + n, t[i + 2] + n, t[i + 1] + n], i + t.length); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setIndex(new T.BufferAttribute(I, 1)); g.computeVertexNormals();
  // reducing the mesh left flat facets: share each normal with its neighbours, but never across a sulcus
  const N = g.attributes.normal.array, S = N.slice(), X = g.index.array; for (let r = 0; r < 2; r++) { const F = S.slice(); for (let i = 0; i < X.length; i += 3) for (let e = 0; e < 3; e++) { const a = X[i + e] * 3, b = X[i + (e + 1) % 3] * 3, w = clamp((F[a] * F[b] + F[a + 1] * F[b + 1] + F[a + 2] * F[b + 2]) * 2 - .9) * .5; for (let j = 0; j < 3; j++) { S[a + j] += F[b + j] * w; S[b + j] += F[a + j] * w; } } for (let i = 0; i < S.length; i += 3) { const l = Math.hypot(S[i], S[i + 1], S[i + 2]) || 1; for (let j = 0; j < 3; j++) S[i + j] /= l; } } N.set(S); return g;
};
export function brain() {
  const g = new T.Group(), Q = new T.Group(), lit = { value: 0 }; Q.position.y = UP; Q.scale.setScalar(MM); g.add(Q);
  BRAIN.forEach((d, k) => { const m = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .45, clearcoatRoughness: .34 });
    m.onBeforeCompile = s => { s.uniforms.uLit = lit; s.uniforms.uTime = uni.time; s.vertexShader = 'varying vec3 vMm;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMm = position;'); s.fragmentShader = 'varying vec3 vMm; uniform float uLit, uTime;\n' + s.fragmentShader
      // folia: fine ridges that fan out from the middle peduncle, faded where they would be thinner than a pixel
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (k === 0 ? `float le = uLit * smoothstep(27., 18., length((vMm - vec3(${SPOT.join('., ')}.)) * vec3(.8, 1., 1.))) * smoothstep(4., 7., vMm.y - 16. + .35 * vMm.z); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.9, .16, .07), clamp(le, 0., 1.));` : k === 1 ? 'float fa = atan(vMm.y + 38., 12. - vMm.z) * 92. + sin(vMm.x * .16) * 1.6; diffuseColor.rgb *= 1. - .5 * pow(.5 - .5 * cos(fa), 5.) * (1. - smoothstep(.9, 2.6, fwidth(fa)));' : ''))
      .replace('#include <emissivemap_fragment>', k ? '' : `totalEmissiveRadiance += vec3(1.1, .16, .01) * le * (.82 + .18 * sin(uTime * 3.)) * diffuseColor.r;`); };
    m.customProgramCacheKey = () => 'brain' + k; const o = new T.Mesh(half(d, TONE[k]), m); o.castShadow = o.receiveShadow = true; Q.add(o); });
  // arms: two under the temporal lobes, two under the occipital lobes. They turn with the brain.
  const arms = mk(b => { for (const s of [-1, 1]) for (const [x, y, z, r] of [[46, -36, 14, .085], [26, -31, -66, .07]]) { const X = s * x * MM, Y = UP + y * MM, Z = z * MM; b.tube([[X * .5, .1, Z * .45], [X * 1.02, .2, Z * .8], [X * 1.14, Y - .2, Z * 1.02], [X, Y - .03, Z]], .021, GOLD, { ...MT, n: 24 }); b.sph(r, GOLD, X, Y - .02, Z, { ...MT, s: [1, .34, 1], n: 24 }); } }), W = new T.Group(); W.add(arms, mk(b => mount(b))); g.add(W); let on = 0;
  return { g, view: { lo: .1, pit: .1, w: 1.7, up: .06 }, u(t, q) { on += ((live.a == null || live.a ? 1 : 0) - on) * .08; lit.value = on * (1 + q * .8); Q.rotation.y = W.rotation.y = -1.24 + sin(t * .45) * .2; } };
}
