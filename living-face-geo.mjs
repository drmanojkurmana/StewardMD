/* The living face, part 1: shape. Reads the packed head, mixes the face shapes, rounds the mesh once (Catmull-Clark) and gives normals. No three.js here. */
export function unpack(buf) {
  const u = new Uint32Array(buf, 0, 2); if (u[0] !== 0x4c464331) throw new Error('not a face file');
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, u[1]))), o = 8 + u[1], K = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array, i1: Int8Array, f4: Float32Array };
  h.b = {}; for (const k in h.a) { const [t, p, n] = h.a[k]; h.b[k] = new K[t](buf.slice(o + p, o + p + n * K[t].BYTES_PER_ELEMENT)); } return h;
}
export function makeShape(M, who) { // M: morphs file, who: person file
  const nv = M.nv, ns = M.ns, base = new Float32Array(nv * 3), P = new Float32Array(nv * 3), q = who.q, W = {}, morphs = {};
  for (let i = 0; i < nv * 3; i++) base[i] = who.b.pos[i] * q;
  M.morphs.forEach(([n, o, c, s]) => { morphs[n] = { o, c, s }; });
  const mi = M.b.mi, md = M.b.md;
  function mix(w) { // w: {shape: amount}
    P.set(base); for (const k in w) { const a = w[k], m = morphs[k]; if (!m || !a) continue; const s = a * m.s; for (let i = m.o, e = m.o + m.c; i < e; i++) { const v = mi[i] * 3, d = i * 3; P[v] += md[d] * s; P[v + 1] += md[d + 1] * s; P[v + 2] += md[d + 2] * s; } } return P;
  }
  /* ---- one Catmull-Clark step on the skin ---- */
  const [f0, nf] = M.parts.skin, F = M.b.face.subarray(f0 * 4, (f0 + nf) * 4), UV = M.b.uv.subarray(f0 * 8, (f0 + nf) * 8), em = new Map(), E = [], FE = new Uint32Array(nf * 4);
  for (let f = 0; f < nf; f++) for (let c = 0; c < 4; c++) { const a = F[f * 4 + c], b = F[f * 4 + (c + 1) % 4], k = a < b ? a * 65536 + b : b * 65536 + a; let e = em.get(k); if (e === undefined) { e = E.length; em.set(k, e); E.push([a, b, f, -1]); } else E[e][3] = f; FE[f * 4 + c] = e; }
  const ne = E.length, Ev = new Uint32Array(ne * 4), nT = ns + ne + nf, S = new Float32Array(nT * 3), N = new Float32Array(nT * 3), val = new Uint8Array(ns), edgeB = new Uint8Array(ne), vb = new Uint8Array(ns);
  E.forEach((e, i) => { Ev[i * 4] = e[0]; Ev[i * 4 + 1] = e[1]; Ev[i * 4 + 2] = e[2]; Ev[i * 4 + 3] = e[3] < 0 ? e[2] : e[3]; val[e[0]]++; val[e[1]]++; if (e[3] < 0) { edgeB[i] = 1; vb[e[0]] = vb[e[1]] = 1; } });
  const fo = (ns + ne) * 3, eo = ns * 3, sumF = new Float32Array(ns * 3), sumE = new Float32Array(ns * 3), sumB = new Float32Array(ns * 3);
  // corners of the rounded mesh: [vertex, edge, middle, edge before] for each corner of each face. A point on a UV seam is drawn twice.
  const nq = nf * 4, Q = new Uint32Array(nq * 4), idOf = [], uvOf = [], first = new Int32Array(nT).fill(-1), more = new Map(), D = new Uint32Array(nq * 4);
  function draw(id, u, v) { const g = first[id], near = (j) => Math.abs(uvOf[j * 2] - u) < 40 && Math.abs(uvOf[j * 2 + 1] - v) < 40; if (g >= 0) { if (near(g)) return g; const l = more.get(id) || []; for (const j of l) if (near(j)) return j; const j = idOf.length; idOf.push(id); uvOf.push(u, v); l.push(j); more.set(id, l); return j; } const j = idOf.length; first[id] = j; idOf.push(id); uvOf.push(u, v); return j; }
  for (let f = 0; f < nf; f++) { const U = (c) => UV[f * 8 + c * 2], Vv = (c) => UV[f * 8 + c * 2 + 1], mu = (U(0) + U(1) + U(2) + U(3)) / 4, mv = (Vv(0) + Vv(1) + Vv(2) + Vv(3)) / 4;
    for (let c = 0; c < 4; c++) { const p = (c + 3) % 4, n = (c + 1) % 4, k = (f * 4 + c) * 4; Q[k] = F[f * 4 + c]; Q[k + 1] = ns + FE[f * 4 + c]; Q[k + 2] = ns + ne + f; Q[k + 3] = ns + FE[f * 4 + p];
      D[k] = draw(Q[k], U(c), Vv(c)); D[k + 1] = draw(Q[k + 1], (U(c) + U(n)) / 2, (Vv(c) + Vv(n)) / 2); D[k + 2] = draw(Q[k + 2], mu, mv); D[k + 3] = draw(Q[k + 3], (U(c) + U(p)) / 2, (Vv(c) + Vv(p)) / 2); } }
  const nd = idOf.length, ids = Uint32Array.from(idOf), uv = new Float32Array(nd * 2), index = new Uint32Array(nq * 6), pos = new Float32Array(nd * 3), nrm = new Float32Array(nd * 3);
  for (let i = 0; i < nd * 2; i++) uv[i] = uvOf[i] / 65535; for (let i = 0; i < nq; i++) { const a = D[i * 4], b = D[i * 4 + 1], c = D[i * 4 + 2], d = D[i * 4 + 3], k = i * 6; index[k] = a; index[k + 1] = b; index[k + 2] = c; index[k + 3] = a; index[k + 4] = c; index[k + 5] = d; }
  function round() {
    sumF.fill(0); sumE.fill(0); sumB.fill(0);
    for (let f = 0; f < nf; f++) { const a = F[f * 4] * 3, b = F[f * 4 + 1] * 3, c = F[f * 4 + 2] * 3, d = F[f * 4 + 3] * 3, o = fo + f * 3; for (let k = 0; k < 3; k++) { const m = (P[a + k] + P[b + k] + P[c + k] + P[d + k]) * 0.25; S[o + k] = m; sumF[a + k] += m; sumF[b + k] += m; sumF[c + k] += m; sumF[d + k] += m; } }
    for (let e = 0; e < ne; e++) { const a = Ev[e * 4] * 3, b = Ev[e * 4 + 1] * 3, g = fo + Ev[e * 4 + 2] * 3, h = fo + Ev[e * 4 + 3] * 3, o = eo + e * 3; for (let k = 0; k < 3; k++) { const m = (P[a + k] + P[b + k]) * 0.5; sumE[a + k] += m; sumE[b + k] += m; if (edgeB[e]) { S[o + k] = m; sumB[a + k] += P[b + k]; sumB[b + k] += P[a + k]; } else S[o + k] = m * 0.5 + (S[g + k] + S[h + k]) * 0.25; } }
    for (let v = 0; v < ns; v++) { const o = v * 3, n = val[v]; if (!n) { S[o] = P[o]; S[o + 1] = P[o + 1]; S[o + 2] = P[o + 2]; continue; } if (vb[v]) for (let k = 0; k < 3; k++) S[o + k] = P[o + k] * 0.75 + sumB[o + k] * 0.125; else { const i = 1 / n; for (let k = 0; k < 3; k++) S[o + k] = (sumF[o + k] * i + 2 * sumE[o + k] * i + (n - 3) * P[o + k]) * i; } }
    N.fill(0);
    for (let i = 0; i < nq; i++) { const a = Q[i * 4] * 3, b = Q[i * 4 + 1] * 3, c = Q[i * 4 + 2] * 3, d = Q[i * 4 + 3] * 3, x = S[c] - S[a], y = S[c + 1] - S[a + 1], z = S[c + 2] - S[a + 2], X = S[d] - S[b], Y = S[d + 1] - S[b + 1], Z = S[d + 2] - S[b + 2], p = y * Z - z * Y, r = z * X - x * Z, s = x * Y - y * X;
      N[a] += p; N[a + 1] += r; N[a + 2] += s; N[b] += p; N[b + 1] += r; N[b + 2] += s; N[c] += p; N[c + 1] += r; N[c + 2] += s; N[d] += p; N[d + 1] += r; N[d + 2] += s; }
    for (let i = 0; i < nT; i++) { const o = i * 3, l = 1 / (Math.hypot(N[o], N[o + 1], N[o + 2]) || 1); N[o] *= l; N[o + 1] *= l; N[o + 2] *= l; }
    for (let i = 0; i < nd; i++) { const s = ids[i] * 3, o = i * 3; pos[o] = S[s]; pos[o + 1] = S[s + 1]; pos[o + 2] = S[s + 2]; nrm[o] = N[s]; nrm[o + 1] = N[s + 1]; nrm[o + 2] = N[s + 2]; }
  }
  // Other parts stay as they are in the file: triangles, their own corners.
  function part(name) { const [a, n] = M.parts[name], v = [], t = [], ix = [], seen = new Map(); for (let f = a; f < a + n; f++) { const c = []; for (let k = 0; k < 4; k++) { const g = M.b.face[f * 4 + k]; if (g === 65535) continue; const u = M.b.uv[f * 8 + k * 2], w = M.b.uv[f * 8 + k * 2 + 1], key = g + '_' + u + '_' + w; let j = seen.get(key); if (j === undefined) { j = v.length; seen.set(key, j); v.push(g); t.push(u / 65535, w / 65535); } c.push(j); } ix.push(c[0], c[1], c[2]); if (c.length > 3) ix.push(c[0], c[2], c[3]); } 
    const nn = v.length, ps = new Float32Array(nn * 3), nr = new Float32Array(nn * 3), acc = new Float32Array(nv * 3); return { uv: Float32Array.from(t), index: Uint32Array.from(ix), pos: ps, nrm: nr, ids: v, fill() { acc.fill(0); for (let i = 0; i < ix.length; i += 3) { const a = v[ix[i]] * 3, b = v[ix[i + 1]] * 3, c = v[ix[i + 2]] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], X = P[c] - P[a], Y = P[c + 1] - P[a + 1], Z = P[c + 2] - P[a + 2], p = y * Z - z * Y, r = z * X - x * Z, s = x * Y - y * X; [a, b, c].forEach((o) => { acc[o] += p; acc[o + 1] += r; acc[o + 2] += s; }); } for (let i = 0; i < nn; i++) { const s = v[i] * 3, o = i * 3, l = 1 / (Math.hypot(acc[s], acc[s + 1], acc[s + 2]) || 1); for (let k = 0; k < 3; k++) { ps[o + k] = P[s + k]; nr[o + k] = acc[s + k] * l; } } } }; }
  return { M, who, base, P, S, N, F, ns, nf, nT, Q, D, ids, uv, index, pos, nrm, mix, round, part, morphs, Ev, ne, first };
}
