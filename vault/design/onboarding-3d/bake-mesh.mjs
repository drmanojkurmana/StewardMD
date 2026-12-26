// Shared steps for bake-brain.mjs and bake-heart.mjs: read the app's own atlas, measure the light reaching each point, simplify, pack.
// Source: BodyParts3D 4.0, CC BY 4.0 (HUMAN_ATLAS_PROVENANCE.md). Never the Z-Anatomy parts (za-*, index 2227 and up): those are share-alike.
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createRequire } from 'node:module'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
export const here = fileURLToPath(new URL('.', import.meta.url)), CREDIT = 'BodyParts3D, \u00a9 The Database Center for Life Science licensed under CC Attribution 4.0 International. Reduced and repacked.';
const root = join(here, '../../../'), { MeshoptSimplifier: S, MeshoptEncoder: E } = createRequire(join(process.env.NODE_DIR || here, 'x.js'))('meshoptimizer'); await S.ready; await E.ready;
const man = JSON.parse(readFileSync(root + 'atlas/3d/manifest.json', 'utf8')), chunks = {}, chunk = i => chunks[i] ??= (() => { const c = man.chunks[i], b = gunzipSync(readFileSync(root + c.url.slice(1))), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); return { pos: new Float32Array(a, c.pos, c.v * 3), idx: new Uint32Array(a, c.idx, c.i) }; })();
// the parts whose name fits, in millimetres from mid, with shared points joined
export function parts(kindOf, mid) { const all = []; man.parts.forEach((p, i) => { if (i >= 2227) return; const k = kindOf(p[1], man.systems[p[3]].id); if (k < 0) return; const c = chunk(p[5]), at = new Map(), pos = [], idx = [];
  for (let j = p[6]; j < p[6] + p[7]; j++) { const v = c.idx[j], q = [0, 1, 2].map(a => (c.pos[v * 3 + a] - mid[a]) * 1000), key = q.map(x => x.toFixed(2)).join(); if (!at.has(key)) { at.set(key, pos.length / 3); pos.push(...q); } idx.push(at.get(key)); }
  all.push({ name: p[1], k, pos, idx }); }); return all; }
