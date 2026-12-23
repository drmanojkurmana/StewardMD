/* AnatoScale: multi-scale 3D anatomy and molecular viewer for RadioAnatome.
   Supports Whole Body (with 201 named muscles via _MID), Regional Organs (FMA linked),
   and Molecular Structures (drug pockets, multi-subunit, dual-state, mitochondria, nucleosome).
   Pure parser and validation helpers are exported at module scope for Node unit tests. */

import * as THREE from "./vendor/three/three.module.min.js";
import { OrbitControls } from "./vendor/three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "./vendor/three/addons/environments/RoomEnvironment.js";

const CREDIT_ANATOMY = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan";
const CREDIT_MOLECULES = "Molecular coordinate sets built from wwPDB entries (CC0), cited per structure.";
const ATLAS_MEDIA_DEFAULT = "https://media.stewardmd.in/atlas";
const CACHE_NAME = "anatoscale-v1";
const MANIFEST_URL = "/atlas/anatoscale/manifest.json";

const PART_LABELS = {
  skin: "Skin surface",
  skeleton: "Skeleton",
  brain: "Brain",
  heart: "Heart",
  lungs: "Lungs",
  liver: "Liver",
  gallbladder: "Gallbladder",
  stomach: "Stomach",
  pancreas: "Pancreas",
  duodenum: "Duodenum",
  smallint: "Small intestine",
  colon: "Colon",
  spleen: "Spleen",
  kidneys: "Kidneys",
  bladder: "Urinary bladder",
  aorta: "Aorta",
  ivc: "Inferior vena cava",
  svc: "Superior vena cava",
  portal: "Portal vein",
  muscle: "Skeletal muscle shell",
  fat: "Adipose tissue",
  vertebrae: "Vertebrae",
  teeth: "Teeth",
  ureters: "Ureters",
  adrenals: "Adrenal glands",
  nasalcart: "Nasal cartilage",
  artbranch: "Systemic arteries",
  veinbranch: "Systemic veins",
  pulmart: "Pulmonary arteries",
  pulmvein: "Pulmonary veins",
  hair: "Scalp hair",
  brows: "Eyebrows",
  muscles: "Named skeletal muscles",
  parietal: "Parietal lobe",
  frontal: "Frontal lobe",
  temporal: "Temporal lobe",
  occipital: "Occipital lobe",
  insula: "Insula",
  eyes: "Eyes",
  pituitary: "Pituitary gland",
  thalamus: "Thalamus",
  hypothalamus: "Hypothalamus",
  pineal: "Pineal gland",
  choroid: "Choroid plexus",
  vision: "Visual pathway",
  ventricles: "Ventricular system",
  callosum: "Corpus callosum",
  fornix: "Fornix",
  midbrain: "Midbrain",
  pons: "Pons",
  medulla: "Medulla oblongata",
  cerebellum: "Cerebellum",
  motor: "Motor cortex",
  sensory: "Somatosensory cortex",
  hippocampus: "Hippocampus",
  cingulate: "Cingulate gyrus",
  basal: "Basal ganglia",
  amygdala: "Amygdala",
  cord: "Spinal cord",
  skull: "Skull",
  ra: "Right atrium",
  la: "Left atrium",
  rv: "Right ventricle",
  lv: "Left ventricle",
  coronaryArteries: "Coronary arteries",
  cardiacVeins: "Cardiac veins",
  pulmonaryArtery: "Pulmonary artery",
  pulmonaryVeins: "Pulmonary veins",
  tricuspid: "Tricuspid valve",
  mitral: "Mitral valve",
  pulmonary: "Pulmonary valve",
  papillary: "Papillary muscles",
  diaphragm: "Diaphragm",
  larynx: "Larynx",
  pulmonaryArteries: "Pulmonary arteries",
  rul: "Right upper lobe",
  rml: "Right middle lobe",
  rll: "Right lower lobe",
  lul: "Left upper lobe",
  lll: "Left lower lobe",
  trachea: "Trachea",
  bronchi: "Main bronchi",
  sternum: "Sternum",
  ribs: "Ribs",
  gutVeins: "Portal venous system",
  hepaticArtery: "Hepatic artery",
  rightLobe: "Right lobe of liver",
  leftLobe: "Left lobe of liver",
  veins: "Portal and mesenteric veins",
  appendix: "Appendix",
  rectum: "Rectum",
  esophagus: "Esophagus",
  jejunum: "Jejunum",
  ileum: "Ileum"
};

const WHOLE_TO_ORGAN = {
  brain: "brain",
  heart: "heart",
  lungs: "lungs",
  liver: "liver",
  gallbladder: "liver",
  stomach: "gut",
  pancreas: "organ",
  duodenum: "gut",
  smallint: "gut",
  colon: "gut",
  spleen: "organ",
  kidneys: "organ",
  aorta: "heart",
  ivc: "heart",
  portal: "liver"
};

const SUBUNIT_INFO = [
  { key: "alpha1C", label: "Cav1.2 alpha-1C (Chain K)", tint: [0.55, 0.72, 0.80], summary: "Pore-forming transmembrane subunit that conducts calcium ions in response to depolarization." },
  { key: "beta3", label: "Beta-3 subunit (Chain C)", tint: [0.64, 0.62, 0.76], summary: "Intracellular auxiliary subunit that regulates channel trafficking and gating kinetics." },
  { key: "alpha2delta1", label: "Alpha-2-delta-1 (Chain D)", tint: [0.26, 0.80, 0.71], summary: "Extracellular binding target of gabapentin and pregabalin." }
];

const MITO_INFO = {
  c1: { label: "Complex I (NADH dehydrogenase)", tint: [0.36, 0.72, 0.76], summary: "Oxidizes NADH and pumps protons across the inner mitochondrial membrane as part of the respirasome." },
  c3: { label: "Complex III (Cytochrome bc1)", tint: [0.76, 0.56, 0.42], summary: "Transfers electrons from ubiquinol to cytochrome c and contributes to the proton gradient." },
  c4: { label: "Complex IV (Cytochrome c oxidase)", tint: [0.52, 0.68, 0.84], summary: "Reduces molecular oxygen to water using electrons delivered by cytochrome c." },
  cytc: { label: "Cytochrome c", tint: [0.88, 0.42, 0.42], summary: "Mobile heme protein shuttling electrons from complex III to complex IV in the intermembrane space." },
  c2: { label: "Complex II (Succinate dehydrogenase)", tint: [0.74, 0.72, 0.40], summary: "Links the citric acid cycle directly to the quinone pool without pumping protons." },
  rotor: { label: "ATP Synthase c-ring rotor", tint: [0.38, 0.78, 0.62], summary: "Membrane-embedded ring turned by proton flow to drive conformational ATP synthesis." },
  f1: { label: "ATP Synthase F1 catalytic head", tint: [0.70, 0.64, 0.82], summary: "Converts ADP and inorganic phosphate into ATP inside the mitochondrial matrix." },
  stator: { label: "ATP Synthase peripheral stator", tint: [0.58, 0.66, 0.72], summary: "Holds the F1 catalytic domain stationary against the spinning central stalk." }
};

const NUCLEO_INFO = {
  h3: { label: "Histone H3", color: 0x4E89AE, summary: "Core histone dimer partner of H4; N-terminal tail lysines are key sites for methylation and acetylation." },
  h4: { label: "Histone H4", color: 0x52B788, summary: "Pairs with H3 to form the central tetramer anchoring wrapped DNA." },
  h2a: { label: "Histone H2A", color: 0xD4A373, summary: "Forms H2A-H2B dimers flanking the H3-H4 tetramer at the DNA entry and exit." },
  h2b: { label: "Histone H2B", color: 0xC97B84, summary: "Stabilizes the outer turns of nucleosomal DNA and participates in chromatin remodeling." },
  tails: { label: "Histone tails", color: 0x42CDB5, summary: "Disordered N- and C-terminal tails extending outside the core where epigenetic marks are written." },
  dna: { label: "DNA double helix", color: 0x9BB1BC, summary: "147 base pairs wrapped about 1.65 left-handed superhelical turns around the histone octamer." }
};

const CHAIN_PALETTE = [
  [0.54, 0.68, 0.74],
  [0.42, 0.62, 0.72],
  [0.58, 0.66, 0.62],
  [0.64, 0.58, 0.68],
  [0.48, 0.70, 0.66],
  [0.68, 0.64, 0.54]
];

const ELEMENT_COLORS = {
  C: 0x7A8B94,
  N: 0x4F8EF7,
  O: 0xE05D5D,
  S: 0xE3C15A,
  P: 0xE88F4A,
  F: 0x67C97B,
  CL: 0x5CD67A,
  Cl: 0x5CD67A,
  BR: 0xA6624A,
  Br: 0xA6624A,
  I: 0x9C6ADE,
  ZN: 0x8BA0B2,
  Zn: 0x8BA0B2,
  CA: 0x59D185,
  Ca: 0x59D185,
  NA: 0x7A7CF0,
  Na: 0x7A7CF0,
  FE: 0xD47B46,
  Fe: 0xD47B46,
  MG: 0x58B872,
  Mg: 0x58B872
};

const PRIMARY_LIGAND_KEYS = new Set(["drug", "lis", "met", "statin", "t4", "metIn", "metOut"]);
const COMPARE_LIGAND_KEYS = new Set(["aa", "heme", "t3", "coq", "fmn", "nadph", "fol", "sero", "hmg", "coa", "nadp", "na", "vitk"]);

const LIGAND_LABELS = {
  drug: "Bound drug",
  lis: "Lisinopril",
  met: "Metformin",
  statin: "Atorvastatin",
  t4: "Levothyroxine (T4)",
  metIn: "Metformin (cell-open)",
  metOut: "Metformin (blood-open)",
  aa: "Arachidonic acid",
  heme: "Heme cofactor",
  t3: "Triiodothyronine (T3)",
  coq: "Coenzyme Q10",
  fmn: "FMN cofactor",
  nadph: "NADPH",
  fol: "Folate",
  sero: "Serotonin",
  hmg: "HMG substrate",
  coa: "Coenzyme A",
  nadp: "NADP+",
  na: "Noradrenaline",
  vitk: "Vitamin K1 adduct"
};

const TYPE_COMP_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMP_BYTE_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/* ---------- Pure helpers exported for Node unit tests ---------- */

export function parseNodeName(name) {
  const raw = String(name || "");
  const parts = raw.split("|");
  const key = parts[0] || raw;
  const side = parts.length >= 2 && (parts[1] === "L" || parts[1] === "R" || parts[1] === "M") ? parts[1] : "";
  const fma = parts.length >= 3 ? parts[2] : "";
  const baseLabel = PART_LABELS[key] || String(key || "Structure")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
  const label = side === "L" && !/^left /i.test(baseLabel)
    ? "Left " + baseLabel.charAt(0).toLowerCase() + baseLabel.slice(1)
    : side === "R" && !/^right /i.test(baseLabel)
      ? "Right " + baseLabel.charAt(0).toLowerCase() + baseLabel.slice(1)
      : baseLabel;
  return { name: raw, key, side, fma, label };
}

