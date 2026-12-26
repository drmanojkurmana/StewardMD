// Unpacks a mesh baked by bake-brain.mjs or bake-heart.mjs. Triangles are in meshoptimizer's index format 1 (MIT, Arseny Kapoulkine).
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export function triangles(s, count) {
  const src = bytes(s), out = new Uint32Array(count * 3), E = new Uint32Array(32), V = new Uint32Array(16), aux = src.length - 16; let d = 1 + count, e = 0, w = 0, next = 0, last = 0, o = 0;
  const leb = () => { let n = 0; for (let i = 0; ; i += 7) { const b = src[d++]; n |= (b & 127) << i; if (b < 128) return n; } }, far = () => { const v = leb(); return last += v & 1 ? ~(v >>> 1) : v >>> 1; };
  const pv = x => { V[w] = x; w = w + 1 & 15; return x; }, rv = k => V[w - 1 - k & 15], pe = (a, b) => { E[e] = a; E[e + 1] = b; e = e + 2 & 31; };
  for (let i = 0; i < count; i++) { const code = src[1 + i], h = code >> 4, l = code & 15; let a, b, c;
    if (h < 15) { a = E[e - 1 - (h * 2) & 31]; b = E[e - 2 - (h * 2) & 31]; c = !l ? pv(next++) : l < 13 ? rv(l) : pv(l === 13 ? --last : l === 14 ? ++last : far()); pe(b, c); pe(c, a); }
    else { const x = l < 14 ? src[aux + l] : src[d++], y = x >> 4, z = x & 15; if (l > 13 && !x) next = 0; a = l < 15 ? next++ : far(); b = !y ? next++ : l > 13 && y === 15 ? far() : rv(y - 1); c = !z ? next++ : l > 13 && z === 15 ? far() : rv(z - 1); pv(a); if (!y || l > 13 && y === 15) pv(b); if (!z || l > 13 && z === 15) pv(c); pe(a, b); pe(b, c); pe(c, a); }
    out[o++] = a; out[o++] = b; out[o++] = c; }
  return out;
}
// positions in millimetres from the middle (x to the patient's left, y up, z to the front) and the light at each point, 0 to 1
export function points(s, grid) { const u = new Uint32Array(bytes(s).buffer), n = u.length, p = new Float32Array(n * 3), l = new Float32Array(n); for (let i = 0; i < n; i++) { const v = u[i]; p[i * 3] = (v >>> 23) * grid; p[i * 3 + 1] = ((v >>> 13 & 1023) - 511.5) * grid; p[i * 3 + 2] = ((v >>> 3 & 1023) - 511.5) * grid; l[i] = ((v & 7) / 7) ** 2; } return { p, l }; }
// smooth normals for n points. Reducing the mesh left flat facets: share each normal with its neighbours, but never across a sharp fold
export function normals(P, X, n) {
  const N = new Float32Array(n * 3), m = X.length;
  for (let i = 0; i < m; i += 3) { const a = X[i] * 3, b = X[i + 1] * 3, q = X[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[q] - P[a], vy = P[q + 1] - P[a + 1], vz = P[q + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[b] += x; N[q] += x; N[a + 1] += y; N[b + 1] += y; N[q + 1] += y; N[a + 2] += z; N[b + 2] += z; N[q + 2] += z; }
  const unit = () => { for (let i = 0; i < n * 3; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; } }; unit();
  for (let r = 0; r < 2; r++) { const F = N.slice(); for (let i = 0; i < m; i++) { const a = X[i] * 3, b = X[i % 3 === 2 ? i - 2 : i + 1] * 3, w = Math.min(1, Math.max(0, (F[a] * F[b] + F[a + 1] * F[b + 1] + F[a + 2] * F[b + 2]) * 2 - .9)) * .5; if (!w) continue; N[a] += F[b] * w; N[a + 1] += F[b + 1] * w; N[a + 2] += F[b + 2] * w; N[b] += F[a] * w; N[b + 1] += F[a + 1] * w; N[b + 2] += F[a + 2] * w; } unit(); }
  return N;
}