export const extent = list => [0, 1, 2].map(a => list.reduce(([l, u], h) => { for (let i = a; i < h.pos.length; i += 3) { l = Math.min(l, h.pos[i]); u = Math.max(u, h.pos[i]); } return [l, u]; }, [1e9, -1e9]));
export const normals = h => { const n = new Float32Array(h.pos.length); for (let t = 0; t < h.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map(j => h.idx[t + j] * 3), P = h.pos, u = [0, 1, 2].map(j => P[b + j] - P[a + j]), v = [0, 1, 2].map(j => P[c + j] - P[a + j]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let j = 0; j < 3; j++) n[q + j] += x[j]; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; for (let j = 0; j < 3; j++) n[i + j] /= l; } return n; };
// one depth picture: how far along w the nearest surface is at each pixel. blocks(h) says what casts shade; mirror adds the other half; cut(h) leaves out what lies in front of that z
const N = 420, W = 230, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
export function picture(list, w, { blocks = () => true, mirror = false, cut = () => 1e9 } = {}) {
  const u0 = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0], uu = cr(u0, w), ul = Math.hypot(...uu), u = uu.map(x => x / ul), v = cr(w, u), Z = new Float32Array(N * N).fill(-1e9), who = new Int16Array(N * N).fill(-1);
  const proj = (P, i, m = 1) => { const q = [P[i] * m, P[i + 1], P[i + 2]]; return [(dot(q, u) / W + .5) * N, (dot(q, v) / W + .5) * N, dot(q, w)]; };
  list.forEach((h, n) => { if (!blocks(h)) return; const far = cut(h); for (const m of mirror ? [1, -1] : [1]) for (let t = 0; t < h.idx.length; t += 3) { const ia = h.idx[t] * 3, ib = h.idx[t + 1] * 3, ic = h.idx[t + 2] * 3, A = proj(h.pos, ia, m), B = proj(h.pos, ib, m), C = proj(h.pos, ic, m), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - .5)), x1 = Math.min(N - 1, Math.floor(Math.max(A[0], B[0], C[0]) - .5)), y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - .5)), y1 = Math.min(N - 1, Math.floor(Math.max(A[1], B[1], C[1]) - .5));
    for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) { const px = X + .5 - A[0], py = Y + .5 - A[1], b = (px * (C[1] - A[1]) - (C[0] - A[0]) * py) / D, c = ((B[0] - A[0]) * py - px * (B[1] - A[1])) / D; if (b < -.001 || c < -.001 || b + c > 1.001) continue; if (far < 1e9 && h.pos[ia + 2] + b * (h.pos[ib + 2] - h.pos[ia + 2]) + c * (h.pos[ic + 2] - h.pos[ia + 2]) > far) continue; const z = A[2] + b * (B[2] - A[2]) + c * (C[2] - A[2]); if (z > Z[Y * N + X]) { Z[Y * N + X] = z; who[Y * N + X] = n; } } } });
  return (P, i) => { const [X, Y, z] = proj(P, i), k = Math.min(N - 1, Math.max(0, Y | 0)) * N + Math.min(N - 1, Math.max(0, X | 0)); return { open: z > Z[k] - 1.6, who: who[k] }; };
}
// light reaching each point: depth pictures from 160 directions. met = seen from the side or above
export function light(list, o) {
  const DIR = 160, F = () => list.map(h => new Float32Array(h.pos.length / 3)), sum = F(), wt = F(), met = F(), nor = list.map(normals);
  for (let d = 0; d < DIR; d++) { const y = 1 - 2 * (d + .5) / DIR, r = Math.sqrt(1 - y * y), a = d * 2.39996, w = [Math.cos(a) * r, y, Math.sin(a) * r], see = picture(list, w, o);
    list.forEach((h, i) => { for (let q = 0; q < h.pos.length; q += 3) { const f = nor[i][q] * w[0] + nor[i][q + 1] * w[1] + nor[i][q + 2] * w[2]; if (f <= .02) continue; wt[i][q / 3] += f; if (see(h.pos, q).open) { sum[i][q / 3] += f; if (w[1] > -.25) met[i][q / 3] = 1; } } }); }
  return { ao: sum.map((s, i) => s.map((x, q) => wt[i][q] ? x / wt[i][q] : 0)), met };
}
// adds one part to a pack, keeping this share of its triangles
export function reduce(pack, h, tri, ao, keep) { const P = Float32Array.from(h.pos), [out] = S.simplifyWithAttributes(Uint32Array.from(tri), P, 3, Float32Array.from(ao), 1, [.35], null, Math.round(tri.length * keep / 3) * 3, .05, ['Prune']), at = new Map();
  for (const v of out) { if (!at.has(v)) { at.set(v, pack.vert.length); pack.vert.push([h.pos[v * 3], h.pos[v * 3 + 1], h.pos[v * 3 + 2], ao[v]]); } pack.tri.push(at.get(v)); } return out.length / 3; }
// 9 + 10 + 10 bits of position on the grid and 3 bits of light, then the triangles in meshoptimizer's index format
export const word = (p, l, grid, mid) => { const q = (x, m, lo = -1) => { x = Math.round(x); if (x < lo || x > m) throw Error('the mesh does not fit the grid'); return Math.max(0, x); }; return (q((p[0] - mid[0]) / grid, 511, -2 / grid) << 23 | q((p[1] - mid[1]) / grid + 511.5, 1023) << 13 | q((p[2] - mid[2]) / grid + 511.5, 1023) << 3 | q(l, 7)) >>> 0; };
export const b64 = x => Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('base64');
export function packed({ vert, tri }, grid, mid) { const T = Uint32Array.from(tri), [remap, n] = E.reorderMesh(T, true, true), V = new Uint32Array(n); vert.forEach((p, i) => { V[remap[i]] = word(p, Math.sqrt(p[3]) * 7, grid, mid); }); const I = E.encodeIndexBuffer(new Uint8Array(T.buffer), T.length, 4); return { code: `{ t: ${T.length / 3}, v: '${b64(V)}', i: '${b64(I)}' }`, points: n }; }
