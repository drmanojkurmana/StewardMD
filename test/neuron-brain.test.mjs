// Neûron 3D brain: every place of the Lesion Lab can be tapped and lights up, left and right are the patient's, the files ship and are credited.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { NERVES, SITE } from "../neuron-limbs.mjs";
import { CORTEX, LEVELS, OPTIC, PLEXUS, innerPatch, placeAt } from "../neuron-brain.mjs";
const M = createRequire(import.meta.url)("../neuron-models/lesion.js"), J = (f) => JSON.parse(readFileSync(new URL("../neuron/brain/" + f, import.meta.url), "utf8")), src = readFileSync(new URL("../neuron-brain.mjs", import.meta.url), "utf8"), app = readFileSync(new URL("../neuron-lesion.js", import.meta.url), "utf8");
const cuts = J("cuts.json"), glb = (f) => { const b = readFileSync(new URL("../neuron/brain/" + f, import.meta.url)); assert.equal(b.toString("latin1", 0, 4), "glTF", f); return JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))).nodes.map((n) => n.name); };
const spots = (l) => Object.keys(M.SPOTS).filter((k) => M.SPOTS[k].level === l), centre = (P) => { let a = 0, x = 0, z = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const c = P[j][0] * P[i][1] - P[i][0] * P[j][1]; a += c; x += (P[j][0] + P[i][0]) * c; z += (P[j][1] + P[i][1]) * c; } return [x / (3 * a), z / (3 * a)]; };

