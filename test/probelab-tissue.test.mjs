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