function readAccessor(gltf, binView, accessorIdx) {
  const acc = gltf.accessors[accessorIdx];
  if (!acc) throw new Error("Missing GLB accessor " + accessorIdx);
  const bv = gltf.bufferViews[acc.bufferView];
  if (!bv) throw new Error("Missing GLB bufferView " + acc.bufferView);
  const compCount = TYPE_COMP_COUNT[acc.type];
  const compBytes = COMP_BYTE_SIZE[acc.componentType];
  if (!compCount || !compBytes) {
    throw new Error("Unsupported GLB accessor format " + acc.type + "/" + acc.componentType);
  }
  const elemBytes = compCount * compBytes;
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : elemBytes;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const totalLen = acc.count * compCount;

  let out;
  if (acc.componentType === 5126) out = new Float32Array(totalLen);
  else if (acc.componentType === 5125) out = new Uint32Array(totalLen);
  else if (acc.componentType === 5123) out = new Uint16Array(totalLen);
  else if (acc.componentType === 5121) out = new Uint8Array(totalLen);
  else if (acc.componentType === 5122) out = new Int16Array(totalLen);
  else out = new Int8Array(totalLen);

  // Tightly packed fast copy when little-endian stride matches element bytes.
  const canFastCopy = stride === elemBytes && ((binView.byteOffset + baseOffset) % compBytes === 0);
  if (canFastCopy) {
    if (acc.componentType === 5126) return new Float32Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
    if (acc.componentType === 5125) return new Uint32Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
    if (acc.componentType === 5123) return new Uint16Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
    if (acc.componentType === 5121) return new Uint8Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
    if (acc.componentType === 5122) return new Int16Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
    return new Int8Array(binView.buffer, binView.byteOffset + baseOffset, totalLen).slice();
  }

  // Strided or unaligned read using DataView.
  for (let i = 0; i < acc.count; i++) {
    const rowOff = baseOffset + i * stride;
    for (let c = 0; c < compCount; c++) {
      const off = rowOff + c * compBytes;
      const dst = i * compCount + c;
      if (acc.componentType === 5126) out[dst] = binView.getFloat32(off, true);
      else if (acc.componentType === 5125) out[dst] = binView.getUint32(off, true);
      else if (acc.componentType === 5123) out[dst] = binView.getUint16(off, true);
      else if (acc.componentType === 5121) out[dst] = binView.getUint8(off);
      else if (acc.componentType === 5122) out[dst] = binView.getInt16(off, true);
      else out[dst] = binView.getInt8(off);
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  const m = new THREE.Matrix4();
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    m.fromArray(node.matrix);
    return m;
  }
  const t = Array.isArray(node.translation) ? node.translation : [0, 0, 0];
  const r = Array.isArray(node.rotation) ? node.rotation : [0, 0, 0, 1];
  const s = Array.isArray(node.scale) ? node.scale : [1, 1, 1];
  m.compose(
    new THREE.Vector3(t[0], t[1], t[2]),
    new THREE.Quaternion(r[0], r[1], r[2], r[3]),
    new THREE.Vector3(s[0], s[1], s[2])
  );
  return m;
}

export function parseGlb(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);

  if (bytes.byteLength < 20) throw new Error("GLB buffer too short");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546C67) throw new Error("Invalid GLB magic header");

  const totalLen = dv.getUint32(8, true);
  let offset = 12;
  let gltf = null;
  let binSlice = null;

  while (offset + 8 <= Math.min(totalLen, bytes.byteLength)) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + chunkLen;
    if (chunkType === 0x4E4F534A) {
      const txt = new TextDecoder("utf-8").decode(bytes.subarray(start, end));
      gltf = JSON.parse(txt);
    } else if (chunkType === 0x004E4942) {
      binSlice = new DataView(bytes.buffer, bytes.byteOffset + start, chunkLen);
    }
    offset = end;
  }

  if (!gltf || !binSlice) throw new Error("GLB missing JSON or BIN chunk");

  const rawNodes = gltf.nodes || [];
  const rawMeshes = gltf.meshes || [];
  const outNodes = [];

  function walk(nodeIdx, parentMat) {
    const node = rawNodes[nodeIdx];
    if (!node) return;
    const local = nodeLocalMatrix(node);
    const world = new THREE.Matrix4().multiplyMatrices(parentMat, local);
    if (node.mesh !== undefined && rawMeshes[node.mesh]) {
      const info = parseNodeName(node.name || rawMeshes[node.mesh].name || ("part_" + nodeIdx));
      for (const prim of rawMeshes[node.mesh].primitives || []) {
        const attrs = prim.attributes || {};
        if (attrs.POSITION === undefined) continue;
        const positions = readAccessor(gltf, binSlice, attrs.POSITION);
        const colors = attrs.COLOR_0 !== undefined ? readAccessor(gltf, binSlice, attrs.COLOR_0) : null;
        const mid = attrs._MID !== undefined ? readAccessor(gltf, binSlice, attrs._MID) : null;
        const indices = prim.indices !== undefined ? readAccessor(gltf, binSlice, prim.indices) : null;
        const colorComp = attrs.COLOR_0 !== undefined && gltf.accessors[attrs.COLOR_0].type === "VEC4" ? 4 : 3;
        outNodes.push({
          name: info.name,
          key: info.key,
          side: info.side,
          fma: info.fma,
          label: info.label,
          positions,
          colors,
          colorComp,
          mid,
          indices,
          matrix: world.toArray()
        });
      }
    }
    if (Array.isArray(node.children)) {
      for (const childIdx of node.children) walk(childIdx, world);
    }
  }

  const scene = (gltf.scenes && gltf.scenes[gltf.scene || 0]) || { nodes: rawNodes.map((_, i) => i) };
  const identity = new THREE.Matrix4();
  for (const rootIdx of scene.nodes || []) walk(rootIdx, identity);

  return { nodes: outNodes, nodeCount: outNodes.length };
}

function decodeBase64Bytes(b64) {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(b64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeMolMesh(meshDict, tintOverride) {
  if (!meshDict || !meshDict.pos || !meshDict.idx) {
    throw new Error("Invalid molecule mesh dictionary");
  }
  const n = meshDict.n;
  const posBytes = decodeBase64Bytes(meshDict.pos);
  const posView = new DataView(posBytes.buffer, posBytes.byteOffset, posBytes.byteLength);
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    positions[i] = posView.getInt16(i * 2, true) / 100.0;
  }

  const idxBytes = decodeBase64Bytes(meshDict.idx);
  const idxView = new DataView(idxBytes.buffer, idxBytes.byteOffset, idxBytes.byteLength);
  let indices;
  if (meshDict.i32) {
    const count = Math.floor(idxBytes.byteLength / 4);
    indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) indices[i] = idxView.getUint32(i * 4, true);
  } else {
    const count = Math.floor(idxBytes.byteLength / 2);
    indices = new Uint16Array(count);
    for (let i = 0; i < count; i++) indices[i] = idxView.getUint16(i * 2, true);
  }

  const ao = meshDict.ao ? decodeBase64Bytes(meshDict.ao) : null;
  const sh = meshDict.sh ? decodeBase64Bytes(meshDict.sh) : null;
  const ch = meshDict.ch ? decodeBase64Bytes(meshDict.ch) : null;

  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const base = tintOverride || CHAIN_PALETTE[(ch ? ch[i] : 0) % CHAIN_PALETTE.length];
    const aoVal = ao ? ao[i] / 255.0 : 0.88;
    const shVal = sh ? sh[i] / 255.0 : 0.67;
    const shade = (0.35 + 0.65 * aoVal) * (0.84 + 0.24 * shVal);
    colors[i * 3] = Math.min(1, base[0] * shade);
    colors[i * 3 + 1] = Math.min(1, base[1] * shade);
    colors[i * 3 + 2] = Math.min(1, base[2] * shade);
  }

  return {
    n,
    triCount: Math.floor(indices.length / 3),
    positions,
    indices,
    colors
  };
}

export function mitoOffsetFor(key) {
  if (key === "c1" || key === "c3" || key === "c4") return [-16, 0, 0];
  if (key === "cytc") return [-13.15, -6.2, -2.23];
  if (key === "c2") return [8, 0, 0];
  if (key === "rotor" || key === "f1" || key === "stator") return [22, 0, 0];
  return [0, 0, 0];
}

export function buildSearchIndex(manifest) {
  const hits = [];
  if (!manifest) return hits;

  for (const o of manifest.organs || []) {
    hits.push({
      kind: "Organ",
      title: o.title,
      subtitle: o.subtitle || "Regional dissection",
      search: (o.title + " " + o.id + " " + (o.subtitle || "")).toLowerCase(),
      action: { type: "organ", organId: o.id }
    });
    const seenKeys = new Set();
    for (const p of o.parts || []) {
      const dedup = p.key + "|" + p.side;
      if (seenKeys.has(dedup)) continue;
      seenKeys.add(dedup);
      hits.push({
        kind: "Part",
        title: p.label,
        subtitle: o.title + (p.fma ? " / " + p.fma : ""),
        search: (p.label + " " + p.key + " " + (p.fma || "") + " " + o.title).toLowerCase(),
        action: { type: "organPart", organId: o.id, key: p.key, side: p.side, fma: p.fma }
      });
    }
  }

  for (const m of manifest.molecules || []) {
    hits.push({
      kind: m.variant === "mito" || m.variant === "nucleosome" ? "Organelle" : "Molecule",
      title: m.title,
      subtitle: m.target + " / " + m.drugClass,
      search: (m.title + " " + m.id + " " + m.target + " " + m.drugClass + " " + m.category + " " + m.source).toLowerCase(),
      action: { type: "molecule", molId: m.id }
    });
  }

  const muscles = manifest.muscleNames || [];
  for (let i = 0; i < muscles.length; i++) {
    const name = muscles[i];
    hits.push({
      kind: "Muscle",
      title: name,
      subtitle: "Whole body skeletal muscle #" + (i + 1),
      search: (name + " muscle").toLowerCase(),
      action: { type: "muscle", mid: i, name }
    });
  }

  return hits;
}

export function validateManifest(manifest) {
  const errs = [];
  if (!manifest || typeof manifest !== "object") {
    errs.push("manifest is not an object");
    return errs;
  }
  if (manifest.version !== 1) errs.push("unsupported manifest version");
  if (!manifest.credits || manifest.credits.anatomy !== CREDIT_ANATOMY) {
    errs.push("missing verbatim anatomy credit");
  }
  if (!Array.isArray(manifest.muscleNames) || manifest.muscleNames.length !== 201) {
    errs.push("muscleNames must contain 201 entries");
  }
  if (!Array.isArray(manifest.wholeBody) || manifest.wholeBody.length !== 5) {
    errs.push("wholeBody must contain 5 entries");
  }
  if (!Array.isArray(manifest.organs) || manifest.organs.length !== 6) {
    errs.push("organs must contain 6 entries");
  }
  if (!Array.isArray(manifest.molecules) || manifest.molecules.length !== 16) {
    errs.push("molecules must contain 16 entries");
  }
  return errs;
}

/* ---------- Browser runtime ---------- */