test("every place on every level exists on the model, and nothing on the model is unknown to the lab", () => {
  assert.deepEqual([...LEVELS].sort(), [...M.LEVELS].sort()); assert.deepEqual([...NERVES].sort(), spots("nerve").sort());
  assert.deepEqual([...new Set(Object.values(CORTEX))].sort(), spots("cortex").sort());
  assert.deepEqual(Object.values(OPTIC).sort(), spots("visual").sort()); assert.deepEqual(Object.values(PLEXUS).sort(), spots("plexus").sort());
  for (const l of ["deep", "midbrain", "pons", "medulla", "cord"]) assert.deepEqual(Object.keys(cuts[l].zones).sort(), spots(l).sort(), l);
  for (const k of spots("root")) assert.ok(src.includes(k === "cauda" ? "spot: 'cauda'" : k === "root-c7" ? "'root-c7'" : "'root-' + r.toLowerCase()"), k);
  const ids = new Set(J("spine.json").plexus.map((q) => q.id)); assert.ok(ids.has(10) && ids.has(11), "both trunks are drawn");
});
test("a tap on a cut finds the place under it, on the patient's side: left is +x", () => {
  for (const l of ["deep", "midbrain", "pons", "medulla", "cord"]) for (const k in cuts[l].zones) {
    const P = cuts[l].zones[k].reduce((a, b) => (b.length > a.length ? b : a)), mid = !!M.SPOTS[k].mid; let [x, z] = centre(P);
    if (k === "cord-hemi") { x = 0.86 * cuts.cord.half; z = cuts.cord.zc + 0.3; } if (k === "cord-complete" || k === "cord-anterior" || k === "one-half") continue;                  // smaller places lie on top of these
    for (const d of mid ? [1] : [1, -1]) { const h = placeAt(cuts[l], d * x, z); assert.ok(h && h.spot === k, `${l} ${k}: ${h && h.spot}`); if (!mid) assert.equal(h.side, d > 0 ? "L" : "R", k); }
  }
  assert.equal(placeAt(cuts.midbrain, 99, 99), null); const g = placeAt(cuts.pons, 3.6, centre(cuts.pons.zones["one-half"][0])[1]); assert.equal(g.spot, "one-half");
});
test("the anatomy of the cuts: the capsule beside the thalamus, the lateral medulla outside the medial, the ventral pons in front", () => {
  const c = (l, k) => centre(cuts[l].zones[k].reduce((a, b) => (b.length > a.length ? b : a)));
  assert.ok(c("deep", "capsule")[0] > c("deep", "thalamus")[0]); assert.ok(c("medulla", "medulla-lateral")[0] > c("medulla", "medulla-medial")[0] + 3); assert.ok(c("medulla", "medulla-lateral")[1] < c("medulla", "medulla-medial")[1], "and behind it");
  assert.ok(c("pons", "pons-ventral")[1] > c("pons", "one-half")[1] + 5); assert.ok(Math.abs(c("pons", "mlf")[0]) < 2.5, "the MLF hugs the midline"); for (const l in cuts) for (const k in cuts[l].zones) if (!M.SPOTS[k].mid) assert.ok(c(l, k)[0] > 0, k + " is written for the left");
  const s = J("spine.json"); assert.ok(s.neck.roots.C7[1] > s.neck.bones.C7, "the C7 root leaves above its vertebra"); assert.ok(s.loin.roots.L5[1] < s.loin.bones.L5, "the L5 root below");
});
test("the files are there, small enough for a phone, and credited; the lab can fall back to the drawing", () => {
  for (const k of ["cortex", "cerebellum", "stem", "arteries", "basilar", "nerves", "optic"]) assert.ok(glb("brain-1.glb").includes(k), k); for (const k of ["neck", "loin", "shoulder", "limbart"]) assert.ok(glb("spine-1.glb").includes(k), k);
  for (const l of LEVELS) assert.ok(existsSync(new URL(`../neuron/brain/thumb-${l}.webp`, import.meta.url)), l); let b = 0; for (const f of ["brain-1.glb", "spine-1.glb", "fibres.json", "spine.json", "cuts.json", ...["deep", "midbrain", "pons", "medulla", "cord"].map((l) => `cut-${l}.webp`)]) b += statSync(new URL("../neuron/brain/" + f, import.meta.url)).size; assert.ok(b < 1.8e6, b + " bytes");
  assert.match(readFileSync(new URL("../neuron/brain/CREDITS.md", import.meta.url), "utf8"), /Z-Anatomy[\s\S]*CC BY-SA 4\.0/); assert.match(app, /adapted from Z-Anatomy and BodyParts3D, CC BY-SA 4\.0/);
  assert.ok(/smd_neuron_brain"\) !== "0"/.test(app) && /classList\.add\("flat"\)/.test(app)); assert.ok(!/[\u2013\u2014]/.test(src));
});
test("the people of the labs are in the app: every face shape and joint of the whole file, two outfits, a still, a palate for each side, the stool and the hammer", () => {
  const F = (f) => new URL("../neuron/people/" + f, import.meta.url), read = (u) => { const b = readFileSync(u); return JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))); }, bones = (j) => j.skins.flatMap((k) => k.joints.map((i) => j.nodes[i].name)), shapes = (j) => j.meshes.find((m) => m.name === "base").extras.targetNames;
  for (const w of ["man", "woman"]) { const a = read(F(w + ".glb")), full = read(new URL(`../patient/${w}-exam-1.glb`, import.meta.url)); assert.deepEqual([...new Set(bones(a))].sort(), [...new Set(bones(full))].sort(), w + " joints"); assert.deepEqual(shapes(a), shapes(full), w + " shapes"); assert.ok(statSync(F(w + ".glb")).size < 1.5e6, w);
    for (const g of ["wear-shorts", "wear-tee", "wear-trousers"]) assert.ok(a.meshes.some((m) => m.name === g), w + " " + g); assert.ok(a.meshes.find((m) => m.name === "base").primitives[0].attributes.COLOR_0 != null, "the shade in the folds is baked in"); }
  for (const f of ["man2-skin.webp", "derm.webp", "face-man.webp", "face-man2.webp", "face-woman.webp", "palate-0.webp", "palate-R.webp", "palate-L.webp"]) assert.ok(statSync(F(f)).size > 3000, f);
  const p = read(F("props.glb")).nodes.map((n) => n.name); for (const k of ["stool-vinyl", "stool-chrome", "stool-dark", "hammer-rubber", "hammer-metal", "hammer-grip"]) assert.ok(p.includes(k), k);
});
test("single nerves: each lesion sits where it should on the nerve, and the file of the dissected body is there", () => {
  assert.deepEqual([...NERVES].sort(), Object.keys(SITE).sort()); const y = (k) => SITE[k][1];
  assert.ok(y("radial") > y("ulnar") && y("ulnar") > y("median"), "spiral groove, then elbow, then wrist"); assert.ok(SITE.radial[2] < -20 && SITE.ulnar[2] < -20 && SITE.median[2] > 10, "the first two lie behind the bone, the median in front of the wrist"); assert.ok(y("peroneal") > 350 && y("peroneal") < 430 && SITE.peroneal[0] > 100, "the neck of the fibula, on the outer side"); for (const k of NERVES) assert.ok(SITE[k][0] > 0, k + " is written for the left");
  assert.ok(glb("limbs-1.glb").length >= 1); assert.ok(statSync(new URL("../neuron/brain/limbs-1.glb", import.meta.url)).size < 1.4e6); const py = readFileSync(new URL("../tools/neuron-limbs.py", import.meta.url), "utf8"); assert.ok(py.includes("('" + NERVES.join("', '") + "')"), "the tool numbers the nerves in the same order");
});
test("the cortex by its own numbers: each territory in its place, none on the hidden inner cut face", async () => {
  const { MeshoptDecoder: M } = await import("../vendor/three/addons/libs/meshopt_decoder.module.js"); await M.ready;
  const b = readFileSync(new URL("../neuron/brain/brain-1.glb", import.meta.url)), n = b.readUInt32LE(12), g = JSON.parse(b.toString("utf8", 20, 20 + n)), B = b.subarray(28 + n), nd = g.nodes.find((x) => x.name === "cortex"), pr = g.meshes[nd.mesh].primitives[0];
  const read = (i) => { const a = g.accessors[i], e = g.bufferViews[a.bufferView].extensions.EXT_meshopt_compression, out = new Uint8Array(e.count * e.byteStride); M.decodeGltfBuffer(out, e.count, e.byteStride, new Uint8Array(B.buffer, B.byteOffset + (e.byteOffset || 0), e.byteLength), e.mode, e.filter); return { v: new DataView(out.buffer), s: e.byteStride, n: a.count }; };
  const P = read(pr.attributes.POSITION), C = read(pr.attributes.COLOR_0), sum = {}; let patch = 0;
  for (let i = 0; i < P.n; i++) {
    const p = [0, 1, 2].map((k) => P.v.getInt16(i * P.s + k * 2, true) / 32767 * nd.scale[k] + nd.translation[k]), v = { x: p[0], y: p[1], z: p[2] }; let id = C.v.getUint8(i * C.s + 3);
    if (id === 2 && innerPatch(v)) { patch++; id = 0; }
    if (id === 2) assert.ok(v.x > 10, `outer territory at x ${v.x.toFixed(1)}`);
    const q = sum[id] = sum[id] || [0, 0, 0, 0]; q[0]++; for (let k = 0; k < 3; k++) q[k + 1] += p[k];
  }
  const c = (id) => sum[id].slice(1).map((x) => x / sum[id][0]); assert.equal(patch, 507);
  assert.ok(c(1)[0] < 12 && c(2)[0] > 25, "anterior artery inside, middle outside"); assert.ok(c(2)[2] > c(3)[2] && c(3)[2] > c(5)[2], "frontal, parietal, occipital from front to back"); assert.ok(c(4)[1] < c(2)[1] - 15, "temporal below");
});

