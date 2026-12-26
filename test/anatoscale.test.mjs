// AnatoScale integrity and pure parser unit tests.
// Run: node --test test/anatoscale.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseNodeName,
  parseGlb,
  decodeMolMesh,
  mitoOffsetFor,
  buildSearchIndex,
  validateManifest
} from "../anatoscale.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const AS_DIR = join(ROOT, "atlas", "anatoscale");
const manifest = JSON.parse(readFileSync(join(AS_DIR, "manifest.json"), "utf8"));
const CREDIT_ANATOMY = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan";

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function loadPack(entry) {
  const rel = entry.url.replace(/^\/atlas\/anatoscale\//, "");
  const p = join(AS_DIR, rel);
  assert.ok(existsSync(p), `Missing pack file: ${rel}`);
  const gz = readFileSync(p);
  assert.equal(gz.length, entry.gzBytes, `gzBytes mismatch for ${entry.id}`);
  assert.equal(sha256(gz), entry.sha256, `sha256 mismatch for ${entry.id}`);
  const raw = gunzipSync(gz);
  assert.equal(raw.length, entry.rawBytes, `rawBytes mismatch for ${entry.id}`);
  return raw;
}

test("manifest schema and 201 muscle names", () => {
  assert.deepEqual(validateManifest(manifest), []);
  assert.equal(manifest.muscleNames.length, 201);
  assert.ok(manifest.muscleNames.every((n) => typeof n === "string" && n.trim().length > 0));
});

test("all 26 packs exist with matching SHA-256 and raw/gz sizes", () => {
  const all = [...manifest.wholeBody, ...manifest.organs, ...manifest.molecules];
  assert.equal(all.length, 26);
  for (const entry of all) {
    loadPack(entry);
  }
});

test("all organ ctLinks resolve to real atlas modules, structures, and slices", () => {
  for (const organ of manifest.organs) {
    assert.ok(Array.isArray(organ.ctLinks) && organ.ctLinks.length > 0, `organ ${organ.id} has ctLinks`);
    for (const link of organ.ctLinks) {
      const p = join(ROOT, "atlas", link.module, "atlas.json");
      assert.ok(existsSync(p), `Missing atlas.json for ${link.module}`);
      const atlas = JSON.parse(readFileSync(p, "utf8"));
      assert.ok(atlas.structures[link.sid], `Missing structure ${link.sid} in ${link.module}`);
      const slice = atlas.slices.find((s) => s.i === link.slice);
      assert.ok(slice, `Missing slice ${link.slice} in ${link.module}`);
      assert.ok((slice.pins || []).some((pin) => pin.s === link.sid), `Slice ${link.slice} in ${link.module} does not pin ${link.sid}`);
    }
  }
});

test("GLB parser decodes body, brain, heart, muscles (_MID 0..200), and organ", () => {
  const targetIds = [
    ["wholeBody", "body"],
    ["organs", "brain"],
    ["organs", "heart"],
    ["wholeBody", "muscles"],
    ["organs", "organ"]
  ];

  for (const [group, id] of targetIds) {
    const entry = manifest[group].find((x) => x.id === id);
    assert.ok(entry, `Found ${id}`);
    const raw = loadPack(entry);
    const parsed = parseGlb(raw);
    assert.ok(parsed.nodes.length > 0, `${id} has nodes`);

    let minY = Infinity;
    let maxY = -Infinity;
    for (const node of parsed.nodes) {
      assert.ok(node.positions.length > 0 && node.positions.length % 3 === 0, `${id}/${node.name} positions`);
      for (let i = 0; i < node.positions.length; i++) {
        assert.ok(Number.isFinite(node.positions[i]), `${id}/${node.name} finite position`);
      }
      for (let i = 1; i < node.positions.length; i += 3) {
        if (node.positions[i] < minY) minY = node.positions[i];
        if (node.positions[i] > maxY) maxY = node.positions[i];
      }
      if (id === "muscles") {
        assert.ok(node.mid && node.mid.length === node.positions.length / 3, "muscles has _MID attribute");
        let minM = Infinity;
        let maxM = -Infinity;
        for (let i = 0; i < node.mid.length; i++) {
          const v = node.mid[i];
          if (v < minM) minM = v;
          if (v > maxM) maxM = v;
        }
        assert.ok(minM >= 0 && maxM <= 200, `_MID range valid: ${minM}..${maxM}`);
      }
    }
    assert.ok(maxY > minY, `${id} has vertical extent`);
  }
});

test("node name parser maps clinical labels and FMA IDs", () => {
  const r1 = parseNodeName("rul|R|FMA7333");
  assert.equal(r1.key, "rul");
  assert.equal(r1.side, "R");
  assert.equal(r1.fma, "FMA7333");
  assert.equal(r1.label, "Right upper lobe");

  const r2 = parseNodeName("coronaryArteries|M|FMA3802");
  assert.equal(r2.label, "Coronary arteries");
  assert.equal(r2.fma, "FMA3802");
});

test("molecule decoder handles all 16 JSON files including special variants", () => {
  assert.equal(manifest.molecules.length, 16);
  for (const entry of manifest.molecules) {
    const raw = loadPack(entry);
    const data = JSON.parse(raw.toString("utf8"));

    if (entry.id === "gabapentin") {
      assert.ok(Array.isArray(data.cut) && data.cut.length === 3);
      assert.ok(Array.isArray(data.whole) && data.whole.length === 3);
      for (const part of data.cut) {
        const d = decodeMolMesh(part);
        assert.ok(d.positions.length > 0 && d.indices.length > 0);
      }
    } else if (entry.id === "oct1") {
      assert.ok(data.inward && data.outward && data.inwardCut && data.outwardCut);
      assert.ok(decodeMolMesh(data.outwardCut).triCount > 0);
      assert.ok(decodeMolMesh(data.inwardCut).triCount > 0);
    } else if (entry.id === "mito") {
      const keys = Object.keys(data.proteins);
      assert.equal(keys.length, 8);
      for (const k of keys) {
        const d = decodeMolMesh(data.proteins[k]);
        assert.ok(d.triCount > 0);
      }
      assert.deepEqual(mitoOffsetFor("c1"), [-16, 0, 0]);
      assert.deepEqual(mitoOffsetFor("cytc"), [-13.15, -6.2, -2.23]);
      assert.deepEqual(mitoOffsetFor("c2"), [8, 0, 0]);
      assert.deepEqual(mitoOffsetFor("f1"), [22, 0, 0]);
    } else if (entry.id === "nucleosome-1kx5") {
      const keys = Object.keys(data.atoms);
      assert.deepEqual(keys.sort(), ["dna", "h2a", "h2b", "h3", "h4", "tails"]);
      let totalAtoms = 0;
      for (const k of keys) {
        assert.equal(data.atoms[k].length % 4, 0);
        totalAtoms += data.atoms[k].length / 4;
      }
      assert.equal(totalAtoms, 13607);
    } else {
      assert.ok(data.whole, `${entry.id} has whole`);
      const d = decodeMolMesh(data.cut || data.whole);
      assert.ok(d.triCount > 0);
      for (let i = 0; i < d.positions.length; i++) {
        assert.ok(Number.isFinite(d.positions[i]), `${entry.id} finite vertex`);
      }
    }
  }
});

test("unified search index covers organs, parts, and 201 muscles (no Mol section)", () => {
  const idx = buildSearchIndex(manifest);
  assert.equal(idx.filter((x) => x.kind === "Organ").length, 6);
  assert.equal(idx.filter((x) => x.kind === "Muscle").length, 201);
  assert.equal(idx.filter((x) => x.kind === "Molecule" || x.kind === "Organelle").length, 0);
  assert.ok(idx.some((x) => x.kind === "Cell" && /Endoplasmic reticulum/.test(x.title) && x.search.includes(" er ")), "search finds ER");
  assert.ok(idx.some((x) => x.kind === "Cell" && x.title === "Mitochondria"), "search finds mitochondria");
  assert.ok(idx.some((x) => x.subtitle.includes("FMA")));
});

test("verbatim credits appear in manifest, runtime, and provenance doc", () => {
  assert.equal(manifest.credits.anatomy, CREDIT_ANATOMY);
  const mjs = readFileSync(join(ROOT, "anatoscale.mjs"), "utf8");
  const prov = readFileSync(join(ROOT, "ANATOSCALE_PROVENANCE.md"), "utf8");
  assert.ok(mjs.includes(CREDIT_ANATOMY), "anatoscale.mjs contains verbatim credit");
  assert.ok(prov.includes(CREDIT_ANATOMY), "ANATOSCALE_PROVENANCE.md contains verbatim credit");
});

test("zero em-dashes and zero emojis in user-facing AnatoScale files", () => {
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of ["anatoscale-loader.js", "anatoscale.mjs", "anatoscale.css", "atlas/anatoscale/manifest.json"]) {
    const text = readFileSync(join(ROOT, rel), "utf8");
    assert.ok(!text.includes("\u2014"), `${rel} must not contain em-dash`);
    assert.ok(!emojiRe.test(text), `${rel} must not contain emoji`);
  }
});

