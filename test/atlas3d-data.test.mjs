// RadioAnatome 3D layer — shipped data integrity.
// Validates the REAL atlas/3d/manifest.json + chunks against the curated mapping, the
// ontology and the slice modules, so a bad import run or a hand-edit fails `npm test`
// rather than rendering a mesh under the wrong name or a dead CT link.
// Run: node test/atlas3d-data.test.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const D3 = join(ROOT, "atlas", "3d");
const manifest = JSON.parse(readFileSync(join(D3, "manifest.json"), "utf8"));
const index = JSON.parse(readFileSync(join(D3, "index.json"), "utf8"));
const provenance = JSON.parse(readFileSync(join(D3, "provenance.json"), "utf8"));
const map = JSON.parse(readFileSync(join(ROOT, "atlas-pipeline", "bp3d-map.json"), "utf8"));
const onto = JSON.parse(readFileSync(join(ROOT, "atlas-pipeline", "ontology.json"), "utf8")).structures;
const catalog = JSON.parse(readFileSync(join(ROOT, "atlas", "modules.json"), "utf8"));

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("x FAIL:", n); } };

// --- licence / provenance ---
const ATTR = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
ok("manifest carries the mandated attribution string verbatim", manifest.source.attribution === ATTR);
ok("manifest names the licence and its URL", manifest.source.licence === "CC BY 4.0" && /bodyparts3d\/lic\.html$/.test(manifest.source.licenceUrl));
ok("manifest records the upstream repo + commit", /human-atlas/.test(manifest.source.via.repo) && /^[0-9a-f]{40}$/.test(manifest.source.via.commit));
ok("provenance lists upstream input checksums", Object.keys(provenance.upstream.inputs).length >= 16);
ok("HUMAN_ATLAS_PROVENANCE.md exists at the repo root", existsSync(join(ROOT, "HUMAN_ATLAS_PROVENANCE.md")));
const prov = readFileSync(join(ROOT, "HUMAN_ATLAS_PROVENANCE.md"), "utf8");
ok("provenance doc carries the attribution string", prov.includes(ATTR));
ok("provenance doc records the upstream commit", prov.includes(manifest.source.via.commit));
ok("provenance doc lists every rejected mesh", provenance.rejected.every((r) => prov.includes(r.id)));

// --- parts ---
const parts = manifest.parts;
// A level row (VERTEBRA_T7, RIB_7; atlas-pipeline/levels.py) belongs to its family row (THORACIC_VERTEBRA, RIB).
const fam = (cid) => (cid && manifest.canon[cid] && manifest.canon[cid].parent) || cid;
const ref = parts.filter((p) => !p[10]), live = parts.filter((p) => p[10] === 1), body = parts.filter((p) => p[10] === 2), atlas = parts.filter((p) => p[10] === 3);
ok("2,227 BodyParts3D meshes shipped (2,234 upstream minus 7 exact duplicates)", ref.length === 2227 && provenance.rejected.length === 7);
ok("66 living-CT surfaces appended after them (source flag 1): 38 organs/vessels/muscles, 27 bones, 1 body surface", live.length === 66 && live.every((p, k) => parts[2227 + k] === p));
ok("every living-CT part has a torso region and a side only where sided; all but the body surface and costal cartilages name a canonical structure", live.every((p) => ["CHEST", "ABDOMEN", "PELVIS", "SPINE", "BODY"].includes(manifest.regions[p[4]]) && (p[11] === null || p[11] === "left" || p[11] === "right")) && live.filter((p) => !p[9]).map((p) => p[1]).sort().join("|") === "Body surface (skin)|Costal cartilages" && live.filter((p) => p[9]).every((p) => onto[p[9]]));
ok("living skeleton: T10-L5 + S1 vertebrae, sacrum, lower ribs, hip bones, femurs on the bone canonicals", (() => { const sk = live.filter((p) => manifest.systems[p[3]].id === "skeletal"); const c = {}; sk.forEach((p) => { c[fam(p[9]) || "none"] = (c[fam(p[9]) || "none"] || 0) + 1; }); return sk.length === 27 && c.THORACIC_VERTEBRA === 3 && c.LUMBAR_VERTEBRA === 5 && c.SACRUM === 2 && c.RIB === 12 && c.HIP_BONE === 2 && c.FEMUR === 2 && c.none === 1; })());
// The living skeleton once stood upside down among upright organs: every CT body has its bones and organs in one order.
ok("CT bodies stand head up: lower thoracic spine above lumbar above sacrum above femurs, liver above the femurs", [live, body].every((set) => {
  const mid = (re) => { const y = set.filter((p) => re.test(p[1])).map((p) => (p[8][1] + p[8][4]) / 2); return y.length ? y.reduce((a, b) => a + b, 0) / y.length : NaN; };
  const t = mid(/(vertebra.*T11|T11.*vertebra)/i), l1 = mid(/(vertebra.*L1|L1.*vertebra)/i), l5 = mid(/(vertebra.*L5|L5.*vertebra)/i), s = mid(/^sacrum/i), f = mid(/femur/i), liver = mid(/^liver/i);
  return t > l1 && l1 > l5 && l5 > s && s > f && liver > l5;
}));
ok("the body surface is one integumentary part spanning the whole scan", (() => { const s = live.filter((p) => manifest.systems[p[3]].id === "integumentary"); return s.length === 1 && manifest.regions[s[0][4]] === "BODY" && (s[0][8][4] - s[0][8][1]) > 0.4; })());
const srcById = Object.fromEntries(manifest.sources.map((x) => [x.id, x]));
ok("sources: atlas body first (the default), then reference body + living torso CT + living whole-body CT", manifest.sources.map((x) => x.id).join() === "atlas,bp3d,live,body" && srcById.live.modules.length === 3 &&
  srcById.body.modules.join() === "ct-live-body-axial,ct-live-body-coronal,ct-live-body-sagittal");

