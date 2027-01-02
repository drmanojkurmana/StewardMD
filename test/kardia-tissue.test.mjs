// The Probe Lab's living tissue (kardia/probelab/kardia-tissue.js): its data must match the lab's own meshes corner for corner, and the lab's files stay untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const P = new URL("../kardia/probelab/", import.meta.url), J = JSON.parse(readFileSync(new URL("assets/anatomy.json", P), "utf8"));
const b = gunzipSync(readFileSync(new URL("kardia-tissue.bin.gz", P))), n = b.readUInt32LE(0), H = JSON.parse(b.subarray(4, 4 + n).toString()), D = b.subarray(4 + n);

test("one byte each of light, fat and hollow for every corner of every mesh but the skin", () => {
  const by = new Map(H.meshes.map((m) => [m[0], m]));
  for (const t of J.meshes) {
    if (t.layer === "skin") { assert.ok(!by.has(t.name)); continue; }
    const m = by.get(t.name); assert.ok(m, t.name); assert.equal(m[2], t.positionCount / 3, t.name);
    const a = D.subarray(m[1], m[1] + m[2] * 3); assert.equal(a.length, m[2] * 3); let top = 0; for (let i = 0; i < a.length; i += 3) top = Math.max(top, a[i]);
    if (m[2] > 60) assert.ok(top > 60, t.name + " is lit somewhere");
  }
});
test("fat lies on the outside of the chambers only", () => {
  for (const [name, o, c] of H.meshes) { let f = 0; for (let i = 1; i < c * 3; i += 3) f = Math.max(f, D[o + i]); if (/ventricle$|cardiac_atrium$/.test(name)) assert.ok(f > 120, name); else if (!/septum/.test(name)) assert.equal(f, 0, name); }
});
test("coronary branches: whole triangles, inside the chest, on this heart", () => {
  assert.deepEqual(H.extra.map((e) => e[0]), ["coronary", "vein"]);
  for (const [, vo, vc, io, ic, lo] of H.extra) {
    assert.ok(vc < 65536 && ic % 3 === 0 && ic > 3000);
    for (let i = 0; i < ic; i++) assert.ok(D.readUInt16LE(io + i * 2) < vc);
    for (let i = 0; i < vc; i++) { const x = D.readFloatLE(vo + i * 12), y = D.readFloatLE(vo + i * 12 + 4), z = D.readFloatLE(vo + i * 12 + 8); assert.ok(x > -0.06 && x < 0.1 && y > 0.4 && y < 0.54 && z > -0.04 && z < 0.11, [x, y, z].join()); }
    assert.ok(lo + vc * 3 <= D.length);
  }
});
test("loaded before the lab, from outside its bundles", () => {
  const h = readFileSync(new URL("index.html", P), "utf8"), a = h.indexOf("./kardia-tissue.js"), l = h.indexOf("./assets/lab-");
  assert.ok(a > 0 && a < l);
  const s = readFileSync(new URL("kardia-tissue.js", P), "utf8"); assert.match(s, /from "\.\/assets\/three-CdB6aHrF\.js"/); assert.match(h + readFileSync(new URL("assets/main-DSPuDhWP.js", P), "utf8"), /three-CdB6aHrF\.js/);
});
test("AngioLAB: light and fat for both sizes of its heart, corner for corner", () => {
  const A = new URL("../kardia/angiolab/", import.meta.url), a = gunzipSync(readFileSync(new URL("kardia-tissue.bin.gz", A))), k = a.readUInt32LE(0), h = JSON.parse(a.subarray(4, 4 + k).toString()), d = a.subarray(4 + k), have = new Map(h.meshes.map((m) => [m[0], m]));
  for (const f of ["heart", "heart-lite"]) {
    const g = readFileSync(new URL("anatomy/" + f + ".glb", A)), j = JSON.parse(g.subarray(20, 20 + g.readUInt32LE(12)).toString());
    for (const nd of j.nodes) { if (nd.mesh === undefined) continue; const n = j.accessors[j.meshes[nd.mesh].primitives[0].attributes.POSITION].count, m = have.get(nd.name + ":" + n); assert.ok(m, f + " " + nd.name);
      let lit = 0, jump = 0; for (let i = 0; i < n; i++) { const v = d[m[1] + i * 3]; if (v > 60) lit++; if (i && Math.abs(v - d[m[1] + i * 3 - 3]) > 150) jump++; } assert.ok(lit > n * 0.3, nd.name + " is lit"); assert.ok(jump < n * 0.12, nd.name + " is smooth, not scrambled"); }
  }
  const p = readFileSync(new URL("index.html", A), "utf8"); assert.ok(p.indexOf("./kardia-tissue.js") > 0 && p.indexOf("./kardia-tissue.js") < p.indexOf("assets/index-"));
});
test("AngioLAB room: every part whole, on a group the lab moves, lit, and the patient under the drape", () => {
  const A = new URL("../kardia/angiolab/", import.meta.url), a = gunzipSync(readFileSync(new URL("kardia-room.bin.gz", A))), k = a.readUInt32LE(0), parts = JSON.parse(a.subarray(4, 4 + k).toString()), d = a.subarray(4 + k), names = parts.map((p) => p[0]);
  for (const n of ["C", "telescope", "housing", "panel", "tube", "collimator", "column", "mattress", "drape", "cap", "patient", "floor"]) assert.ok(names.includes(n), n);
  const box = {}; let tri = 0;
  for (const [n, on, mat, nv, ni, unit, po, io, ao, uo] of parts) {
    assert.ok(["root", "bed", "prop", "orb", "car", "det", "tube"].includes(on), n); assert.ok(nv < 65536 && ni % 3 === 0); tri += ni / 3;
    for (let i = 0; i < ni; i += 7) assert.ok(d.readUInt16LE(io + i * 2) < nv, n); let top = 0; for (let i = 0; i < nv; i++) top = Math.max(top, d[ao + i]); assert.ok(top > 90, n + " is lit"); assert.equal(uo >= 0, mat === "skin");
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < nv * 3; i++) { const v = d.readInt16LE(po + i * 2) * unit; lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); } box[n] = [lo, hi];
  }
  assert.ok(tri < 90000); const [lo, hi] = box.patient; assert.ok(hi[1] > 390 && hi[1] < 450 && lo[2] > -165 && hi[2] < 130, "the patient lies with the heart at 0"); assert.ok(box.telescope[0][2] === -0.5 && box.telescope[1][2] === 0.5);
  assert.match(readFileSync(new URL("kardia-tissue.js", A), "utf8"), /another room/);
});