test("rebuilt organs and body: baked shade, no stray corner, all 201 muscles drawn, no wig", async () => {
  const names = new Set();
  for (const e of [...manifest.organs, ...manifest.wholeBody]) {
    const g = parseGlb(gunzipSync(readFileSync(join(ROOT, e.url.slice(1)))));
    assert.ok(g.nodes.length, e.id);
    for (const n of g.nodes) {
      assert.equal(n.lit, true, `${e.id} ${n.name} carries its light`);
      assert.equal(n.colorComp, 4);
      let dark = 0, top = 0;
      for (let i = 0; i < n.colors.length; i += 4) { const v = n.colors[i]; assert.ok(v >= 0 && v <= 1); if (v < 0.05) dark++; if (v > top) top = v; }
      assert.ok(top > 0.5, `${e.id} ${n.name} is lit somewhere`);
      assert.ok(dark < n.colors.length / 4 * 0.5, `${e.id} ${n.name} is not black`);
      for (let i = 0; i < n.positions.length; i += 997) assert.ok(Number.isFinite(n.positions[i]) && Math.abs(n.positions[i]) <= 1.0001);
      const max = n.positions.length / 3; for (let i = 0; i < n.indices.length; i += 101) assert.ok(n.indices[i] < max);
      if (n.fib) for (let i = 0; i < n.mid.length; i++) names.add(n.mid[i]);
    }
  }
  assert.equal(names.size, 201);
  assert.ok(!manifest.wholeBody.some((e) => e.id === "hair"));
});