// --- the whole body (s1045, body3d.py -> pack3d.mjs --prefix body- -> body_merge.py), part flag 2 ---
ok("115 whole-body surfaces appended last (flag 2): 114 expert masks + the body surface", body.length === 115 && parts.length === 2227 + 66 + 115 + atlas.length && body.every((p, k) => parts[2293 + k] === p));
ok("whole-body part ids are BODY_<mask stem>, sides only where sided, every canonical in the ontology",
  body.every((p) => /^BODY_[A-Za-z0-9_]+$/.test(p[0]) && (p[11] === null || p[11] === "left" || p[11] === "right") && (!p[9] || onto[p[9]])) &&
  body.filter((p) => !p[9]).map((p) => p[1]).sort().join("|") === "Body surface (skin)|Costal cartilages");
ok("the whole body runs head to thigh: brain, skull, thyroid, heart, liver, bladder, femurs all present", ["BRAIN", "SKULL", "THYROID_GLAND", "HEART", "LIVER", "URINARY_BLADDER", "FEMUR"].every((k) => (manifest.canon[k].body || []).length));
// 23 ribs, not 24: this scan's right 12th rib mask is a 182-voxel fragment under body3d.py's 400-voxel floor
ok("whole-body skeleton: 23 ribs, C1-L5 + S1, skull, shoulder girdles, humeri, hips, femurs", (() => { const c = {}; body.filter((p) => manifest.systems[p[3]].id === "skeletal").forEach((p) => { c[fam(p[9]) || "none"] = (c[fam(p[9]) || "none"] || 0) + 1; }); return c.RIB === 23 && c.CERVICAL_VERTEBRA === 7 && c.THORACIC_VERTEBRA === 12 && c.LUMBAR_VERTEBRA === 5 && c.SACRUM === 2 && c.SKULL === 1 && c.CLAVICLE === 2 && c.SCAPULA === 2 && c.HUMERUS === 2 && c.HIP_BONE === 2 && c.FEMUR === 2 && c.STERNUM === 1; })());
ok("canon[cid].body lists exactly the flag-2 parts of that structure or of its levels (and sided lists their side)", Object.entries(manifest.canon).every(([cid, e]) => {
  const mine = body.map((p) => parts.indexOf(p)).filter((i) => parts[i][9] === cid || fam(parts[i][9]) === cid);
  const listed = (e.body || []).slice().sort((a, b) => a - b);
  return listed.join() === mine.join() && ["left", "right"].every((sd) => !e[sd] || !e[sd].body || e[sd].body.every((i) => parts[i][11] === sd && listed.includes(i)));
}));
ok("structures with no reference row yet are kind \"live\": body parts only, a note, and listed as pending in bp3d-map.json", Object.entries(manifest.canon).filter(([, e]) => e.kind === "live").every(([cid, e]) => e.body.length && !e.parts && !e.related && e.note && map._pending_3d[cid] && !map.structures[cid]) &&
  Object.values(manifest.canon).filter((e) => e.kind === "live").length === 11);