test("the brachial plexus is joined as in life: cords to nerves, roots to trunks, the median nerve in front of the artery", () => {
  const L = J("spine.json").plexus, one = (n) => L.find((q) => q.n === n), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), first = (q) => q.p[0], last = (q) => q.p[q.p.length - 1];
  const post = one("Posterior_cord_of_brachial_plexus"), lateral = last(one("Anterior_division_of_superior_trunk_of_brachial_plexus")), medial = last(one("Anterior_division_of_inferior_trunk_of_brachial_plexus")), joins = (n, a) => assert.ok(d(first(one(n)), a) < 1.5, n + " starts " + first(one(n)));
  for (const w of ["superior", "middle", "inferior"]) assert.ok(d(last(one("Posterior_division_of_" + w + "_trunk_of_brachial_plexus")), first(post)) < 1.5, w + ": its posterior division reaches the posterior cord");
  assert.ok(d(last(one("Anterior_division_of_middle_trunk_of_brachial_plexus")), lateral) < 1.5, "C7 gives to the lateral cord");
  joins("Axillary_nerve", last(post)); joins("Radial_nerve", last(post)); joins("Musculocutaneous_nerve", lateral); joins("Ulnar_nerve", medial); joins("Lateral_root_of_median_nerve", lateral); joins("Medial_root_of_median_nerve", medial);
  const M = first(one("Median_nerve")); for (const s of ["Lateral", "Medial"]) assert.ok(d(last(one(s + "_root_of_median_nerve")), M) < 0.1, s + " root reaches the median nerve"); assert.ok(M[2] > -1.7 + 3.5, "they meet in front of the axillary artery");
  const T = ["Superior", "Middle", "Inferior"].map((w) => first(one(w + "_trunk_of_brachial_plexus"))), R = L.filter((q) => q.n.startsWith("Roots")), into = T.map((t) => R.filter((q) => d(last(q), t) < 0.1).length); assert.deepEqual(into, [2, 1, 2], "C5 and C6, C7, C8 and T1");
});
