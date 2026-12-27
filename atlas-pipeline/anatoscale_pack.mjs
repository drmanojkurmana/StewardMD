#!/usr/bin/env node
// Pack AnatoScale GLB and molecule JSON assets into content-hashed .bin.gz files
// with a verified manifest and provenance document.
// Run from repo/worktree root:
//   node atlas-pipeline/anatoscale_pack.mjs [--src /path/to/learnyourbiology-atlas-models-clean]

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "atlas", "anatoscale");
const DEFAULT_SRC = "/Users/mkk/Downloads/learnyourbiology-atlas-models-clean";

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const SRC = getArg("--src", DEFAULT_SRC);

const CREDIT_ANATOMY = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan";
const CREDIT_MOLECULES = "Molecular coordinate sets built from wwPDB entries (CC0), cited per structure.";

const PART_LABELS = {
  // Body & shared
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
  // Brain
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
  // Heart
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
  // Lungs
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
  // Liver
  gutVeins: "Portal venous system",
  hepaticArtery: "Hepatic artery",
  rightLobe: "Right lobe of liver",
  leftLobe: "Left lobe of liver",
  // GI tract
  veins: "Portal and mesenteric veins",
  appendix: "Appendix",
  rectum: "Rectum",
  esophagus: "Esophagus",
  jejunum: "Jejunum",
  ileum: "Ileum",
  aorticValve: "Aortic valve",
  costalCartilage: "Costal cartilage",
  caudateLobe: "Caudate lobe of liver",
  bileDuct: "Bile duct",
  arteries: "Coeliac and mesenteric arteries",
  taeniae: "Taeniae coli",
  renalVessels: "Renal vessels",
  discs: "Intervertebral discs",
  brainstem: "Brainstem"
};

const SIDE_LABELS = { L: "Left", R: "Right", M: "Midline" };

function humanizeKey(key) {
  if (PART_LABELS[key]) return PART_LABELS[key];
  return String(key || "Structure")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

function parseNodeName(name) {
  const raw = String(name || "");
  const parts = raw.split("|");
  const key = parts[0] || raw;
  const side = parts.length >= 2 && (parts[1] === "L" || parts[1] === "R" || parts[1] === "M") ? parts[1] : "";
  const fma = parts.length >= 3 ? parts[2] : "";
  const baseLabel = humanizeKey(key);
  const label = side === "L" && !/^left /i.test(baseLabel)
    ? "Left " + baseLabel.charAt(0).toLowerCase() + baseLabel.slice(1)
    : side === "R" && !/^right /i.test(baseLabel)
      ? "Right " + baseLabel.charAt(0).toLowerCase() + baseLabel.slice(1)
      : baseLabel;
  return { name: raw, key, side, fma, label, sideLabel: SIDE_LABELS[side] || "" };
}

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function inspectGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546C67) throw new Error("Invalid GLB magic");
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4E4F534A) throw new Error("Invalid GLB JSON chunk");
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const nodes = gltf.nodes || [];
  const meshes = gltf.meshes || [];
  const accessors = gltf.accessors || [];
  let triCount = 0;
  for (const m of meshes) {
    for (const p of m.primitives || []) {
      if (p.indices !== undefined && accessors[p.indices]) {
        triCount += Math.floor(accessors[p.indices].count / 3);
      } else if (p.attributes && p.attributes.POSITION !== undefined && accessors[p.attributes.POSITION]) {
        triCount += Math.floor(accessors[p.attributes.POSITION].count / 3);
      }
    }
  }
  const parts = [];
  const seen = new Set();
  for (const n of nodes) {
    if (!n.name) continue;
    const info = parseNodeName(n.name);
    if (!seen.has(info.name)) {
      seen.add(info.name);
      parts.push({ name: info.name, key: info.key, label: info.label, side: info.side, fma: info.fma });
    }
  }
  return { nodeCount: nodes.length, meshCount: meshes.length, triCount, parts };
}