ok("whole-body chunks: flag 2, content-hashed names, never mixing systems", manifest.chunks.filter((c) => c.src === 2).length === 14 && manifest.chunks.filter((c) => c.src === 2).every((c) => c.url.startsWith("/atlas/3d/body-") && c.url.endsWith(`.${c.sha256.slice(0, 8)}.bin.gz`) && c.system));
ok("whole-body frame: y from 0 (thighs) to the vertex, metres", manifest.body && manifest.body.frame.y_range[0] === 0 && Math.abs(manifest.body.frame.y_range[1] - 0.966) < 0.001 && body.every((p) => p[8][1] >= -0.01 && p[8][4] <= 0.98));
ok("every rejection is an exact duplicate", provenance.rejected.every((r) => /exact duplicate/.test(r.reason)));
const ids = new Set(parts.map((p) => p[0]));
ok("part ids are unique", ids.size === parts.length);
ok("no rejected id shipped", provenance.rejected.every((r) => !ids.has(r.id)));
const seenKey = new Set();
let dup = 0;
for (const p of parts) { const k = p[1].toLowerCase() + "|" + p[8].map((v) => v.toFixed(4)).join(","); if (seenKey.has(k)) dup++; seenKey.add(k); }
ok("no exact (name, bounds) duplicate remains", dup === 0);
ok("every part has a name, a system and a region; every BodyParts3D part an FMA id", parts.every((p) => p[1].trim() && manifest.systems[p[3]] && manifest.regions[p[4]]) && ref.every((p) => /^FMA\d+$/.test(p[2])));
ok("every part's canonical id exists in the ontology", parts.every((p) => !p[9] || onto[p[9]]));
const BRAIN_VENTRICLES = ["Third ventricle", "Fourth ventricle", "Left lateral ventricle", "Right lateral ventricle", "Interventricular foramen"];
ok("brain ventricles are filed under the nervous system (upstream had them under 'cardiac')",
  ref.filter((p) => BRAIN_VENTRICLES.includes(p[1])).length === 5 && ref.filter((p) => BRAIN_VENTRICLES.includes(p[1])).every((p) => manifest.systems[p[3]].id === "nervous"));