test("living tissue: every part has a recipe of its own kind, and a lit material can show teaching colours", async () => {
  const { recipe, tissueMaterial } = await import("../organ-tissue.mjs");
  const want = { lv: "heart", aorta: "artery", ivc: "vein", rul: "lung", liver: "liver", jejunum: "bowel", frontal: "cortex", ribs: "bone", teeth: "tooth", eyes: "eye", muscles: "muscle", artbranch: "coronary", veinbranch: "vein" };
  for (const k in want) assert.equal(recipe(k), want[k], k);
  const keys = new Set([...manifest.organs].flatMap((o) => o.parts.map((q) => q.key)));
  const plain = [...keys].filter((k) => recipe(k) === "white" && !/callosum|fornix|midbrain|pons|medulla|cord|vision|ureters|taeniae/.test(k));
  assert.deepEqual(plain, []);
  assert.equal(typeof tissueMaterial, "function");
});

// Middle of a part's own corners, in cm: +x is the patient's left, +y up, +z front.
function middles(id) {
  const e = manifest.organs.find((o) => o.id === id), out = {};
  for (const n of parseGlb(gunzipSync(readFileSync(join(ROOT, e.url.slice(1))))).nodes) {
    const c = [0, 0, 0], k = n.positions.length / 3;
    for (let i = 0; i < n.positions.length; i += 3) for (let a = 0; a < 3; a++) c[a] += (n.positions[i + a] * n.matrix[a * 5] + n.matrix[12 + a]) / k;
    out[n.label] = { c, n };
  }
  return out;
}

test("anatomy: every sided part lies on its own side", () => {
  for (const o of manifest.organs) {
    const M = middles(o.id);
    for (const [label, { c, n }] of Object.entries(M)) {
      if (o.id === "heart" || /papillary/i.test(label)) continue; // the heart lies turned: its right chambers are in front
      if (n.side === "L" && /^Left /.test(label)) assert.ok(c[0] > 0, `${o.id}: ${label} at x ${c[0].toFixed(1)}`);
      if (n.side === "R" && /^Right /.test(label)) assert.ok(c[0] < 0, `${o.id}: ${label} at x ${c[0].toFixed(1)}`);
    }
  }
});