function createRuntime() {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICO = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><circle cx="12" cy="7.2" r="0.8" fill="currentColor" stroke="none"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'
  };

  const state = {
    open: false,
    mode: "whole", // "whole" | "organ" | "molecule"
    organId: "heart",
    molId: "statin",
    molCategory: "All",
    molCut: true,
    molCompare: false,
    molMembrane: true,
    molGprot: true,
    octState: "outward", // "outward" | "inward"
    layers: {
      organs: true,
      skeleton: true,
      vessels: false,
      muscles: false,
      extra: true,
      skin: true
    },
    organFadeShell: false,
    laterality: "all", // "all" | "L" | "R"
    isolatedKey: null,
    selected: null,
    sheetOpen: true,
    sheetFull: false,
    loadedWhole: {},
    loadedOrgans: {},
    loadedMols: {},
    nucleoVis: { h3: true, h4: true, h2a: true, h2b: true, tails: true, dna: true },
    loadingMsg: "",
    errorCount: 0,
    lastOpener: null
  };

  let manifest = null;
  let searchIndex = [];
  let rootEl = null;
  let stageEl = null;
  let canvasEl = null;
  let statusEl = null;
  let stripEl = null;
  let toolbarEl = null;
  let sheetEl = null;
  let sheetTitleEl = null;
  let sheetSubEl = null;
  let sheetBodyEl = null;
  let srLiveEl = null;
  let searchModalEl = null;
  let searchInputEl = null;
  let searchResultsEl = null;
  let infoModalEl = null;
  let infoBodyEl = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let contentGroup = null;
  let envRT = null;
  let resizeObs = null;
  let rafId = 0;
  let needsRender = true;
  let glide = null; // { start, dur, fromPos, toPos, fromTarget, toTarget }
  let activeMeshes = [];
  let muscleMesh = null;
  let muscleBaseColors = null;
  let selectedMuscleMid = -1;
  let activeDisposables = [];
  let loadToken = 0;

  function reducedMotion() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) { return false; }
  }

  function enabled() {
    try {
      const q = window.location.search.match(/[?&]anatoscale=([^&]+)/);
      if (q && q[1] != null) return q[1] === "1" || q[1] === "on" || q[1] === "true";
      return window.localStorage.getItem("smd_anatoscale") !== "0";
    } catch (e) { return true; }
  }

  function mediaBase() {
    const b = window.SMD_ATLAS_MEDIA;
    if (b === "" || b === false) return "";
    return String(b || ATLAS_MEDIA_DEFAULT).replace(/\/+$/, "");
  }

  function mediaUrl(u) {
    const base = mediaBase();
    const s = String(u || "");
    if (!base || s.indexOf("/atlas/") !== 0) return s;
    return base + s.slice("/atlas".length);
  }

  function announce(msg) {
    if (srLiveEl) {
      srLiveEl.textContent = "";
      setTimeout(() => { if (srLiveEl) srLiveEl.textContent = msg; }, 20);
    }
  }

  function setStatus(msg, opts) {
    if (!statusEl) return;
    const isErr = opts && opts.error;
    const pct = opts && typeof opts.progress === "number" ? opts.progress : null;
    if (!msg) {
      statusEl.hidden = true;
      statusEl.classList.remove("is-error");
      statusEl.innerHTML = "";
      state.loadingMsg = "";
      return;
    }
    state.loadingMsg = msg;
    statusEl.hidden = false;
    statusEl.classList.toggle("is-error", !!isErr);
    let html = esc(msg);
    if (pct !== null && !isErr) {
      const w = Math.max(0, Math.min(100, Math.round(pct * 100)));
      html += '<div class="as-progress-track"><span class="as-progress-fill" style="width:' + w + '%"></span></div>';
    }
    statusEl.innerHTML = html;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function fetchJsonWithFallback(relUrl) {
    const urls = [];
    const mUrl = mediaUrl(relUrl);
    if (mUrl && mUrl !== relUrl) urls.push(mUrl);
    urls.push(relUrl);
    let lastErr = null;
    for (const u of urls) {
      try {
        const res = await fetch(u, { credentials: "omit" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.json();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("Failed to load " + relUrl);
  }

  async function decompressIfGz(buf) {
    const u8 = new Uint8Array(buf);
    if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
      if (typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("gzip");
        const stream = new Blob([u8]).stream().pipeThrough(ds);
        const ab = await new Response(stream).arrayBuffer();
        return new Uint8Array(ab);
      }
      throw new Error("DecompressionStream unavailable on this device");
    }
    return u8;
  }

  async function fetchPackBytes(entry, onProgress) {
    const urls = [];
    const mUrl = mediaUrl(entry.url);
    if (mUrl && mUrl !== entry.url) urls.push(mUrl);
    urls.push(entry.url);

    const cacheHelper = window.SMD_THOREX_MODEL_CACHE;
    let lastErr = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      for (const u of urls) {
        try {
          let rawBuf;
          if (cacheHelper && typeof cacheHelper.loadModelBytes === "function") {
            rawBuf = await cacheHelper.loadModelBytes(u, { cacheName: CACHE_NAME, onProgress });
          } else {
            const res = await fetch(u);
            if (!res.ok) throw new Error("HTTP " + res.status);
            rawBuf = await res.arrayBuffer();
            if (onProgress) onProgress(1);
          }
          const decomp = await decompressIfGz(rawBuf);
          if (entry.rawBytes && decomp.byteLength !== entry.rawBytes) {
            if (cacheHelper && typeof cacheHelper.clearModels === "function") {
              await cacheHelper.clearModels({ cacheName: CACHE_NAME });
            }
            throw new Error("Size mismatch for " + entry.id + ": got " + decomp.byteLength + ", expected " + entry.rawBytes);
          }
          return decomp;
        } catch (err) {
          lastErr = err;
        }
      }
    }
    throw lastErr || new Error("Unable to fetch " + entry.id);
  }

  async function ensureManifest() {
    if (manifest) return manifest;
    manifest = await fetchJsonWithFallback(MANIFEST_URL);
    searchIndex = buildSearchIndex(manifest);
    return manifest;
  }

  function clearSceneGroup() {
    cancelGlide();
    while (contentGroup.children.length > 0) {
      contentGroup.remove(contentGroup.children[0]);
    }
    for (const d of activeDisposables) {
      try { if (d && typeof d.dispose === "function") d.dispose(); } catch (e) {}
    }
    activeDisposables = [];
    activeMeshes = [];
    muscleMesh = null;
    muscleBaseColors = null;
    selectedMuscleMid = -1;
  }

  function makeGeometryFromGlbNode(node) {
    const geom = new THREE.BufferGeometry();
    // Clone typed arrays so applyMatrix4 never mutates cached node geometry across reloads.
    const posCopy = new Float32Array(node.positions);
    geom.setAttribute("position", new THREE.BufferAttribute(posCopy, 3));
    if (node.indices) {
      geom.setIndex(new THREE.BufferAttribute(node.indices.slice(), 1));
    }
    if (node.colors) {
      const nVerts = posCopy.length / 3;
      const rgb = new Float32Array(nVerts * 3);
      const stride = node.colorComp || 4;
      for (let i = 0; i < nVerts; i++) {
        rgb[i * 3] = Math.min(1, Math.max(0, node.colors[i * stride]));
        rgb[i * 3 + 1] = Math.min(1, Math.max(0, node.colors[i * stride + 1]));
        rgb[i * 3 + 2] = Math.min(1, Math.max(0, node.colors[i * stride + 2]));
      }
      geom.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    } else {
      const nVerts = posCopy.length / 3;
      const rgb = new Float32Array(nVerts * 3);
      rgb.fill(0.72);
      geom.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    }
    if (node.mid) {
      geom.setAttribute("_mid", new THREE.BufferAttribute(new Float32Array(node.mid), 1));
    }
    geom.applyMatrix4(new THREE.Matrix4().fromArray(node.matrix));
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  function cancelGlide() {
    glide = null;
  }

  function frameCameraToBox(box, dirVec, instant) {
    if (!box || box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const aspect = Math.max(0.35, camera.aspect || 1);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const phoneSheetOpen = window.innerWidth < 768 && state.sheetOpen;
    const usableHFrac = phoneSheetOpen ? 0.56 : 0.86;
    const distV = (Math.max(size.y, 0.5) / (2 * Math.tan(vFov / 2))) / usableHFrac;
    const distH = (Math.max(size.x, 0.5) / (2 * Math.tan(hFov / 2))) / 0.84;
    const distZ = Math.max(size.z, 0.5) * 0.9;
    const dist = Math.max(distV, distH, distZ) * 1.08;
    const dir = (dirVec || new THREE.Vector3(0.32, 0.16, 1)).clone().normalize();
    const toTarget = center.clone();
    if (phoneSheetOpen) {
      // Shift target down slightly so the model centers in the space above the peek sheet.
      toTarget.y -= size.y * 0.24;
    }
    const toPos = toTarget.clone().addScaledVector(dir, dist);

    camera.near = Math.max(0.05, dist / 200);
    camera.far = Math.max(500, dist * 20);
    camera.updateProjectionMatrix();

    if (instant || reducedMotion()) {
      cancelGlide();
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      controls.update();
      needsRender = true;
      return;
    }

    glide = {
      start: performance.now(),
      dur: 320,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: controls.target.clone(),
      toTarget
    };
    needsRender = true;
  }

  function visibleBox() {
    const box = new THREE.Box3();
    let hasAny = false;
    for (const m of activeMeshes) {
      if (!m.visible) continue;
      if (m.userData && (m.userData.key === "skin" || m.userData.key === "fat")) continue;
      const b = new THREE.Box3().setFromObject(m);
      if (!b.isEmpty()) {
        box.union(b);
        hasAny = true;
      }
    }
    if (!hasAny) box.setFromObject(contentGroup);
    return box;
  }

  function focusSelected(instant) {
    if (state.mode === "molecule") {
      const mData = state.loadedMols[state.molId];
      if (mData && mData.marks && mData.marks.site) {
        const s = mData.marks.site;
        const center = new THREE.Vector3(s[0], s[1], s[2]);
        const box = new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(2.8, 2.8, 2.8));
        frameCameraToBox(box, new THREE.Vector3(0.35, 0.25, 1), instant);
        announce("Focused on binding site");
        return;
      }
      if (mData && mData.marks && mData.marks.siteIn && state.octState === "inward") {
        const s = mData.marks.siteIn;
        frameCameraToBox(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(s[0], s[1], s[2]), new THREE.Vector3(2.6, 2.6, 2.6)), new THREE.Vector3(0.35, 0.25, 1), instant);
        return;
      }
      if (mData && mData.marks && mData.marks.siteOut && state.octState === "outward") {
        const s = mData.marks.siteOut;
        frameCameraToBox(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(s[0], s[1], s[2]), new THREE.Vector3(2.6, 2.6, 2.6)), new THREE.Vector3(0.35, 0.25, 1), instant);
        return;
      }
    }
    if (!state.selected || !state.selected.key) {
      frameCameraToBox(visibleBox(), new THREE.Vector3(0.28, 0.14, 1), instant);
      return;
    }
    const box = new THREE.Box3();
    for (const m of activeMeshes) {
      if (m.visible && m.userData.key === state.selected.key && (!state.selected.side || !m.userData.side || m.userData.side === state.selected.side)) {
        box.union(new THREE.Box3().setFromObject(m));
      }
    }
    if (!box.isEmpty()) frameCameraToBox(box, new THREE.Vector3(0.32, 0.15, 1), instant);
  }

  function applyWholeBodyVisibility() {
    if (state.mode !== "whole") return;
    const isIso = !!state.isolatedKey;
    for (const m of activeMeshes) {
      const ud = m.userData || {};
      const grp = ud.packId;
      let vis = true;
      if (grp === "body") {
        if (ud.key === "skin") vis = state.layers.skin;
        else if (ud.key === "fat") vis = false;
        else if (ud.key === "muscle") vis = false;
        else if (ud.key === "skeleton") vis = state.layers.skeleton;
        else vis = state.layers.organs;
      } else if (grp === "body_extra") {
        vis = state.layers.extra;
      } else if (grp === "vessels") {
        vis = state.layers.vessels;
      } else if (grp === "muscles") {
        vis = state.layers.muscles;
      } else if (grp === "hair") {
        vis = state.layers.skin;
      }
      if (isIso && grp !== "muscles") {
        vis = ud.key === state.isolatedKey;
      }
      m.visible = vis;
      const mat = m.material;
      if (!mat) continue;
      if (ud.key === "skin") {
        mat.transparent = true;
        mat.opacity = 0.16;
        mat.depthWrite = false;
      } else if (state.selected && state.selected.type === "part" && ud.key === state.selected.key) {
        mat.emissive.setHex(0x134C43);
        mat.emissiveIntensity = 0.85;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (state.selected && state.selected.type === "part" && ud.key !== "skeleton" && ud.key !== "muscles") {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = 0.35;
        mat.depthWrite = false;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      }
      mat.needsUpdate = true;
    }
    needsRender = true;
  }

  function applyOrganStyles() {
    if (state.mode !== "organ") return;
    const isSel = state.selected && state.selected.type === "part";
    const shellKeys = new Set(["skull", "ribs", "sternum", "diaphragm"]);
    for (const m of activeMeshes) {
      const ud = m.userData || {};
      const sideOk = state.laterality === "all" || !ud.side || ud.side === "M" || ud.side === state.laterality;
      const isoOk = !state.isolatedKey || ud.key === state.isolatedKey;
      m.visible = sideOk && isoOk;
      if (!m.visible) continue;
      const mat = m.material;
      const isMatch = isSel && ud.key === state.selected.key && (!state.selected.side || !ud.side || ud.side === state.selected.side);
      const isShell = shellKeys.has(ud.key);
      if (isMatch) {
        mat.emissive.setHex(0x165E52);
        mat.emissiveIntensity = 0.9;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (isSel) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = 0.22;
        mat.depthWrite = false;
      } else if (state.organFadeShell && isShell) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = 0.16;
        mat.depthWrite = false;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      }
      mat.needsUpdate = true;
    }
    needsRender = true;
  }

  function highlightMuscleMid(mid) {
    selectedMuscleMid = mid;
    if (!muscleMesh || !muscleBaseColors) return;
    const geom = muscleMesh.geometry;
    const colAttr = geom.getAttribute("color");
    const midAttr = geom.getAttribute("_mid");
    if (!colAttr || !midAttr) return;
    const arr = colAttr.array;
    const base = muscleBaseColors;
    const count = midAttr.count;
    for (let i = 0; i < count; i++) {
      const mVal = Math.round(midAttr.getX(i));
      if (mid >= 0 && mVal === mid) {
        arr[i * 3] = 0.26;
        arr[i * 3 + 1] = 0.80;
        arr[i * 3 + 2] = 0.71;
      } else if (mid >= 0) {
        arr[i * 3] = base[i * 3] * 0.42;
        arr[i * 3 + 1] = base[i * 3 + 1] * 0.42;
        arr[i * 3 + 2] = base[i * 3 + 2] * 0.42;
      } else {
        arr[i * 3] = base[i * 3];
        arr[i * 3 + 1] = base[i * 3 + 1];
        arr[i * 3 + 2] = base[i * 3 + 2];
      }
    }
    colAttr.needsUpdate = true;
    needsRender = true;
  }

  async function ensureGlbParsed(groupList, id, onProgress) {
    const store = groupList === "whole" ? state.loadedWhole : state.loadedOrgans;
    if (store[id]) return store[id];
    const entries = groupList === "whole" ? manifest.wholeBody : manifest.organs;
    const entry = entries.find((e) => e.id === id);
    if (!entry) throw new Error("Unknown model: " + id);
    const bytes = await fetchPackBytes(entry, onProgress);
    const parsed = parseGlb(bytes);
    store[id] = parsed;
    return parsed;
  }

  function addParsedGlbToScene(parsed, packId) {
    for (const node of parsed.nodes) {
      const geom = makeGeometryFromGlbNode(node);
      const isSkin = node.key === "skin";
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: isSkin ? 0.75 : 0.56,
        metalness: 0.04,
        side: THREE.DoubleSide,
        transparent: isSkin,
        opacity: isSkin ? 0.16 : 1,
        depthWrite: !isSkin
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.userData = {
        packId,
        name: node.name,
        key: node.key,
        side: node.side,
        fma: node.fma,
        label: node.label
      };
      contentGroup.add(mesh);
      activeMeshes.push(mesh);
      activeDisposables.push(geom, mat);
      if (packId === "muscles" && node.mid) {
        muscleMesh = mesh;
        muscleBaseColors = new Float32Array(geom.getAttribute("color").array);
      }
    }
  }

  async function loadWholeBodyView(opts) {
    const tok = ++loadToken;
    clearSceneGroup();
    setStatus("Loading whole body anatomy", { progress: 0.1 });
    renderStrip();
    renderToolbar();
    renderInspector();

    try {
      const needed = ["body", "body_extra"];
      if (state.layers.vessels) needed.push("vessels");
      if (state.layers.muscles) needed.push("muscles");
      if (state.layers.skin) needed.push("hair");

      for (let i = 0; i < needed.length; i++) {
        const id = needed[i];
        const parsed = await ensureGlbParsed("whole", id, (p) => {
          if (tok === loadToken) setStatus("Loading " + id.replace("_", " "), { progress: (i + p) / needed.length });
        });
        if (tok !== loadToken) return;
        addParsedGlbToScene(parsed, id);
      }
      applyWholeBodyVisibility();
      if (selectedMuscleMid >= 0) highlightMuscleMid(selectedMuscleMid);
      if (!opts || !opts.keepCamera) {
        frameCameraToBox(visibleBox(), new THREE.Vector3(0.24, 0.06, 1), true);
      }
      setStatus("");
      announce("Whole body anatomy ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("Could not load anatomy: " + err.message, { error: true });
    }
  }

  async function toggleWholeLayer(layerKey) {
    state.layers[layerKey] = !state.layers[layerKey];
    if (state.layers[layerKey] && (layerKey === "vessels" || layerKey === "muscles" || layerKey === "skin")) {
      const packId = layerKey === "skin" ? "hair" : layerKey;
      const alreadyInScene = activeMeshes.some((m) => m.userData.packId === packId);
      if (!alreadyInScene) {
        const tok = loadToken;
        setStatus("Loading " + layerKey, { progress: 0.25 });
        try {
          const parsed = await ensureGlbParsed("whole", packId, (p) => {
            if (tok === loadToken) setStatus("Loading " + layerKey, { progress: p });
          });
          if (tok !== loadToken || state.mode !== "whole") return;
          addParsedGlbToScene(parsed, packId);
          setStatus("");
        } catch (err) {
          state.errorCount++;
          setStatus("Could not load " + layerKey + ": " + err.message, { error: true });
          return;
        }
      }
    }
    if (layerKey === "muscles" && !state.layers.muscles && selectedMuscleMid >= 0) {
      highlightMuscleMid(-1);
      if (state.selected && state.selected.type === "muscle") state.selected = null;
    }
    applyWholeBodyVisibility();
    renderStrip();
    renderToolbar();
    renderInspector();
    announce(layerKey + (state.layers[layerKey] ? " shown" : " hidden"));
  }

  async function loadOrganView(organId, opts) {
    const tok = ++loadToken;
    state.mode = "organ";
    state.organId = organId;
    state.isolatedKey = null;
    state.laterality = "all";
    state.organFadeShell = organId === "brain" || organId === "lungs";
    if (!opts || !opts.selectPart) {
      const meta = manifest.organs.find((o) => o.id === organId);
      state.selected = meta ? { type: "organ", organId: meta.id, title: meta.title, subtitle: meta.subtitle } : null;
    }
    clearSceneGroup();
    renderTabs();
    renderStrip();
    renderToolbar();
    renderInspector();
    setStatus("Loading " + organId + " dissection", { progress: 0.2 });

    try {
      const parsed = await ensureGlbParsed("organ", organId, (p) => {
        if (tok === loadToken) setStatus("Loading " + organId + " dissection", { progress: p });
      });
      if (tok !== loadToken) return;
      addParsedGlbToScene(parsed, organId);
      if (opts && opts.selectPart) {
        const sp = opts.selectPart;
        const found = parsed.nodes.find((n) => n.key === sp.key && (!sp.side || n.side === sp.side));
        if (found) {
          state.selected = {
            type: "part",
            organId,
            key: found.key,
            side: found.side,
            fma: found.fma,
            title: found.label,
            subtitle: "Regional structure"
          };
        }
      }
      applyOrganStyles();
      frameCameraToBox(visibleBox(), new THREE.Vector3(0.32, 0.16, 1), true);
      setStatus("");
      renderStrip();
      renderToolbar();
      renderInspector();
      announce((manifest.organs.find((o) => o.id === organId) || {}).title + " ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("Could not load organ: " + err.message, { error: true });
    }
  }

  function addBallAndStickLigand(ligData, ligKey, isCompare) {
    if (!ligData || !Array.isArray(ligData.pos) || !ligData.pos.length) return;
    const grp = new THREE.Group();
    grp.userData = { ligandKey: ligKey, isCompare };
    const sphereGeom = new THREE.SphereGeometry(isCompare ? 0.16 : 0.21, 14, 12);
    const cylGeom = new THREE.CylinderGeometry(isCompare ? 0.055 : 0.075, isCompare ? 0.055 : 0.075, 1, 8);
    activeDisposables.push(sphereGeom, cylGeom);

    const pts = ligData.pos.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const matCache = new Map();
    function getMat(colorHex) {
      if (!matCache.has(colorHex)) {
        const m = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.34,
          metalness: 0.18,
          transparent: isCompare,
          opacity: isCompare ? 0.72 : 1
        });
        matCache.set(colorHex, m);
        activeDisposables.push(m);
      }
      return matCache.get(colorHex);
    }

    for (let i = 0; i < pts.length; i++) {
      const el = (ligData.el && ligData.el[i]) || "C";
      let col = ELEMENT_COLORS[el] || 0x8AA0AC;
      if (el === "C" && !isCompare) col = 0x42CDB5;
      if (el === "C" && isCompare) col = 0xD9A45A;
      const m = new THREE.Mesh(sphereGeom, getMat(col));
      m.position.copy(pts[i]);
      grp.add(m);
    }

    const bondMat = getMat(isCompare ? 0xC89C5B : 0x57B5A5);
    const up = new THREE.Vector3(0, 1, 0);
    for (const bond of ligData.bonds || []) {
      const a = pts[bond[0]];
      const b = pts[bond[1]];
      if (!a || !b) continue;
      const diff = new THREE.Vector3().subVectors(b, a);
      const len = diff.length();
      if (len < 0.001) continue;
      const cyl = new THREE.Mesh(cylGeom, bondMat);
      cyl.scale.set(1, len, 1);
      cyl.position.addVectors(a, b).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(up, diff.normalize());
      grp.add(cyl);
    }
    contentGroup.add(grp);
  }

  function addIons(data) {
    const geom = new THREE.SphereGeometry(0.28, 16, 12);
    activeDisposables.push(geom);
    const list = [];
    if (Array.isArray(data.zn)) {
      for (const p of data.zn) if (Array.isArray(p)) list.push({ pos: p, el: "Zn" });
      if (typeof data.zn[0] === "number") list.push({ pos: data.zn, el: "Zn" });
    }
    if (Array.isArray(data.ca)) {
      for (const p of data.ca) if (Array.isArray(p)) list.push({ pos: p, el: "Ca" });
    }
    if (Array.isArray(data.ion)) {
      if (typeof data.ion[0] === "number") list.push({ pos: data.ion, el: "Ca" });
      else for (const p of data.ion) if (Array.isArray(p)) list.push({ pos: p, el: "Ca" });
    }
    if (Array.isArray(data.ions)) {
      for (const it of data.ions) {
        if (it && Array.isArray(it.pos)) list.push({ pos: it.pos, el: it.el || "Na" });
      }
    }
    if (Array.isArray(data.clusterAtoms)) {
      data.clusterAtoms.forEach((cluster, ci) => {
        const els = (data.clusterEl && data.clusterEl[ci]) || [];
        cluster.forEach((p, pi) => list.push({ pos: p, el: els[pi] || "Fe" }));
      });
    }
    for (const ion of list) {
      const mat = new THREE.MeshStandardMaterial({
        color: ELEMENT_COLORS[ion.el] || 0xD4A373,
        roughness: 0.25,
        metalness: 0.45
      });
      const m = new THREE.Mesh(geom, mat);
      m.position.set(ion.pos[0], ion.pos[1], ion.pos[2]);
      contentGroup.add(m);
      activeDisposables.push(mat);
    }
  }

  function addMembranePlanes(ys, box) {
    if (!Array.isArray(ys) || ys.length < 2) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const span = Math.max(size.x, size.z, 8) * 1.45;
    const planeGeom = new THREE.PlaneGeometry(span, span);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x42CDB5,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    activeDisposables.push(planeGeom, mat);
    for (const y of ys) {
      const plane = new THREE.Mesh(planeGeom, mat);
      plane.rotation.x = Math.PI / 2;
      plane.position.set(center.x, y, center.z);
      contentGroup.add(plane);
    }
  }

  function addDecodedMesh(decoded, userData) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(decoded.positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(decoded.colors, 3));
    geom.setIndex(new THREE.BufferAttribute(decoded.indices, 1));
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.05,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.userData = userData || {};
    contentGroup.add(mesh);
    activeMeshes.push(mesh);
    activeDisposables.push(geom, mat);
    return mesh;
  }

  function renderCurrentMolecule(keepCamera) {
    const meta = manifest.molecules.find((m) => m.id === state.molId);
    const data = state.loadedMols[state.molId];
    if (!meta || !data) return;

    clearSceneGroup();

    if (meta.variant === "nucleosome") {
      const sphereGeom = new THREE.SphereGeometry(0.14, 8, 6);
      activeDisposables.push(sphereGeom);
      const dummy = new THREE.Object3D();
      for (const [compKey, info] of Object.entries(NUCLEO_INFO)) {
        const arr = data.atoms && data.atoms[compKey];
        if (!arr || !arr.length) continue;
        const count = Math.floor(arr.length / 4);
        const mat = new THREE.MeshStandardMaterial({
          color: info.color,
          roughness: 0.55,
          metalness: 0.06
        });
        const inst = new THREE.InstancedMesh(sphereGeom, mat, count);
        for (let i = 0; i < count; i++) {
          const t = arr[i * 4 + 3];
          const sc = t === 2 ? 1.25 : t === 1 ? 1.05 : 0.85;
          dummy.position.set(arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2]);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.visible = !!state.nucleoVis[compKey];
        inst.userData = { type: "nucleo", key: compKey, label: info.label, summary: info.summary };
        contentGroup.add(inst);
        activeMeshes.push(inst);
        activeDisposables.push(mat);
      }
    } else if (meta.variant === "mito") {
      for (const [pKey, meshDict] of Object.entries(data.proteins || {})) {
        const info = MITO_INFO[pKey] || { label: pKey, tint: [0.55, 0.68, 0.74], summary: "" };
        const decoded = decodeMolMesh(meshDict, info.tint);
        const mesh = addDecodedMesh(decoded, {
          type: "mitoComplex",
          key: pKey,
          label: info.label,
          summary: info.summary
        });
        const off = mitoOffsetFor(pKey);
        mesh.position.set(off[0], off[1], off[2]);
      }
    } else if (meta.variant === "multisubunit") {
      const list = state.molCut && Array.isArray(data.cut) ? data.cut : (data.whole || []);
      list.forEach((meshDict, idx) => {
        const info = SUBUNIT_INFO[idx] || { key: "sub" + idx, label: "Subunit " + (idx + 1), tint: CHAIN_PALETTE[idx % CHAIN_PALETTE.length], summary: "" };
        const decoded = decodeMolMesh(meshDict, info.tint);
        addDecodedMesh(decoded, {
          type: "subunit",
          key: info.key,
          label: info.label,
          summary: info.summary
        });
      });
      if (data.drug) addBallAndStickLigand(data.drug, "drug", false);
      addIons(data);
    } else if (meta.variant === "dualstate") {
      const isOut = state.octState === "outward";
      const meshDict = isOut
        ? (state.molCut && data.outwardCut ? data.outwardCut : data.outward)
        : (state.molCut && data.inwardCut ? data.inwardCut : data.inward);
      const decoded = decodeMolMesh(meshDict);
      addDecodedMesh(decoded, {
        type: "protein",
        key: isOut ? "outward" : "inward",
        label: isOut ? "OCT1 outward-open (PDB 8JTS)" : "OCT1 inward-open (PDB 8SC4)",
        summary: isOut ? "Blood-facing state accepting cationic drugs from the sinusoid." : "Cell-facing state releasing metformin into the hepatocyte."
      });
      if (isOut && data.metOut) addBallAndStickLigand(data.metOut, "metOut", false);
      if (!isOut && data.metIn) addBallAndStickLigand(data.metIn, "metIn", false);
    } else {
      const meshDict = state.molCut && data.cut ? data.cut : data.whole;
      const decoded = decodeMolMesh(meshDict);
      addDecodedMesh(decoded, {
        type: "protein",
        key: "target",
        label: meta.target,
        summary: meta.summary
      });
      if (data.gprot && state.molGprot) {
        const gDec = decodeMolMesh(data.gprot, [0.46, 0.56, 0.64]);
        addDecodedMesh(gDec, {
          type: "protein",
          key: "gprot",
          label: "Gs heterotrimeric protein",
          summary: "Couples activated beta-2 adrenergic receptor to adenylyl cyclase."
        });
      }
      for (const k of Object.keys(data)) {
        if (PRIMARY_LIGAND_KEYS.has(k)) {
          addBallAndStickLigand(data[k], k, false);
        } else if (COMPARE_LIGAND_KEYS.has(k) && state.molCompare) {
          addBallAndStickLigand(data[k], k, true);
        }
      }
      addIons(data);
    }

    if (state.molMembrane) {
      const memYs = Array.isArray(data.mem) ? data.mem : (data.marks && Array.isArray(data.marks.membrane) ? data.marks.membrane : null);
      if (memYs) {
        const b = new THREE.Box3().setFromObject(contentGroup);
        addMembranePlanes(memYs, b);
      }
    }

    if (!keepCamera) {
      const b = new THREE.Box3().setFromObject(contentGroup);
      frameCameraToBox(b, new THREE.Vector3(0.32, 0.16, 1), true);
    }
    needsRender = true;
  }

  async function loadMoleculeView(molId) {
    const tok = ++loadToken;
    state.mode = "molecule";
    state.molId = molId;
    const meta = manifest.molecules.find((m) => m.id === molId);
    state.selected = meta ? { type: "molecule", molId: meta.id, title: meta.title, subtitle: meta.target } : null;
    clearSceneGroup();
    renderTabs();
    renderStrip();
    renderToolbar();
    renderInspector();
    setStatus("Loading " + (meta ? meta.title : molId), { progress: 0.25 });

    try {
      if (!state.loadedMols[molId]) {
        const bytes = await fetchPackBytes(meta, (p) => {
          if (tok === loadToken) setStatus("Loading " + meta.title, { progress: p });
        });
        if (tok !== loadToken) return;
        const jsonText = new TextDecoder("utf-8").decode(bytes);
        state.loadedMols[molId] = JSON.parse(jsonText);
      }
      renderCurrentMolecule(false);
      setStatus("");
      renderToolbar();
      renderInspector();
      announce((meta ? meta.title : molId) + " ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("Could not load molecule: " + err.message, { error: true });
    }
  }

  function hasCompareLigands() {
    const data = state.loadedMols[state.molId];
    if (!data) return false;
    return Object.keys(data).some((k) => COMPARE_LIGAND_KEYS.has(k) && data[k] && data[k].pos);
  }

  /* ---------- UI rendering ---------- */

  function renderTabs() {
    if (!rootEl) return;
    const btns = rootEl.querySelectorAll(".as-tab");
    btns.forEach((btn) => {
      const m = btn.getAttribute("data-mode");
      const active = m === state.mode;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
    });
  }

  function renderStrip() {
    if (!stripEl || !manifest) return;
    if (state.mode === "whole") {
      const defs = [
        ["organs", "Organs"],
        ["skeleton", "Skeleton"],
        ["vessels", "Vessels"],
        ["muscles", "Muscles"],
        ["extra", "Extra"],
        ["skin", "Skin"]
      ];
      stripEl.innerHTML = defs.map(([k, label]) =>
        '<button type="button" class="as-pill" data-layer="' + k + '" aria-pressed="' + (state.layers[k] ? "true" : "false") + '">' + esc(label) + "</button>"
      ).join("");
    } else if (state.mode === "organ") {
      stripEl.innerHTML = manifest.organs.map((o) =>
        '<button type="button" class="as-pill' + (o.id === state.organId ? " is-active" : "") + '" data-organ="' + esc(o.id) + '" aria-pressed="' + (o.id === state.organId ? "true" : "false") + '">' + esc(o.title) + "</button>"
      ).join("");
    } else {
      const cats = ["All", "Brain", "Heart & Vessels", "Lungs", "Liver", "Systemic", "Organelles"];
      const filtered = state.molCategory === "All"
        ? manifest.molecules
        : manifest.molecules.filter((m) => m.category === state.molCategory);
      stripEl.innerHTML =
        '<select class="as-filter-select" id="asMolCat" aria-label="Filter molecules by system">' +
        cats.map((c) => '<option value="' + esc(c) + '"' + (c === state.molCategory ? " selected" : "") + ">" + esc(c) + "</option>").join("") +
        '</select><span class="as-strip-sep" aria-hidden="true"></span>' +
        filtered.map((m) =>
          '<button type="button" class="as-pill' + (m.id === state.molId ? " is-active" : "") + '" data-mol="' + esc(m.id) + '" aria-pressed="' + (m.id === state.molId ? "true" : "false") + '">' + esc(m.title) + "</button>"
        ).join("");
    }
  }

  function renderToolbar() {
    if (!toolbarEl || !manifest) return;
    const btns = [];
    btns.push({ act: "reset", label: "Reset view" });

    if (state.mode === "whole") {
      btns.push({ act: "sheet", label: "Inspector", pressed: state.sheetOpen });
      btns.push({ act: "toggleLayer:skin", label: "Skin", pressed: state.layers.skin });
      btns.push({ act: "toggleLayer:vessels", label: "Vessels", pressed: state.layers.vessels });
      btns.push({ act: "toggleLayer:muscles", label: "Muscles", pressed: state.layers.muscles });
    } else if (state.mode === "organ") {
      const meta = manifest.organs.find((o) => o.id === state.organId);
      btns.push({ act: "sheet", label: "Parts", pressed: state.sheetOpen });
      btns.push({ act: "fadeShell", label: "Fade shell", pressed: state.organFadeShell });
      if (meta && meta.molecules && meta.molecules.length) {
        btns.push({ act: "openMol:" + meta.molecules[0], label: "Drug target", primary: true });
      }
    } else {
      const meta = manifest.molecules.find((m) => m.id === state.molId);
      const data = state.loadedMols[state.molId];
      if (meta && meta.hasCut) {
        btns.push({ act: "toggleCut", label: state.molCut ? "Cutaway" : "Whole", pressed: state.molCut });
      }
      if (meta && meta.variant !== "mito" && meta.variant !== "nucleosome") {
        btns.push({ act: "focusSite", label: "Focus site", primary: true });
      }
      if (meta && meta.hasMembrane) {
        btns.push({ act: "toggleMem", label: "Membrane", pressed: state.molMembrane });
      }
      if (meta && meta.variant === "dualstate") {
        btns.push({ act: "toggleOct", label: state.octState === "outward" ? "Blood-open" : "Cell-open", pressed: state.octState === "inward" });
      }
      if (data && data.gprot) {
        btns.push({ act: "toggleGprot", label: "Gs protein", pressed: state.molGprot });
      }
      if (hasCompareLigands()) {
        btns.push({ act: "toggleCompare", label: "Compare", pressed: state.molCompare });
      }
    }

    toolbarEl.innerHTML = btns.map((b, i) => {
      const cls = "as-tool-btn" + (b.primary ? " is-primary" : "");
      const pressed = typeof b.pressed === "boolean" ? ' aria-pressed="' + (b.pressed ? "true" : "false") + '"' : "";
      return '<button type="button" class="' + cls + '" data-tool="' + esc(b.act) + '" tabindex="' + (i === 0 ? "0" : "-1") + '"' + pressed + ">" + esc(b.label) + "</button>";
    }).join("");
  }

  function renderInspector() {
    if (!sheetEl || !manifest) return;
    sheetEl.classList.toggle("is-open", state.sheetOpen);
    sheetEl.classList.toggle("is-full", state.sheetFull);

    let title = "AnatoScale";
    let sub = "";
    let body = "";

    if (state.mode === "whole") {
      const sel = state.selected;
      if (sel && sel.type === "muscle") {
        title = sel.name;
        sub = "Skeletal muscle #" + (sel.mid + 1) + " of 201";
        body =
          '<div class="as-meta-row"><span class="as-code">MID ' + sel.mid + '</span></div>' +
          '<p class="as-summary">Selected from the BodyParts3D skeletal muscle atlas. Tap another muscle or clear the selection to inspect all layers.</p>' +
          '<div class="as-btn-row">' +
          '<button type="button" class="as-btn" data-sheet-act="clearSel">Show all</button>' +
          '<button type="button" class="as-btn" data-sheet-act="focus">Focus</button>' +
          "</div>";
      } else if (sel && sel.type === "part") {
        title = sel.title;
        sub = "Whole body structure";
        const linkedOrgan = WHOLE_TO_ORGAN[sel.key];
        body =
          '<p class="as-summary">Inspect this structure in context, isolate it from neighboring organs, or move directly to regional dissection.</p>' +
          '<div class="as-btn-row">' +
          '<button type="button" class="as-btn' + (state.isolatedKey === sel.key ? " is-active" : "") + '" data-sheet-act="isolate">' + (state.isolatedKey === sel.key ? "Show all" : "Isolate") + "</button>" +
          '<button type="button" class="as-btn" data-sheet-act="focus">Focus</button>' +
          '<button type="button" class="as-btn" data-sheet-act="clearSel">Reset</button>' +
          "</div>";
        if (linkedOrgan) {
          body += '<div class="as-sec-label">Regional dissection</div><div class="as-jump-list">' +
            '<button type="button" class="as-jump" data-jump-organ="' + esc(linkedOrgan) + '"><span>Dissect ' + esc((manifest.organs.find((o) => o.id === linkedOrgan) || {}).title || linkedOrgan) + "</span><small>Organs</small></button></div>";
        }
      } else {
        title = "Whole Body";
        sub = "Tap an organ or enable Muscles to pick 201 muscles";
        body =
          '<p class="as-summary">Switch layers in the top strip, tap any organ to inspect it, or jump straight into a regional dissection below.</p>' +
          '<div class="as-sec-label">Dissections</div><div class="as-jump-list">' +
          manifest.organs.map((o) =>
            '<button type="button" class="as-jump" data-jump-organ="' + esc(o.id) + '"><span>' + esc(o.title) + '</span><small>' + o.triCount.toLocaleString("en-US") + " tris</small></button>"
          ).join("") + "</div>";
      }
    } else if (state.mode === "organ") {
      const meta = manifest.organs.find((o) => o.id === state.organId);
      if (meta) {
        const sel = state.selected;
        const isPart = sel && sel.type === "part";
        title = isPart ? sel.title : meta.title;
        sub = isPart ? meta.title + (sel.fma ? " / " + sel.fma : "") : meta.subtitle;

        if (isPart) {
          const sameKeyParts = meta.parts.filter((p) => p.key === sel.key);
          const hasL = sameKeyParts.some((p) => p.side === "L");
          const hasR = sameKeyParts.some((p) => p.side === "R");
          const fmas = Array.from(new Set(sameKeyParts.map((p) => p.fma).filter(Boolean)));
          body += '<div class="as-meta-row">' + fmas.slice(0, 4).map((f) => '<span class="as-code">' + esc(f) + "</span>").join("") + "</div>";
          body += '<div class="as-btn-row">' +
            '<button type="button" class="as-btn' + (state.isolatedKey === sel.key ? " is-active" : "") + '" data-sheet-act="isolate">' + (state.isolatedKey === sel.key ? "Show all" : "Isolate") + "</button>" +
            '<button type="button" class="as-btn" data-sheet-act="focus">Focus</button>' +
            '<button type="button" class="as-btn" data-sheet-act="clearSel">Show all</button>' +
            "</div>";
          if (hasL && hasR) {
            body += '<div class="as-btn-row">' +
              ["all", "L", "R"].map((lat) =>
                '<button type="button" class="as-btn' + (state.laterality === lat ? " is-active" : "") + '" data-lat="' + lat + '">' + (lat === "all" ? "Both sides" : lat === "L" ? "Left" : "Right") + "</button>"
              ).join("") + "</div>";
          }
        } else {
          body += '<p class="as-summary">' + esc(meta.subtitle) + ". Tap any part on the model or select from the list below.</p>";
        }

        if (meta.molecules && meta.molecules.length) {
          body += '<div class="as-sec-label">Molecular drug targets</div><div class="as-jump-list">' +
            meta.molecules.map((mid) => {
              const mm = manifest.molecules.find((x) => x.id === mid);
              if (!mm) return "";
              return '<button type="button" class="as-jump" data-jump-mol="' + esc(mm.id) + '"><span>' + esc(mm.title) + "</span><small>" + esc(mm.target) + "</small></button>";
            }).join("") + "</div>";
        }

        if (meta.ctLinks && meta.ctLinks.length) {
          body += '<div class="as-sec-label">Cross-sectional CT / MRI</div><div class="as-jump-list">' +
            meta.ctLinks.map((cl) =>
              '<button type="button" class="as-jump" data-ct-mod="' + esc(cl.module) + '" data-ct-sid="' + esc(cl.sid) + '" data-ct-slice="' + cl.slice + '"><span>' + esc(cl.label) + '</span><small>Slice ' + cl.slice + "</small></button>"
            ).join("") + "</div>";
        }

        const dedup = [];
        const seen = new Set();
        for (const p of meta.parts) {
          const dk = p.key + "|" + p.side;
          if (seen.has(dk)) continue;
          seen.add(dk);
          dedup.push(p);
        }
        body += '<div class="as-sec-label">Parts (' + dedup.length + ')</div><ul class="as-part-list">' +
          dedup.map((p) => {
            const act = isPart && sel.key === p.key && sel.side === p.side;
            return '<li><button type="button" class="as-part-btn' + (act ? " is-active" : "") + '" data-part-key="' + esc(p.key) + '" data-part-side="' + esc(p.side) + '" data-part-fma="' + esc(p.fma) + '" data-part-label="' + esc(p.label) + '"><span>' + esc(p.label) + "</span><small>" + esc(p.fma) + "</small></button></li>";
          }).join("") + "</ul>";
      }
    } else {
      const meta = manifest.molecules.find((m) => m.id === state.molId);
      if (meta) {
        const sel = state.selected;
        title = sel && (sel.type === "mitoComplex" || sel.type === "subunit" || sel.type === "nucleo") ? sel.label : meta.title;
        sub = sel && sel.summary ? meta.title : meta.drugClass;
        const summary = sel && sel.summary ? sel.summary : meta.summary;
        body += '<div class="as-meta-row"><span class="as-code">' + esc(meta.category) + '</span><span class="as-code">' + esc(meta.variant) + "</span></div>";
        body += '<p class="as-summary">' + esc(summary) + "</p>";
        if (meta.ligands && meta.ligands.length) {
          body += '<div class="as-sec-label">Ligands and cofactors</div><div class="as-meta-row">' +
            meta.ligands.map((k) => '<span class="as-code">' + esc(LIGAND_LABELS[k] || k) + "</span>").join("") + "</div>";
        }
        if (meta.variant === "nucleosome") {
          body += '<div class="as-sec-label">Components</div><div class="as-btn-row">' +
            Object.entries(NUCLEO_INFO).map(([k, info]) =>
              '<button type="button" class="as-btn' + (state.nucleoVis[k] ? " is-active" : "") + '" data-nucleo="' + k + '">' + esc(info.label) + "</button>"
            ).join("") + "</div>";
        }
        if (meta.variant === "mito") {
          body += '<div class="as-sec-label">Complexes</div><ul class="as-part-list">' +
            Object.entries(MITO_INFO).map(([k, info]) =>
              '<li><button type="button" class="as-part-btn' + (sel && sel.key === k ? " is-active" : "") + '" data-mito="' + k + '"><span>' + esc(info.label) + "</span></button></li>"
            ).join("") + "</ul>";
        }
        if (meta.organs && meta.organs.length) {
          body += '<div class="as-sec-label">Back to 3D organ</div><div class="as-jump-list">' +
            meta.organs.map((oid) => {
              const om = manifest.organs.find((o) => o.id === oid);
              if (!om) return "";
              return '<button type="button" class="as-jump" data-jump-organ="' + esc(oid) + '"><span>' + esc(om.title) + "</span><small>Organs</small></button>";
            }).join("") + "</div>";
        }
        body += '<div class="as-citation"><strong>Source:</strong> ' + esc(meta.source) + "</div>";
      }
    }

    sheetTitleEl.textContent = title;
    sheetSubEl.textContent = sub;
    sheetBodyEl.innerHTML = body;
  }

  function renderInfoScreen() {
    if (!infoBodyEl || !manifest) return;
    const activeMol = state.mode === "molecule" ? manifest.molecules.find((m) => m.id === state.molId) : null;
    let html = '<div class="as-credit-block"><p>Educational reference only. Not for clinical diagnosis or patient care decisions.</p></div>';
    html += '<div class="as-sec-label">Anatomy attribution</div><div class="as-credit-block"><p>' + esc(CREDIT_ANATOMY) + '</p><p>' + esc(CREDIT_MOLECULES) + "</p></div>";
    if (activeMol) {
      html += '<div class="as-sec-label">Active structure source</div><div class="as-credit-block"><p><b>' + esc(activeMol.title) + ':</b> ' + esc(activeMol.source) + "</p></div>";
    }
    html += '<div class="as-sec-label">All molecular coordinate sources (wwPDB, CC0)</div><ul class="as-source-list">' +
      manifest.molecules.map((m) => "<li><b>" + esc(m.title) + ":</b> " + esc(m.source) + "</li>").join("") +
      "</ul>";
    infoBodyEl.innerHTML = html;
  }

  function renderSearchHits(query) {
    if (!searchResultsEl) return;
    const q = String(query || "").trim().toLowerCase();
    const list = !q
      ? searchIndex.slice(0, 40)
      : searchIndex.filter((h) => h.search.includes(q)).slice(0, 60);
    if (!list.length) {
      searchResultsEl.innerHTML = '<p class="as-summary">No matching structures, muscles, or molecules.</p>';
      announce("0 search results");
      return;
    }
    searchResultsEl.innerHTML = list.map((h, i) =>
      '<button type="button" class="as-search-hit" data-hit-idx="' + i + '">' +
      '<span class="as-search-hit-main"><span class="as-search-hit-title">' + esc(h.title) + '</span>' +
      '<span class="as-search-hit-sub">' + esc(h.subtitle) + "</span></span>" +
      '<span class="as-search-hit-kind">' + esc(h.kind) + "</span></button>"
    ).join("");
    searchResultsEl._hits = list;
    announce(list.length + " results shown");
  }

  function handleSearchHit(hit) {
    closeSearch();
    const a = hit.action;
    if (a.type === "organ") {
      loadOrganView(a.organId);
    } else if (a.type === "organPart") {
      loadOrganView(a.organId, { selectPart: { key: a.key, side: a.side, fma: a.fma } });
    } else if (a.type === "molecule") {
      loadMoleculeView(a.molId);
    } else if (a.type === "muscle") {
      state.mode = "whole";
      state.layers.muscles = true;
      renderTabs();
      loadWholeBodyView().then(() => {
        pickMuscleAt(a.mid);
      });
    }
  }

  function openSearch() {
    state.lastOpener = document.activeElement;
    searchModalEl.hidden = false;
    searchInputEl.value = "";
    renderSearchHits("");
    searchInputEl.focus();
  }

  function closeSearch() {
    searchModalEl.hidden = true;
    if (state.lastOpener && typeof state.lastOpener.focus === "function") {
      try { state.lastOpener.focus(); } catch (e) {}
    }
  }

  function openInfo() {
    state.lastOpener = document.activeElement;
    renderInfoScreen();
    infoModalEl.hidden = false;
    const btn = infoModalEl.querySelector("button");
    if (btn) btn.focus();
  }

  function closeInfo() {
    infoModalEl.hidden = true;
    if (state.lastOpener && typeof state.lastOpener.focus === "function") {
      try { state.lastOpener.focus(); } catch (e) {}
    }
  }

  /* ---------- Picking & sheet drag ---------- */

  function pickAtClientPoint(clientX, clientY) {
    if (!canvasEl || !camera || !activeMeshes.length) return;
    const rect = canvasEl.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const pickables = activeMeshes.filter((m) => m.visible && !(m.userData && m.userData.key === "skin"));
    const hits = raycaster.intersectObjects(pickables, false);
    if (!hits.length) return;
    const hit = hits[0];
    const obj = hit.object;
    const ud = obj.userData || {};

    if (state.mode === "whole" && ud.packId === "muscles" && hit.face) {
      const midAttr = obj.geometry.getAttribute("_mid");
      if (midAttr) {
        const mid = Math.round(midAttr.getX(hit.face.a));
        pickMuscleAt(mid);
        return;
      }
    }

    if (state.mode === "whole") {
      state.selected = { type: "part", key: ud.key, side: ud.side, fma: ud.fma, title: ud.label || ud.key };
      state.sheetOpen = true;
      applyWholeBodyVisibility();
      renderInspector();
      announce("Selected " + state.selected.title);
    } else if (state.mode === "organ") {
      state.selected = {
        type: "part",
        organId: state.organId,
        key: ud.key,
        side: ud.side,
        fma: ud.fma,
        title: ud.label || ud.key
      };
      state.sheetOpen = true;
      applyOrganStyles();
      renderInspector();
      announce("Selected " + state.selected.title);
    } else if (state.mode === "molecule" && (ud.type === "mitoComplex" || ud.type === "subunit" || ud.type === "nucleo")) {
      state.selected = { type: ud.type, key: ud.key, label: ud.label, summary: ud.summary };
      state.sheetOpen = true;
      renderInspector();
      announce("Selected " + ud.label);
    }
  }

  function pickMuscleAt(mid) {
    if (!manifest || !manifest.muscleNames) return null;
    if (mid < 0 || mid >= manifest.muscleNames.length) return null;
    const name = manifest.muscleNames[mid];
    selectedMuscleMid = mid;
    highlightMuscleMid(mid);
    state.selected = { type: "muscle", mid, name };
    state.sheetOpen = true;
    renderInspector();
    announce("Selected muscle " + name);
    return name;
  }

  function wireSheetDrag() {
    const top = sheetEl.querySelector(".as-sheet-top");
    if (!top) return;
    let dragging = false;
    let startY = 0;
    let startH = 230;
    let moved = false;

    top.addEventListener("pointerdown", (e) => {
      if (window.innerWidth >= 768) return;
      if (e.target.closest(".as-sheet-close")) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startH = sheetEl.getBoundingClientRect().height;
      sheetEl.classList.add("is-dragging");
      try { top.setPointerCapture(e.pointerId); } catch (err) {}
    });

    top.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dy = startY - e.clientY;
      if (Math.abs(dy) > 6) moved = true;
      if (!moved) return;
      const maxH = Math.round(window.innerHeight * 0.82);
      const nextH = Math.max(110, Math.min(maxH, startH + dy));
      sheetEl.style.height = nextH + "px";
    });

    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      sheetEl.classList.remove("is-dragging");
      const curH = sheetEl.getBoundingClientRect().height;
      sheetEl.style.height = "";
      if (!moved) {
        state.sheetFull = !state.sheetFull;
      } else {
        const threshold = window.innerHeight * 0.45;
        state.sheetFull = curH >= threshold;
      }
      sheetEl.classList.toggle("is-full", state.sheetFull);
    }

    top.addEventListener("pointerup", endDrag);
    top.addEventListener("pointercancel", endDrag);
  }

  /* ---------- DOM & Three.js initialization ---------- */

  function ensureDom() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.className = "as-overlay";
    rootEl.id = "smdAnatoScale";
    rootEl.setAttribute("role", "dialog");
    rootEl.setAttribute("aria-modal", "true");
    rootEl.setAttribute("aria-label", "AnatoScale 3D Viewer");
    rootEl.innerHTML =
      '<header class="as-header">' +
        '<button type="button" class="as-icon-btn" id="asBackBtn" aria-label="Back to RadioAnatome">' + ICO.back + "</button>" +
        '<div class="as-tabs" role="tablist" aria-label="Scale level">' +
          '<button type="button" class="as-tab" role="tab" data-mode="whole" aria-selected="true">Whole Body</button>' +
          '<button type="button" class="as-tab" role="tab" data-mode="organ" aria-selected="false" tabindex="-1">Organs</button>' +
          '<button type="button" class="as-tab" role="tab" data-mode="molecule" aria-selected="false" tabindex="-1">Molecules</button>' +
        "</div>" +
        '<button type="button" class="as-icon-btn" id="asSearchBtn" aria-label="Search anatomy and molecules">' + ICO.search + "</button>" +
        '<button type="button" class="as-icon-btn" id="asInfoBtn" aria-label="About and credits">' + ICO.info + "</button>" +
      "</header>" +
      '<div class="as-strip" id="asStrip" role="region" aria-label="Specimen selector"></div>' +
      '<div class="as-main">' +
        '<div class="as-stage-col">' +
          '<div class="as-stage" id="asStage">' +
            '<canvas class="as-canvas" id="asCanvas"></canvas>' +
            '<div class="as-status" id="asStatus" hidden></div>' +
          "</div>" +
          '<div class="as-toolbar" id="asToolbar" role="toolbar" aria-label="View controls"></div>' +
        "</div>" +
        '<aside class="as-sheet is-open" id="asSheet" aria-label="Inspector">' +
          '<div class="as-sheet-top">' +
            '<button type="button" class="as-sheet-handle" id="asSheetHandle" aria-label="Toggle inspector height">' +
              '<span class="as-grab-bar" aria-hidden="true"></span>' +
              '<span class="as-sheet-title" id="asSheetTitle">AnatoScale</span>' +
              '<span class="as-sheet-sub" id="asSheetSub"></span>' +
            "</button>" +
            '<button type="button" class="as-icon-btn as-sheet-close" id="asSheetClose" aria-label="Hide inspector">' + ICO.close + "</button>" +
          "</div>" +
          '<div class="as-sheet-body" id="asSheetBody"></div>' +
        "</aside>" +
      "</div>" +
      '<div class="as-modal" id="asSearch" hidden role="dialog" aria-label="Search AnatoScale">' +
        '<header class="as-header">' +
          '<button type="button" class="as-icon-btn" id="asSearchClose" aria-label="Close search">' + ICO.back + "</button>" +
          '<span class="as-sheet-title" style="padding-left:6px">Search</span>' +
        "</header>" +
        '<div class="as-search-input-wrap"><input type="search" class="as-search-input" id="asSearchInput" placeholder="Search parts, FMA IDs, 201 muscles, or drugs" autocomplete="off" spellcheck="false" /></div>' +
        '<div class="as-modal-body" id="asSearchResults"></div>' +
      "</div>" +
      '<div class="as-modal" id="asInfo" hidden role="dialog" aria-label="About AnatoScale">' +
        '<header class="as-header">' +
          '<button type="button" class="as-icon-btn" id="asInfoClose" aria-label="Close info">' + ICO.back + "</button>" +
          '<span class="as-sheet-title" style="padding-left:6px">About AnatoScale</span>' +
        "</header>" +
        '<div class="as-modal-body" id="asInfoBody"></div>' +
      "</div>" +
      '<div class="as-sr" id="asLive" role="status" aria-live="polite"></div>';

    document.body.appendChild(rootEl);

    stageEl = rootEl.querySelector("#asStage");
    canvasEl = rootEl.querySelector("#asCanvas");
    statusEl = rootEl.querySelector("#asStatus");
    stripEl = rootEl.querySelector("#asStrip");
    toolbarEl = rootEl.querySelector("#asToolbar");
    sheetEl = rootEl.querySelector("#asSheet");
    sheetTitleEl = rootEl.querySelector("#asSheetTitle");
    sheetSubEl = rootEl.querySelector("#asSheetSub");
    sheetBodyEl = rootEl.querySelector("#asSheetBody");
    srLiveEl = rootEl.querySelector("#asLive");
    searchModalEl = rootEl.querySelector("#asSearch");
    searchInputEl = rootEl.querySelector("#asSearchInput");
    searchResultsEl = rootEl.querySelector("#asSearchResults");
    infoModalEl = rootEl.querySelector("#asInfo");
    infoBodyEl = rootEl.querySelector("#asInfoBody");

    wireEvents();
    initThree();
  }

  function initThree() {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0B1114, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0B1114);

    const pmrem = new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xDCEAF0, 0x132026, 0.58);
    const key = new THREE.DirectionalLight(0xFFFFFF, 1.05);
    key.position.set(60, 120, 110);
    const rim = new THREE.DirectionalLight(0x7CC0C8, 0.48);
    rim.position.set(-80, 60, -90);
    scene.add(hemi, key, rim);

    contentGroup = new THREE.Group();
    scene.add(contentGroup);

    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    camera.position.set(45, 95, 220);

    controls = new OrbitControls(camera, canvasEl);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.addEventListener("start", cancelGlide);
    controls.addEventListener("change", () => { needsRender = true; });

    resizeCanvas();
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(resizeCanvas);
      resizeObs.observe(stageEl);
    }
    window.addEventListener("resize", resizeCanvas);
  }

  function resizeCanvas() {
    if (!renderer || !stageEl || !state.open) return;
    const w = Math.max(1, stageEl.clientWidth);
    const h = Math.max(1, stageEl.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  function tick() {
    if (!state.open) { rafId = 0; return; }
    rafId = requestAnimationFrame(tick);
    if (glide) {
      const t = Math.min(1, (performance.now() - glide.start) / glide.dur);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(glide.fromPos, glide.toPos, ease);
      controls.target.lerpVectors(glide.fromTarget, glide.toTarget, ease);
      if (t >= 1) glide = null;
      needsRender = true;
    }
    controls.update();
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
  }

  function wireEvents() {
    rootEl.querySelector("#asBackBtn").addEventListener("click", back);
    rootEl.querySelector("#asSearchBtn").addEventListener("click", openSearch);
    rootEl.querySelector("#asInfoBtn").addEventListener("click", openInfo);
    rootEl.querySelector("#asSearchClose").addEventListener("click", closeSearch);
    rootEl.querySelector("#asInfoClose").addEventListener("click", closeInfo);
    rootEl.querySelector("#asSheetClose").addEventListener("click", () => {
      state.sheetOpen = false;
      sheetEl.classList.remove("is-open");
      renderToolbar();
    });

    // Keyboard roving tabs
    const tablist = rootEl.querySelector(".as-tabs");
    tablist.addEventListener("click", (e) => {
      const btn = e.target.closest(".as-tab");
      if (!btn) return;
      const nextMode = btn.getAttribute("data-mode");
      if (nextMode === state.mode) return;
      switchMode(nextMode);
    });
    tablist.addEventListener("keydown", (e) => {
      const tabs = Array.from(tablist.querySelectorAll(".as-tab"));
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        tabs[nextIdx].focus();
        switchMode(tabs[nextIdx].getAttribute("data-mode"));
      }
    });

    // Specimen strip
    stripEl.addEventListener("click", (e) => {
      const lb = e.target.closest("[data-layer]");
      if (lb) { toggleWholeLayer(lb.getAttribute("data-layer")); return; }
      const ob = e.target.closest("[data-organ]");
      if (ob) { loadOrganView(ob.getAttribute("data-organ")); return; }
      const mb = e.target.closest("[data-mol]");
      if (mb) { loadMoleculeView(mb.getAttribute("data-mol")); }
    });
    stripEl.addEventListener("change", (e) => {
      if (e.target && e.target.id === "asMolCat") {
        state.molCategory = e.target.value;
        renderStrip();
      }
    });

    // Toolbar roving tabindex + actions
    toolbarEl.addEventListener("keydown", (e) => {
      const btns = Array.from(toolbarEl.querySelectorAll("button"));
      const idx = btns.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % btns.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + btns.length) % btns.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = btns.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        btns[idx].tabIndex = -1;
        btns[nextIdx].tabIndex = 0;
        btns[nextIdx].focus();
      }
    });

    toolbarEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tool]");
      if (!btn) return;
      const act = btn.getAttribute("data-tool");
      if (act === "reset") {
        state.isolatedKey = null;
        frameCameraToBox(visibleBox(), new THREE.Vector3(0.32, 0.14, 1), false);
      } else if (act === "sheet") {
        state.sheetOpen = !state.sheetOpen;
        renderInspector();
        renderToolbar();
      } else if (act.startsWith("toggleLayer:")) {
        toggleWholeLayer(act.split(":")[1]);
      } else if (act === "fadeShell") {
        state.organFadeShell = !state.organFadeShell;
        applyOrganStyles();
        renderToolbar();
      } else if (act.startsWith("openMol:")) {
        loadMoleculeView(act.split(":")[1]);
      } else if (act === "toggleCut") {
        state.molCut = !state.molCut;
        renderCurrentMolecule(true);
        renderToolbar();
      } else if (act === "focusSite") {
        focusSelected(false);
      } else if (act === "toggleMem") {
        state.molMembrane = !state.molMembrane;
        renderCurrentMolecule(true);
        renderToolbar();
      } else if (act === "toggleOct") {
        state.octState = state.octState === "outward" ? "inward" : "outward";
        renderCurrentMolecule(true);
        renderToolbar();
      } else if (act === "toggleGprot") {
        state.molGprot = !state.molGprot;
        renderCurrentMolecule(true);
        renderToolbar();
      } else if (act === "toggleCompare") {
        state.molCompare = !state.molCompare;
        renderCurrentMolecule(true);
        renderToolbar();
      }
    });

    // Inspector actions
    sheetBodyEl.addEventListener("click", (e) => {
      const actBtn = e.target.closest("[data-sheet-act]");
      if (actBtn) {
        const a = actBtn.getAttribute("data-sheet-act");
        if (a === "isolate" && state.selected && state.selected.key) {
          state.isolatedKey = state.isolatedKey === state.selected.key ? null : state.selected.key;
          if (state.mode === "whole") applyWholeBodyVisibility();
          else applyOrganStyles();
          renderInspector();
        } else if (a === "clearSel") {
          state.selected = null;
          state.isolatedKey = null;
          if (selectedMuscleMid >= 0) highlightMuscleMid(-1);
          if (state.mode === "whole") applyWholeBodyVisibility();
          else applyOrganStyles();
          renderInspector();
        } else if (a === "focus") {
          focusSelected(false);
        }
        return;
      }

      const latBtn = e.target.closest("[data-lat]");
      if (latBtn) {
        state.laterality = latBtn.getAttribute("data-lat");
        applyOrganStyles();
        renderInspector();
        return;
      }

      const partBtn = e.target.closest("[data-part-key]");
      if (partBtn) {
        state.selected = {
          type: "part",
          organId: state.organId,
          key: partBtn.getAttribute("data-part-key"),
          side: partBtn.getAttribute("data-part-side"),
          fma: partBtn.getAttribute("data-part-fma"),
          title: partBtn.getAttribute("data-part-label")
        };
        applyOrganStyles();
        renderInspector();
        focusSelected(false);
        return;
      }

      const jo = e.target.closest("[data-jump-organ]");
      if (jo) { loadOrganView(jo.getAttribute("data-jump-organ")); return; }

      const jm = e.target.closest("[data-jump-mol]");
      if (jm) { loadMoleculeView(jm.getAttribute("data-jump-mol")); return; }

      const ct = e.target.closest("[data-ct-mod]");
      if (ct && window.ATLAS && typeof window.ATLAS.openAt === "function") {
        const mod = ct.getAttribute("data-ct-mod");
        const sid = ct.getAttribute("data-ct-sid");
        const sl = Number(ct.getAttribute("data-ct-slice")) || 1;
        close();
        window.ATLAS.openAt(mod, sid, sl);
        return;
      }

      const nb = e.target.closest("[data-nucleo]");
      if (nb) {
        const k = nb.getAttribute("data-nucleo");
        state.nucleoVis[k] = !state.nucleoVis[k];
        renderCurrentMolecule(true);
        renderInspector();
        return;
      }

      const mitoBtn = e.target.closest("[data-mito]");
      if (mitoBtn) {
        const k = mitoBtn.getAttribute("data-mito");
        const info = MITO_INFO[k];
        if (info) {
          state.selected = { type: "mitoComplex", key: k, label: info.label, summary: info.summary };
          renderInspector();
          const m = activeMeshes.find((x) => x.userData && x.userData.key === k);
          if (m) frameCameraToBox(new THREE.Box3().setFromObject(m), new THREE.Vector3(0.32, 0.14, 1), false);
        }
      }
    });

    // Search input
    searchInputEl.addEventListener("input", () => renderSearchHits(searchInputEl.value));
    searchResultsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-hit-idx]");
      if (!btn || !searchResultsEl._hits) return;
      const hit = searchResultsEl._hits[Number(btn.getAttribute("data-hit-idx"))];
      if (hit) handleSearchHit(hit);
    });

    // Canvas click picking vs orbit drag
    let downX = 0;
    let downY = 0;
    canvasEl.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
      cancelGlide();
    });
    canvasEl.addEventListener("pointerup", (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
        pickAtClientPoint(e.clientX, e.clientY);
      }
    });

    wireSheetDrag();
  }

  function switchMode(nextMode) {
    state.mode = nextMode;
    state.isolatedKey = null;
    state.selected = null;
    renderTabs();
    if (nextMode === "whole") loadWholeBodyView();
    else if (nextMode === "organ") loadOrganView(state.organId || "heart");
    else loadMoleculeView(state.molId || "statin");
  }

  async function open(opts) {
    if (!enabled()) return false;
    ensureDom();
    state.open = true;
    state.lastOpener = document.activeElement;
    rootEl.classList.add("on");
    document.body.classList.add("as-lock");
    resizeCanvas();
    if (!rafId) tick();

    try {
      await ensureManifest();
    } catch (err) {
      state.errorCount++;
      setStatus("Could not load AnatoScale manifest: " + err.message, { error: true });
      return false;
    }

    if (opts && opts.mode === "organ" && opts.organId) {
      await loadOrganView(opts.organId);
    } else if (opts && opts.mode === "molecule" && opts.molId) {
      await loadMoleculeView(opts.molId);
    } else {
      state.mode = "whole";
      renderTabs();
      await loadWholeBodyView();
    }
    return true;
  }

  function openOrgan(id, opts) {
    return open(Object.assign({}, opts, { mode: "organ", organId: id }));
  }

  function openMolecule(id, opts) {
    return open(Object.assign({}, opts, { mode: "molecule", molId: id }));
  }

  function isOpen() {
    return !!state.open;
  }

  function back() {
    if (!state.open) return false;
    if (searchModalEl && !searchModalEl.hidden) { closeSearch(); return true; }
    if (infoModalEl && !infoModalEl.hidden) { closeInfo(); return true; }
    close();
    return true;
  }

  function close() {
    if (!state.open) return;
    state.open = false;
    cancelGlide();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (rootEl) rootEl.classList.remove("on");
    document.body.classList.remove("as-lock");
    if (state.lastOpener && typeof state.lastOpener.focus === "function") {
      try { state.lastOpener.focus(); } catch (e) {}
    }
  }

  function readFrame() {
    if (!renderer || !scene || !camera) return { lit: 0, hash: "0", width: 0, height: 0 };
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (!w || !h) return { lit: 0, hash: "0", width: w, height: h };
    const sampleCols = 64;
    const sampleRows = 64;
    const px = new Uint8Array(4);
    let lit = 0;
    let hash = 2166136261;
    for (let r = 0; r < sampleRows; r++) {
      const y = Math.floor(((r + 0.5) / sampleRows) * h);
      for (let c = 0; c < sampleCols; c++) {
        const x = Math.floor(((c + 0.5) / sampleCols) * w);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const dr = Math.abs(px[0] - 11);
        const dg = Math.abs(px[1] - 17);
        const db = Math.abs(px[2] - 20);
        if (dr + dg + db > 14) lit++;
        hash = Math.imul(hash ^ px[0] ^ (px[1] << 3) ^ (px[2] << 6), 16777619) >>> 0;
      }
    }
    return { lit, hash: hash.toString(16), width: w, height: h };
  }

  const API = {
    open,
    openOrgan,
    openMolecule,
    isOpen,
    back,
    close,
    enabled,
    _pickMuscleAt: pickMuscleAt,
    _readFrame: readFrame,
    parseNodeName,
    parseGlb,
    decodeMolMesh,
    mitoOffsetFor,
    buildSearchIndex,
    validateManifest
  };
  Object.defineProperty(API, "_state", {
    get() {
      return {
        open: state.open,
        mode: state.mode,
        organId: state.organId,
        molId: state.molId,
        molCut: state.molCut,
        molCompare: state.molCompare,
        molMembrane: state.molMembrane,
        octState: state.octState,
        layers: Object.assign({}, state.layers),
        selected: state.selected,
        selectedMuscleMid,
        sheetOpen: state.sheetOpen,
        sheetFull: state.sheetFull,
        loadingMsg: state.loadingMsg,
        errorCount: state.errorCount,
        meshCount: activeMeshes.length,
        manifestLoaded: !!manifest,
        searchCount: searchIndex.length,
        infoVisible: !!(infoModalEl && !infoModalEl.hidden),
        searchVisible: !!(searchModalEl && !searchModalEl.hidden)
      };
    }
  });

  window.ANATOSCALE = API;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  createRuntime();
}