ok("systems: 15, with colours and descriptions", manifest.systems.length === 15 && manifest.systems.every((s) => /^#[0-9a-f]{6}$/i.test(s.color) && s.desc.length > 40));

// --- chunks: files, checksums, index ranges ---
// Replaced file kept on purpose: phones on an older version still ask for it. Its removal is the owner's call.
const KEPT = ["live-skeletal-10.f0639c96.bin.gz"];
const files = readdirSync(D3).filter((f) => f.endsWith(".bin.gz") && !KEPT.includes(f));
const atlasLod = manifest.atlas && manifest.atlas.lod;
const allChunks = manifest.chunks.concat(manifest.lod ? manifest.lod.chunks : [], atlasLod ? atlasLod.chunks : []);
ok("every chunk file (full + LOD) is referenced and vice versa", files.length === allChunks.length && allChunks.every((c) => files.includes(c.url.split("/").pop())));
ok("LOD set: 20 reference-body chunks at ~60% of the triangles", manifest.lod && manifest.lod.chunks.length === 20 && manifest.lod.stats.triangles < manifest.stats.triangles * 0.7);
ok("living-CT chunks carry the source flag and never mix systems", manifest.chunks.filter((c) => c.src === 1).length === 13 && manifest.chunks.every((c) => c.system));
ok("whole-body set stays under 8 MB gzipped (streamed per system on a phone)", manifest.chunks.filter((c) => c.src === 2).reduce((t, c) => t + c.gz, 0) < 8e6);
// Re-uploading re-meshed bytes under an old filename broke every installed app on 2026-09-06
// (its bundled manifest rejected the new sizes). Hashed names make that impossible.
ok("living-CT chunk filenames carry their own content hash, so R2 objects are never overwritten",
  manifest.chunks.filter((c) => c.src === 1).every((c) => c.url.endsWith(`.${c.sha256.slice(0, 8)}.bin.gz`)));
let maxIdxOk = true, sizeOk = true, shaOk = true, triangles = 0, atlasTris = 0;
const partsByChunk = new Map();
parts.forEach((p, i) => { if (p[10] === 3) return; (partsByChunk.get(p[5]) ?? partsByChunk.set(p[5], []).get(p[5])).push(i); });
for (const [ci, c] of manifest.chunks.entries()) {
  const gz = readFileSync(join(D3, c.url.split("/").pop()));
  if (createHash("sha256").update(gz).digest("hex") !== c.sha256) shaOk = false;
  const raw = gunzipSync(gz);
  if (raw.length !== c.bytes || gz.length !== c.gz) sizeOk = false;
  const idx = new Uint32Array(raw.buffer, raw.byteOffset + c.idx, c.i);
  const pid = new Uint16Array(raw.buffer, raw.byteOffset + c.pid, c.v);
  let max = 0; for (const v of idx) if (v > max) max = v;
  if (max >= c.v) maxIdxOk = false;
  for (const i of partsByChunk.get(ci) ?? []) {
    const p = parts[i];
    if (p[6] + p[7] > c.i) maxIdxOk = false;
    // the part-index attribute of the part's first vertex must be this part
    if (pid[idx[p[6]]] !== i) maxIdxOk = false;
    triangles += p[7] / 3;
  }
  // atlas parts span one chunk per tissue (a muscle's belly and tendon), so the atlas counts by chunk
  if (c.src === 3) { atlasTris += c.i / 3; for (const v of pid) if (v < 2408 || v >= parts.length || parts[v][10] !== 3) maxIdxOk = false; }
}
ok("chunk sha256 checksums match the manifest", shaOk);
ok("chunk raw/gz sizes match the manifest", sizeOk);
ok("every index is inside its chunk and every part's vertices carry its own part index", maxIdxOk);
ok("triangle total matches stats (reference + torso) plus the whole body's own stats", Math.round(triangles) === manifest.stats.triangles + manifest.body.stats.triangles);

// --- the atlas body (Z-Anatomy, za_export.py -> pack3d.mjs --prefix za- -> za_merge.py), part flag 3 ---
ok("atlas body: 2,913 Z-Anatomy parts appended last (flag 3)", atlas.length === 2913 && atlas.every((p, k) => parts[2408 + k] === p) && manifest.stats.atlas_parts === 2913);
ok("atlas triangles match its own stats, and the default (non-muscle) set stays under 16 MB gzipped",
  atlasTris === manifest.atlas.stats.triangles && manifest.chunks.filter((c) => c.src === 3 && c.system !== "muscular").reduce((t, c) => t + c.gz, 0) < 16e6);
// The Atlas body's phone LOD (pack3d.mjs atlas-lod, meshoptimizer): one LOD chunk per full chunk, same
// system and tint, every pid an atlas part, fewer triangles, checksums and sizes exact.
{
  const full = manifest.chunks.filter((c) => c.src === 3), byId = new Map(full.map((c) => [c.id, c]));
  let lodOk = !!atlasLod && atlasLod.chunks.length === full.length && new Set(atlasLod.chunks.map((c) => c.of)).size === full.length;
  let lodTris = 0;
  for (const c of atlasLod ? atlasLod.chunks : []) {
    const f = byId.get(c.of);
    if (!f || f.system !== c.system || (f.tint || null) !== (c.tint || null) || c.src !== 3 || c.i >= f.i) lodOk = false;
    const gz = readFileSync(join(D3, c.url.split("/").pop()));
    if (createHash("sha256").update(gz).digest("hex") !== c.sha256 || gz.length !== c.gz || !c.url.endsWith(`.${c.sha256.slice(0, 8)}.lo.bin.gz`)) lodOk = false;
    const raw = gunzipSync(gz);
    if (raw.length !== c.bytes) lodOk = false;
    const pid = new Uint16Array(raw.buffer, raw.byteOffset + c.pid, c.v), idx = new Uint32Array(raw.buffer, raw.byteOffset + c.idx, c.i);
    for (const v of pid) if (parts[v] === undefined || parts[v][10] !== 3) lodOk = false;
    for (const v of idx) if (v >= c.v) lodOk = false;
    lodTris += c.i / 3;
  }
  ok("atlas phone LOD: one chunk per atlas chunk, same tissue colour, valid indices, hashed names", lodOk);
  ok("atlas phone LOD: at most 70% of the triangles and under 13 MB gzipped",
    lodTris === atlasLod.stats.triangles && lodTris <= 0.7 * manifest.atlas.stats.triangles && atlasLod.stats.gz < 13e6);
}
ok("every atlas chunk names a tissue colour the manifest defines, or none", manifest.chunks.filter((c) => c.src === 3).every((c) => !c.tint || /^#[0-9a-f]{6}$/i.test(manifest.tints[c.tint])));
ok("atlas chunk filenames carry their content hash", manifest.chunks.filter((c) => c.src === 3).every((c) => c.url.endsWith(`.${c.sha256.slice(0, 8)}.bin.gz`)));
ok("atlas credit names Z-Anatomy, CC BY-SA 4.0 and BodyParts3D", /Z-Anatomy/.test(manifest.atlas.credit) && /CC BY-SA 4\.0/.test(manifest.atlas.credit) && /BodyParts3D/.test(manifest.atlas.credit));
ok("atlas kidneys and liver map to their canonical rows (CT links reach the atlas body)", ["KIDNEY", "LIVER"].every((k) => (manifest.canon[k].atlas || []).length >= 1) && manifest.canon.KIDNEY.left.atlas.length === 1);
ok("full set under 40 MB and LOD set under 25 MB gzipped (streamed from R2 per system, never bundled)", manifest.stats.gz_bytes < 40e6 && manifest.lod.stats.gz < 25e6);
// --- slice planes (living CT): every torso slice registered, on a monotonic line ---
const planes = manifest.planes;
const torsoSlices = (m) => JSON.parse(readFileSync(join(ROOT, "atlas", m, "atlas.json"), "utf8")).slices;
ok("one registered plane per slice of each living module (torso + whole body)", Object.keys(planes).length === 6 &&
  Object.entries(planes).every(([m, byI]) => Object.keys(byI).length === torsoSlices(m).length && torsoSlices(m).length >= 24));
ok("planes are monotonic along their axis and carry a textured quad frame", Object.values(planes).every((m) => { const ks = Object.keys(m).map(Number).sort((a, b) => a - b); const pos = ks.map((k) => m[k].pos); const inc = pos.every((v, i) => !i || v > pos[i - 1]), dec = pos.every((v, i) => !i || v < pos[i - 1]); return (inc || dec) && ks.every((k) => m[k].tl && m[k].u && m[k].v && ["x", "y", "z"].includes(m[k].axis)); }));
ok("living-CT parts sit inside the registered slab (axial plane range)", (() => { const ax = planes["ct-live-torso-axial"]; const ys = Object.values(ax).map((p) => p.pos); const lo = Math.min(...ys) - 0.05, hi = Math.max(...ys) + 0.05; return live.every((p) => p[8][1] >= lo && p[8][4] <= hi); })());
ok("bones and skin come from the same scan: bone canonicals now carry living surfaces", ["LUMBAR_VERTEBRA", "THORACIC_VERTEBRA", "SACRUM", "RIB", "HIP_BONE", "FEMUR"].every((k) => manifest.canon[k] && manifest.canon[k].live && manifest.canon[k].live.length));
// The cut plane and the 2D slice frame are ONE geometry: atlas-pipeline/living.py derives both
// from the exact crop / reformat / pick chain. The first registration fitted slices by image
// correlation and framed the axial quad on the uncropped grid, 39 mm off at the corners.
let planeQ = true, planeN = 0;
for (const [mid, byI] of Object.entries(planes)) {
  const a = JSON.parse(readFileSync(join(ROOT, "atlas", mid, "atlas.json"), "utf8"));
  for (const s of a.slices) {
    const p = byI[String(s.i)], q = s.q;
    if (!p || !q || p.img !== s.img || !existsSync(join(ROOT, s.img.slice(1)))) { planeQ = false; continue; }
    const mine = p.tl.concat(p.u, p.v);
    if (mine.some((x, k) => Math.abs(x - q[k]) > 1e-6) || Math.abs(p.pos - p.tl["xyz".indexOf(p.axis)]) > 1e-9) planeQ = false;
    planeN++;
  }
}
ok("every torso cut plane equals its slice's q in atlas.json (tl/u/v within 1e-6 m, pos on the plane) and textures that slice's own image (img, on disk)",
  planeQ && planeN === Object.keys(planes).reduce((t, m) => t + torsoSlices(m).length, 0));
ok("every CT link into a living-torso module carries a plane flag", Object.values(manifest.links).flat().filter((l) => planes[l.m]).every((l) => l.plane === 1));
ok("no single chunk exceeds 4 MB raw (Pages 25 MiB file cap, mobile memory)", manifest.chunks.every((c) => c.bytes <= 4.2e6));

// --- concepts ---
ok("3,432 FMA concepts preserved", manifest.concepts.length === 3432);
ok("every concept element is a shipped part", manifest.concepts.every((c) => c[2].length && c[2].every((i) => i >= 0 && i < parts.length)));

// --- canonical mapping ---
const canon = manifest.canon;
// A structure added to the 2D atlas after the last 3D import is listed, with a reason, in
// bp3d-map.json _pending_3d until someone chooses its BodyParts3D row; it must not ALSO be mapped.
const pending = map._pending_3d || {};
ok("every ontology structure has a mapping row (mapped, explicitly unmapped, or pending with a reason)",
  Object.keys(onto).every((k) => canon[k] || (pending[k] && !map.structures[k])) && Object.keys(canon).every((k) => onto[k]));
ok("every mapping row in bp3d-map.json reached the manifest", Object.keys(map.structures).every((k) => canon[k] && canon[k].kind === map.structures[k].kind));
const meshKinds = Object.values(canon).filter((e) => e.kind === "concept" || e.kind === "composite");
const levelRows = Object.entries(canon).filter(([, e]) => e.parent);
ok("67 canonical structures have a mesh (58 full + 9 partial), plus the vertebra and rib level rows", meshKinds.length - levelRows.length === 67 && manifest.stats.mapped_full === 58 && manifest.stats.mapped_partial === 9);
ok("7 canonical structures are honestly unmapped with a reason", Object.values(canon).filter((e) => e.kind === "none").length === 7 && Object.values(canon).filter((e) => e.kind === "none").every((e) => e.reason));
ok("mesh-mapped rows resolve to at least one shipped part", meshKinds.every((e) => e.parts.length && e.parts.every((i) => parts[i])));
ok("related-only rows carry a note and related parts", Object.values(canon).filter((e) => e.kind === "related").every((e) => e.note && e.related.length));
ok("LIVER and LUNG are related-only (BP3D isa set has no parenchymal surface)", canon.LIVER.kind === "related" && canon.LUNG.kind === "related");
ok("KIDNEY maps to FMA7203 with left/right children", canon.KIDNEY.fma === "FMA7203" && canon.KIDNEY.left.fma === "FMA7205" && canon.KIDNEY.right.fma === "FMA7204" && canon.KIDNEY.parts.length === 2);
ok("laterality children are subsets of the parent's parts", Object.values(canon).every((e) => !e.parts || ["left", "right"].every((s) => !e[s] || e[s].parts.every((i) => e.parts.includes(i)))));
ok("index.json mirrors the canonical kinds", Object.keys(index).length === Object.keys(canon).length && Object.keys(index).every((k) => index[k] === canon[k].kind));
ok("ontology.json carries the 3D modality for every mesh-mapped structure",
  Object.keys(canon).every((k) => (onto[k].modality.includes("3D")) === (canon[k].kind === "concept" || canon[k].kind === "composite")));
ok("ontology.json carries the FMA id for every mapped structure", meshKinds.every((e) => Object.entries(canon).find(([, v]) => v === e) && true) && Object.keys(canon).filter((k) => canon[k].fma).every((k) => onto[k].bp3d && onto[k].bp3d.fma === canon[k].fma));

// --- vertebra and rib levels (levels.py): one row per level, on every body, linked to its CT slices ---
ok("35 level rows: C1-C7, T1-T12, L1-L5 and ribs 1-11 (the scan has no usable 12th rib on both sides)",
  levelRows.length === 35 && ["VERTEBRA_C1", "VERTEBRA_T12", "VERTEBRA_L5", "RIB_1", "RIB_11"].every((k) => canon[k]) && !canon.RIB_12);
ok("every level row has a family row, a BodyParts3D concept FMA and a whole-body mesh",
  levelRows.every(([k, e]) => canon[e.parent] && !canon[e.parent].parent && /^FMA\d+$/.test(e.fma) && e.parts.length && (e.body || []).length));
ok("each level's meshes name the level: whole-body T7 and the reference left 7th rib",
  parts[canon.VERTEBRA_T7.body[0]][0] === "BODY_vertebrae_T7" && parts[canon.VERTEBRA_T7.body[0]][9] === "VERTEBRA_T7" &&
  canon.RIB_7.left.parts.every((i) => parts[i][1] === "Left seventh rib" && parts[i][9] === "RIB_7"));
ok("ribs are sided (left and right FMA), vertebrae are not", levelRows.every(([k, e]) => k.startsWith("RIB_") ? (e.left && e.right && e.left.fma !== e.right.fma) : (!e.left && !e.right)));
ok("the family rows still show every level (search 'rib' lights all ribs)", canon.RIB.body.length === 23 && canon.THORACIC_VERTEBRA.body.length === 12 && canon.CERVICAL_VERTEBRA.body.length === 7);
ok("Z-Anatomy level bones are linked by their exact names (Vertebra T7, Atlas (C1), Seventh rib)",
  (canon.VERTEBRA_T7.atlas || []).map((i) => parts[i][1]).join() === "Vertebra T7" && (canon.VERTEBRA_C1.atlas || []).map((i) => parts[i][1]).join() === "Atlas (C1)" &&
  (canon.RIB_7.atlas || []).length === 2 && (canon.RIB.atlas || []).length >= 22);
// --- curated Z-Anatomy links (atlas-pipeline/za_links.py) ---
const zaName = (cid) => (canon[cid].atlas || []).map((i) => parts[i][1]);
const zaPart = (n) => parts.find((p) => p[10] === 3 && p[1] === n);
ok("Aorta in the atlas body is the aorta only (ascending, arch, thoracic, abdominal), not its branches",
  zaName("AORTA").sort().join() === "Abdominal aorta,Aortic arch,Ascending aorta,Thoracic aorta" &&
  ["Superior mesenteric artery", "Coeliac trunk", "Left renal artery", "Lumbar arteries (left)"].every((n) => zaPart(n)[9] === null && zaPart(n)[2] === ""));
ok("an atlas-body mesh that carries an FMA carries its own canonical row's FMA (no tap lands on a parent by FMA)",
  parts.filter((p) => p[10] === 3 && p[2]).every((p) => canon[p[9]] && [canon[p[9]].fma, (canon[p[9]].left || {}).fma, (canon[p[9]].right || {}).fma].includes(p[2])));
ok("Superior vena cava is the SVC only; brachiocephalic veins and azygos are not filed under it",
  zaName("SUPERIOR_VENA_CAVA").join() === "Superior vena cava" && zaPart("Left brachiocephalic vein")[9] === "BRACHIOCEPHALIC_VEIN" &&
  canon.BRACHIOCEPHALIC_VEIN.left.atlas.length === 1 && canon.BRACHIOCEPHALIC_VEIN.right.atlas.length === 1 && zaPart("Azygos vein")[9] === null);
ok("at least 105 canonical structures show on the atlas body (was 73)", Object.values(canon).filter((e) => (e.atlas || []).length).length >= 105);
ok("atlas-body sides agree with the mesh names (no left mesh in a right list)",
  Object.values(canon).every((e) => ["left", "right"].every((s) => ((e[s] || {}).atlas || []).every((i) => !/\((left|right)\)$/.test(parts[i][1]) || parts[i][1].endsWith("(" + s + ")")))));
ok("composites gather their members: 26 foot bones a side, 5 lung lobes, the whole spine",
  canon.FOOT.left.atlas.length === 26 && canon.FOOT.right.atlas.length === 26 && zaName("LUNG").length === 5 &&
  canon.LUNG.left.atlas.length === 2 && canon.LUNG.right.atlas.length === 3 &&
  canon.VERTEBRAL_COLUMN.atlas.length === 24 + 1 + 1 + 23 && zaPart("Talus (left)")[9] === "TARSAL");
ok("every atlas-body list points at Z-Anatomy parts only", Object.values(canon).every((e) =>
  [e.atlas || [], ...["left", "right"].map((s) => (e[s] || {}).atlas || [])].every((l) => l.every((i) => parts[i] && parts[i][10] === 3))));
ok("every level links to a whole-body CT slice that shows it on its cut plane",
  levelRows.every(([k]) => (manifest.links[k] || []).some((l) => l.m.startsWith("ct-live-body-") && l.plane === 1)));

// --- CT / MRI links: every link must point at a real module structure with pins ---
const modules = new Map(catalog.modules.map((m) => [m.id, m]));
let linkOk = true, ctLinked = 0, mriLinked = 0;
const atlasCache = new Map();
for (const [cid, rows] of Object.entries(manifest.links)) {
  if (!onto[cid]) linkOk = false;
  let hasCT = false, hasMRI = false;
  for (const l of rows) {
    const m = modules.get(l.m);
    if (!m || m.modality !== l.mod) { linkOk = false; continue; }
    const a = atlasCache.get(l.m) ?? atlasCache.set(l.m, JSON.parse(readFileSync(join(ROOT, "atlas", l.m, "atlas.json"), "utf8"))).get(l.m);
    if (!a.structures[l.s]) linkOk = false;
    const slice = a.slices.find((s) => s.i === l.i);
    if (!slice || !slice.pins.some((p) => p.s === l.s)) linkOk = false;
    if (m.modality === "CT") hasCT = true; if (m.modality === "MRI") hasMRI = true;
  }
  const has3d = canon[cid] && (canon[cid].kind === "concept" || canon[cid].kind === "composite" || (canon[cid].live && canon[cid].live.length));
  if (has3d && hasCT) ctLinked++;
  if (has3d && hasMRI) mriLinked++;
}
ok("every CT/MRI link targets a shipped module, a declared structure and a slice that pins it", linkOk);
ok("at least 43 mesh-mapped structures are CT-linked (living CT fills liver, lungs, heart)", ctLinked >= 43);
ok("LIVER, LUNG lobes and HEART now have living-CT surfaces", ["LIVER", "LOWER_LOBE_LEFT", "LOWER_LOBE_RIGHT", "UPPER_LOBE_LEFT", "MIDDLE_LOBE_RIGHT", "HEART"].every((k) => canon[k].live && canon[k].live.length));
ok("KIDNEY has sided living-CT parts", canon.KIDNEY.left.live.length === 1 && canon.KIDNEY.right.live.length === 1 && canon.KIDNEY.live.length === 2);
ok("at least 13 mesh-mapped structures are MRI-linked", mriLinked >= 13);
console.log(`   CT<->3D linked: ${ctLinked}   MRI<->3D linked: ${mriLinked}`);

console.log(`atlas3d-data: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
