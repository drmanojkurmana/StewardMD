// 3D Anatomy: names against places. Left is +x, up is +y, front is +z (metres).
// Run: node --test test/atlas3d-sides.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
const man = JSON.parse(readFileSync(new URL("../atlas/3d/manifest.json", import.meta.url), "utf8")), P = man.parts, mid = (p, a) => (p[8][a] + p[8][a + 3]) / 2;
// These cross the midline or belong to a one-sided organ: the name says whose branch or lobe it is, not where it lies.
const FREE = /lobe|segment|liver|colic|ventric|atri|coronary|gastr|hepatic|heart|bronch|marginal|colon|crus|cusp|leaflet|mesenter|flexure|brachioceph|duct|valve|aort|pulmon|lymph|omental|testicular|ovarian|carotid|subclav|conus artery|portal vein|vagus/i;
test("every paired part lies on the side it is named for", () => {
  let n = 0; const wrong = [];
  for (const p of P) { const m = /\b(left|right)\b/i.exec(p[1]); if (!m || FREE.test(p[1])) continue; n++; const x = mid(p, 0); if (Math.abs(x) > 0.004 && x > 0 !== (m[1].toLowerCase() === "left")) wrong.push(`${p[0]} ${p[1]} at ${(x * 100).toFixed(1)} cm`); }
  assert.ok(n > 3500, String(n)); assert.deepEqual(wrong, []);
});
test("a part and the concept of its own name agree after the corrections", () => {
  for (const id of ["FJ1469", "FJ1469M", "FJ2190", "FJ3493", "FJ3589", "FJ1735", "FJ1736", "FJ2742", "FJ2754"]) { const i = P.findIndex((p) => p[0] === id), c = man.concepts.find((q) => q[0] === P[i][2]); assert.ok(c && c[2].includes(i) && c[1].toLowerCase() === P[i][1].toLowerCase(), id); }
});
test("vertebrae and ribs stand in order, organs beside, before and behind each other as they should", () => {
  const f = (rx) => P.find((p) => rx.test(p[1])), N = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"];
  for (const [t, k] of [["^# thoracic vertebra$", 12], ["^# lumbar vertebra$", 5], ["^Left # rib$", 12]]) { const y = N.slice(0, k).map((n) => mid(f(new RegExp(t.replace("#", n), "i")), 1)); assert.deepEqual(y, y.slice().sort((a, b) => b - a), t); }
  const is = (a, b, ax) => assert.ok(mid(f(a), ax) > mid(f(b), ax), `${a} ${b}`);
  is(/^spleen$/i, /^liver/i, 0); is(/^left kidney/i, /^right kidney/i, 1); is(/^left radius$/i, /^left ulna$/i, 0); is(/^left fibula$/i, /^left tibia$/i, 0); is(/^left patella$/i, /^left femur$/i, 2); is(/^urinary bladder/i, /^rectum/i, 2);
});
test("what the source calls a muscle is filed, layered and coloured as one; gums and fascia are not bone", () => {
  const S = man.systems.map((s) => s.id), muscle = man.concepts.find((c) => c[0] === "FMA5022")[2].filter((i) => !P[i][10]);
  assert.ok(muscle.length > 300); assert.deepEqual(muscle.filter((i) => S[P[i][3]] !== "muscular").map((i) => P[i][1]), []);
  assert.deepEqual(P.filter((p) => !p[10] && S[p[3]] === "skeletal" && /tract|gingiva|tibialis|fibularis|scapularis|levator/i.test(p[1])).map((p) => p[1]), []);
  assert.deepEqual(P.filter((p) => !p[10] && /^hepatovenous segment/i.test(p[1])).map((p) => S[p[3]]), Array(9).fill("digestive")); // pieces of liver
  assert.deepEqual(P.filter((p) => !p[10] && /papillary muscle/i.test(p[1]) && S[p[3]] !== "cardiac").map((p) => p[1]), []);
  const vessel = /\b(vein|veins|venous|vena|sinus|artery|arteries|arteria|aorta|trunk|arch|arterial)\b/i;
  assert.deepEqual(P.filter((p) => !p[10] && /arterial|venous/.test(S[p[3]]) && !vessel.test(p[1])).map((p) => p[1]), []); // nothing but vessels in the vessel layers
  assert.ok(man.canon.LOWER_LIMB.parts.every((i) => S[P[i][3]] === "skeletal"));
});
test("a vessel is coloured as a vessel, whatever organ it is named after", () => {
  const A = createRequire(import.meta.url)("../atlas3d.js"), S = man.systems.map((s) => s.id), k = (n, s) => A.kindOfPart(n, s);
  const ref = P.filter((p) => p[10] !== 3 && !/pulmonary (trunk|arter|vein)/i.test(p[1]));
  assert.deepEqual(ref.filter((p) => S[p[3]] === "arterial" && k(p[1], "arterial") !== "artery").map((p) => p[1]), []);
  assert.deepEqual(ref.filter((p) => S[p[3]] === "venous" && k(p[1], "venous") !== "vein").map((p) => p[1]), []);
  assert.deepEqual([k("Pulmonary trunk", "arterial"), k("Left superior pulmonary vein", "venous"), k("Hepatovenous segment VII", "digestive"), k("Pons", "nervous"), k("Left testis", "reproductive"), k("Left adrenal gland", "endocrine"), k("Thyroid gland", "endocrine"), k("Thyroid cartilage", "skeletal")], ["vein", "artery", "liver", "white", "testis", "gland", "thyroid", "cartilage"]);
});
test("in every model file, full and light, each triangle goes to the layer of its part", () => {
  const A = createRequire(import.meta.url)("../atlas3d.js"), D = A.parseManifest(man), S = man.systems.map((s) => s.id);
  const sets = { full: man.chunks, "light reference": man.lod.chunks.map((c) => ({ ...c, lod: true })), "light atlas": man.atlas.lod.chunks.map((c) => ({ ...c, src: 3, lod: true })) };
  const moved = new Set(P.map((p, i) => i).filter((i) => S[P[i][3]] !== man.chunks[P[i][5]].system)); assert.ok(moved.size > 100);
  for (const name in sets) {
    const seen = new Set();
    for (const c of sets[name]) {
      const f = new URL(".." + c.url, import.meta.url); if (!existsSync(f)) continue;                     // on the media host only
      const raw = gunzipSync(readFileSync(f)), b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), idx = new Uint32Array(b, c.idx, c.i), pid = new Uint16Array(b, c.pid, c.v);
      const strangers = new Set(); for (let t = 0; t < idx.length; t += 3) { const i = pid[idx[t]], s = S[P[i][3]]; if (s !== c.system) { strangers.add(s); seen.add(i); } }
      const known = A.guestsOf(D, c); for (const s of strangers) assert.ok(known[s], `${name} ${c.id} holds ${s}`);
      if (!strangers.size) continue;
      const cut = A.splitGuests(idx, pid, D, c.system); assert.deepEqual(Object.keys(cut.guests).sort(), [...strangers].sort());
      assert.equal(cut.own.length + Object.values(cut.guests).reduce((n, g) => n + g.length, 0), c.i, "no triangle lost"); assert.ok(cut.own.every((v) => S[P[pid[v]][3]] === c.system));
      for (const g in cut.guests) assert.ok(cut.guests[g].every((v) => S[P[pid[v]][3]] === g));
    }
    const want = [...moved].filter((i) => (name === "full" ? true : name === "light atlas" ? P[i][10] === 3 : !P[i][10]));
    assert.deepEqual(want.filter((i) => !seen.has(i)).map((i) => P[i][1]), [], name);                      // every refiled part was met, so nothing was checked for nothing
  }
});
test("the atlas body: bowel is digestive, glands are glands, no editing marks in the names", () => {
  const A = createRequire(import.meta.url)("../atlas3d.js"), S = man.systems.map((s) => s.id), Z = P.filter((p) => p[10] === 3), of = (rx) => [...new Set(Z.filter((p) => rx.test(p[1])).map((p) => S[p[3]]))].join();
  assert.equal(of(/colon$|^duodenum|^jejunum|^vermiform|^gallbladder|^stomach/i), "digestive"); assert.equal(of(/^suprarenal gland|hypophysis|^pineal/i), "endocrine"); assert.equal(of(/^cornea|^lens|^sclera|^cochlea\b|^lacrimal gland/i), "sensory");
  assert.equal(of(/^testis|^prostate|^ejaculatory/i), "reproductive"); assert.equal(of(/^kidney|^ureter|^urinary/i), "urinary");
  assert.deepEqual(Z.filter((p) => /[*?]|'$|\/\/|^\s|\s$/.test(p[1]) || !p[1]).map((p) => p[1]), []);
  assert.deepEqual(["Spleen", "Hypoglossal nerve (XII) (left)", "Urinary bladder", "Testis (left)", "Lower first molar tooth (left)", "Femur (left)"].map(A.atlasKind), ["spleen", "nerve", "stomach", "testis", "tooth", null]);
});