test("anatomy: brain regions stand in their true order", () => {
  const M = middles("brain"), at = (l) => M[l].c;
  for (const s of ["Left", "Right"]) {
    const f = at(s + " frontal lobe"), m = at(s + " motor cortex"), t = at(s + " somatosensory cortex"), p = at(s + " parietal lobe"), o = at(s + " occipital lobe"), te = at(s + " temporal lobe"), ins = at(s + " insula");
    assert.ok(f[2] > m[2] && m[2] > t[2] && t[2] > p[2] && p[2] > o[2], s + ": frontal, motor, sensory, parietal, occipital from front to back");
    assert.ok(te[1] < f[1] && te[1] < p[1], s + ": temporal lobe below");
    assert.ok(Math.abs(ins[0]) < Math.abs(te[0]), s + ": the insula is buried");
    // no patch of motor cortex in the prefrontal region
    const q = M[s + " motor cortex"].n; let front = -99;
    for (let i = 2; i < q.positions.length; i += 3) front = Math.max(front, q.positions[i] * q.matrix[10] + q.matrix[14]);
    assert.ok(front < 3.6, `${s} motor cortex reaches z ${front.toFixed(1)}`);
  }
  assert.ok(at("Cerebellum")[1] < at("Left occipital lobe")[1] && at("Cerebellum")[2] < at("Pons")[2]);
  assert.ok(at("Midbrain")[1] > at("Pons")[1] && at("Pons")[1] > at("Medulla oblongata")[1] && at("Medulla oblongata")[1] > at("Spinal cord")[1]);
});

test("names: singular where one is meant, segments for the two livers, each vessel by its own name", () => {
  const all = manifest.organs.flatMap((o) => o.parts.map((q) => q.label));
  assert.ok(!all.some((l) => /main bronchi|(Left|Right) eyes|lobe of liver/.test(l)));
  for (const l of ["Left bronchial tree", "Right bronchial tree", "Left eye", "Right liver, segments V to VIII", "Left liver, segments II to IV", "Arch of aorta", "Left anterior descending artery", "Right coronary artery", "Left superior pulmonary vein", "Fundus of stomach", "Pyloric antrum", "Pylorus", "Left brachiocephalic vein"]) assert.ok(all.includes(l), l);
  for (const o of manifest.organs) for (const q of o.parts) assert.equal(parseNodeName(q.name).label, q.label, q.name);
});

test("a part shown alone has a light of its own, without its neighbours' shade", () => {
  const n = middles("gut")["Body of stomach"].n; let near = 1, own = 1;
  for (let i = 0; i < n.colors.length; i += 4) { near = Math.min(near, n.colors[i]); own = Math.min(own, n.colors[i + 3]); }
  assert.ok(near < 0.35, "the liver shades the stomach"); assert.ok(own > near + 0.15, `alone it is lighter: ${own.toFixed(2)} against ${near.toFixed(2)}`);
});

test("the app ships only the packs the manifest names", () => {
  const sh = readFileSync(join(ROOT, "scripts", "build-www.sh"), "utf8");
  assert.match(sh, /grep -q "\$\(basename "\$f"\)" atlas\/anatoscale\/manifest\.json/);
});

test("anatomy: the stomach is a J with its landmarks in order, the arch gives its three branches from right to left", () => {
  for (const id of ["gut", "liver", "organ"]) {
    const M = middles(id), y = (l) => M[l].c[1], x = (l) => M[l].c[0];
    assert.ok(y("Fundus of stomach") > y("Cardia") && y("Cardia") > y("Body of stomach") && y("Body of stomach") > y("Pyloric antrum"), id + ": fundus above the cardia, then body, then antrum");
    assert.ok(x("Pylorus") < x("Pyloric antrum") && x("Pyloric antrum") < x("Body of stomach"), id + ": the outlet turns to the right");
    assert.ok(y("Pylorus") > y("Pyloric antrum"), id + ": and rises a little");
  }
  const H = middles("heart"), hx = (l) => H[l].c[0], hy = (l) => H[l].c[1];
  assert.ok(hx("Brachiocephalic trunk") < hx("Left common carotid artery") && hx("Left common carotid artery") < hx("Left subclavian artery"));
  assert.ok(hx("Right brachiocephalic vein") < hx("Left brachiocephalic vein") && hy("Right brachiocephalic vein") > hy("Superior vena cava") && hx("Superior vena cava") < hx("Ascending aorta"));
  assert.ok(H["Descending thoracic aorta"].c[2] < H["Ascending aorta"].c[2], "the descending aorta lies behind");
  for (const s of ["Left", "Right"]) assert.ok(hy(s + " superior pulmonary vein") > hy(s + " inferior pulmonary vein"));
});