function parseCsvManifest(csvText) {
  const rows = {};
  const lines = csvText.trim().split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const fields = [];
    let cur = "";
    let inQ = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        if (inQ && line[j + 1] === '"') { cur += '"'; j++; }
        else inQ = !inQ;
      } else if (ch === "," && !inQ) {
        fields.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    fields.push(cur);
    const [type, id, jsonFile, glbFile, credit] = fields;
    rows[type + ":" + id] = { type, id, jsonFile, glbFile, credit };
  }
  return rows;
}

const WHOLE_BODY_SPECS = [
  { id: "body", title: "Body Core", defaultVisible: true },
  { id: "body_extra", title: "Supplementary Structures", defaultVisible: true },
  { id: "vessels", title: "Vessels", defaultVisible: false },
  { id: "muscles", title: "Named Muscles (201)", defaultVisible: false },
  { id: "hair", title: "Hair and Brows", defaultVisible: false }
];

const ORGAN_SPECS = [
  {
    id: "brain",
    title: "Brain",
    subtitle: "Lobes, deep nuclei, ventricles, and brainstem",
    molecules: ["sertraline", "gabapentin", "levothyroxine"],
    ctLinks: [
      { module: "mri-brain-axial", sid: "hippocampus", label: "Hippocampus (MRI Axial)" },
      { module: "mri-brain-axial", sid: "thalamus", label: "Thalamus (MRI Axial)" },
      { module: "mri-brain-axial", sid: "lateral-ventricle", label: "Lateral ventricle (MRI Axial)" },
      { module: "mri-brain-axial", sid: "cerebellar-cortex", label: "Cerebellar cortex (MRI Axial)" },
      { module: "mri-brain-axial", sid: "brainstem", label: "Brainstem (MRI Axial)" }
    ]
  },
  {
    id: "heart",
    title: "Heart",
    subtitle: "Chambers, valves, great vessels, and coronary tree",
    molecules: ["amlodipine", "lisinopril", "tamsulosin", "apixaban", "warfarin"],
    ctLinks: [
      { module: "ct-live-torso-axial", sid: "heart", label: "Heart (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "aorta", label: "Aorta (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "inferior-vena-cava", label: "Inferior vena cava (Torso CT Axial)" },
      { module: "ct-live-body-axial", sid: "heart", label: "Heart (Whole-body CT Axial)" }
    ]
  },
  {
    id: "lungs",
    title: "Lungs",
    subtitle: "Lobes, airways, diaphragm, and thoracic cage",
    molecules: ["albuterol", "ibuprofen"],
    ctLinks: [
      { module: "ct-live-torso-axial", sid: "lower-lobe-right", label: "Right lower lobe (Torso CT)" },
      { module: "ct-live-torso-axial", sid: "middle-lobe-right", label: "Right middle lobe (Torso CT)" },
      { module: "ct-live-torso-axial", sid: "lower-lobe-left", label: "Left lower lobe (Torso CT)" },
      { module: "ct-thorax-axial", sid: "lung", label: "Lung (Thorax CT Axial)" }
    ]
  },
  {
    id: "liver",
    title: "Liver",
    subtitle: "Hepatic lobes, biliary tree, and portal inflow",
    molecules: ["statin", "metformin", "oct1", "warfarin"],
    ctLinks: [
      { module: "ct-live-torso-axial", sid: "liver", label: "Liver (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "gallbladder", label: "Gallbladder (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "portal-vein", label: "Portal vein (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "pancreas", label: "Pancreas (Torso CT Axial)" }
    ]
  },
  {
    id: "gut",
    title: "GI Tract",
    subtitle: "Esophagus, stomach, bowel segments, and accessory organs",
    molecules: ["ibuprofen", "methotrexate", "oct1"],
    ctLinks: [
      { module: "ct-live-torso-axial", sid: "duodenum", label: "Duodenum (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "small-bowel", label: "Small bowel (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "colon", label: "Colon (Torso CT Axial)" },
      { module: "ct-abdomen-axial", sid: "colon", label: "Colon (Abdomen CT Axial)" }
    ]
  },
  {
    id: "organ",
    title: "Viscera Block",
    subtitle: "Centered upper abdominal organs and major vessels",
    molecules: ["statin", "metformin", "oct1", "apixaban"],
    ctLinks: [
      { module: "ct-live-torso-axial", sid: "liver", label: "Liver (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "kidney", label: "Kidney (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "pancreas", label: "Pancreas (Torso CT Axial)" },
      { module: "ct-live-torso-axial", sid: "aorta", label: "Aorta (Torso CT Axial)" }
    ]
  }
];

const MOL_SPECS = [
  {
    id: "albuterol",
    title: "Albuterol (Salbutamol)",
    target: "Beta-2 adrenergic receptor",
    drugClass: "Short-acting beta-2 agonist",
    category: "Lungs",
    organs: ["lungs"],
    variant: "standard",
    summary: "Binds the orthosteric pocket of the beta-2 adrenergic receptor to stabilize Gs protein coupling, raising cyclic AMP and relaxing bronchial smooth muscle."
  },
  {
    id: "amlodipine",
    title: "Amlodipine",
    target: "L-type voltage-gated calcium channel (Cav1.1)",
    drugClass: "Dihydropyridine calcium channel blocker",
    category: "Heart & Vessels",
    organs: ["heart"],
    variant: "standard",
    summary: "Sits inside the transmembrane pore wall adjacent to the calcium selectivity filter, reducing vascular smooth muscle calcium influx and lowering arterial tone."
  },
  {
    id: "apixaban",
    title: "Apixaban",
    target: "Coagulation factor Xa",
    drugClass: "Direct factor Xa inhibitor",
    category: "Heart & Vessels",
    organs: ["heart", "liver"],
    variant: "standard",
    summary: "Occupies the active site of both free and clot-bound factor Xa near the catalytic triad, preventing conversion of prothrombin to thrombin."
  },
  {
    id: "gabapentin",
    title: "Gabapentin",
    target: "Cav1.2 alpha-2-delta-1 subunit",
    drugClass: "Gabapentinoid",
    category: "Brain",
    organs: ["brain"],
    variant: "multisubunit",
    summary: "Targets the alpha-2-delta-1 auxiliary subunit of voltage-gated calcium channels rather than the pore subunit, reducing excitatory neurotransmitter release."
  },
  {
    id: "ibuprofen",
    title: "Ibuprofen",
    target: "Cyclooxygenase-2 (COX-2)",
    drugClass: "Nonsteroidal anti-inflammatory drug",
    category: "Systemic",
    organs: ["lungs", "gut"],
    variant: "standard",
    summary: "Competes with arachidonic acid inside the hydrophobic COX-2 channel above the heme cofactor, lowering inflammatory prostaglandin synthesis."
  },
  {
    id: "levothyroxine",
    title: "Levothyroxine (T4)",
    target: "Thyroid hormone receptor beta",
    drugClass: "Synthetic thyroid hormone",
    category: "Systemic",
    organs: ["brain", "heart"],
    variant: "standard",
    summary: "Shown superposed with active T3 inside the nuclear receptor ligand-binding pocket. T4 carries an extra iodine atom and acts mainly as a prohormone converted to T3."
  },
  {
    id: "lisinopril",
    title: "Lisinopril",
    target: "Angiotensin-converting enzyme (ACE)",
    drugClass: "ACE inhibitor",
    category: "Heart & Vessels",
    organs: ["heart"],
    variant: "standard",
    summary: "Coordinates the catalytic zinc ion inside the ACE active cleft, blocking cleavage of angiotensin I to vasoconstrictor angiotensin II."
  },
  {
    id: "metformin",
    title: "Metformin",
    target: "Mitochondrial complex I",
    drugClass: "Biguanide",
    category: "Liver",
    organs: ["liver"],
    variant: "standard",
    summary: "Binds the quinone channel region of complex I near the iron-sulfur clusters, mildly reducing oxidative phosphorylation and activating AMPK signaling."
  },
  {
    id: "methotrexate",
    title: "Methotrexate",
    target: "Dihydrofolate reductase (DHFR)",
    drugClass: "Antifolate",
    category: "Systemic",
    organs: ["gut", "liver"],
    variant: "standard",
    summary: "Mimics dihydrofolate alongside the NADPH cofactor in the DHFR pocket with far higher affinity, halting tetrahydrofolate regeneration and DNA synthesis."
  },
  {
    id: "mito",
    title: "Mitochondrial OXPHOS",
    target: "Respiratory complexes I to V",
    drugClass: "Organelle assembly",
    category: "Organelles",
    organs: ["heart", "liver"],
    variant: "mito",
    summary: "Assembles the human respirasome (complexes I, III, and IV), cytochrome c, complex II, and ATP synthase (F1, rotor, and stator) separated side by side for inspection."
  },
  {
    id: "nucleosome-1kx5",
    title: "Nucleosome (1KX5)",
    target: "Histone octamer and DNA",
    drugClass: "Chromatin core particle",
    category: "Organelles",
    organs: ["brain", "liver"],
    variant: "nucleosome",
    summary: "Shows 147 base pairs of DNA wrapped around histones H3, H4, H2A, and H2B with flexible histone tails that carry epigenetic marks."
  },
  {
    id: "oct1",
    title: "OCT1 Transporter",
    target: "Organic cation transporter 1 (SLC22A1)",
    drugClass: "Hepatic uptake transporter",
    category: "Liver",
    organs: ["liver", "gut"],
    variant: "dualstate",
    summary: "Alternates between blood-facing (outward-open) and hepatocyte-facing (inward-open) states to carry metformin and other organic cations into liver cells."
  },
  {
    id: "sertraline",
    title: "Sertraline",
    target: "Serotonin transporter (SERT)",
    drugClass: "Selective serotonin reuptake inhibitor",
    category: "Brain",
    organs: ["brain"],
    variant: "standard",
    summary: "Locks SERT in an outward-open state alongside bound sodium and chloride ions, blocking reuptake of synaptic serotonin."
  },
  {
    id: "statin",
    title: "Atorvastatin",
    target: "HMG-CoA reductase",
    drugClass: "HMG-CoA reductase inhibitor",
    category: "Liver",
    organs: ["liver"],
    variant: "standard",
    summary: "Occupies the HMG-binding site of the hepatic enzyme with higher affinity than the natural substrate, reducing endogenous cholesterol synthesis."
  },
  {
    id: "tamsulosin",
    title: "Tamsulosin",
    target: "Alpha-1A adrenergic receptor",
    drugClass: "Selective alpha-1A blocker",
    category: "Heart & Vessels",
    organs: ["heart"],
    variant: "standard",
    summary: "Blocks the orthosteric pocket shared with noradrenaline in alpha-1A adrenergic receptors, relaxing prostatic and smooth muscle tone."
  },
  {
    id: "warfarin",
    title: "Warfarin",
    target: "Vitamin K epoxide reductase (VKOR)",
    drugClass: "Vitamin K antagonist",
    category: "Heart & Vessels",
    organs: ["heart", "liver"],
    variant: "standard",
    summary: "Replaces the vitamin K1 substrate inside the transmembrane VKOR pocket, preventing recycling needed for gamma-carboxylation of clotting factors II, VII, IX, and X."
  }
];

const LIGAND_KEYS = ["drug", "aa", "heme", "t3", "t4", "lis", "met", "coq", "fmn", "nadph", "fol", "metIn", "metOut", "sero", "statin", "hmg", "coa", "nadp", "na", "vitk"];

function resolveCtLinks(links) {
  const verified = [];
  for (const l of links) {
    const atlasPath = join(ROOT, "atlas", l.module, "atlas.json");
    if (!existsSync(atlasPath)) {
      throw new Error(`Missing atlas module for ctLink: ${l.module}`);
    }
    const atlas = JSON.parse(readFileSync(atlasPath, "utf8"));
    if (!atlas.structures || !atlas.structures[l.sid]) {
      throw new Error(`Missing structure "${l.sid}" in atlas/${l.module}/atlas.json`);
    }
    const slice = (atlas.slices || []).find((s) => (s.pins || []).some((p) => p.s === l.sid));
    if (!slice) {
      throw new Error(`No pinned slice for structure "${l.sid}" in atlas/${l.module}/atlas.json`);
    }
    verified.push({ module: l.module, sid: l.sid, slice: slice.i, label: l.label });
  }
  return verified;
}

function writeGz(prefix, id, rawBuf) {
  const gzBuf = gzipSync(rawBuf, { level: 9 });
  const sha = sha256Hex(gzBuf);
  const sha8 = sha.slice(0, 8);
  const fileName = `${prefix}-${id}.${sha8}.bin.gz`;
  writeFileSync(join(OUT_DIR, fileName), gzBuf);
  return {
    url: `/atlas/anatoscale/${fileName}`,
    fileName,
    rawBytes: rawBuf.length,
    gzBytes: gzBuf.length,
    sha256: sha
  };
}

function countMolAtoms(data) {
  if (data.atoms) {
    let total = 0;
    for (const arr of Object.values(data.atoms)) total += Math.floor(arr.length / 4);
    return { kind: "atoms", count: total };
  }
  if (data.proteins) {
    let tris = 0;
    for (const m of Object.values(data.proteins)) tris += m.tris || 0;
    return { kind: "tris", count: tris };
  }
  if (Array.isArray(data.cut)) {
    return { kind: "tris", count: data.cut.reduce((s, m) => s + (m.tris || 0), 0) };
  }
  if (data.inwardCut) return { kind: "tris", count: data.inwardCut.tris || 0 };
  if (data.cut) return { kind: "tris", count: data.cut.tris || 0 };
  if (data.whole) return { kind: "tris", count: data.whole.tris || 0 };
  return { kind: "tris", count: 0 };
}

function main() {
  if (!existsSync(SRC)) {
    throw new Error(`Source directory not found: ${SRC}`);
  }
  const csvPath = join(SRC, "manifest.csv");
  const csvRows = existsSync(csvPath) ? parseCsvManifest(readFileSync(csvPath, "utf8")) : {};

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  // Read muscle names from muscles.json meta.names
  const musclesMeta = JSON.parse(readFileSync(join(SRC, "json", "muscles.json"), "utf8")).meta || {};
  const muscleNames = Array.isArray(musclesMeta.names) ? musclesMeta.names : [];
  if (muscleNames.length !== 201) {
    throw new Error(`Expected 201 muscle names in muscles.json, found ${muscleNames.length}`);
  }

  const wholeBody = [];
  const provRows = [];

  for (const spec of WHOLE_BODY_SPECS) {
    const glbPath = join(SRC, "glb", `${spec.id}.glb`);
    const rawBuf = readFileSync(glbPath);
    const info = inspectGlb(rawBuf);
    const pack = writeGz("glb", spec.id, rawBuf);
    wholeBody.push({
      id: spec.id,
      title: spec.title,
      url: pack.url,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      nodeCount: info.nodeCount,
      triCount: info.triCount,
      defaultVisible: spec.defaultVisible
    });
    provRows.push({
      group: "Whole body GLB",
      id: spec.id,
      file: pack.fileName,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      detail: `${info.nodeCount} nodes, ${info.triCount.toLocaleString("en-US")} tris`,
      credit: CREDIT_ANATOMY
    });
  }

  const organs = [];
  for (const spec of ORGAN_SPECS) {
    const glbPath = join(SRC, "glb", `${spec.id}.glb`);
    const jsonPath = join(SRC, "json", `${spec.id}.json`);
    const rawBuf = readFileSync(glbPath);
    const jsonMeta = JSON.parse(readFileSync(jsonPath, "utf8")).meta || {};
    const info = inspectGlb(rawBuf);
    const pack = writeGz("glb", spec.id, rawBuf);
    const ctLinks = resolveCtLinks(spec.ctLinks);
    organs.push({
      id: spec.id,
      title: spec.title,
      subtitle: spec.subtitle,
      url: pack.url,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      center: Array.isArray(jsonMeta.center) ? jsonMeta.center : [0, 0, 0],
      nodeCount: info.nodeCount,
      triCount: info.triCount,
      parts: info.parts,
      molecules: spec.molecules,
      ctLinks
    });
    provRows.push({
      group: "Organ GLB",
      id: spec.id,
      file: pack.fileName,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      detail: `${info.nodeCount} nodes, ${info.triCount.toLocaleString("en-US")} tris`,
      credit: CREDIT_ANATOMY
    });
  }

  const molecules = [];
  for (const spec of MOL_SPECS) {
    const molPath = join(SRC, "molecules", `${spec.id}.json`);
    const rawBuf = readFileSync(molPath);
    const data = JSON.parse(rawBuf.toString("utf8"));
    const source = data.source || (data.meta && data.meta.source) || (csvRows["molecule:" + spec.id] && csvRows["molecule:" + spec.id].credit) || "";
    if (!source) throw new Error(`Missing verbatim source citation for molecule ${spec.id}`);
    if (source.includes("\u2014") || spec.summary.includes("\u2014")) {
      throw new Error(`Em-dash detected in molecule ${spec.id}`);
    }
    const pack = writeGz("mol", spec.id, rawBuf);
    const ligands = LIGAND_KEYS.filter((k) => data[k] && typeof data[k] === "object" && data[k].el && data[k].pos && data[k].bonds);
    const hasCut = !!(data.cut || data.inwardCut || data.outwardCut);
    const hasMembrane = !!(data.mem || (data.marks && data.marks.membrane));
    const counts = countMolAtoms(data);
    molecules.push({
      id: spec.id,
      title: spec.title,
      target: spec.target,
      drugClass: spec.drugClass,
      category: spec.category,
      organs: spec.organs,
      source,
      url: pack.url,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      variant: spec.variant,
      hasCut,
      hasMembrane,
      ligands,
      summary: spec.summary
    });
    provRows.push({
      group: "Molecule JSON",
      id: spec.id,
      file: pack.fileName,
      rawBytes: pack.rawBytes,
      gzBytes: pack.gzBytes,
      sha256: pack.sha256,
      detail: counts.kind === "atoms" ? `${counts.count.toLocaleString("en-US")} atoms` : `${counts.count.toLocaleString("en-US")} tris (cut/primary)`,
      credit: source
    });
  }

  const manifest = {
    version: 1,
    credits: {
      anatomy: CREDIT_ANATOMY,
      molecules: CREDIT_MOLECULES
    },
    muscleNames,
    wholeBody,
    organs,
    molecules
  };

  writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const totalRaw = provRows.reduce((s, r) => s + r.rawBytes, 0);
  const totalGz = provRows.reduce((s, r) => s + r.gzBytes, 0);

  const md = [
    "# AnatoScale Provenance",
    "",
    "Asset inventory, SHA-256 digests, and verbatim credits for the AnatoScale multi-scale 3D viewer inside RadioAnatome.",
    "",
    "## Credits",
    "",
    `- Anatomy meshes: \`${CREDIT_ANATOMY}\``,
    `- Molecular coordinate sets: \`${CREDIT_MOLECULES}\``,
    "",
    "## Pack Summary",
    "",
    `- Source directory: \`${SRC}\``,
    `- Output directory: \`atlas/anatoscale/\``,
    `- Total packs: ${provRows.length} (5 whole body GLBs, 6 regional organ GLBs, 16 molecular JSON files)`,
    `- Named muscles: ${muscleNames.length}`,
    `- Total raw bytes: ${totalRaw.toLocaleString("en-US")} (${(totalRaw / 1048576).toFixed(2)} MiB)`,
    `- Total gzip bytes: ${totalGz.toLocaleString("en-US")} (${(totalGz / 1048576).toFixed(2)} MiB)`,
    "",
    "## Asset Table",
    "",
    "| Group | ID | Packed file | Raw bytes | Gz bytes | SHA-256 (gz) | Geometry | Credit / Source |",
    "|---|---|---|---:|---:|---|---|---|",
    ...provRows.map((r) =>
      `| ${r.group} | \`${r.id}\` | \`${r.file}\` | ${r.rawBytes} | ${r.gzBytes} | \`${r.sha256}\` | ${r.detail} | ${r.credit.replace(/\|/g, "\\|")} |`
    ),
    ""
  ].join("\n");

  writeFileSync(join(ROOT, "ANATOSCALE_PROVENANCE.md"), md);
  console.log(`Packed ${provRows.length} assets into atlas/anatoscale/ (${(totalRaw / 1048576).toFixed(2)} MiB raw -> ${(totalGz / 1048576).toFixed(2)} MiB gz)`);
}

main();