test("the lone stomach is opened: folds inside, a wall of true thickness, the notch on the lesser curvature", () => {
  const M = middles("gut"), P = (l) => { const n = Object.values(M).length && M[l].n, out = []; for (let i = 0; i < n.positions.length; i += 3) out.push([0, 1, 2].map((a) => n.positions[i + a] * n.matrix[a * 5] + n.matrix[12 + a])); return out; };
  for (const l of ["Rugae of the stomach", "Cut wall of stomach", "Angular notch (incisura angularis)", "Abdominal esophagus", "Duodenal cap"]) assert.ok(M[l], l);
  const wall = P("Cut wall of stomach").filter((p) => p[0] > 3.4 && p[1] > 113 && p[1] < 121), outer = manifest && P("Body of stomach");
  let far = 0; for (let i = 0; i < wall.length; i += 7) { let d = 99; for (let j = 0; j < outer.length; j += 2) d = Math.min(d, Math.hypot(wall[i][0] - outer[j][0], wall[i][1] - outer[j][1], wall[i][2] - outer[j][2])); far = Math.max(far, d); }
  assert.ok(far > 0.25 && far < 1.4, `wall with its folds ${far.toFixed(2)} cm thick`);
  const n = M["Angular notch (incisura angularis)"].c; assert.ok(n[0] < M["Body of stomach"].c[0] && n[1] > M["Pyloric antrum"].c[1] && n[1] < M["Body of stomach"].c[1], "between body and antrum, on the right-hand edge");
});

test("anatomy: the stomach empties into the duodenum, the bile duct reaches its inner wall from behind, the right coronary artery rises from the aorta", () => {
  const pts = (M, l) => { assert.ok(M[l], l); const n = M[l].n, out = []; for (let i = 0; i < n.positions.length; i += 3) out.push([0, 1, 2].map((a) => n.positions[i + a] * n.matrix[a * 5] + n.matrix[12 + a])); return out; };
  const gap = (a, b) => { let d = 99; for (const p of a) for (const q of b) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); return d; };
  const mean = (a, k) => a.reduce((s, p) => s + p[k], 0) / a.length;
  for (const id of ["gut", "liver", "organ"]) { // the whole rim of the outlet, not its nearest point: that touched before too
    const M = middles(id), y = pts(M, "Pylorus").sort((p, q) => p[0] - q[0]), far = Math.max(...y.slice(0, Math.ceil(y.length * 0.12)).map((p) => gap([p], pts(M, "Duodenum")))); assert.ok(far < 0.4, `${id}: the outlet lies ${far.toFixed(2)} cm off the duodenum`);
  }
  const L = middles("liver"), duct = pts(L, "Bile duct"), duo = pts(L, "Duodenum"), pan = pts(L, "Pancreas"), low = duct.slice().sort((p, q) => p[1] - q[1]).slice(0, 12), near = duo.filter((p) => Math.abs(p[1] - low[0][1]) < 0.6 && p[0] < -3);
  assert.ok(mean(low, 0) > mean(near, 0) + 0.3, "it ends on the side of the pancreas");
  const at = (a) => a.filter((p) => Math.abs(p[1] - 111.5) < 0.5 && p[0] < -2 && p[0] > -4);
  assert.ok(mean(at(duct), 2) < mean(at(pan), 2), "and passes behind the head of the pancreas");
  const H = middles("heart"), rca = Object.values(parseGlb(gunzipSync(readFileSync(join(ROOT, manifest.organs.find((o) => o.id === "heart").url.slice(1))))).nodes).filter((n) => n.label === "Right coronary artery").flatMap((n) => { const out = []; for (let i = 0; i < n.positions.length; i += 3) out.push([0, 1, 2].map((a) => n.positions[i + a] * n.matrix[a * 5] + n.matrix[12 + a])); return out; });
  assert.ok(gap(rca.filter((p) => p[1] > 132.6), pts(H, "Ascending aorta")) < 0.1, "the right coronary artery touches the aorta");
  assert.ok(H["Fat in the grooves of the heart"] && H["Right auricle"] && H["Left auricle"]);
});

test("the two halves of the liver are solid: no open edge", () => {
  const M = middles("liver");
  for (const l of ["Right liver, segments V to VIII", "Left liver, segments II to IV"]) {
    const n = M[l].n, key = (i) => [0, 1, 2].map((a) => (n.positions[i * 3 + a] * n.matrix[a * 5]).toFixed(3)).join(), seen = new Map(); let open = 0;
    for (let i = 0; i < n.indices.length; i += 3) { const t = [0, 1, 2].map((k) => key(n.indices[i + k])); if (new Set(t).size < 3) continue; for (let k = 0; k < 3; k++) { const e = [t[k], t[(k + 1) % 3]].sort().join("|"); seen.set(e, (seen.get(e) || 0) + 1); } }
    for (const c of seen.values()) if (c === 1) open++;
    assert.ok(open < seen.size * 0.002, `${l}: ${open} open of ${seen.size}`);
  }
});
