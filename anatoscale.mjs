/* AnatoScale: multi-scale 3D anatomy and molecular viewer for RadioAnatome.
   Supports Whole Body (with 201 named muscles via _MID), Regional Organs (FMA linked),
   and Molecular Structures (drug pockets, multi-subunit, dual-state, mitochondria, nucleosome).
   Pure parser and validation helpers are exported at module scope for Node unit tests. */

import * as THREE from "./vendor/three/three.module.min.js";
import { OrbitControls } from "./vendor/three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "./vendor/three/addons/environments/RoomEnvironment.js";
import { tissueMaterial, bothSides } from "./organ-tissue.mjs";

const CREDIT_ANATOMY = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan";
const CREDIT_ORGANS = "Organ models adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0";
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
  cut: "Cut end of vessel",
  blood: "Blood in the cut vessels",
  mucosa: "Rugae of the stomach",
  opened: "Stomach, opened",
  bronchi: "Bronchial tree",
  sternum: "Sternum",
  ribs: "Ribs",
  gutVeins: "Portal venous system",
  hepaticArtery: "Hepatic artery",
  rightLobe: "Right liver, segments V to VIII",
  leftLobe: "Left liver, segments II to IV",
  veins: "Portal and mesenteric veins",
  appendix: "Appendix",
  rectum: "Rectum",
  esophagus: "Esophagus",
  jejunum: "Jejunum",
  ileum: "Ileum",
  aorticValve: "Aortic valve",
  costalCartilage: "Costal cartilage",
  caudateLobe: "Caudate lobe, segment I",
  bileDuct: "Bile duct",
  arteries: "Coeliac and mesenteric arteries",
  taeniae: "Taeniae coli",
  renalVessels: "Renal vessels",
  discs: "Intervertebral discs",
  brainstem: "Brainstem"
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
  portal: "liver",
  coronaryArteries: "heart",
  trachea: "lungs",
  larynx: "lungs",
  esophagus: "gut",
  brainstem: "brain"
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
  [0.36, 0.56, 0.72],
  [0.52, 0.44, 0.68],
  [0.32, 0.62, 0.58],
  [0.64, 0.52, 0.40],
  [0.42, 0.52, 0.74],
  [0.60, 0.42, 0.50]
];

const ANATOMY_COLORS = {
  // Whole body & shared organs
  skeleton: 0xECE4D2,
  vertebrae: 0xE5DCC7,
  teeth: 0xF5F1E6,
  skull: 0xBFD7F2,
  sternum: 0xC8DCF2,
  ribs: 0xC8DCF2,
  brain: 0xE0A99B,
  heart: 0xCC3B4A,
  lungs: 0xD97B8A,
  liver: 0x9C4332,
  gallbladder: 0x45A86E,
  stomach: 0xD97D5E,
  opened: 0xD97D5E,
  mucosa: 0xC75A50,
  pancreas: 0xE0B05C,
  duodenum: 0xCE8968,
  smallint: 0xC98472,
  colon: 0xB8735E,
  appendix: 0xBF6E62,
  rectum: 0xAA6A5A,
  esophagus: 0xC97A73,
  jejunum: 0xCD8772,
  ileum: 0xC47C68,
  spleen: 0x8A4362,
  kidneys: 0xA84B47,
  adrenals: 0xE0B24C,
  ureters: 0xDEC87A,
  bladder: 0xD48F5E,
  aorta: 0xE53949,
  ivc: 0x3F82D6,
  svc: 0x3F82D6,
  portal: 0x6273CE,
  artbranch: 0xE04152,
  veinbranch: 0x3C82D8,
  pulmart: 0x4F90DC,
  pulmvein: 0xDC5566,
  hair: 0x3D3028,
  brows: 0x3D3028,
  nasalcart: 0xB2D0DA,
  // Heart dissection
  ra: 0xB8465A,
  la: 0xCF4654,
  rv: 0xA63547,
  lv: 0xC93444,
  coronaryArteries: 0xFF4757,
  cardiacVeins: 0x4B9BFF,
  pulmonaryArtery: 0x478CE0,
  pulmonaryArteries: 0x478CE0,
  pulmonaryVeins: 0xE35262,
  tricuspid: 0xF0E6D2,
  mitral: 0xF0E6D2,
  pulmonary: 0xE6DAC4,
  papillary: 0xA83E4C,
  // Brain dissection (jewel-muted cortical stain palette)
  frontal: 0x5B8CE8,
  parietal: 0x4BE3A0,
  temporal: 0xF5A65B,
  occipital: 0xA78BFA,
  insula: 0xF472B6,
  cingulate: 0x60A5FA,
  motor: 0xFF6B6B,
  sensory: 0x38BDF8,
  hippocampus: 0xFBBF24,
  amygdala: 0xFB7185,
  thalamus: 0x34D399,
  hypothalamus: 0xF97316,
  basal: 0xC084FC,
  callosum: 0xF2DC9B,
  fornix: 0xFDE68A,
  ventricles: 0x38BDF8,
  choroid: 0xF472B6,
  pituitary: 0xFB923C,
  pineal: 0xFACC15,
  midbrain: 0x6FB2C8,
  pons: 0x5E9BB8,
  medulla: 0x4D85A3,
  cerebellum: 0xE07892,
  vision: 0x52E0C4,
  eyes: 0xE6EEF5,
  cord: 0x8EB8CC,
  // Lungs dissection
  rul: 0xDE7A8B,
  rml: 0xE3947E,
  rll: 0xC9647A,
  lul: 0xD97D9B,
  lll: 0xBF6888,
  trachea: 0xB8D0DC,
  bronchi: 0xA4C4D4,
  larynx: 0xC2D7E2,
  diaphragm: 0xB35D59,
  // Liver / GI
  rightLobe: 0xA64433,
  leftLobe: 0xB8523E,
  hepaticArtery: 0xEE4252,
  gutVeins: 0x5C78CF,
  veins: 0x4C80D4,
  aorticValve: 0xF2D9A6,
  costalCartilage: 0xCFE3EA,
  caudateLobe: 0xC77B4E,
  bileDuct: 0x7FBF4D,
  arteries: 0xE05555,
  taeniae: 0xF0DFC0,
  renalVessels: 0x7A6FD0,
  discs: 0xBFD8E2,
  brainstem: 0xD9C08A
};

const SCALE_LABELS = {
  whole: { label: "~1.7 m", width: 52 },
  brain: { label: "~15 cm", width: 58 },
  heart: { label: "~12 cm", width: 54 },
  lungs: { label: "~22 cm", width: 60 },
  liver: { label: "~18 cm", width: 56 },
  gut: { label: "~30 cm", width: 54 },
  organ: { label: "~20 cm", width: 56 },
  mito: { label: "50 nm", width: 62 },
  "nucleosome-1kx5": { label: "10 nm", width: 58 },
  defaultMol: { label: "12 nm", width: 56 }
};

// Guided continuous single-human zoom pathways for μM·Atlas (1.7 m <-> 12 nm in one 3D scene).
const UM_CHAINS = [
  {
    id: "cardiac",
    label: "Cardiac",
    wholeKey: "heart",
    organId: "heart",
    molId: "amlodipine",
    steps: [
      { t: 0.0, scale: "1.7 m", title: "Full human body" },
      { t: 0.48, scale: "12 cm", title: "Beating heart + Lead II" },
      { t: 1.0, scale: "12 nm", title: "Amlodipine inside CaV1.2" }
    ]
  },
  {
    id: "statin",
    label: "Statin",
    wholeKey: "liver",
    organId: "liver",
    molId: "statin",
    steps: [
      { t: 0.0, scale: "1.7 m", title: "Full human body" },
      { t: 0.48, scale: "18 cm", title: "Liver & portal tree" },
      { t: 1.0, scale: "12 nm", title: "Atorvastatin at HMG-CoA" }
    ]
  },
  {
    id: "airway",
    label: "Airway",
    wholeKey: "lungs",
    organId: "lungs",
    molId: "albuterol",
    steps: [
      { t: 0.0, scale: "1.7 m", title: "Full human body" },
      { t: 0.48, scale: "22 cm", title: "Breathing lungs" },
      { t: 1.0, scale: "12 nm", title: "Albuterol at beta-2 receptor" }
    ]
  },
  {
    id: "brain",
    label: "Brain",
    wholeKey: "brain",
    organId: "brain",
    molId: "sertraline",
    steps: [
      { t: 0.0, scale: "1.7 m", title: "Full human body" },
      { t: 0.48, scale: "15 cm", title: "Brain & cortical lobes" },
      { t: 1.0, scale: "12 nm", title: "Sertraline at SERT" }
    ]
  }
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function formatUmScale(umT, chainId) {
  const organMeters = chainId === "lungs" ? 0.22 : (chainId === "liver" ? 0.18 : (chainId === "brain" ? 0.15 : 0.12));
  const t = Math.max(0, Math.min(1, umT));
  // Two-segment log scale matching the exact zoom keyframes: 0 -> 1.7 m, 0.48 -> organ size, 1.0 -> 12 nm.
  let meters;
  if (t <= 0.48) {
    meters = 1.7 * Math.pow(organMeters / 1.7, t / 0.48);
  } else {
    meters = organMeters * Math.pow(1.2e-8 / organMeters, (t - 0.48) / 0.52);
  }
  if (meters >= 1) return meters.toFixed(1) + " m";
  if (meters >= 0.01) return Math.round(meters * 100) + " cm";
  if (meters >= 0.001) return (meters * 1000).toFixed(1) + " mm";
  if (meters >= 1e-6) return (meters * 1e6 >= 10 ? Math.round(meters * 1e6) : (meters * 1e6).toFixed(1)) + " \u03bcm";
  const nm = meters * 1e9;
  return (nm >= 10 ? Math.round(nm) : nm.toFixed(1)) + " nm";
}

function colorHexForKey(key, fallbackHex) {
  if (ANATOMY_COLORS[key] !== undefined) return ANATOMY_COLORS[key];
  return fallbackHex !== undefined ? fallbackHex : 0xB8C7D6;
}

function cssHex(num) {
  return "#" + (num >>> 0).toString(16).padStart(6, "0");
}

function createFresnelMaterial(rimColorHex, baseAlpha, edgeAlpha, power) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRimColor: { value: new THREE.Color(rimColorHex) },
      uBaseAlpha: { value: baseAlpha },
      uEdgeAlpha: { value: edgeAlpha },
      uPower: { value: power }
    },
    vertexShader: [
      "varying vec3 vNormalW;",
      "varying vec3 vViewDir;",
      "void main() {",
      "  vec4 wp = modelMatrix * vec4(position, 1.0);",
      "  vNormalW = normalize(mat3(modelMatrix) * normal);",
      "  vViewDir = normalize(cameraPosition - wp.xyz);",
      "  vec4 mv = modelViewMatrix * vec4(position, 1.0);", // the same sums as the depth laid before it
      "  gl_Position = projectionMatrix * mv;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uRimColor;",
      "uniform float uBaseAlpha;",
      "uniform float uEdgeAlpha;",
      "uniform float uPower;",
      "varying vec3 vNormalW;",
      "varying vec3 vViewDir;",
      "void main() {",
      "  float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));",
      "  float fres = pow(1.0 - ndv, uPower);",
      "  float alpha = mix(uBaseAlpha, uEdgeAlpha, fres);",
      "  vec3 col = uRimColor * (0.42 + 0.95 * fres);",
      "  gl_FragColor = vec4(col, alpha);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide
  });
}

function createBackdropDome() {
  const geom = new THREE.SphereGeometry(900, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x0D1A2B) },
      uHorizon: { value: new THREE.Color(0x08101C) },
      uBottom: { value: new THREE.Color(0x03050A) }
    },
    vertexShader: [
      "varying vec3 vDir;",
      "void main() {",
      "  vDir = normalize(position);",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uTop;",
      "uniform vec3 uHorizon;",
      "uniform vec3 uBottom;",
      "varying vec3 vDir;",
      "void main() {",
      "  float y = vDir.y;",
      "  vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(y, 0.7)) : mix(uHorizon, uBottom, pow(-y, 0.65));",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  return new THREE.Mesh(geom, mat);
}

// Lead II ECG sample (-0.3 .. 1.0) over normalized beat phase p in [0, 1).
function ecgSample(p) {
  const gauss = (x, mu, sig) => Math.exp(-0.5 * Math.pow((x - mu) / sig, 2));
  return (
    0.16 * gauss(p, 0.16, 0.025) - // P wave
    0.12 * gauss(p, 0.285, 0.008) + // Q dip
    1.00 * gauss(p, 0.305, 0.010) - // R spike
    0.24 * gauss(p, 0.328, 0.009) + // S dip
    0.28 * gauss(p, 0.56, 0.042) // T wave
  );
}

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

// what stands around an organ: it turns to glass with the Shell button (eyes, teeth and nose vanish with the skull)
const SHELL_KEYS = new Set(["skull", "teeth", "eyes", "nasalcart", "ribs", "sternum", "costalCartilage"]);

const glassDepth = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });

const TYPE_COMP_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMP_BYTE_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/* ---------- Pure helpers exported for Node unit tests ---------- */

export function parseNodeName(name) {
  const raw = String(name || "");
  const parts = raw.split("|");
  const key = parts[0] || raw;
  const side = parts.length >= 2 && (parts[1] === "L" || parts[1] === "R" || parts[1] === "M") ? parts[1] : "";
  const fma = parts.length >= 3 ? parts[2] : "";
  if (parts[3]) return { name: raw, key, side, fma, label: parts[3] }; // the atlas's own name of this very part
  const baseLabel = (side === "L" || side === "R") && key === "eyes" ? "Eye" : PART_LABELS[key] || String(key || "Structure")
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

// The organ packs of anatoscale_organs.py store whole numbers marked "normalized": they stand for 0..1 (or -1..1).
function readAccessor(gltf, binView, accessorIdx) {
  const raw = readAccessorRaw(gltf, binView, accessorIdx);
  const acc = gltf.accessors[accessorIdx];
  const top = acc.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[acc.componentType] : 0;
  if (!top) return raw;
  const out = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = Math.max(-1, raw[i] / top);
  return out;
}

function readAccessorRaw(gltf, binView, accessorIdx) {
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
        const nrm = attrs._NRM !== undefined ? readAccessor(gltf, binSlice, attrs._NRM) : null; // the way each corner faces, where a tree is split into named pieces: the light runs on across the split
        const fib = attrs._FIB !== undefined ? new Float32Array(readAccessor(gltf, binSlice, attrs._FIB)) : null; // where a corner lies across and along its muscle (80 cm = 65535), and the muscle's number
        let mid = attrs._MID !== undefined ? readAccessor(gltf, binSlice, attrs._MID) : null;
        if (fib) { mid = new Float32Array(fib.length / 4); for (let i = 0; i < mid.length; i++) { mid[i] = fib[i * 4 + 3]; for (let k = 0; k < 3; k++) fib[i * 4 + k] *= 80 / 65535; fib[i * 4] -= 40; fib[i * 4 + 1] -= 40; } }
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
          fib,
          nrm,
          lit: !!(gltf.asset && gltf.asset.extras && gltf.asset.extras.lit),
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
    const aoRaw = ao ? ao[i] / 255.0 : 0.88;
    const aoVal = Math.pow(aoRaw, 1.45);
    const shVal = sh ? sh[i] / 255.0 : 0.67;
    const shade = (0.24 + 0.82 * aoVal) * (0.80 + 0.30 * shVal);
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
        subtitle: o.title + (/^FMA\d+$/.test(p.fma || "") ? " / " + p.fma : ""),
        search: (p.label + " " + p.key + " " + (p.fma || "") + " " + (p.also || []).join(" ") + " " + o.title).toLowerCase(),
        action: { type: "organPart", organId: o.id, key: p.key, side: p.side, fma: p.fma }
      });
    }
  }

  hits.push(
    { kind: "Cell", title: "Endoplasmic reticulum", subtitle: "Cell organelle (ER)", search: "endoplasmic reticulum er rough smooth ribosomes cell organelle", action: { type: "cell", cellId: "er" } },
    { kind: "Cell", title: "Mitochondria", subtitle: "Cell organelle, respiratory complexes I to V", search: "mitochondria mitochondrion mito oxphos respiratory complexes cell organelle", action: { type: "cell", cellId: "mito" } }
  );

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
  if (!Array.isArray(manifest.wholeBody) || manifest.wholeBody.length !== 4) {
    errs.push("wholeBody must contain 4 entries");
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
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    labels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
    restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/></svg>',
    remove: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>'
  };

  function initialTheme() {
    try {
      const q = window.location.search.match(/[?&]astheme=(light|dark)/);
      if (q) return q[1];
      const saved = window.localStorage.getItem("smd_anatoscale_theme");
      if (saved === "light" || saved === "dark") return saved;
      if (/(^| )(v3-)?dark( |$)/.test(document.body.className)) return "dark";   // a white page in the dark app until told otherwise
      if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
    } catch (e) {}
    return "light";
  }

  const state = {
    open: false,
    theme: initialTheme(),
    mode: "whole", // "whole" | "organ" | "molecule"
    organId: "heart",
    molId: "statin",
    molCategory: "All",
    molCut: true,
    molCompare: false,
    molMembrane: true,
    molGprot: true,
    molDocked: true,
    octState: "outward", // "outward" | "inward"
    layers: {
      organs: true,
      skeleton: true,
      vessels: true,
      muscles: false,
      extra: true,
      skin: true
    },
    organFadeShell: true,
    colorByRegion: false,
    laterality: "all", // "all" | "L" | "R"
    isolatedKey: null,
    hiddenParts: [], // [{scope,key,side,label}] removed structures, per view scope
    selected: null,
    sheetOpen: false,
    sheetFull: false,
    showLabels: true,
    playing: true,
    explode: 0, // 0..1
    heartBpm: 70,
    umActive: false,
    umChainId: "cardiac",
    umT: 0, // 0 = full human (1.7 m) -> 0.48 = organ -> 1.0 = molecule (12 nm)
    umDir: 1, // 1 = zoom in (macro->micro), -1 = zoom out (micro->macro)
    umPlaying: false,
    umSpeed: 1,
    umManualOrbit: false,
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
  let labelsEl = null;
  let labSvgEl = null;
  let scalebarEl = null;
  let ecgWrapEl = null;
  let ecgCanvasEl = null;
  let ecgBpmEl = null;
  let telemetryEl = null;
  let railTitleEl = null;
  let railSubEl = null;
  let railBodyEl = null;
  let statusEl = null;
  let stripEl = null;
  let toolbarEl = null;
  let umHudEl = null;
  let umScrubberEl = null;
  let umScaleReadoutEl = null;
  let umTitleEl = null;
  let umProgressFillEl = null;
  let umScene = null; // { chainId, root, wholeGroup, organGroup, molGroup, wholeMeshes, organMeshes, molMeshes, wholeCenter, organAnchor, d0, d1, d2, ligGroups }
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
  let backdropMesh = null;
  let hemiLight = null;
  let keyLight = null;
  let rimLight = null;
  let fillLight = null;
  let envRT = null;
  let resizeObs = null;
  let rafId = 0;
  let needsRender = true;
  let lastDraw = 0;
  let seeLate = false; // the labels wait for the view to rest
  let glide = null;
  let activeMeshes = [];
  let primaryLigandGroups = [];
  let labelAnchors = []; // { key, side, label, dotColor, pos: Vector3, el: HTMLElement }
  let explodeCenter = new THREE.Vector3();
  let muscleMesh = null;
  let muscleBaseColors = null;
  let selectedMuscleMid = -1;
  let activeDisposables = [];
  let loadToken = 0;
  let simTime = 0;
  let lastFrameMs = 0;
  let dockAnim = 1; // 1 = docked, 0 = undocked
  let ecgHistory = new Float32Array(120);
  let ecgCursor = 0;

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

  function plural(n, word) {
    return n + " " + (n === 1 ? word : word + "s");
  }

  let lastRetryFn = null;

  function setStatus(msg, opts) {
    if (!statusEl) return;
    const isErr = opts && opts.error;
    const pct = opts && typeof opts.progress === "number" ? opts.progress : null;
    if (!msg) {
      statusEl.hidden = true;
      statusEl.classList.remove("is-error");
      statusEl.innerHTML = "";
      state.loadingMsg = "";
      lastRetryFn = null;
      return;
    }
    state.loadingMsg = msg;
    lastRetryFn = (opts && typeof opts.onRetry === "function") ? opts.onRetry : null;
    statusEl.hidden = false;
    statusEl.classList.toggle("is-error", !!isErr);
    let html = "<div>" + esc(msg) + "</div>";
    if (pct !== null && !isErr) {
      const w = Math.max(0, Math.min(100, Math.round(pct * 100)));
      html += '<div class="as-progress-track"><span class="as-progress-fill" style="width:' + w + '%"></span></div>';
    } else if (isErr && lastRetryFn) {
      html += '<button type="button" class="as-status-retry" data-status-retry="1">Retry</button>';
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
    // The app's own list first: it names the exact packs this code needs; the hosted copy may be older.
    const urls = [relUrl];
    const mUrl = mediaUrl(relUrl);
    if (mUrl && mUrl !== relUrl) urls.push(mUrl);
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
    primaryLigandGroups = [];
    labelAnchors = [];
    explodeCenter.set(0, 0, 0);
    umScene = null;
    if (labelsEl) labelsEl.innerHTML = "";
    if (labSvgEl) labSvgEl.innerHTML = "";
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
    if (node.lit) {
      if (node.fib) geom.setAttribute("fib", new THREE.BufferAttribute(node.fib, 4));
      geom.setAttribute("lit", new THREE.BufferAttribute(new Float32Array(node.colors), 4));
    } else if (node.colors) {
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
    if (node.nrm) {
      const n = new Float32Array(posCopy.length);
      for (let i = 0, j = 0; i < n.length; i += 3, j += 4) { n[i] = node.nrm[j]; n[i + 1] = node.nrm[j + 1]; n[i + 2] = node.nrm[j + 2]; }
      geom.setAttribute("normal", new THREE.BufferAttribute(n, 3));
    } else geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  function cancelGlide() {
    glide = null;
  }

  // Phones: when the sheet opens or closes, the model moves into the room that is left, unless the view was zoomed by hand.
  let framed = null, roomAt = 0, roomWas = 0;
  function makeRoom(now) {
    if (!framed || !framed.part || state.mode === "molecule" || state.umActive || state.sheetFull || window.innerWidth >= 768 || glide || now - roomAt < 200) return;
    const f = freeSpace(), still = f && Math.abs(f.part - roomWas) < 0.002;
    roomAt = now;
    roomWas = f ? f.part : 0;
    if (!still || Math.abs(f.part - framed.part) < 0.01) return; // the sheet still slides, or nothing has changed
    const dir = camera.position.clone().sub(controls.target);
    if (Math.abs(dir.length() / framed.dist - 1) > 0.04) { framed.part = f.part; return; }
    frameCameraToBox(framed.box, dir, false);
  }

  function freeSpace() {
    const s = stageEl.getBoundingClientRect(), a = stripEl && stripEl.getBoundingClientRect(), b = toolbarEl && toolbarEl.getBoundingClientRect(), c = state.sheetOpen && sheetEl ? sheetEl.getBoundingClientRect() : null;
    if (!a || !b || !b.height || s.height < 200) return null;
    const top = a.bottom - s.top + (state.mode === "organ" && state.organId === "heart" ? 58 : 10), bot = Math.min(b.top, c ? c.top : Infinity) - s.top - 10;
    return bot - top < 120 ? null : { part: (bot - top) / s.height, off: ((top + bot) / 2) / s.height - 0.5 };
  }

  // Where the chips end and the control bar begins, for what is placed next to them.
  // The page is zoomed on small phones and by the display setting: a measured rectangle is in zoomed dots, a style is not.
  const unzoom = () => { const r = stageEl.getBoundingClientRect().width; return r ? stageEl.clientWidth / r : 1; };
  function measureBars() {
    if (!rootEl || !stageEl || !stripEl || !toolbarEl) return;
    const z = unzoom(), s = rootEl.getBoundingClientRect(), a = stripEl.getBoundingClientRect(), b = toolbarEl.getBoundingClientRect();
    if (a.height) rootEl.style.setProperty("--as-strip-end", Math.round((a.bottom - s.top) * z) + "px");
    if (b.height) rootEl.style.setProperty("--as-bar-top", Math.round((s.bottom - b.top) * z) + "px");
  }

  const hasRail = () => window.innerWidth >= 1100; // narrower tablets have the parts in the side panel only

  function frameCameraToBox(box, dirVec, instant) {
    measureBars();
    if (!box || box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const aspect = Math.max(0.35, camera.aspect || 1);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const phoneSheetOpen = window.innerWidth < 768 && state.sheetOpen;
    const isMobile = window.innerWidth < 768;
    const desktopRail = hasRail();
    const usableHFrac = phoneSheetOpen ? 0.50 : (state.mode === "whole" && isMobile ? 0.66 : 0.78);
    const usableWFrac = isMobile ? 0.80 : 0.62;
    // phones: the model stands in the free space between the chips and the control bar (or the sheet)
    const free = isMobile && state.mode !== "molecule" ? freeSpace() : null;
    const distV = (Math.max(size.y, 0.5) / (2 * Math.tan(vFov / 2))) / (free ? free.part * 0.94 : usableHFrac);
    const distH = (Math.max(size.x, 0.5) / (2 * Math.tan(hFov / 2))) / usableWFrac;
    const distZ = Math.max(size.z, 0.5) * 0.9;
    const dist = Math.max(distV, distH, distZ) * (state.mode === "whole" && isMobile && !free ? 1.14 : 1.08);
    const dir = (dirVec || new THREE.Vector3(0.32, 0.16, 1)).clone().normalize();
    const toTarget = center.clone();
    if (free) {
      toTarget.y += free.off * dist * 2 * Math.tan(vFov / 2);
    } else if (phoneSheetOpen) {
      toTarget.y -= size.y * 0.24;
    } else if (state.mode === "whole" && isMobile) {
      // Lift whole body slightly so ankles/feet stay clear of the floating bottom dock.
      toTarget.y -= size.y * 0.045;
    }
    if (desktopRail) {
      // Shift target slightly left in camera space so the specimen centers between the left rail and right edge.
      const camRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      toTarget.addScaledVector(camRight, -size.x * 0.14);
    }
    const toPos = toTarget.clone().addScaledVector(dir, dist);

    camera.near = Math.max(0.05, dist / 200);
    camera.far = Math.max(2400, dist * 20); // the backdrop stands at 900
    framed = { box: box.clone(), dist, part: free ? free.part : 0 };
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
    if (!state.selected || !state.selected.key || (state.mode === "organ" && state.isolatedKey)) { // an organ alone: all of it in view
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

  function applyColorModeToMesh(mesh) {
    const ud = mesh.userData || {};
    if (ud.stdMat && ud.stdMat.userData.teach) { ud.stdMat.userData.teach(state.colorByRegion); return; }
    if (!ud.origColors || !ud.regionColors) return;
    const colAttr = mesh.geometry && mesh.geometry.getAttribute("color");
    if (!colAttr) return;
    const src = state.colorByRegion ? ud.regionColors : ud.origColors;
    colAttr.array.set(src);
    colAttr.needsUpdate = true;
  }

  function applyExplode() {
    const amt = Math.max(0, Math.min(1, state.explode || 0));
    if (!activeMeshes.length) return;
    const b = new THREE.Box3();
    let has = false;
    for (const m of activeMeshes) {
      if (m.userData && m.userData.restBox && !m.userData.restBox.isEmpty() && m.userData.key !== "skin") {
        b.union(m.userData.restBox);
        has = true;
      }
    }
    const sz = new THREE.Vector3(10, 10, 10);
    if (has) b.getSize(sz);
    const radiusScale = Math.max(sz.x, sz.y, sz.z, 1) * 0.48 * amt;
    // a part that stands alone (isolated, chosen, pulled apart) does not carry the shade of its neighbours
    for (const m of activeMeshes) {
      const ud = m.userData || {}, alone = ud.stdMat && ud.stdMat.userData.alone;
      if (!alone) continue;
      const chosen = state.selected && state.selected.type === "part";
      alone(state.isolatedKey || (chosen && isSelectedPart(ud, state.selected)) ? 1 : Math.min(1, amt * 4));
      bothSides(ud.stdMat, amt > 0.001 || chosen || !!state.isolatedKey);
      m.visible = ud.shown !== false && !(amt <= 0.001 && !chosen && !state.isolatedKey && isBuried(ud));
    }

    for (const m of activeMeshes) {
      const ud = m.userData || {};
      if (!ud.restPos || !ud.restCenter) continue;
      if (amt <= 0.001 || ud.packId === "muscles" || ud.key === "skin" || ud.key === "hair" || ud.key === "brows") {
        m.position.copy(ud.restPos);
        continue;
      }
      const dir = new THREE.Vector3().subVectors(ud.restCenter, explodeCenter);
      const len = dir.length();
      if (len < 0.001) {
        m.position.copy(ud.restPos);
        continue;
      }
      dir.normalize();
      m.position.copy(ud.restPos).addScaledVector(dir, radiusScale * (0.45 + 0.55 * Math.min(1.3, len / Math.max(sz.length() * 0.25, 1))));
    }
    for (const m of activeMeshes) if (m.userData) m.userData.home = m.position.clone();
    needsRender = true;
  }

  /* ---------- Removed (hidden) structures ----------
     Remove hides every mesh of the selected key+side in the current view
     scope. Hidden meshes are visible=false, so the raycaster picking below
     (which filters on m.visible) passes straight through them to deeper
     structures. Entries are scoped per view (whole / organ:<id> /
     molecule:<id> for muM-Atlas steps) and survive mode switches until
     restored from the Removed list, Show all, or Reset. */
  function hiddenScope() {
    if (state.mode === "organ") return "organ:" + state.organId;
    if (state.mode === "molecule") return "molecule:" + state.molId;
    return "whole";
  }
  function hiddenEntryId(e) { return e.scope + "|" + e.key + "|" + (e.side || ""); }
  function isPartHidden(scope, key, side) {
    return state.hiddenParts.some((e) => e.scope === scope && e.key === key &&
      (!e.side || e.side === "M" || !side || side === "M" || e.side === side));
  }
  function meshHidden(ud) {
    return !!ud && !!ud.key && isPartHidden(hiddenScope(), ud.key, ud.side || "");
  }
  function hiddenInScope() {
    const scope = hiddenScope();
    return state.hiddenParts.filter((e) => e.scope === scope);
  }
  function applyVisibility() {
    if (state.mode === "whole") applyWholeBodyVisibility();
    else if (state.mode === "organ") applyOrganStyles();
    else {
      for (const m of activeMeshes) {
        if (meshHidden(m.userData)) m.visible = false;
        else if (m.userData && m.userData.type === "nucleo") m.visible = !!state.nucleoVis[m.userData.key];
        else m.visible = true;
      }
      needsRender = true;
    }
    rebuildLabelAnchors();
    updateLabels();
  }
  function unhide(scope, key, side) {
    const before = state.hiddenParts.length;
    state.hiddenParts = state.hiddenParts.filter((e) =>
      !(e.scope === scope && e.key === key && (!e.side || e.side === "M" || !side || side === "M" || e.side === side)));
    return state.hiddenParts.length !== before;
  }
  function removeSelected() {
    const sel = state.selected;
    if (!sel || !sel.key || sel.type === "muscle" || sel.type === "organ" || sel.type === "molecule") return false;
    const label = sel.title || sel.label || sel.key;
    const entry = { scope: hiddenScope(), key: sel.key, side: sel.side || "", label };
    if (!state.hiddenParts.some((e) => hiddenEntryId(e) === hiddenEntryId(entry))) {
      state.hiddenParts.push(entry);
    }
    if (state.isolatedKey === sel.key) state.isolatedKey = null;
    state.selected = null;
    state.sheetOpen = true;
    applyVisibility();
    renderInspector();
    renderRail();
    announce(label + " removed. Tap a deeper structure, or restore it from the Removed list.");
    return true;
  }
  function restoreHidden(id) {
    const entry = state.hiddenParts.find((e) => hiddenEntryId(e) === id);
    if (!entry) return;
    state.hiddenParts = state.hiddenParts.filter((e) => e !== entry);
    if (entry.scope === hiddenScope()) {
      if (state.mode === "molecule") {
        const m = activeMeshes.find((x) => x.userData && x.userData.key === entry.key);
        state.selected = m ? { type: m.userData.type || "subunit", key: entry.key, label: entry.label, summary: m.userData.summary } : null;
      } else {
        state.selected = { type: "part", organId: state.organId, key: entry.key, side: entry.side, title: entry.label };
      }
      state.sheetOpen = true;
    }
    applyVisibility();
    renderInspector();
    renderRail();
    announce(entry.label + " restored");
  }
  function showAllHidden() {
    const scope = hiddenScope();
    const had = state.hiddenParts.some((e) => e.scope === scope);
    state.hiddenParts = state.hiddenParts.filter((e) => e.scope !== scope);
    if (had) announce("All removed structures restored");
    return had;
  }
  function removedHtml() {
    const list = hiddenInScope();
    if (!list.length) return "";
    // Clean list rows: name left, one simple icon Restore button right.
    return '<section class="as-removed" aria-label="Removed structures">' +
      '<div class="as-removed-head"><span class="as-removed-label">Removed</span>' +
      '<span class="as-removed-count">' + list.length + '</span>' +
      '<button type="button" class="as-show-all" data-sheet-act="showAll" aria-label="Show all removed structures">' + ICO.eye + '<span>Show all</span></button></div>' +
      '<ul class="as-removed-list">' +
      list.map((e) =>
        '<li class="as-removed-row"><span class="as-removed-name">' + esc(e.label) + '</span>' +
        '<button type="button" class="as-restore-btn" data-restore="' + esc(hiddenEntryId(e)) + '" aria-label="Restore ' + esc(e.label) + '" title="Restore ' + esc(e.label) + '">' + ICO.restore + '<span>Restore</span></button></li>'
      ).join("") +
      '</ul></section>';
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
        else if (ud.key === "skeleton" || ud.key === "costalCartilage") vis = state.layers.skeleton;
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
      if (meshHidden(ud)) vis = false;
      m.visible = vis;

      if (ud.key === "skin" && ud.fresnelMat) {
        m.material = ud.fresnelMat;
        continue;
      }
      if (ud.stdMat && m.material !== ud.stdMat) m.material = ud.stdMat;
      m.renderOrder = 0;
      applyColorModeToMesh(m);
      const mat = m.material;
      if (!mat) continue;
      if (state.selected && state.selected.type === "part" && ud.key === state.selected.key) {
        mat.emissive.setHex(0x134C43);
        mat.emissiveIntensity = 0.28;
        mat.transparent = true;
        m.renderOrder = 4; // after the see-through parts, before the glass
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (state.selected && state.selected.type === "part" && ud.key !== "skeleton" && ud.key !== "muscles") {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = 0.28;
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
    seeDirty = true;
    for (const m of activeMeshes) m.userData.shown = m.visible; // before what lies buried is left out
    applyExplode();
    needsRender = true;
  }

  // What is shown when one organ is isolated: all its named pieces. The stomach alone is shown opened, with its lining, its cut wall and the vessels
  // along its curvatures, where the pack has that model; among the other organs it is whole.
  const OPENED = /^(opened|mucosa)$/, hasOpened = () => activeMeshes.some((m) => m.userData.key === "opened");
  const onlyOpened = (ud) => OPENED.test(ud.key) || ud.label === "Cut wall of stomach";
  function standsAlone(ud) {
    if (state.isolatedKey !== "stomach") return ud.key === state.isolatedKey && !onlyOpened(ud);
    if (/gastr/i.test(ud.label || "") && !OPENED.test(ud.key)) return true;
    return hasOpened() ? onlyOpened(ud) : ud.key === "stomach" || ud.label === "Cut end of stomach";
  }

  function applyOrganStyles() {
    if (state.mode !== "organ") return;
    const isSel = state.selected && state.selected.type === "part";
    for (const m of activeMeshes) {
      const ud = m.userData || {};
      const sideOk = state.laterality === "all" || !ud.side || ud.side === "M" || ud.side === state.laterality;
      const isoOk = state.isolatedKey ? standsAlone(ud) : !onlyOpened(ud);
      m.visible = sideOk && isoOk && !meshHidden(ud);
      if (!m.visible) continue;
      const isMatch = isSel && isSelectedPart(ud, state.selected);
      const isShell = SHELL_KEYS.has(ud.key);

      if (state.organFadeShell && !isMatch && /^(eyes|teeth|nasalcart)$/.test(ud.key)) { m.visible = false; continue; } // a glass skull without a stare or a grin
      if (state.organFadeShell && isShell && !isMatch && ud.fresnelMat) {
        m.material = ud.fresnelMat;
        m.renderOrder = 6;
        if (ud.pre) ud.pre.visible = true;
        continue;
      }
      m.renderOrder = 0;
      if (ud.pre) ud.pre.visible = false;
      if (ud.stdMat && m.material !== ud.stdMat) m.material = ud.stdMat;
      applyColorModeToMesh(m);
      const mat = m.material;
      if (!mat) continue;
      if (isMatch) {
        mat.emissive.setHex(0x165E52);
        mat.emissiveIntensity = 0.28;
        mat.transparent = true; // solid, but drawn last: the see-through rest does not wash over it
        m.renderOrder = 4; // after the see-through parts, before the glass
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (isSel && !(state.isolatedKey && standsAlone(ud))) { // of an organ shown alone every named piece stays solid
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
    seeDirty = true;
    for (const m of activeMeshes) m.userData.shown = m.visible; // before what lies buried is left out
    applyExplode();
    needsRender = true;
  }

  function highlightMuscleMid(mid) {
    selectedMuscleMid = mid;
    if (muscleMesh && muscleMesh.userData.stdMat.userData.pick) { muscleMesh.userData.stdMat.userData.pick(mid); needsRender = true; return; }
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

  function buildRegionColors(origColors, hexColor) {
    const out = new Float32Array(origColors.length);
    const col = new THREE.Color(hexColor);
    for (let i = 0; i < origColors.length; i += 3) {
      // Preserve vertex shading/AO luminance while staining with biomedical region color.
      const lum = Math.max(0.28, Math.min(1.18, 0.299 * origColors[i] + 0.587 * origColors[i + 1] + 0.114 * origColors[i + 2]));
      const shade = 0.42 + 0.72 * lum;
      out[i] = Math.min(1, col.r * shade);
      out[i + 1] = Math.min(1, col.g * shade);
      out[i + 2] = Math.min(1, col.b * shade);
    }
    return out;
  }

  function addParsedGlbToScene(parsed, packId) {
    const shellKeys = new Set(["skin"].concat(Array.from(SHELL_KEYS)));
    for (const node of parsed.nodes) {
      const geom = makeGeometryFromGlbNode(node);
      const isSkin = node.key === "skin";
      const isShell = shellKeys.has(node.key);
      const colAttr = geom.getAttribute("color");
      const living = !!node.lit;
      const origColors = colAttr && !living ? new Float32Array(colAttr.array) : null;
      const dotHex = colorHexForKey(node.key, 0x8AA8C0);
      const regionColors = origColors && ANATOMY_COLORS[node.key] !== undefined && packId !== "muscles"
        ? buildRegionColors(origColors, dotHex)
        : null;

      const stdMat = living ? tissueMaterial(node.key, { teach: dotHex, fibres: !!node.fib, far: state.mode === "whole" }) : new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: node.key === "skeleton" || node.key === "skull" || node.key === "teeth" ? 0.58 : (node.key === "heart" || node.key === "aorta" || node.key === "coronaryArteries" ? 0.38 : 0.48),
        metalness: 0.06,
        side: THREE.DoubleSide
      });
      const fresnelMat = isShell
        ? createFresnelMaterial(
            state.theme === "light" ? (isSkin ? 0x52647A : 0x45566B) : (isSkin ? 0xC8D4E3 : 0xDCE6F2),
            state.theme === "light" ? (isSkin ? 0.03 : 0.05) : (isSkin ? 0.025 : 0.04),
            state.theme === "light" ? (isSkin ? 0.24 : 0.36) : (isSkin ? 0.26 : 0.40),
            isSkin ? 2.4 : 2.1
          )
        : null;

      const mesh = new THREE.Mesh(geom, isSkin && fresnelMat ? fresnelMat : stdMat);
      const restBox = geom.boundingBox ? geom.boundingBox.clone() : new THREE.Box3();
      const restCenter = new THREE.Vector3();
      if (!restBox.isEmpty()) restBox.getCenter(restCenter);

      mesh.userData = {
        packId,
        name: node.name,
        key: node.key,
        side: node.side,
        fma: node.fma,
        label: node.label,
        dotColor: cssHex(dotHex),
        stdMat,
        fresnelMat,
        origColors,
        regionColors,
        restPos: mesh.position.clone(),
        restBox,
        restCenter
      };
      if (living) stdMat.userData.teach(state.colorByRegion);
      if (regionColors && state.colorByRegion && colAttr) {
        colAttr.array.set(regionColors);
        colAttr.needsUpdate = true;
      }
      if (fresnelMat && !isSkin) { // clean glass: its depth is laid first, so only the nearest layer shows
        const pre = new THREE.Mesh(geom, glassDepth);
        pre.renderOrder = 5;
        pre.raycast = () => {};
        pre.visible = false;
        mesh.add(pre);
        mesh.userData.pre = pre;
      }
      contentGroup.add(mesh);
      activeMeshes.push(mesh);
      activeDisposables.push(geom, stdMat);
      if (fresnelMat) activeDisposables.push(fresnelMat);
      if (packId === "muscles" && node.mid) {
        muscleMesh = mesh;
        muscleBaseColors = living ? null : new Float32Array(geom.getAttribute("color").array);
      }
    }
    rebuildExplodeCenter();
    rebuildLabelAnchors();
  }

  // Parts nobody can see while the organ is closed and whole: they are not drawn until something opens it. (The see-through skull does not bury the brain.)
  const BURIED = { heart: /^(tricuspid|mitral|aorticValve|pulmonary|papillary)$/, whole: /^(brain|brainstem|cerebellum)$/ };
  function isBuried(ud) {
    if (state.mode === "organ") return state.organId === "heart" && state.laterality === "all" && BURIED.heart.test(ud.key);
    return state.mode === "whole" && state.layers.skeleton && BURIED.whole.test(ud.key);
  }

  function rebuildExplodeCenter() {
    const box = new THREE.Box3();
    let has = false;
    for (const m of activeMeshes) {
      if (m.userData && m.userData.restBox && !m.userData.restBox.isEmpty() && m.userData.key !== "skin") {
        box.union(m.userData.restBox);
        has = true;
      }
    }
    if (has) box.getCenter(explodeCenter);
    else explodeCenter.set(0, 0, 0);
  }

  /* Labels point at what can be seen. The view is drawn once more, unseen, with one flat colour per part; a label is given only to a part that
     shows in it, and is tied to a corner of that very part. Glass parts are left out, parts hidden behind others get no label. */
  const LABEL_SKIP = new Set(["skin", "fat", "hair", "brows", "muscle", "muscles", "skeleton", "vertebrae", "teeth", "skull", "ribs", "sternum", "costalCartilage", "taeniae", "nasalcart", "artbranch", "veinbranch", "cut", "blood"]);
  const SEE_STEP = 1; // css pixels to one dot of that picture: a fine artery must not slip between two dots
  let seeRT = null, seeCost = 0, seeAt = 0, seeView = "", seeDirty = true, seeMats = [], viewWas = "", movedAt = 0;
  const REST_MS = 160; // labels are placed when the view has stood still this long: it costs a second drawing, which a turning finger must not pay

  function viewKey() {
    const e = camera.matrixWorldInverse.elements;
    return Array.from(e, (v) => v.toFixed(2)).join() + "|" + stageEl.clientWidth + "x" + stageEl.clientHeight;
  }

  function seeParts() {
    const w = Math.max(8, Math.ceil(stageEl.clientWidth / SEE_STEP)), h = Math.max(8, Math.ceil(stageEl.clientHeight / SEE_STEP));
    if (!seeRT) seeRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    if (seeRT.width !== w || seeRT.height !== h) seeRT.setSize(w, h);
    const keep = activeMeshes.map((m) => [m, m.material, m.visible, m.renderOrder]);
    const bg = scene.background, sel = state.selected && state.selected.type === "part" ? state.selected : null;
    activeMeshes.forEach((m, i) => {
      const ud = m.userData || {};
      if (!m.visible || !ud.stdMat || m.material !== ud.stdMat) { m.visible = false; return; }
      const mat = seeMats[i] || (seeMats[i] = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, fog: false }));
      mat.color.setRGB(((i + 1) & 255) / 255, ((i + 1) >> 8) / 255, 1);
      const on = !!sel && !state.isolatedKey && isSelectedPart(ud, sel); // the chosen part shines through the rest, which is see-through then
      mat.depthTest = !on; m.renderOrder = on ? 9 : 0; m.material = mat;
    });
    const px = new Uint8Array(w * h * 4), was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    scene.background = null;
    renderer.setRenderTarget(seeRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(seeRT, 0, 0, w, h, px);
    renderer.setRenderTarget(was);
    renderer.setClearColor(clear, alpha);
    scene.background = bg;
    for (const [m, mat, vis, ord] of keep) { m.material = mat; m.visible = vis; m.renderOrder = ord; }
    const id = new Int16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = ((h - 1 - y) * w + x) * 4; id[y * w + x] = px[o + 2] > 250 ? px[o] + px[o + 1] * 256 : 0; }
    return { id, w, h };
  }

  function isSelectedPart(ud, sel) {
    if (sel.name) return ud.name === sel.name || (ud.key === "opened" && sel.key === "stomach" && sel.title === ud.label);
    return ud.key === sel.key && (!sel.side || !ud.side || ud.side === sel.side);
  }

  const fmaShown = (f) => (/^FMA\d+$/.test(f || "") ? f : ""); // some parts carry a key of our own there
  const labelIdOf = (ud) => ud.key + "|" + (ud.side || "") + "|" + (ud.label || "");

  // The corner of the part that lies nearest to the middle of what shows of it, and shows itself.
  function cornerInView(meshes, see, group, tx, ty) {
    const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3(), nm = new THREE.Matrix3();
    let best = null, bd = Infinity;
    for (const m of meshes) {
      const P = m.geometry.getAttribute("position"), N = m.geometry.getAttribute("normal");
      if (!P) continue;
      m.updateWorldMatrix(true, false);
      nm.getNormalMatrix(m.matrixWorld);
      const step = Math.max(1, Math.floor(P.count / 3000));
      for (let i = 0; i < P.count; i += step) {
        v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
        if (N) { n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); c.subVectors(camera.position, v).normalize(); if (n.dot(c) < 0.2) continue; }
        v.project(camera);
        if (v.z < -1 || v.z > 1) continue;
        const x = Math.floor((v.x * 0.5 + 0.5) * see.w), y = Math.floor((-v.y * 0.5 + 0.5) * see.h);
        if (x < 0 || y < 0 || x >= see.w || y >= see.h || !group.has(see.id[y * see.w + x])) continue;
        const q = y * see.w + x;
        if (x < 4 || y < 4 || x > see.w - 5 || y > see.h - 5) continue;
        let edge = 0; // how much of what lies round it belongs to something else: near dots weigh more
        for (let b = -4; b <= 4; b += 2) for (let a = -4; a <= 4; a += 2) if (!group.has(see.id[q + b * see.w + a])) edge += Math.abs(a) <= 2 && Math.abs(b) <= 2 ? 1e5 : 1e4;
        for (let a = -1; a <= 1; a += 2) { if (!group.has(see.id[q + a])) edge += 1e6; if (!group.has(see.id[q + a * see.w])) edge += 1e6; }
        const d = (x - tx) * (x - tx) + (y - ty) * (y - ty) + edge;
        if (d < bd) { bd = d; best = { mesh: m, i }; }
      }
    }
    return bd < 1e6 ? best : null; // only a sliver shows: no label
  }

  // The middle of the face at that corner which looks at us most: a line through a bare corner can slip between two faces.
  function faceAt(mesh, i) {
    const g = mesh.geometry, P = g.getAttribute("position"), I = g.index, out = new THREE.Vector3().fromBufferAttribute(P, i), eye = mesh.worldToLocal(camera.position.clone());
    if (!I) return out;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Triangle(a, b, c), n = new THREE.Vector3(), mid = new THREE.Vector3();
    let best = 0;
    for (let k = 0; k < I.count; k += 3) {
      const x = I.getX(k), y = I.getX(k + 1), z = I.getX(k + 2);
      if (x !== i && y !== i && z !== i) continue;
      a.fromBufferAttribute(P, x); b.fromBufferAttribute(P, y); c.fromBufferAttribute(P, z);
      t.getMidpoint(mid);
      const q = t.getNormal(n).dot(eye.clone().sub(mid).normalize());
      if (q > best) { best = q; out.copy(mid); out.n = n.clone(); }
    }
    // seen between two others the middle may be hidden though the corner is not: then only a little way in from the corner
    mesh.localToWorld(mid.copy(out)).project(camera);
    const own = activeMeshes.indexOf(mesh) + 1, q = Math.floor((-mid.y * 0.5 + 0.5) * seeNow.h) * seeNow.w + Math.floor((mid.x * 0.5 + 0.5) * seeNow.w);
    return seeNow.id[q] === own ? out : out.lerp(a.fromBufferAttribute(P, i), 0.85);
  }

  function rebuildLabelAnchors() { seeDirty = true; needsRender = true; }

  function placeLabels() {
    if (!labelsEl || !camera || !stageEl || stageEl.clientWidth < 10) return;
    seeDirty = false; seeAt = performance.now(); seeView = viewKey();
    const see = seeNow = seeParts(), groups = new Map(), W = see.w, H = see.h;
    activeMeshes.forEach((m, i) => {
      const ud = m.userData || {};
      if (!m.visible || !ud.label || !ud.key || LABEL_SKIP.has(ud.key)) return;
      const g = labelIdOf(ud);
      if (!groups.has(g)) groups.set(g, { g, ud, meshes: [], ids: new Set(), n: 0, x: 0, y: 0 });
      const o = groups.get(g); o.meshes.push(m); o.ids.add(i + 1);
    });
    const list = Array.from(groups.values()), of = new Int16Array(activeMeshes.length + 2).fill(-1);
    list.forEach((o, k) => { for (const q of o.ids) of[q] = k; });
    const top = Math.ceil(64 / SEE_STEP), bot = H - Math.ceil(64 / SEE_STEP), id = see.id;
    for (let y = top; y < bot; y++) for (let x = 0, q = y * W; x < W; x++, q++) { const k = id[q] ? of[id[q]] : -1; if (k >= 0) { const o = list[k]; o.n++; o.x += x; o.y += y; } }
    const had = new Set(labelAnchors.map((a) => a.g)), max = window.innerWidth < 768 ? (state.isolatedKey ? 9 : 7) : 12;
    const weight = (o) => o.n * (had.has(o.g) ? 1.6 : 1) * (/incisura|Rugae/.test(o.ud.label) ? 40 : 1); // what the opened stomach is opened for
    const seen = list.filter((o) => o.n >= (/incisura/.test(o.ud.label) ? 40 : 110)).sort((p, q) => weight(q) - weight(p));
    const cand = seen.slice(0, max + 3), narrow = window.innerWidth < 768, best = new Array(list.length).fill(null);
    for (const o of cand) {
      const pill = Math.min(150, 34 + o.ud.label.length * 7) + 16; // clear of the label itself
      best[list.indexOf(o)] = { cx: o.x / o.n, cy: o.y / o.n, x0: (hasRail() ? 218 + pill : pill) / SEE_STEP, x1: W - pill / SEE_STEP, d: Infinity, x: 0, y: 0 };
    }
    // where the part shows widest: how far each dot lies from the part's rim (two passes), less a little for lying off the middle
    const kOf = (q) => (id[q] ? of[id[q]] : -1), room = new Uint16Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1, q = y * W + 1; x < W - 1; x++, q++) { const k = kOf(q); if (k >= 0 && kOf(q - 1) === k && kOf(q - W) === k) room[q] = 1 + Math.min(room[q - 1], room[q - W], room[q - W - 1]); }
    for (let y = H - 2; y > 0; y--) for (let x = W - 2, q = y * W + W - 2; x > 0; x--, q--) { const k = kOf(q); room[q] = k >= 0 && kOf(q + 1) === k && kOf(q + W) === k ? Math.min(room[q], 1 + Math.min(room[q + 1], room[q + W], room[q + W + 1])) : 0; }
    for (let y = top; y < bot; y++) for (let x = 5, q = y * W + 5; x < W - 5; x++, q++) {
      const k = kOf(q), b = k >= 0 ? best[k] : null;
      if (!b) continue;
      let d = 0.22 * Math.hypot(x - b.cx, y - b.cy) - room[q];
      if (x < b.x0) d += (b.x0 - x) * 0.5; else if (x > b.x1) d += (x - b.x1) * 0.5;
      if (d < b.d) { b.d = d; b.x = x; b.y = y; }
    }
    const picked = [];
    for (const o of cand) {
      if (picked.length >= max) break;
      const b = best[list.indexOf(o)];
      if (!Number.isFinite(b.d)) continue;
      const tx = b.x, ty = b.y;
      const at = cornerInView(o.meshes, see, o.ids, tx, ty);
      if (at) picked.push({ o, at });
    }
    const old = new Map(labelAnchors.map((a) => [a.g, a]));
    labelAnchors = picked.map(({ o, at }) => {
      const ud = at.mesh.userData, was = old.get(o.g), pin = faceAt(at.mesh, at.i);
      let el = was && was.el;
      old.delete(o.g);
      if (!el) {
        el = document.createElement("button");
        el.type = "button";
        el.className = "as-lab";
        el.title = o.ud.label;
        el.setAttribute("data-lab-id", o.g);
        el.innerHTML = '<span class="as-lab-dot" style="--dot:' + esc(ud.dotColor || "#42cdb5") + '"></span><span>' + esc(o.ud.label) + "</span>";
        labelsEl.appendChild(el);
      }
      return { g: o.g, mesh: at.mesh, key: ud.key, side: ud.side || "", label: o.ud.label, seen: o.n, at: pin, n: pin.n, el, w: 0, h: 0 };
    });
    for (const a of old.values()) a.el.remove();
    slotsDirty = true;
    seeCost = Math.round(performance.now() - seeAt);
  }

  // Asked by the tests: under the end of each label's line, which part does a ray from the eye meet first?
  function labelProof() {
    const w = stageEl.clientWidth, h = stageEl.clientHeight, ray = new THREE.Raycaster(), solid = activeMeshes.filter((m) => m.visible && m.userData.stdMat && m.material === m.userData.stdMat
      && !(state.mode === "whole" && /^(art|vein)branch$/.test(m.userData.key))); // seen from two metres most of these are thinner than a dot of the screen; the wider ones count as cover when the labels are placed
    const chosen = state.selected && state.selected.type === "part" && !state.isolatedKey ? solid.filter((m) => isSelectedPart(m.userData, state.selected)) : [];
    return labelAnchors.map((a) => {
      const p = a.mesh.localToWorld(a.at.clone()).project(camera), out = { label: a.label, x: Math.round((p.x * 0.5 + 0.5) * w), y: Math.round((-p.y * 0.5 + 0.5) * h), seen: a.seen };
      ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
      const hit = ray.intersectObjects(chosen, false)[0] || ray.intersectObjects(solid, false)[0]; // a chosen part shines through the rest
      out.hit = hit ? hit.object.userData.label : null;
      return out;
    });
  }

  // Every label looks for the free place at either edge that hides least of the model, keeps clear of the others, of their dots and of the ECG card,
  // and lies near its own dot. seeNow is the unseen picture of placeLabels(): what is not zero there is model.
  let slotsDirty = true, seeNow = null;
  function findSlots(items, b) {
    slotsDirty = false;
    const W = seeNow ? seeNow.w : 0, H = seeNow ? seeNow.h : 0, sum = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) { row += seeNow.id[y * W + x] ? 1 : 0; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; }
    const cl = (v, m) => Math.max(0, Math.min(m, Math.round(v))), under = (x0, y0, x1, y1) => { x0 = cl(x0, W); x1 = cl(x1, W); y0 = cl(y0, H); y1 = cl(y1, H); return sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]; };
    const order = items.slice().sort((p, q) => p.ay - q.ay), slot = new Map();
    const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const meet = (s, r) => { // the slanting part of two lines
      const a = [s.ex, s.y, s.ax, s.ay], c = [r.ex, r.y, r.ax, r.ay];
      return side(...a, c[0], c[1]) * side(...a, c[2], c[3]) < 0 && side(...c, a[0], a[1]) * side(...c, a[2], a[3]) < 0;
    };
    const through = (s, r) => { // a line that runs under another label
      for (let i = 1; i < 12; i++) { const x = s.ex + (s.ax - s.ex) * i / 12, y = s.y + (s.ay - s.y) * i / 12; if (x > r.x0 && x < r.x1 && y > r.t && y < r.u) return 1; }
      return 0;
    };
    // First each label by itself, then twice more with all the others in place.
    for (let turn = 0; turn < 3; turn++) for (const it of order) {
      const w = it.a.w, h = it.a.h, others = order.filter((o) => o !== it && slot.has(o)).map((o) => slot.get(o));
      let best = null;
      for (const isLeft of [true, false]) for (let y = b.top; y <= b.bottom; y += 6) {
        const x0 = isLeft ? b.left + 4 : b.right - 4 - w, x1 = x0 + w, t = y - h / 2, u = y + h / 2;
        if ((b.ecg && x1 > b.ecg.x0 && t < b.ecg.y1) || (b.scale && x0 < b.scale.x1 && u > b.scale.y0)) continue;
        if (others.some((q) => x0 < q.x1 + 6 && q.x0 < x1 + 6 && t < q.u + 6 && q.t < u + 6)) continue;
        const s = { x: (x0 + x1) / 2, y, isLeft, x0, x1, t, u, ax: it.ax, ay: it.ay, ex: isLeft ? x1 + 10 : x0 - 10 };
        let c = 90 * under(x0, t, x1, u) / (w * h) + 0.58 * Math.abs(y - it.ay) + 0.34 * Math.abs((isLeft ? x1 : x0) - it.ax);
        if (it.ax > x0 - 4 && it.ax < x1 + 4 && it.ay > t - 4 && it.ay < u + 4) c += 70;
        for (const o of items) if (o !== it && o.ax > x0 - 3 && o.ax < x1 + 3 && o.ay > t - 3 && o.ay < u + 3) c += 60;
        for (const q of others) c += (meet(s, q) ? 90 : 0) + 60 * (through(s, q) + through(q, s));
        if (!best || c < best.c) best = Object.assign(s, { c });
      }
      if (!best) best = slot.get(it) || { x: b.left + 4 + w / 2, y: b.bottom, isLeft: true, x0: b.left, x1: b.left + w, t: b.bottom - h / 2, u: b.bottom + h / 2, ax: it.ax, ay: it.ay, ex: b.left + w + 10 };
      slot.set(it, best);
      it.a.slot = best;
    }
  }

  // A name on two lines: the pill is as wide as its longer line.
  function hugText(el) {
    el.style.width = "";
    const t = el.lastElementChild;
    if (!t || t.offsetHeight < 26) return;
    const r = document.createRange();
    r.selectNodeContents(t);
    const w = Math.max(0, ...Array.from(r.getClientRects(), (q) => q.width));
    if (w) el.style.width = Math.ceil(w + el.offsetWidth - t.offsetWidth + 1) + "px";
  }

  function updateLabels() {
    if (!labelsEl || !camera || !stageEl) return;
    const key = viewKey(), moving = seeView !== key;
    if (key !== viewWas) { viewWas = key; movedAt = performance.now(); }
    if (state.showLabels && activeMeshes.length && !state.umActive && (seeDirty || moving)) {
      if (seeDirty || (!hand && performance.now() - movedAt > REST_MS)) placeLabels();
      else seeLate = true; // the view still moves: look again when it rests
    }
    const hide = !state.showLabels || !labelAnchors.length;
    labelsEl.hidden = hide;
    if (labSvgEl) labSvgEl.hidden = hide;
    if (hide) {
      if (labSvgEl) labSvgEl.innerHTML = "";
      return;
    }
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w < 10 || h < 10) return;
    for (const a of labelAnchors) if (!a.w) { a.el.style.display = "inline-flex"; hugText(a.el); a.w = a.el.offsetWidth; a.h = a.el.offsetHeight; }

    const isNarrow = window.innerWidth < 768;
    const z = unzoom(), s0 = stageEl.getBoundingClientRect(), y0 = 0; // everything below in the stage's own dots
    const box = (el) => { if (!el || el.hidden || !el.offsetParent) return null; const r = el.getBoundingClientRect(); return { left: (r.left - s0.left) * z, right: (r.right - s0.left) * z, top: (r.top - s0.top) * z, bottom: (r.bottom - s0.top) * z }; };
    const tb = box(stripEl), eb = box(ecgWrapEl), lb = box(scalebarEl), bb = box(toolbarEl), sb = state.sheetOpen ? box(sheetEl) : null;
    const topLeft = tb ? tb.bottom - y0 + 26 : 118, topPad = eb ? Math.max(topLeft, eb.bottom - y0 + 24) : topLeft;
    const botPad = Math.min(bb ? bb.top - y0 - 46 : h - 102, sb && isNarrow ? sb.top - y0 - 24 : h);
    const areaLeft = hasRail() ? 218 : 8;
    const areaRight = w - 8;
    const midX = (areaLeft + areaRight) * 0.5;
    const proj = new THREE.Vector3(), facing = new THREE.Vector3(), toEye = new THREE.Vector3();

    const visibleItems = [];
    for (const a of labelAnchors) {
      if (!a.mesh || !a.mesh.visible) {
        a.el.style.display = "none";
        continue;
      }
      proj.copy(a.at);
      a.mesh.localToWorld(proj);
      const away = moving && a.n && facing.copy(a.n).transformDirection(a.mesh.matrixWorld).dot(toEye.subVectors(camera.position, proj)) < 0; // turned to the far side
      proj.project(camera);
      if (away || proj.z < -1 || proj.z > 1) {
        a.el.style.display = "none";
        continue;
      }
      const ax = (proj.x * 0.5 + 0.5) * w;
      const ay = (-proj.y * 0.5 + 0.5) * h;
      if (ax < -30 || ax > w + 30 || ay < 60 || ay > h - 60) {
        a.el.style.display = "none";
        continue;
      }
      visibleItems.push({ a, ax, ay });
    }

    if (!visibleItems.length) {
      if (labSvgEl) labSvgEl.innerHTML = "";
      return;
    }

    // Single-target molecule: pin pill neatly above the pocket without covering the drug site.
    if (state.mode === "molecule" && visibleItems.length <= 2) {
      let svgHtml = "";
      visibleItems.forEach((it, idx) => {
        const halfW = Math.max(20, (it.a.w || 110) * 0.5);
        const sx = Math.max(areaLeft + halfW, Math.min(areaRight - halfW, midX));
        const sy = Math.max(topLeft, Math.min(botPad, idx === 0 ? topLeft + 8 : botPad - 10));
        it.a.el.style.display = "inline-flex";
        it.a.el.style.left = Math.round(sx) + "px";
        it.a.el.style.top = Math.round(sy) + "px";
        const isAct = !!(state.selected && state.selected.key === it.a.key);
        it.a.el.classList.toggle("is-active", isAct);
        svgHtml += '<line class="as-lab-line' + (isAct ? " is-active" : "") + '" x1="' + Math.round(sx) + '" y1="' + Math.round(sy + 12) + '" x2="' + Math.round(it.ax) + '" y2="' + Math.round(it.ay) + '"/>';
        svgHtml += '<circle class="as-lab-anchor" cx="' + Math.round(it.ax) + '" cy="' + Math.round(it.ay) + '" r="2.5"/>';
      });
      if (labSvgEl) labSvgEl.innerHTML = svgHtml;
      return;
    }

    if (slotsDirty || visibleItems.some((it) => !it.a.slot)) findSlots(visibleItems, { left: areaLeft, right: areaRight, top: topLeft, bottom: botPad, ecg: eb && { x0: eb.left - 8, y1: eb.bottom - y0 + 6 }, scale: lb && { x1: lb.right + 6, y0: lb.top - y0 - 6 } });
    let svgHtml = "";
    for (const it of visibleItems) {
      const { x: sx, y: sy, isLeft } = it.a.slot, halfW = it.a.w * 0.5;
      it.a.el.style.display = "inline-flex";
      it.a.el.style.left = Math.round(sx) + "px";
      it.a.el.style.top = Math.round(sy) + "px";
      const isAct = !!(state.selected && state.selected.type === "part" && isSelectedPart(it.a.mesh.userData, state.selected));
      it.a.el.classList.toggle("is-active", isAct);
      const lx1 = isLeft ? sx + halfW : sx - halfW, elbowX = isLeft ? lx1 + 10 : lx1 - 10;
      svgHtml += '<polyline class="as-lab-line' + (isAct ? " is-active" : "") + '" points="' + Math.round(lx1) + "," + Math.round(sy) + " " + Math.round(elbowX) + "," + Math.round(sy) + " " + Math.round(it.ax) + "," + Math.round(it.ay) + '"/>';
      svgHtml += '<circle class="as-lab-anchor" cx="' + Math.round(it.ax) + '" cy="' + Math.round(it.ay) + '" r="2.2"/>';
    }
    if (labSvgEl) labSvgEl.innerHTML = svgHtml;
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

      for (let i = 0; i < needed.length; i++) {
        const id = needed[i];
        const parsed = await ensureGlbParsed("whole", id, (p) => {
          if (tok === loadToken) setStatus("Loading " + id.replace("_", " "), { progress: (i + p) / needed.length });
        });
        if (tok !== loadToken) return;
        addParsedGlbToScene(parsed, id);
        if (i === 0) { // show the body at once, the rest joins it
          applyWholeBodyVisibility();
          if (!opts || !opts.keepCamera) frameCameraToBox(visibleBox(), new THREE.Vector3(0.24, 0.06, 1), true);
        }
      }
      applyWholeBodyVisibility();
      if (selectedMuscleMid >= 0) highlightMuscleMid(selectedMuscleMid);
      rebuildLabelAnchors();
      updateScaleBar();
      updateTelemetry();
      renderRail();
      if (!opts || !opts.keepCamera) {
        frameCameraToBox(visibleBox(), new THREE.Vector3(0.24, 0.06, 1), true);
      }
      setStatus("");
      announce("Whole body anatomy ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("The body could not be loaded. Check the connection and try again.", { error: true, onRetry: () => loadWholeBodyView(opts) });
    }
  }

  async function toggleWholeLayer(layerKey) {
    state.layers[layerKey] = !state.layers[layerKey];
    if (state.layers[layerKey] && (layerKey === "vessels" || layerKey === "muscles")) {
      const packId = layerKey;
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
          setStatus("This layer could not be loaded. Check the connection and turn it on again.", { error: true });
          return;
        }
      }
    }
    if (layerKey === "muscles" && !state.layers.muscles && selectedMuscleMid >= 0) {
      highlightMuscleMid(-1);
      if (state.selected && state.selected.type === "muscle") state.selected = null;
    }
    applyWholeBodyVisibility();
    rebuildLabelAnchors();
    updateTelemetry();
    renderStrip();
    renderToolbar();
    renderInspector();
    renderRail();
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
      if (opts && opts.selectPart) unhide("organ:" + organId, opts.selectPart.key, opts.selectPart.side || "");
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
      rebuildLabelAnchors();
      updateScaleBar();
      updateTelemetry();
      frameCameraToBox(visibleBox(), new THREE.Vector3(0.32, 0.16, 1), true);
      setStatus("");
      renderStrip();
      renderToolbar();
      renderInspector();
      renderRail();
      announce((manifest.organs.find((o) => o.id === organId) || {}).title + " ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("This organ could not be loaded. Check the connection and try again.", { error: true, onRetry: () => loadOrganView(organId, opts) });
    }
  }

  function addBallAndStickLigand(ligData, ligKey, isCompare) {
    if (!ligData || !Array.isArray(ligData.pos) || !ligData.pos.length) return;
    const grp = new THREE.Group();
    const sphereGeom = new THREE.SphereGeometry(isCompare ? 0.16 : 0.23, 14, 12);
    const cylGeom = new THREE.CylinderGeometry(isCompare ? 0.055 : 0.08, isCompare ? 0.055 : 0.08, 1, 8);
    activeDisposables.push(sphereGeom, cylGeom);

    const pts = ligData.pos.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const center = new THREE.Vector3();
    for (const p of pts) center.add(p);
    center.multiplyScalar(1 / pts.length);

    const matCache = new Map();
    function getMat(colorHex) {
      if (!matCache.has(colorHex)) {
        const m = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: isCompare ? 0x000000 : colorHex,
          emissiveIntensity: isCompare ? 0 : 0.22,
          roughness: 0.28,
          metalness: 0.22,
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
      if (el === "C" && isCompare) col = 0xE6A85C;
      const m = new THREE.Mesh(sphereGeom, getMat(col));
      m.position.copy(pts[i]);
      grp.add(m);
    }

    const bondMat = getMat(isCompare ? 0xD49F55 : 0x5ADBC4);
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
    const undockVec = center.clone().normalize();
    if (undockVec.lengthSq() < 0.01) undockVec.set(0.3, 0.8, 0.4).normalize();
    grp.userData = { ligandKey: ligKey, isCompare, restPos: grp.position.clone(), undockDir: undockVec };
    contentGroup.add(grp);
    if (!isCompare) primaryLigandGroups.push(grp);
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
    const radius = Math.max(size.x, size.z, 8) * 0.72;
    const discGeom = new THREE.CircleGeometry(radius, 64);
    const ringGeom = new THREE.RingGeometry(radius - 0.14, radius, 64);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x42CDB5,
      transparent: true,
      opacity: 0.055,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x5ADBC4,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    activeDisposables.push(discGeom, ringGeom, discMat, ringMat);
    for (const y of ys) {
      const disc = new THREE.Mesh(discGeom, discMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(center.x, y, center.z);
      contentGroup.add(disc);

      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(center.x, y, center.z);
      contentGroup.add(ring);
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
      roughness: 0.44,
      metalness: 0.08,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geom, mat);
    const restBox = geom.boundingBox ? geom.boundingBox.clone() : new THREE.Box3();
    const restCenter = new THREE.Vector3();
    if (!restBox.isEmpty()) restBox.getCenter(restCenter);
    mesh.userData = Object.assign({}, userData || {}, {
      restPos: mesh.position.clone(),
      restBox,
      restCenter,
      stdMat: mat
    });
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
        inst.userData = { type: "nucleo", key: compKey, label: info.label, summary: info.summary, dotColor: cssHex(info.color), restPos: inst.position.clone() };
        contentGroup.add(inst);
        activeMeshes.push(inst);
        activeDisposables.push(mat);
      }
    } else if (meta.variant === "mito") {
      for (const [pKey, meshDict] of Object.entries(data.proteins || {})) {
        const info = MITO_INFO[pKey] || { label: pKey, tint: [0.55, 0.68, 0.74], summary: "" };
        const decoded = decodeMolMesh(meshDict, info.tint);
        const dotCol = "#" + new THREE.Color(info.tint[0], info.tint[1], info.tint[2]).getHexString();
        const mesh = addDecodedMesh(decoded, {
          type: "mitoComplex",
          key: pKey,
          label: info.label,
          summary: info.summary,
          dotColor: dotCol
        });
        const off = mitoOffsetFor(pKey);
        mesh.position.set(off[0], off[1], off[2]);
        mesh.userData.restPos = mesh.position.clone();
      }
    } else if (meta.variant === "multisubunit") {
      const list = state.molCut && Array.isArray(data.cut) ? data.cut : (data.whole || []);
      list.forEach((meshDict, idx) => {
        const info = SUBUNIT_INFO[idx] || { key: "sub" + idx, label: "Subunit " + (idx + 1), tint: CHAIN_PALETTE[idx % CHAIN_PALETTE.length], summary: "" };
        const decoded = decodeMolMesh(meshDict, info.tint);
        const dotCol = "#" + new THREE.Color(info.tint[0], info.tint[1], info.tint[2]).getHexString();
        addDecodedMesh(decoded, {
          type: "subunit",
          key: info.key,
          label: info.label,
          summary: info.summary,
          dotColor: dotCol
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

    dockAnim = state.molDocked ? 1 : 0;
    for (const m of activeMeshes) if (meshHidden(m.userData)) m.visible = false;
    rebuildExplodeCenter();
    rebuildLabelAnchors();
    updateScaleBar();
    updateTelemetry();
    if (!keepCamera) {
      const b = new THREE.Box3().setFromObject(contentGroup);
      frameCameraToBox(b, new THREE.Vector3(0.32, 0.16, 1), true);
    }
    needsRender = true;
  }

  /* ---------- Cell tab: mitochondria + endoplasmic reticulum only ---------- */
  function renderEndoplasmicReticulum() {
    clearSceneGroup();
    const parts = [
      { key: "rough_er", label: "Rough endoplasmic reticulum", color: 0x4fa3a5, summary: "Flattened membrane sheets studded with ribosomes. Secretory and membrane proteins are made, folded and checked in the lumen." },
      { key: "smooth_er", label: "Smooth endoplasmic reticulum", color: 0xe0a458, summary: "Tubular membrane without ribosomes. Makes lipids and steroids, detoxifies drugs and stores calcium." },
      { key: "ribosomes", label: "Ribosomes", color: 0x8a5a44, summary: "Ribosomes on the rough ER translate mRNA into protein that enters the ER lumen." }
    ];
    const byKey = {};
    for (const p of parts) byKey[p.key] = p;
    function addTube(points, radius, part, flat) {
      const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(q[0], q[1], q[2])));
      const geom = new THREE.TubeGeometry(curve, 64, radius, 12, false);
      const mat = new THREE.MeshStandardMaterial({ color: part.color, roughness: 0.42, metalness: 0.05 });
      const mesh = new THREE.Mesh(geom, mat);
      if (flat) mesh.scale.y = 0.55;
      mesh.userData = { type: "cellPart", key: part.key, label: part.label, summary: part.summary, dotColor: cssHex(part.color), restPos: mesh.position.clone() };
      contentGroup.add(mesh);
      activeMeshes.push(mesh);
      activeDisposables.push(geom, mat);
      return mesh;
    }
    // Rough ER: stacked wavy sheets around a clear centre.
    for (let layer = 0; layer < 5; layer++) {
      const y = -2.6 + layer * 1.3;
      const r = 4.6 - Math.abs(layer - 2) * 0.55;
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 1.55 - Math.PI * 0.78;
        pts.push([Math.sin(a) * r, y + Math.sin(i * 1.7 + layer) * 0.28, Math.cos(a) * r * 0.62 - 0.6]);
      }
      addTube(pts, 0.42, byKey.rough_er, true);
    }
    // Smooth ER: branching tubules on the right.
    const tubules = [
      [[2.2, -2.4, 0.6], [4.4, -1.8, 1.2], [5.6, -0.4, 0.4], [5.2, 1.2, -0.6]],
      [[2.6, 0.2, 0.8], [4.8, 0.8, 1.6], [6.0, 2.2, 0.8], [5.4, 3.4, -0.2]],
      [[1.8, 2.4, 0.2], [3.8, 3.0, 1.0], [5.2, 3.8, 0.2]]
    ];
    for (const t of tubules) addTube(t, 0.34, byKey.smooth_er, false);
    // Ribosomes: small spheres dotted over the rough sheets.
    const ribGeom = new THREE.SphereGeometry(0.17, 10, 8);
    const ribMat = new THREE.MeshStandardMaterial({ color: byKey.ribosomes.color, roughness: 0.6, metalness: 0.02 });
    const ribCount = 130;
    const ribs = new THREE.InstancedMesh(ribGeom, ribMat, ribCount);
    const dummy = new THREE.Object3D();
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < ribCount; i++) {
      const layer = Math.floor(rand() * 5);
      const y = -2.6 + layer * 1.3 + (rand() - 0.5) * 0.5;
      const r = 4.6 - Math.abs(layer - 2) * 0.55;
      const a = (rand() * 1.55 - 0.78) * Math.PI;
      dummy.position.set(Math.sin(a) * r, y + 0.32, Math.cos(a) * r * 0.62 - 0.6 + (rand() - 0.5) * 0.5);
      dummy.scale.setScalar(0.8 + rand() * 0.5);
      dummy.updateMatrix();
      ribs.setMatrixAt(i, dummy.matrix);
    }
    ribs.instanceMatrix.needsUpdate = true;
    ribs.userData = { type: "cellPart", key: "ribosomes", label: byKey.ribosomes.label, summary: byKey.ribosomes.summary, dotColor: cssHex(byKey.ribosomes.color), restPos: ribs.position.clone() };
    contentGroup.add(ribs);
    activeMeshes.push(ribs);
    activeDisposables.push(ribGeom, ribMat);
    for (const m of activeMeshes) if (meshHidden(m.userData)) m.visible = false;
    rebuildExplodeCenter();
    rebuildLabelAnchors();
    updateScaleBar();
    updateTelemetry();
    const b = new THREE.Box3().setFromObject(contentGroup);
    frameCameraToBox(b, new THREE.Vector3(0.32, 0.16, 1), true);
    needsRender = true;
  }

  async function loadCellView(cellId) {
    state.cellId = cellId === "er" ? "er" : "mito";
    state.umActive = false;
    if (state.cellId === "mito") {
      await loadMoleculeView("mito");
      return;
    }
    const tok = ++loadToken;
    state.mode = "molecule";
    state.molId = "er";
    state.selected = { type: "molecule", molId: "er", title: "Endoplasmic reticulum", subtitle: "Rough and smooth ER" };
    renderTabs();
    renderStrip();
    renderToolbar();
    renderEndoplasmicReticulum();
    if (tok !== loadToken) return;
    setStatus("");
    renderInspector();
    renderRail();
    announce("Endoplasmic reticulum ready");
  }

  async function loadMoleculeView(molId) {
    const tok = ++loadToken;
    state.mode = "molecule";
    state.molId = molId;
    state.molDocked = true;
    dockAnim = 1;
    const meta = manifest.molecules.find((m) => m.id === molId);
    state.selected = meta ? { type: "molecule", molId: meta.id, title: meta.title, subtitle: meta.target } : null;
    clearSceneGroup();
    renderTabs();
    renderStrip();
    renderToolbar();
    renderInspector();
    renderRail();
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
      renderRail();
      announce((meta ? meta.title : molId) + " ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("This molecule could not be loaded. Check the connection and try again.", { error: true, onRetry: () => loadMoleculeView(molId) });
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
    const activeTab = state.mode === "molecule" ? "cell" : state.mode;
    btns.forEach((btn) => {
      const m = btn.getAttribute("data-mode");
      const active = m === activeTab;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
    });
  }

  function currentUmChain() {
    return UM_CHAINS.find((c) => c.id === state.umChainId) || UM_CHAINS[0];
  }

  function umStageLabel(chain, t) {
    if (t < 0.30) return chain.steps[0].title;
    if (t < 0.72) return chain.steps[1].title;
    return chain.steps[2].title;
  }

  function makeUmGlbMeshes(parsed, packId, targetGroup, isShellFade) {
    const shellKeys = new Set(["skin"].concat(Array.from(SHELL_KEYS)));
    const meshes = [];
    for (const node of parsed.nodes) {
      if (node.key === "fat" || node.key === "muscle") continue;
      const geom = makeGeometryFromGlbNode(node);
      const isSkin = node.key === "skin";
      const isShell = shellKeys.has(node.key);
      const colAttr = geom.getAttribute("color");
      if (colAttr && !node.lit && ANATOMY_COLORS[node.key] !== undefined && packId !== "muscles") {
        const stained = buildRegionColors(colAttr.array, colorHexForKey(node.key, 0x8AA8C0));
        colAttr.array.set(stained);
        colAttr.needsUpdate = true;
      }

      let mat;
      let baseOpacity = 1;
      let isFresnel = false;
      if (isSkin || (isShellFade && isShell)) {
        const isLight = state.theme === "light";
        mat = createFresnelMaterial(
          isLight ? (isSkin ? 0x52647A : 0x45566B) : (isSkin ? 0xC8D4E3 : 0xDCE6F2),
          isLight ? (isSkin ? 0.03 : 0.05) : (isSkin ? 0.025 : 0.04),
          isLight ? (isSkin ? 0.24 : 0.36) : (isSkin ? 0.26 : 0.40),
          isSkin ? 2.4 : 2.1
        );
        baseOpacity = isLight ? (isSkin ? 0.24 : 0.36) : (isSkin ? 0.26 : 0.40);
        isFresnel = true;
      } else if (node.lit) {
        mat = tissueMaterial(node.key, { fibres: !!node.fib });
      } else {
        mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: node.key === "skeleton" || node.key === "skull" ? 0.56 : 0.42,
          metalness: 0.06,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 1,
          depthWrite: true
        });
      }

      const mesh = new THREE.Mesh(geom, mat);
      const restBox = geom.boundingBox ? geom.boundingBox.clone() : new THREE.Box3();
      mesh.userData = { packId, key: node.key, side: node.side, label: node.label, restBox, baseOpacity, isFresnel };
      targetGroup.add(mesh);
      meshes.push(mesh);
      activeMeshes.push(mesh);
      activeDisposables.push(geom, mat);
    }
    return meshes;
  }

  function makeUmMolMeshes(meta, data, targetGroup) {
    const meshes = [];
    const ligGroups = [];
    const addDecoded = (decoded) => {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(decoded.positions, 3));
      geom.setAttribute("color", new THREE.BufferAttribute(decoded.colors, 3));
      geom.setIndex(new THREE.BufferAttribute(decoded.indices, 1));
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.08,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: true
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.userData = { type: "umMol", baseOpacity: 1, isFresnel: false };
      targetGroup.add(mesh);
      meshes.push(mesh);
      activeMeshes.push(mesh);
      activeDisposables.push(geom, mat);
    };

    if (meta.variant === "multisubunit") {
      const list = Array.isArray(data.cut) ? data.cut : (data.whole || []);
      list.forEach((meshDict, idx) => {
        const info = SUBUNIT_INFO[idx] || { tint: CHAIN_PALETTE[idx % CHAIN_PALETTE.length] };
        addDecoded(decodeMolMesh(meshDict, info.tint));
      });
    } else if (meta.variant === "dualstate") {
      addDecoded(decodeMolMesh(data.outwardCut || data.outward));
    } else {
      addDecoded(decodeMolMesh(data.cut || data.whole));
      if (data.gprot) addDecoded(decodeMolMesh(data.gprot, [0.46, 0.56, 0.64]));
    }

    const addLig = (ligData) => {
      if (!ligData || !Array.isArray(ligData.pos) || !ligData.pos.length) return;
      const grp = new THREE.Group();
      const sphereGeom = new THREE.SphereGeometry(0.24, 14, 12);
      const cylGeom = new THREE.CylinderGeometry(0.08, 0.08, 1, 8);
      activeDisposables.push(sphereGeom, cylGeom);
      const pts = ligData.pos.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const ctr = new THREE.Vector3();
      pts.forEach((p) => ctr.add(p));
      ctr.multiplyScalar(1 / pts.length);
      const matCache = new Map();
      const getMat = (colHex) => {
        if (!matCache.has(colHex)) {
          const m = new THREE.MeshStandardMaterial({
            color: colHex,
            emissive: colHex,
            emissiveIntensity: 0.24,
            roughness: 0.26,
            metalness: 0.22,
            transparent: true,
            opacity: 0
          });
          matCache.set(colHex, m);
          meshes.push({ material: m, visible: true, userData: { baseOpacity: 1, isFresnel: false } });
          activeDisposables.push(m);
        }
        return matCache.get(colHex);
      };
      for (let i = 0; i < pts.length; i++) {
        const el = (ligData.el && ligData.el[i]) || "C";
        const col = el === "C" ? 0x42CDB5 : (ELEMENT_COLORS[el] || 0x8AA0AC);
        const sm = new THREE.Mesh(sphereGeom, getMat(col));
        sm.position.copy(pts[i]);
        grp.add(sm);
      }
      const bondMat = getMat(0x5ADBC4);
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
      const undockDir = ctr.clone().normalize();
      if (undockDir.lengthSq() < 0.01) undockDir.set(0.3, 0.7, 0.5).normalize();
      grp.userData = { restPos: grp.position.clone(), undockDir };
      targetGroup.add(grp);
      ligGroups.push(grp);
    };

    for (const k of Object.keys(data)) {
      if (PRIMARY_LIGAND_KEYS.has(k)) addLig(data[k]);
    }

    return { meshes, ligGroups };
  }

  function setUmLayerOpacity(meshList, alpha) {
    const a = Math.max(0, Math.min(1, alpha));
    const vis = a > 0.01;
    for (const m of meshList) {
      if (m.visible !== undefined && m.geometry) m.visible = vis;
      const mat = m.material;
      if (!mat) continue;
      const ud = m.userData || {};
      if (ud.isFresnel && mat.uniforms) {
        const isLight = state.theme === "light";
        const isSkin = ud.key === "skin";
        mat.uniforms.uBaseAlpha.value = (isLight ? (isSkin ? 0.03 : 0.05) : (isSkin ? 0.025 : 0.04)) * a;
        mat.uniforms.uEdgeAlpha.value = (ud.baseOpacity || 0.3) * a;
      } else {
        const targetOp = (ud.baseOpacity !== undefined ? ud.baseOpacity : 1) * a;
        mat.opacity = targetOp;
        // Keep transparent flag steady during zoom to avoid mid-dive shader recompiles.
        mat.depthWrite = targetOp > 0.55;
      }
    }
  }

  function applyUmFrame(umT, updateCamera) {
    if (!umScene || !camera || !controls) return;
    const t = Math.max(0, Math.min(1, umT));
    state.umT = t;

    // Smooth overlapping Powers-of-Ten cross-fades (zero hard cuts, zero blank frames).
    const wholeA = 1 - smoothstep(0.18, 0.42, t);
    const organIn = smoothstep(0.16, 0.38, t);
    const organOut = 1 - smoothstep(0.58, 0.80, t);
    const organA = Math.min(organIn, organOut);
    const molA = smoothstep(0.60, 0.82, t);

    setUmLayerOpacity(umScene.wholeMeshes, wholeA);
    setUmLayerOpacity(umScene.organMeshes, organA);
    setUmLayerOpacity(umScene.molMeshes, molA);

    // Subtle drug docking settle as camera dives inside the molecular pocket.
    const dockP = smoothstep(0.76, 0.96, t);
    for (const grp of umScene.ligGroups) {
      const ud = grp.userData || {};
      if (ud.restPos && ud.undockDir) {
        grp.position.copy(ud.restPos).addScaledVector(ud.undockDir, (1 - dockP) * 3.8);
      }
    }

    if (updateCamera && !state.umManualOrbit) {
      const { wholeCenter, organAnchor, d0, d1, d2 } = umScene;
      // Exponential distance interpolation for true constant perceived zoom speed.
      let dist;
      if (t <= 0.5) {
        const u = smoothstep(0, 1, t / 0.5);
        dist = d0 * Math.pow(d1 / d0, u);
      } else {
        const u = smoothstep(0, 1, (t - 0.5) / 0.5);
        dist = d1 * Math.pow(d2 / d1, u);
      }

      const tgtU = smoothstep(0.02, 0.36, t);
      const target = new THREE.Vector3().lerpVectors(wholeCenter, organAnchor, tgtU);
      // Gently bias mobile framing upward out of the floating bottom HUD.
      if (window.innerWidth < 768 && t > 0.6) {
        const hudBias = smoothstep(0.6, 0.92, t);
        target.y -= (dist * 0.085) * hudBias;
      }

      // Gentle documentary camera arc during zoom.
      const azim = 0.22 - 0.28 * Math.sin(t * Math.PI);
      const elev = 0.06 + 0.14 * Math.sin(t * Math.PI);
      const dir = new THREE.Vector3(
        Math.sin(azim) * Math.cos(elev),
        Math.sin(elev),
        Math.cos(azim) * Math.cos(elev)
      ).normalize();

      camera.near = Math.max(0.002, dist / 200);
      camera.far = Math.max(1200, dist * 30);
      camera.updateProjectionMatrix();
      camera.position.copy(target).addScaledVector(dir, dist);
      controls.target.copy(target);
      // Snap damping immediately during scripted/scrubbed zoom so target never lags behind.
      const prevDamp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamp;
    }

    // Live ECG card appears smoothly when inside the Cardiac heart zone.
    if (ecgWrapEl) {
      ecgWrapEl.hidden = !(umScene.chainId === "cardiac" && t >= 0.26 && t <= 0.78);
    }

    // Live HUD updates without rebuilding DOM every frame.
    const chain = currentUmChain();
    const scaleStr = formatUmScale(t, chain.id);
    if (umScaleReadoutEl) umScaleReadoutEl.textContent = scaleStr;
    if (umTitleEl) umTitleEl.textContent = chain.label + ": " + umStageLabel(chain, t);
    if (umScrubberEl && document.activeElement !== umScrubberEl) {
      umScrubberEl.value = String(Math.round(t * 1000));
    }
    if (umProgressFillEl) umProgressFillEl.style.width = (t * 100).toFixed(1) + "%";
    if (scalebarEl) {
      scalebarEl.innerHTML = '<div class="as-scalebar-line" style="width:56px"></div><span>' + esc(scaleStr) + "</span>";
    }
    if (telemetryEl) telemetryEl.hidden = true;
    needsRender = true;
  }

  async function loadUmJourney(chainId) {
    const tok = ++loadToken;
    state.umActive = true;
    state.umChainId = chainId || state.umChainId || "cardiac";
    state.umT = 0;
    state.umDir = 1;
    state.umManualOrbit = false;
    state.umPlaying = !reducedMotion();
    const chain = currentUmChain();

    clearSceneGroup();
    if (labelsEl) labelsEl.hidden = true;
    if (labSvgEl) labSvgEl.hidden = true;
    renderTabs();
    renderStrip();
    renderUmHud();
    setStatus("Preparing continuous " + chain.label + " zoom", { progress: 0.12 });

    try {
      // 1. Preload whole human layers
      const wholeIds = ["body", "body_extra", "vessels"];
      const parsedWhole = {};
      for (let i = 0; i < wholeIds.length; i++) {
        const parsed = await ensureGlbParsed("whole", wholeIds[i], (p) => {
          if (tok === loadToken) setStatus("Loading human body", { progress: (i + p) / 6 });
        });
        if (tok !== loadToken) return;
        parsedWhole[wholeIds[i]] = parsed;
      }

      // 2. Preload high-res target organ dissection
      const organParsed = await ensureGlbParsed("organ", chain.organId, (p) => {
        if (tok === loadToken) setStatus("Loading " + chain.organId, { progress: (4 + p) / 6 });
      });
      if (tok !== loadToken) return;

      // 3. Preload target molecule JSON
      const molMeta = manifest.molecules.find((m) => m.id === chain.molId);
      if (!state.loadedMols[chain.molId]) {
        const bytes = await fetchPackBytes(molMeta, (p) => {
          if (tok === loadToken) setStatus("Loading " + (molMeta ? molMeta.title : chain.molId), { progress: (5 + p) / 6 });
        });
        if (tok !== loadToken) return;
        state.loadedMols[chain.molId] = JSON.parse(new TextDecoder("utf-8").decode(bytes));
      }
      const molData = state.loadedMols[chain.molId];

      // Build unified nested hierarchy inside ONE scene
      const root = new THREE.Group();
      const wholeGroup = new THREE.Group();
      const organGroup = new THREE.Group();
      const molGroup = new THREE.Group();
      root.add(wholeGroup, organGroup, molGroup);
      contentGroup.add(root);

      const wholeMeshes = [];
      for (const id of wholeIds) {
        wholeMeshes.push(...makeUmGlbMeshes(parsedWhole[id], id, wholeGroup, false));
      }

      // Compute full human bounds + exact anatomical anchor of target organ inside the human
      const wholeBox = new THREE.Box3();
      const organInWholeBox = new THREE.Box3();
      for (const m of wholeMeshes) {
        const b = m.userData.restBox;
        if (!b || b.isEmpty()) continue;
        if (m.userData.key !== "skin") wholeBox.union(b);
        if (m.userData.key === chain.wholeKey) organInWholeBox.union(b);
      }
      const wholeCenter = new THREE.Vector3();
      const wholeSize = new THREE.Vector3(10, 170, 10);
      wholeBox.getCenter(wholeCenter);
      wholeBox.getSize(wholeSize);

      const organAnchor = new THREE.Vector3();
      const organInWholeSize = new THREE.Vector3(14, 14, 14);
      if (!organInWholeBox.isEmpty()) {
        organInWholeBox.getCenter(organAnchor);
        organInWholeBox.getSize(organInWholeSize);
        if (chain.wholeKey === "heart") {
          organAnchor.y += organInWholeSize.y * 0.08;
        }
      } else {
        organAnchor.copy(wholeCenter);
      }

      // Mount high-res organ dissection at the EXACT same spot & scale inside the human
      const organMeshes = makeUmGlbMeshes(organParsed, chain.organId, organGroup, chain.organId === "brain" || chain.organId === "lungs");
      const rawOrganBox = new THREE.Box3().setFromObject(organGroup);
      const rawOrganCenter = new THREE.Vector3();
      const rawOrganSize = new THREE.Vector3(1, 1, 1);
      rawOrganBox.getCenter(rawOrganCenter);
      rawOrganBox.getSize(rawOrganSize);
      const organScale = Math.max(organInWholeSize.x, organInWholeSize.y, organInWholeSize.z, 6) / Math.max(rawOrganSize.x, rawOrganSize.y, rawOrganSize.z, 0.1);
      organGroup.scale.setScalar(organScale);
      organGroup.position.copy(organAnchor).addScaledVector(rawOrganCenter, -organScale);

      // Mount molecular target nested inside the organ right at organAnchor
      const { meshes: molMeshes, ligGroups } = makeUmMolMeshes(molMeta, molData, molGroup);
      molGroup.updateMatrixWorld(true);
      const rawMolBox = new THREE.Box3();
      for (const mm of molMeshes) {
        if (mm && mm.geometry) {
          mm.geometry.computeBoundingBox();
          if (mm.geometry.boundingBox) rawMolBox.union(mm.geometry.boundingBox);
        }
      }
      const rawMolCenter = new THREE.Vector3();
      const rawMolSize = new THREE.Vector3(10, 10, 10);
      if (!rawMolBox.isEmpty()) {
        rawMolBox.getCenter(rawMolCenter);
        rawMolBox.getSize(rawMolSize);
      }
      // Anchor the molecule's center (or binding site if present) precisely at organAnchor.
      const molAnchorLocal = new THREE.Vector3().copy(rawMolCenter);
      if (molData.marks && Array.isArray(molData.marks.site) && molData.marks.site.length === 3) {
        molAnchorLocal.set(molData.marks.site[0], molData.marks.site[1], molData.marks.site[2]);
      }
      const organWorldDim = Math.max(organInWholeSize.x, organInWholeSize.y, organInWholeSize.z, 8);
      const molTargetDim = organWorldDim * 0.16; // crisp depth-buffer precision while nested inside organ
      const molScale = molTargetDim / Math.max(rawMolSize.x, rawMolSize.y, rawMolSize.z, 0.1);
      molGroup.scale.setScalar(molScale);
      molGroup.position.copy(organAnchor).addScaledVector(molAnchorLocal, -molScale);

      // Compute continuous logarithmic camera distances (macro -> organ -> pocket)
      const isMobile = window.innerWidth < 768;
      const d0 = wholeSize.y * (isMobile ? 2.15 : 1.72);
      const d1 = organWorldDim * (isMobile ? 2.35 : 1.95);
      const d2 = molTargetDim * (isMobile ? 3.25 : 2.35);

      umScene = {
        chainId: chain.id,
        root,
        wholeGroup,
        organGroup,
        molGroup,
        wholeMeshes,
        organMeshes,
        molMeshes,
        ligGroups,
        wholeCenter,
        organAnchor,
        d0,
        d1,
        d2
      };

      setStatus("");
      applyUmFrame(0, true);
      renderUmHud();
      renderInspector();
      renderRail();
      announce("Continuous " + chain.label + " zoom ready");
    } catch (err) {
      if (tok !== loadToken) return;
      state.errorCount++;
      setStatus("The zoom could not be prepared. Check the connection and try again.", { error: true, onRetry: () => loadUmJourney(chainId) });
    }
  }

  function renderUmHud() {
    if (!umHudEl) return;
    umHudEl.hidden = !state.umActive;
    if (!state.umActive) return;
    const chain = currentUmChain();
    umHudEl.innerHTML =
      '<div class="as-um-top">' +
        '<span class="as-um-title" id="asUmTitle">' + esc(chain.label + ": " + umStageLabel(chain, state.umT)) + '</span>' +
        '<span class="as-um-scale-readout" id="asUmScaleReadout">' + esc(formatUmScale(state.umT, chain.id)) + "</span>" +
      "</div>" +
      '<div class="as-um-progress"><span class="as-um-progress-fill" id="asUmProgressFill" style="width:' + (state.umT * 100).toFixed(1) + '%"></span></div>' +
      '<div class="as-um-scrubber-row">' +
        '<span class="as-um-end">1.7 m</span>' +
        '<input type="range" class="as-um-scrubber" id="asUmScrubber" min="0" max="1000" step="1" value="' + Math.round(state.umT * 1000) + '" aria-label="Continuous zoom from 1.7 meters to 12 nanometers" />' +
        '<span class="as-um-end">12 nm</span>' +
      "</div>" +
      '<div class="as-um-controls">' +
        '<div class="as-um-btns">' +
          '<button type="button" class="as-tool-btn" data-um="restart" aria-label="Jump to full human body">' + ICO.prev + "</button>" +
          '<button type="button" class="as-tool-btn is-primary" data-um="toggle" aria-label="' + (state.umPlaying ? "Pause zoom" : "Play continuous zoom") + '">' + (state.umPlaying ? ICO.pause : ICO.play) + "</button>" +
          '<button type="button" class="as-tool-btn" data-um="dir">' + (state.umDir > 0 ? "Zoom in" : "Zoom out") + "</button>" +
          '<button type="button" class="as-tool-btn" data-um="speed" aria-label="Playback speed">' + state.umSpeed + "x</button>" +
        "</div>" +
        '<span class="as-um-step-txt">' + Math.round(state.umT * 100) + "%</span>" +
      "</div>";
    umScrubberEl = umHudEl.querySelector("#asUmScrubber");
    umScaleReadoutEl = umHudEl.querySelector("#asUmScaleReadout");
    umTitleEl = umHudEl.querySelector("#asUmTitle");
    umProgressFillEl = umHudEl.querySelector("#asUmProgressFill");
  }

  // Body and organs are in centimetres: the bar is a true length at the depth of the model's middle, and follows the zoom.
  let scaleWas = "";
  function trueScale() {
    if (!scalebarEl || !camera || !stageEl || state.mode === "molecule" || state.umActive) return;
    const cm = stageEl.clientHeight / (2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); // css pixels to a centimetre
    if (!(cm > 0)) return;
    const L = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find((v) => v * cm >= 34) || 100, w = Math.round(L * cm);
    const text = L < 1 ? L * 10 + " mm" : L + " cm";
    if (scaleWas === text + w) return;
    scaleWas = text + w;
    scalebarEl.innerHTML = '<div class="as-scalebar-line" style="width:' + w + 'px"></div><span>' + text + "</span>";
  }

  function updateScaleBar() {
    if (!scalebarEl) return;
    if (state.mode !== "molecule") { scaleWas = ""; trueScale(); return; }
    const spec = SCALE_LABELS[state.molId] || SCALE_LABELS.defaultMol;
    scalebarEl.innerHTML = '<div class="as-scalebar-line" style="width:' + spec.width + 'px"></div><span>' + esc(spec.label) + "</span>";
  }

  function updateTelemetry() {
    if (!telemetryEl) return;
    if (state.umActive) {
      telemetryEl.hidden = true;
      return;
    }
    if (ecgWrapEl) ecgWrapEl.hidden = !(state.mode === "organ" && state.organId === "heart");
    if (ecgBpmEl) ecgBpmEl.textContent = String(state.heartBpm) + " bpm";

    let txt = "";
    if (state.mode === "whole") {
      // Keep attribution strictly inside #asInfo; show status only when muscles layer is active.
      if (state.layers.muscles) txt = "201 muscles pickable";
    } else if (state.mode === "organ") {
      // Heart already has the Lead II ECG card showing bpm; avoid duplicate telemetry.
      if (state.organId === "heart") txt = state.playing ? "" : "Beat paused";
      else if (state.organId === "lungs") txt = state.playing ? "15 / min" : "Breath paused";
      else {
        const meta = manifest && manifest.organs.find((o) => o.id === state.organId);
        txt = meta ? plural(meta.parts.length, "sub-part") : "";
      }
    } else {
      const meta = manifest && manifest.molecules.find((m) => m.id === state.molId);
      if (meta && meta.variant === "mito") txt = state.playing ? "OXPHOS · ATP rotor" : "OXPHOS paused";
      else if (meta && meta.variant === "nucleosome") txt = "147 bp DNA · 8 histones";
      else if (meta && primaryLigandGroups.length) txt = state.molDocked ? "Drug docked" : "Drug unbound";
    }
    telemetryEl.hidden = !txt;
    telemetryEl.textContent = txt;
  }

  function renderRail() {
    if (!railBodyEl || !railTitleEl || !railSubEl || !manifest) return;
    if (state.mode === "whole") {
      railTitleEl.textContent = "Regions";
      railSubEl.textContent = "Jump to dissection";
      railBodyEl.innerHTML = manifest.organs.map((o) =>
        '<button type="button" class="as-part-btn" data-jump-organ="' + esc(o.id) + '">' +
        '<span class="as-part-btn-main"><span class="as-part-dot" style="--dot:' + cssHex(colorHexForKey(o.id, 0x42cdb5)) + '"></span><span>' + esc(o.title) + "</span></span>" +
        "<small>" + o.parts.length + "</small></button>"
      ).join("");
    } else if (state.mode === "organ") {
      const meta = manifest.organs.find((o) => o.id === state.organId);
      if (!meta) return;
      railTitleEl.textContent = meta.title;
      const dedup = [];
      const seen = new Set();
      for (const p of meta.parts) {
        if (p.key === "opened") continue; // the same names, on the opened model
        const dk = p.key + "|" + p.side + "|" + p.label;
        if (seen.has(dk)) continue;
        seen.add(dk);
        dedup.push(p);
      }
      railSubEl.textContent = plural(dedup.length, "structure");
      const isPart = state.selected && state.selected.type === "part";
      railBodyEl.innerHTML = dedup.map((p) => {
        const act = isPart && isSelectedPart(p, state.selected);
        return '<button type="button" class="as-part-btn' + (act ? " is-active" : "") + '" title="' + esc(p.label) + '" data-part-name="' + esc(p.name || "") + '" data-part-key="' + esc(p.key) + '" data-part-side="' + esc(p.side) + '" data-part-fma="' + esc(p.fma) + '" data-part-label="' + esc(p.label) + '">' +
          '<span class="as-part-btn-main"><span class="as-part-dot" style="--dot:' + cssHex(colorHexForKey(p.key, 0x42cdb5)) + '"></span><span>' + esc(p.label) + "</span></span></button>";
      }).join("");
    } else {
      // muM-Atlas molecular step: list this structure's parts (no Mol section).
      const meta = manifest.molecules.find((m) => m.id === state.molId);
      railTitleEl.textContent = meta ? meta.title : "Structure";
      const seen = new Set(); const parts = [];
      for (const m of activeMeshes) {
        const ud = m.userData || {};
        if (!ud.key || seen.has(ud.key)) continue;
        seen.add(ud.key); parts.push(ud);
      }
      railSubEl.textContent = plural(parts.length, "part");
      railBodyEl.innerHTML = parts.map((ud) => {
        const gone = meshHidden(ud);
        const act = state.selected && state.selected.key === ud.key;
        return '<button type="button" class="as-part-btn' + (act ? " is-active" : "") + (gone ? " is-removed" : "") + '" data-mol-part="' + esc(ud.key) + '">' +
          '<span class="as-part-btn-main"><span class="as-part-dot" style="--dot:' + esc(ud.dotColor || "#42cdb5") + '"></span><span>' + esc(ud.label || ud.key) + "</span></span>" +
          (gone ? "<small>Removed</small>" : "") + "</button>";
      }).join("") + removedHtml();
    }
  }

  function renderStrip() {
    if (!stripEl || !manifest) return;
    stripEl.classList.toggle("is-wrap", true);
    if (state.mode === "molecule") {
      stripEl.innerHTML = [["mito", "Mitochondria", "#e0a458"], ["er", "Endoplasmic reticulum", "#4fa3a5"]].map(([id, label, dot]) =>
        '<button type="button" class="as-pill' + (state.cellId === id ? " is-active" : "") + '" data-cell="' + id + '" aria-pressed="' + (state.cellId === id ? "true" : "false") + '"><span class="as-pill-dot" style="--dot:' + dot + '"></span>' + esc(label) + "</button>"
      ).join("");
      return;
    }
    if (state.mode === "whole") {
      const defs = [
        ["organs", "Organs", "#d97b8a"],
        ["skeleton", "Skeleton", "#ece4d2"],
        ["vessels", "Vessels", "#e53949"],
        ["muscles", "Muscles", "#c86f60"],
        ["extra", "Extra", "#9c4332"],
        ["skin", "Skin", "#76b9e8"]
      ];
      stripEl.innerHTML = defs.map(([k, label, dot]) =>
        '<button type="button" class="as-pill" data-layer="' + k + '" aria-pressed="' + (state.layers[k] ? "true" : "false") + '"><span class="as-pill-dot" style="--dot:' + dot + '"></span>' + esc(label) + "</button>"
      ).join("");
    } else if (state.mode === "organ") {
      stripEl.innerHTML = manifest.organs.map((o) =>
        '<button type="button" class="as-pill' + (o.id === state.organId ? " is-active" : "") + '" data-organ="' + esc(o.id) + '" aria-pressed="' + (o.id === state.organId ? "true" : "false") + '"><span class="as-pill-dot" style="--dot:' + cssHex(colorHexForKey(o.id, 0x42cdb5)) + '"></span>' + esc(o.title) + "</button>"
      ).join("");
    }
  }

  function renderToolbar() {
    if (!toolbarEl || !manifest) return;
    const parts = [];
    parts.push('<button type="button" class="as-tool-btn" data-tool="play" aria-label="' + (state.playing ? "Pause motion" : "Play motion") + '" aria-pressed="' + (state.playing ? "true" : "false") + '">' + (state.playing ? ICO.pause : ICO.play) + "</button>");
    parts.push('<button type="button" class="as-tool-btn" id="asLabelsBtn" data-tool="labels" aria-label="Toggle 3D labels" aria-pressed="' + (state.showLabels ? "true" : "false") + '">' + ICO.labels + "</button>");
    parts.push('<button type="button" class="as-tool-btn as-dock-theme" data-tool="theme" aria-label="' + (state.theme === "light" ? "Switch to dark mode" : "Switch to light mode") + '">' + (state.theme === "light" ? ICO.moon : ICO.sun) + "</button>");
    parts.push('<button type="button" class="as-tool-btn" data-tool="reset" tabindex="0">Reset</button>');

    if (state.mode === "whole") {
      parts.push('<button type="button" class="as-tool-btn" data-tool="colorRegion" aria-pressed="' + (state.colorByRegion ? "true" : "false") + '">Color</button>');
      parts.push('<label class="as-slider-ctl"><span>Explode</span><input type="range" id="asExplodeInput" min="0" max="100" value="' + Math.round(state.explode * 100) + '" aria-label="Explode anatomy" /></label>');
      parts.push('<button type="button" class="as-tool-btn as-tool-sheet-only" data-tool="sheet" aria-pressed="' + (state.sheetOpen ? "true" : "false") + '">Details</button>');
    } else if (state.mode === "organ") {
      const meta = manifest.organs.find((o) => o.id === state.organId);
      parts.push('<button type="button" class="as-tool-btn" data-tool="colorRegion" aria-pressed="' + (state.colorByRegion ? "true" : "false") + '">Color</button>');
      if (["brain", "lungs"].includes(state.organId)) parts.push('<button type="button" class="as-tool-btn" data-tool="fadeShell" aria-pressed="' + (state.organFadeShell ? "true" : "false") + '">Shell</button>');
      parts.push('<label class="as-slider-ctl"><span>Explode</span><input type="range" id="asExplodeInput" min="0" max="100" value="' + Math.round(state.explode * 100) + '" aria-label="Explode organ parts" /></label>');
      if (state.organId === "heart") {
        parts.push('<label class="as-slider-ctl"><span>BPM</span><input type="range" id="asBpmInput" min="45" max="140" value="' + state.heartBpm + '" aria-label="Heart rate BPM" /></label>');
      }
      parts.push('<button type="button" class="as-tool-btn as-tool-sheet-only" data-tool="sheet" aria-pressed="' + (state.sheetOpen ? "true" : "false") + '">Parts</button>');
    }

    toolbarEl.innerHTML = parts.join("");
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
          '<button type="button" class="as-btn' + (state.isolatedKey === sel.key ? " is-active" : "") + '" data-sheet-act="isolate">' + (state.isolatedKey === sel.key ? "Show others" : "Isolate") + "</button>" +
          '<button type="button" class="as-btn as-btn-icon" data-sheet-act="remove" aria-label="Remove selected structure">' + ICO.remove + '<span>Remove</span></button>' +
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
            '<button type="button" class="as-jump" data-jump-organ="' + esc(o.id) + '"><span>' + esc(o.title) + '</span><small>' + new Set(o.parts.map((q) => q.label)).size + " named parts</small></button>"
          ).join("") + "</div>";
      }
    } else if (state.mode === "organ") {
      const meta = manifest.organs.find((o) => o.id === state.organId);
      if (meta) {
        const sel = state.selected;
        const isPart = sel && sel.type === "part";
        title = isPart ? sel.title : meta.title;
        sub = isPart ? meta.title + (fmaShown(sel.fma) ? " / " + sel.fma : "") : meta.subtitle;

        if (isPart) {
          const sameKeyParts = meta.parts.filter((p) => p.key === sel.key);
          const hasL = sameKeyParts.some((p) => p.side === "L");
          const hasR = sameKeyParts.some((p) => p.side === "R");
          const fmas = Array.from(new Set(sameKeyParts.map((p) => fmaShown(p.fma)).filter(Boolean)));
          body += '<div class="as-meta-row">' + fmas.slice(0, 4).map((f) => '<span class="as-code">' + esc(f) + "</span>").join("") + "</div>";
          body += '<div class="as-btn-row">' +
            '<button type="button" class="as-btn' + (state.isolatedKey === sel.key ? " is-active" : "") + '" data-sheet-act="isolate">' + (state.isolatedKey === sel.key ? "Show others" : "Isolate") + "</button>" +
            '<button type="button" class="as-btn as-btn-icon" data-sheet-act="remove" aria-label="Remove selected structure">' + ICO.remove + '<span>Remove</span></button>' +
            '<button type="button" class="as-btn" data-sheet-act="focus">Focus</button>' +
            '<button type="button" class="as-btn" data-sheet-act="clearSel">Reset</button>' +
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

        if (meta.ctLinks && meta.ctLinks.length) {
          body += '<div class="as-sec-label">Cross-sectional CT / MRI</div><div class="as-jump-list">' +
            meta.ctLinks.map((cl) =>
              '<button type="button" class="as-jump" data-ct-mod="' + esc(cl.module) + '" data-ct-sid="' + esc(cl.sid) + '" data-ct-slice="' + cl.slice + '"><span>' + esc(cl.label) + '</span><small>Slice ' + cl.slice + "</small></button>"
            ).join("") + "</div>";
        }

        const dedup = [];
        const seen = new Set();
        for (const p of meta.parts) {
        if (p.key === "opened") continue; // the same names, on the opened model
          const dk = p.key + "|" + p.side + "|" + p.label;
          if (seen.has(dk)) continue;
          seen.add(dk);
          dedup.push(p);
        }
        body += '<div class="as-sec-label">Parts (' + dedup.length + ')</div><ul class="as-part-list">' +
          dedup.map((p) => {
            const act = isPart && isSelectedPart(p, sel);
            const gone = isPartHidden("organ:" + state.organId, p.key, p.side);
            return '<li><button type="button" class="as-part-btn' + (act ? " is-active" : "") + (gone ? " is-removed" : "") + '" data-part-name="' + esc(p.name || "") + '" data-part-key="' + esc(p.key) + '" data-part-side="' + esc(p.side) + '" data-part-fma="' + esc(p.fma) + '" data-part-label="' + esc(p.label) + '"><span>' + esc(p.label) + "</span><small>" + (gone ? "Removed" : esc(fmaShown(p.fma))) + "</small></button></li>";
          }).join("") + "</ul>";
      }
    } else {
      const meta = state.molId === "er"
        ? { id: "er", title: "Endoplasmic reticulum", target: "Rough and smooth ER", drugClass: "Cell organelle", category: "Cell", summary: "Schematic endoplasmic reticulum: rough ER sheets studded with ribosomes make and fold secretory and membrane proteins; smooth ER tubules make lipids and detoxify. Tap a part, or Remove it to see deeper parts.", ligands: [], organs: [], source: "Schematic teaching model, not to scale." }
        : manifest.molecules.find((m) => m.id === state.molId);
      if (meta) {
        const sel = state.selected;
        title = sel && (sel.type === "mitoComplex" || sel.type === "subunit" || sel.type === "nucleo" || sel.type === "cellPart") ? sel.label : (meta.id === "mito" ? "Mitochondria" : meta.title);
        sub = sel && sel.summary ? (meta.id === "mito" ? "Mitochondria" : meta.title) : meta.drugClass;
        const summary = sel && sel.summary ? sel.summary : meta.summary;
        body += '<div class="as-meta-row"><span class="as-code">' + esc(meta.category) + "</span></div>";
        body += '<p class="as-summary">' + esc(summary) + "</p>";
        if (sel && sel.key && (sel.type === "mitoComplex" || sel.type === "subunit" || sel.type === "nucleo" || sel.type === "protein")) {
          body += '<div class="as-btn-row">' +
            '<button type="button" class="as-btn as-btn-icon" data-sheet-act="remove" aria-label="Remove selected structure">' + ICO.remove + '<span>Remove</span></button>' +
            '<button type="button" class="as-btn" data-sheet-act="clearSel">Reset</button></div>';
        }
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
        body += '<div class="as-citation"><strong>Reference:</strong> ' + esc(meta.source) + "</div>";
      }
    }

    body = removedHtml() + body;
    // A new selection starts at the top so Isolate/Remove/Focus are visible
    // instead of wherever the parts list was scrolled to.
    const selId = state.selected ? (state.selected.type + "|" + (state.selected.key || "") + "|" + (state.selected.side || "")) : "";
    if (sheetBodyEl._selId !== selId) { sheetBodyEl._selId = selId; sheetBodyEl.scrollTop = 0; }
    sheetTitleEl.textContent = title;
    sheetSubEl.textContent = sub;
    sheetBodyEl.innerHTML = body;
  }

  function renderInfoScreen() {
    if (!infoBodyEl || !manifest) return;
    const activeMol = state.mode === "molecule" ? manifest.molecules.find((m) => m.id === state.molId) : null;
    let html = '<div class="as-credit-block"><p>Educational reference only. Not for clinical diagnosis or patient care decisions.</p></div>';
    html += '<div class="as-sec-label">Anatomy attribution</div><div class="as-credit-block"><p>' + esc(CREDIT_ANATOMY) + '</p><p>' + esc(CREDIT_ORGANS) + "</p></div>";
    if (activeMol) {
      html += '<div class="as-sec-label">Active structure reference</div><div class="as-credit-block"><p><b>' + esc(activeMol.title) + ':</b> ' + esc(activeMol.source) + "</p></div>";
    }
    infoBodyEl.innerHTML = html;
  }

  function renderSearchHits(query) {
    if (!searchResultsEl) return;
    const q = String(query || "").trim().toLowerCase();
    const list = !q
      ? searchIndex.slice(0, 40)
      : searchIndex.filter((h) => h.search.includes(q)).slice(0, 60);
    if (!list.length) {
      searchResultsEl.innerHTML =
        '<div class="as-credit-block"><p>No matching structures or muscles for "' + esc(query) + '". Try an organ name, muscle, or FMA ID.</p>' +
        '<button type="button" class="as-btn" data-clear-search="1">Clear search</button></div>';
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
    } else if (a.type === "cell") {
      loadCellView(a.cellId);
    } else if (a.type === "molecule") {
      state.mode = "whole";
      renderTabs();
      loadWholeBodyView();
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
    // Shell layers never block picking: skin/hair/brows are see-through
    // context, and removed structures are visible=false, so taps reach
    // the deeper structure the user is dissecting towards.
    const pickables = activeMeshes.filter((m) => m.visible && !(m.userData && (m.userData.key === "skin" || m.userData.key === "hair" || m.userData.key === "brows")));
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
      state.selected = { type: "part", name: state.mode === "whole" ? "" : ud.name, key: ud.key, side: ud.side, fma: ud.fma, title: ud.label || ud.key };
      state.sheetOpen = true;
      applyWholeBodyVisibility();
      renderInspector();
      announce("Selected " + state.selected.title);
    } else if (state.mode === "organ") {
      state.selected = {
        type: "part",
        organId: state.organId,
        name: ud.name,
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
    let startH = 58;
    let moved = false;
    const samples = [];

    function rubberband(overshoot, dim) {
      return (overshoot * dim * 0.55) / (dim + 0.55 * Math.abs(overshoot));
    }

    function project(vPxPerSec, decel = 0.996) {
      return (vPxPerSec / 1000) * decel / (1 - decel);
    }

    top.addEventListener("pointerdown", (e) => {
      if (window.innerWidth >= 768) return;
      if (e.target.closest(".as-sheet-close")) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startH = sheetEl.getBoundingClientRect().height;
      samples.length = 0;
      samples.push({ y: e.clientY, t: performance.now() });
      sheetEl.classList.add("is-dragging");
      try { top.setPointerCapture(e.pointerId); } catch (err) {}
    });

    top.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const now = performance.now();
      samples.push({ y: e.clientY, t: now });
      if (samples.length > 6) samples.shift();
      const dy = startY - e.clientY;
      if (Math.abs(dy) > 8) moved = true;
      if (!moved) return;
      const minH = 58;
      const maxH = Math.round(window.innerHeight * 0.78);
      const raw = startH + dy;
      let nextH = raw;
      if (raw < minH) nextH = minH - rubberband(minH - raw, 120);
      else if (raw > maxH) nextH = maxH + rubberband(raw - maxH, 120);
      sheetEl.style.height = Math.round(nextH) + "px";
    });

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      sheetEl.classList.remove("is-dragging");
      const curH = sheetEl.getBoundingClientRect().height;
      sheetEl.style.height = "";

      if (!moved) {
        if (!state.sheetOpen) { state.sheetOpen = true; state.sheetFull = false; }
        else if (!state.sheetFull) { state.sheetFull = true; }
        else { state.sheetOpen = false; state.sheetFull = false; }
      } else {
        let velY = 0;
        if (samples.length >= 2) {
          const a = samples[0];
          const b = samples[samples.length - 1];
          const dt = Math.max(16, b.t - a.t);
          velY = ((a.y - b.y) / dt) * 1000; // positive = dragging upward
        }
        const projectedH = curH + project(velY);
        const snapPeek = 58;
        const snapOpen = 254;
        const snapFull = Math.round(window.innerHeight * 0.78);
        const dPeek = Math.abs(projectedH - snapPeek);
        const dOpen = Math.abs(projectedH - snapOpen);
        const dFull = Math.abs(projectedH - snapFull);
        if (dPeek <= dOpen && dPeek <= dFull) { state.sheetOpen = false; state.sheetFull = false; }
        else if (dFull <= dOpen) { state.sheetOpen = true; state.sheetFull = true; }
        else { state.sheetOpen = true; state.sheetFull = false; }
      }
      sheetEl.classList.toggle("is-open", state.sheetOpen);
      sheetEl.classList.toggle("is-full", state.sheetFull);
      renderToolbar();
      updateLabels();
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
      '<div class="as-main">' +
        '<div class="as-stage-wrap">' +
          '<div class="as-stage" id="asStage">' +
            '<canvas class="as-canvas" id="asCanvas"></canvas>' +
          "</div>" +
          '<svg class="as-lab-svg" id="asLabSvg" aria-hidden="true"></svg>' +
          '<div class="as-labels" id="asLabels" aria-label="Structure labels"></div>' +
          '<div class="as-top" id="asTop">' +
            '<header class="as-header">' +
              '<button type="button" class="as-icon-btn" id="asBackBtn" aria-label="Back to RadioAnatome">' + ICO.back + "</button>" +
              '<div class="as-tabs" role="tablist" aria-label="Scale level">' +
                '<button type="button" class="as-tab" role="tab" data-mode="whole" aria-selected="true"><span class="as-tab-long">Whole </span>Body</button>' +
                '<button type="button" class="as-tab" role="tab" data-mode="organ" aria-selected="false" tabindex="-1">Organs</button>' +
                '<button type="button" class="as-tab" role="tab" data-mode="cell" aria-selected="false" tabindex="-1">Cell</button>' +
              "</div>" +
              '<button type="button" class="as-icon-btn as-header-theme" id="asThemeBtn" aria-label="' + (state.theme === "light" ? "Switch to dark mode" : "Switch to light mode") + '">' + (state.theme === "light" ? ICO.moon : ICO.sun) + "</button>" +
              '<button type="button" class="as-icon-btn" id="asSearchBtn" aria-label="Search anatomy">' + ICO.search + "</button>" +
              '<button type="button" class="as-icon-btn" id="asInfoBtn" aria-label="About and credits">' + ICO.info + "</button>" +
            "</header>" +
            '<div class="as-strip" id="asStrip" role="region" aria-label="Specimen selector"></div>' +
          "</div>" +
          '<aside class="as-rail" id="asRail" aria-label="Parts list">' +
            '<div class="as-rail-hd">' +
              '<div class="as-rail-title" id="asRailTitle">Regions</div>' +
              '<div class="as-rail-sub" id="asRailSub"></div>' +
            "</div>" +
            '<div class="as-rail-body" id="asRailBody"></div>' +
          "</aside>" +
          '<div class="as-ecg-wrap" id="asEcgWrap" hidden>' +
            '<div class="as-ecg-hd"><span>LEAD II</span><span class="as-ecg-bpm" id="asEcgBpm">70 bpm</span></div>' +
            '<canvas class="as-ecg-canvas" id="asEcgCanvas" width="240" height="72"></canvas>' +
          "</div>" +
          '<div class="as-scalebar" id="asScalebar"></div>' +
          '<div class="as-telemetry" id="asTelemetry" hidden></div>' +
          '<div class="as-toolbar" id="asToolbar" role="toolbar" aria-label="View controls"></div>' +
          '<div class="as-status" id="asStatus" hidden></div>' +
        "</div>" +
        '<aside class="as-sheet" id="asSheet" aria-label="Inspector">' +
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
        '<header class="as-modal-header">' +
          '<button type="button" class="as-icon-btn" id="asSearchClose" aria-label="Close search">' + ICO.back + "</button>" +
          '<span class="as-sheet-title" style="padding-left:6px">Search</span>' +
        "</header>" +
        '<div class="as-search-input-wrap"><input type="search" class="as-search-input" id="asSearchInput" placeholder="Search parts, FMA IDs, or 201 muscles" autocomplete="off" spellcheck="false" /></div>' +
        '<div class="as-modal-body" id="asSearchResults"></div>' +
      "</div>" +
      '<div class="as-modal" id="asInfo" hidden role="dialog" aria-label="About AnatoScale">' +
        '<header class="as-modal-header">' +
          '<button type="button" class="as-icon-btn" id="asInfoClose" aria-label="Close info">' + ICO.back + "</button>" +
          '<span class="as-sheet-title" style="padding-left:6px">About AnatoScale</span>' +
        "</header>" +
        '<div class="as-modal-body" id="asInfoBody"></div>' +
      "</div>" +
      '<div class="as-sr" id="asLive" role="status" aria-live="polite"></div>';

    document.body.appendChild(rootEl);

    stageEl = rootEl.querySelector("#asStage");
    canvasEl = rootEl.querySelector("#asCanvas");
    labSvgEl = rootEl.querySelector("#asLabSvg");
    labelsEl = rootEl.querySelector("#asLabels");
    scalebarEl = rootEl.querySelector("#asScalebar");
    ecgWrapEl = rootEl.querySelector("#asEcgWrap");
    ecgCanvasEl = rootEl.querySelector("#asEcgCanvas");
    ecgBpmEl = rootEl.querySelector("#asEcgBpm");
    telemetryEl = rootEl.querySelector("#asTelemetry");
    railTitleEl = rootEl.querySelector("#asRailTitle");
    railSubEl = rootEl.querySelector("#asRailSub");
    railBodyEl = rootEl.querySelector("#asRailBody");
    statusEl = rootEl.querySelector("#asStatus");
    stripEl = rootEl.querySelector("#asStrip");
    toolbarEl = rootEl.querySelector("#asToolbar");
    umHudEl = rootEl.querySelector("#asUmHud");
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

  function applyTheme(nextTheme) {
    if (nextTheme === "light" || nextTheme === "dark") state.theme = nextTheme;
    const isLight = state.theme === "light";
    if (rootEl) rootEl.setAttribute("data-theme", state.theme);
    try { window.localStorage.setItem("smd_anatoscale_theme", state.theme); } catch (e) {}

    const themeBtn = rootEl && rootEl.querySelector("#asThemeBtn");
    if (themeBtn) {
      themeBtn.innerHTML = isLight ? ICO.moon : ICO.sun;
      themeBtn.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
    }

    if (renderer && scene) {
      const bgHex = isLight ? 0xF3F4F6 : 0x0E0F12;
      renderer.setClearColor(bgHex, 1);
      scene.background = new THREE.Color(bgHex);
      renderer.toneMappingExposure = isLight ? 1.02 : 1.08;
    }
    if (backdropMesh && backdropMesh.material && backdropMesh.material.uniforms) {
      const u = backdropMesh.material.uniforms;
      if (isLight) {
        u.uTop.value.setHex(0xFFFFFF);
        u.uHorizon.value.setHex(0xF1F3F5);
        u.uBottom.value.setHex(0xE2E5EB);
      } else {
        u.uTop.value.setHex(0x1D2026);
        u.uHorizon.value.setHex(0x121418);
        u.uBottom.value.setHex(0x0A0B0D);
      }
    }
    if (hemiLight && keyLight && rimLight && fillLight) {
      if (isLight) {
        hemiLight.color.setHex(0xFFFFFF);
        hemiLight.groundColor.setHex(0xD4D9E2);
        hemiLight.intensity = 0.72;
        keyLight.color.setHex(0xFFFBF5);
        keyLight.intensity = 1.25;
        rimLight.color.setHex(0xD2E1F2);
        rimLight.intensity = 0.58;
        fillLight.color.setHex(0xE5EAF2);
        fillLight.intensity = 0.45;
      } else {
        hemiLight.color.setHex(0xEAECEF);
        hemiLight.groundColor.setHex(0x16181D);
        hemiLight.intensity = 0.46;
        keyLight.color.setHex(0xFFF8F0);
        keyLight.intensity = 1.32;
        rimLight.color.setHex(0xCBD5E1);
        rimLight.intensity = 0.85;
        fillLight.color.setHex(0x7A8494);
        fillLight.intensity = 0.36;
      }
    }
    for (const m of activeMeshes) {
      const fm = m.userData && m.userData.fresnelMat;
      if (fm && fm.uniforms) {
        const isSkin = m.userData.key === "skin";
        if (isLight) {
          fm.uniforms.uRimColor.value.setHex(isSkin ? 0x52647A : 0x45566B);
          fm.uniforms.uBaseAlpha.value = isSkin ? 0.03 : 0.05;
          fm.uniforms.uEdgeAlpha.value = isSkin ? 0.24 : 0.36;
        } else {
          fm.uniforms.uRimColor.value.setHex(isSkin ? 0xC8D4E3 : 0xDCE6F2);
          fm.uniforms.uBaseAlpha.value = isSkin ? 0.025 : 0.04;
          fm.uniforms.uEdgeAlpha.value = isSkin ? 0.26 : 0.40;
        }
      }
    }
    renderToolbar();
    needsRender = true;
  }

  function initThree() {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(sharp());
    renderer.setClearColor(0x0E0F12, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0E0F12);

    const pmrem = new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    backdropMesh = createBackdropDome();
    scene.add(backdropMesh);

    hemiLight = new THREE.HemisphereLight(0xEAECEF, 0x16181D, 0.48);
    keyLight = new THREE.DirectionalLight(0xFFF8F0, 1.32);
    keyLight.position.set(60, 125, 115);
    rimLight = new THREE.DirectionalLight(0xCBD5E1, 0.85);
    rimLight.position.set(-85, 65, -95);
    fillLight = new THREE.DirectionalLight(0x7A8494, 0.38);
    fillLight.position.set(-40, -60, 75);
    scene.add(hemiLight, keyLight, rimLight, fillLight);

    applyTheme(state.theme);

    contentGroup = new THREE.Group();
    scene.add(contentGroup);

    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    camera.position.set(45, 95, 220);

    controls = new OrbitControls(camera, canvasEl);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.addEventListener("start", () => { cancelGlide(); hand = true; handMs = 0; });
    controls.addEventListener("end", () => { hand = false; movedAt = performance.now(); needsRender = true; });
    controls.addEventListener("change", () => { needsRender = turned = true; });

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

  // A beat or a breath swells the organ about its own middle. The body's zero lies at the soles: scaled from there, every beat lifted the heart by centimetres.
  function swell(x, y, z) {
    const c = explodeCenter;
    contentGroup.scale.set(x, y, z);
    contentGroup.position.set(c.x * (1 - x), c.y * (1 - y), c.z * (1 - z));
  }

  // The same for one part among others: about its own middle, wherever Explode has put it.
  function swellPart(m, x, y, z) {
    const ud = m.userData, c = ud.restCenter;
    m.scale.set(x, y, z);
    if (!c) return;
    if (!ud.home) ud.home = m.position.clone();
    m.position.set(ud.home.x + c.x * (1 - x), ud.home.y + c.y * (1 - y), ud.home.z + c.z * (1 - z));
  }

  let ecgStill = "";
  function drawEcgFrame(beatPhase) {
    if (!ecgCanvasEl || !ecgWrapEl || ecgWrapEl.hidden) return;
    const ctx = ecgCanvasEl.getContext("2d");
    if (!ctx) return;
    const w = ecgCanvasEl.width;
    const h = ecgCanvasEl.height;
    if (beatPhase === null) { // paused: a still strip of beats at the set rate, never a flat line
      const key = state.heartBpm + state.theme + w;
      if (ecgStill === key) return;
      ecgStill = key;
      const bps = Math.max(0.5, state.heartBpm / 60);
      for (let i = 0; i < ecgHistory.length; i++) { // the tallest value between two dots, so no R wave falls between them and looks short
        let v = 0;
        for (let k = 0; k < 8; k++) { const s = ecgSample(((i + k / 8) / 60 * bps + 0.05) % 1); if (Math.abs(s) > Math.abs(v)) v = s; }
        ecgHistory[(ecgCursor + i) % ecgHistory.length] = v;
      }
    } else {
      ecgStill = "";
      ecgHistory[ecgCursor] = ecgSample(beatPhase);
      ecgCursor = (ecgCursor + 1) % ecgHistory.length;
    }

    const isLight = state.theme === "light";
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = isLight ? "rgba(20, 133, 115, 0.16)" : "rgba(66, 205, 181, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    ctx.lineTo(w, h * 0.68);
    ctx.stroke();

    ctx.strokeStyle = isLight ? "#148573" : "#42cdb5";
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < ecgHistory.length; i++) {
      const idx = (ecgCursor + i) % ecgHistory.length;
      const x = (i / (ecgHistory.length - 1)) * w;
      const y = h * 0.68 - ecgHistory[idx] * h * 0.52;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  let turned = false; // the controls turn the view while a frame is made, after a hand has let go too
  let hand = false, handMs = 0, soft = false, lastFrameWas = 0;
  const sharp = () => Math.min(window.devicePixelRatio || 1, 2);

  function tick() {
    if (!state.open) { rafId = 0; return; }
    rafId = requestAnimationFrame(tick);
    const now = performance.now();
    const dt = lastFrameMs ? Math.min(0.05, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;

    if (glide) {
      const t = Math.min(1, (now - glide.start) / glide.dur);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(glide.fromPos, glide.toPos, ease);
      controls.target.lerpVectors(glide.fromTarget, glide.toTarget, ease);
      if (t >= 1) glide = null;
      needsRender = true;
    }

    // A slow phone draws the model softer while a finger turns it, and sharp again as soon as it rests.
    if (hand && lastDraw === lastFrameWas) handMs = handMs ? handMs * 0.75 + (now - lastDraw) * 0.25 : now - lastDraw;
    if (hand && handMs > 34 && !soft) { soft = true; renderer.setPixelRatio(1); needsRender = true; }
    else if (soft && !hand && !glide && now - movedAt > REST_MS) { soft = false; renderer.setPixelRatio(sharp()); needsRender = true; }
    lastFrameWas = now;

    const asked = needsRender; // by a hand, a glide or a change; what follows is only the beat and the breath
    const animate = state.playing && !reducedMotion();
    if (animate) {
      simTime += dt;
      if (state.mode === "organ" && state.organId === "heart") {
        const bps = Math.max(0.5, state.heartBpm / 60);
        const phase = (simTime * bps) % 1;
        const beat = Math.exp(-Math.pow((phase - 0.34) / 0.075, 2));
        const sc = 1 + 0.032 * beat;
        swell(sc, sc * (1 - 0.008 * beat), sc);
        drawEcgFrame(phase);
        needsRender = true;
      } else if (state.mode === "organ" && state.organId === "lungs") {
        const breath = 0.5 - 0.5 * Math.cos(simTime * (2 * Math.PI / 4.2));
        const sc = 1 + 0.022 * breath;
        swell(sc, 1 + 0.014 * breath, sc);
        needsRender = true;
      } else if (state.mode === "whole") {
        const pulse = Math.exp(-Math.pow(((simTime * 1.15) % 1 - 0.34) / 0.08, 2));
        for (const m of activeMeshes) {
          if (m.userData && (m.userData.key === "heart" || m.userData.key === "coronaryArteries" || m.userData.key === "aorta")) {
            const s = 1 + 0.025 * pulse;
            swellPart(m, s, s, s);
          }
        }
        needsRender = true;
      } else if (state.mode === "molecule" && state.molId === "mito") {
        for (const m of activeMeshes) {
          if (m.userData && m.userData.key === "rotor") {
            m.rotation.y += dt * 1.65;
          }
          if (m.userData && m.userData.key && m.material && m.material.emissive) {
            const order = ["c1", "c2", "c3", "cytc", "c4", "rotor"];
            const oi = order.indexOf(m.userData.key);
            if (oi >= 0) {
              const wave = Math.max(0, Math.sin(simTime * 2.4 - oi * 1.05));
              m.material.emissive.setHex(0x164E46);
              m.material.emissiveIntensity = 0.08 + 0.38 * Math.pow(wave, 3);
            }
          }
        }
        needsRender = true;
      } else if (state.mode === "molecule" && state.molId === "nucleosome-1kx5") {
        const s = 1 + 0.012 * Math.sin(simTime * 1.4);
        contentGroup.scale.set(s, s, s);
        needsRender = true;
      } else {
        swell(1, 1, 1);
      }
    } else if (state.mode === "organ" && state.organId === "heart") {
      drawEcgFrame(null);
    } else {
      swell(1, 1, 1);
    }

    // Smooth drug dock/undock interpolation
    if (primaryLigandGroups.length) {
      const target = state.molDocked ? 1 : 0;
      const diff = target - dockAnim;
      if (Math.abs(diff) > 0.002) {
        dockAnim += diff * (reducedMotion() ? 1 : Math.min(1, dt * 6));
        for (const grp of primaryLigandGroups) {
          const ud = grp.userData || {};
          if (ud.restPos && ud.undockDir) {
            grp.position.copy(ud.restPos).addScaledVector(ud.undockDir, (1 - dockAnim) * 5.2);
          }
        }
        needsRender = true;
      }
    }

    // Continuous single-human Powers-of-Ten zoom & living physiology inside μM·Atlas
    if (state.umActive && umScene) {
      if (state.playing && !reducedMotion()) {
        simTime += dt;
        if (umScene.chainId === "cardiac") {
          const bps = Math.max(0.5, state.heartBpm / 60);
          const phase = (simTime * bps) % 1;
          const beat = Math.exp(-Math.pow((phase - 0.34) / 0.075, 2));
          const sc = 1 + 0.032 * beat;
          if (umScene.organGroup) {
            for (const m of umScene.organMeshes) {
              if (m.userData && (m.userData.key === "lv" || m.userData.key === "rv" || m.userData.key === "la" || m.userData.key === "ra")) {
                swellPart(m, sc, sc * (1 - 0.008 * beat), sc);
              }
            }
          }
          if (!ecgWrapEl.hidden) drawEcgFrame(phase);
          needsRender = true;
        } else if (umScene.chainId === "airway") {
          const breath = 0.5 - 0.5 * Math.cos(simTime * (2 * Math.PI / 4.2));
          const sc = 1 + 0.022 * breath;
          for (const m of umScene.organMeshes) {
            if (m.userData && /lobe|rul|rml|rll|lul|lll/.test(m.userData.key || "")) {
              swellPart(m, sc, 1 + 0.014 * breath, sc);
            }
          }
          needsRender = true;
        }
      }

      if (state.umPlaying && !state.loadingMsg) {
        const durSec = 14 / Math.max(0.5, state.umSpeed); // smooth 14s dive at 1x
        let nextT = state.umT + state.umDir * (dt / durSec);
        if (nextT >= 1) { nextT = 1; state.umDir = -1; renderUmHud(); }
        else if (nextT <= 0) { nextT = 0; state.umDir = 1; renderUmHud(); }
        applyUmFrame(nextT, true);
      }
    }

    makeRoom(now);
    controls.update();
    if (seeLate && !hand && now - movedAt > REST_MS) needsRender = true;
    // Left to itself the model moves at 30 frames a second: enough for a beat, half the work and warmth for a phone. A finger gets every frame.
    if (needsRender && !asked && !turned && !glide && !state.umActive && now - lastDraw < 30) needsRender = false;
    if (needsRender) {
      lastDraw = now;
      seeLate = false;
      renderer.render(scene, camera);
      trueScale(); // reads the page, so before the labels write to it
      updateLabels();
      needsRender = turned = false;
    }
  }

  function closeSheet() {
    // Clear BOTH sheet states: leaving is-full behind kept the sheet at 78%
    // height after X, so the close looked intermittent (only after the
    // sheet had been expanded or dragged up).
    state.sheetOpen = false;
    state.sheetFull = false;
    if (sheetEl) {
      sheetEl.classList.remove("is-open", "is-full", "is-dragging");
      sheetEl.style.height = "";
    }
    renderToolbar();
    updateLabels();
  }

  function wireEvents() {
    rootEl.querySelector("#asBackBtn").addEventListener("click", back);
    rootEl.querySelector("#asSearchBtn").addEventListener("click", openSearch);
    rootEl.querySelector("#asInfoBtn").addEventListener("click", openInfo);
    const headerThemeBtn = rootEl.querySelector("#asThemeBtn");
    if (headerThemeBtn) {
      headerThemeBtn.addEventListener("click", () => {
        applyTheme(state.theme === "light" ? "dark" : "light");
        announce("Switched to " + state.theme + " mode");
      });
    }
    rootEl.querySelector("#asSearchClose").addEventListener("click", closeSearch);
    rootEl.querySelector("#asInfoClose").addEventListener("click", closeInfo);
    rootEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        back();
      }
    });
    if (statusEl) {
      statusEl.addEventListener("click", (e) => {
        if (e.target.closest("[data-status-retry]") && typeof lastRetryFn === "function") {
          const fn = lastRetryFn;
          lastRetryFn = null;
          fn();
        }
      });
    }
    if (labelsEl) {
      labelsEl.addEventListener("click", (e) => {
        const lb = e.target.closest(".as-lab");
        if (!lb) return;
        const own = labelAnchors.find((a) => a.el === lb), found = own && own.mesh;
        if (!found) return;
        const ud = found.userData;
        if (state.mode === "whole") {
          state.selected = { type: "part", name: state.mode === "whole" ? "" : ud.name, key: ud.key, side: ud.side, fma: ud.fma, title: ud.label || ud.key };
          state.sheetOpen = true;
          applyWholeBodyVisibility();
        } else if (state.mode === "organ") {
          state.selected = { type: "part", organId: state.organId, name: ud.name, key: ud.key, side: ud.side, fma: ud.fma, title: ud.label || ud.key };
          state.sheetOpen = true;
          applyOrganStyles();
        } else {
          state.selected = { type: ud.type || "molecule", key: ud.key, label: ud.label, summary: ud.summary };
          state.sheetOpen = true;
        }
        renderInspector();
        renderRail();
        updateLabels();
      });
    }
    if (railBodyEl) {
      railBodyEl.addEventListener("click", (e) => {
        const rs = e.target.closest("[data-restore]");
        if (rs) { restoreHidden(rs.getAttribute("data-restore")); return; }
        const sa = e.target.closest('[data-sheet-act="showAll"]');
        if (sa) { showAllHidden(); applyVisibility(); renderInspector(); renderRail(); return; }
        const jo = e.target.closest("[data-jump-organ]");
        if (jo) { loadOrganView(jo.getAttribute("data-jump-organ")); return; }
        const mp = e.target.closest("[data-mol-part]");
        if (mp) {
          const key = mp.getAttribute("data-mol-part");
          unhide(hiddenScope(), key, "");
          const m = activeMeshes.find((x) => x.userData && x.userData.key === key);
          if (m) state.selected = { type: m.userData.type || "subunit", key, label: m.userData.label, summary: m.userData.summary };
          state.sheetOpen = true;
          applyVisibility();
          renderInspector();
          renderRail();
          return;
        }
        const pb = e.target.closest("[data-part-key]");
        if (pb) {
          unhide("organ:" + state.organId, pb.getAttribute("data-part-key"), pb.getAttribute("data-part-side") || "");
          state.sheetOpen = true;
          state.selected = {
            type: "part",
            organId: state.organId,
            name: pb.getAttribute("data-part-name") || "",
            key: pb.getAttribute("data-part-key"),
            side: pb.getAttribute("data-part-side"),
            fma: pb.getAttribute("data-part-fma"),
            title: pb.getAttribute("data-part-label")
          };
          applyOrganStyles();
          renderInspector();
          renderRail();
          focusSelected(false);
        }
      });
    }
    rootEl.querySelector("#asSheetClose").addEventListener("click", closeSheet);

    // Keyboard roving tabs
    const tablist = rootEl.querySelector(".as-tabs");
    tablist.addEventListener("click", (e) => {
      const btn = e.target.closest(".as-tab");
      if (!btn) return;
      const nextMode = btn.getAttribute("data-mode");
      const currentTab = state.mode === "molecule" ? "cell" : state.mode;
      if (nextMode === currentTab) return;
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
      const cellBtn = e.target.closest("[data-cell]");
      if (cellBtn) {
        loadCellView(cellBtn.getAttribute("data-cell"));
        return;
      }
      const lb = e.target.closest("[data-layer]");
      if (lb) { toggleWholeLayer(lb.getAttribute("data-layer")); return; }
      const ob = e.target.closest("[data-organ]");
      if (ob) { loadOrganView(ob.getAttribute("data-organ")); return; }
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

    toolbarEl.addEventListener("input", (e) => {
      if (e.target && e.target.id === "asExplodeInput") {
        state.explode = Math.max(0, Math.min(1, Number(e.target.value) / 100));
        applyExplode();
        updateLabels();
      } else if (e.target && e.target.id === "asBpmInput") {
        state.heartBpm = Math.max(45, Math.min(140, Number(e.target.value) || 70));
        updateTelemetry();
      }
    });

    toolbarEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tool]");
      if (!btn) return;
      const act = btn.getAttribute("data-tool");
      if (act === "play") {
        state.playing = !state.playing;
        renderToolbar();
        updateTelemetry();
      } else if (act === "labels") {
        state.showLabels = !state.showLabels;
        updateLabels();
        renderToolbar();
        announce(state.showLabels ? "Labels shown" : "Labels hidden");
      } else if (act === "theme") {
        applyTheme(state.theme === "light" ? "dark" : "light");
        announce("Switched to " + state.theme + " mode");
      } else if (act === "reset") {
        state.isolatedKey = null;
        state.explode = 0;
        showAllHidden();
        applyVisibility();
        renderInspector();
        renderRail();
        applyExplode();
        frameCameraToBox(visibleBox(), new THREE.Vector3(0.32, 0.14, 1), false);
        renderToolbar();
      } else if (act === "colorRegion") {
        state.colorByRegion = !state.colorByRegion; // living colours, or the teaching colours over them
        if (state.mode === "whole") applyWholeBodyVisibility();
        else applyOrganStyles();
        renderToolbar();
      } else if (act === "toggleDock") {
        state.molDocked = !state.molDocked;
        renderToolbar();
        updateTelemetry();
      } else if (act === "sheet") {
        state.sheetOpen = !state.sheetOpen;
        renderInspector();
        renderToolbar();
        updateLabels();
      } else if (act.startsWith("toggleLayer:")) {
        toggleWholeLayer(act.split(":")[1]);
      } else if (act === "fadeShell") {
        state.organFadeShell = !state.organFadeShell;
        applyOrganStyles();
        renderToolbar();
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
      const umJump = e.target.closest("[data-um-jump]");
      if (umJump && state.umActive) {
        const targetT = Math.max(0, Math.min(1, Number(umJump.getAttribute("data-um-jump")) || 0));
        state.umPlaying = false;
        state.umManualOrbit = false;
        applyUmFrame(targetT, true);
        renderUmHud();
        return;
      }
      const actBtn = e.target.closest("[data-sheet-act]");
      if (actBtn) {
        const a = actBtn.getAttribute("data-sheet-act");
        if (a === "isolate" && state.selected && state.selected.key) {
          state.isolatedKey = state.isolatedKey === state.selected.key ? null : state.selected.key;
          if (state.mode === "whole") applyWholeBodyVisibility();
          else { applyOrganStyles(); frameCameraToBox(visibleBox(), camera.position.clone().sub(controls.target), false); }
          renderInspector();
        } else if (a === "remove") {
          removeSelected();
        } else if (a === "showAll") {
          showAllHidden();
          applyVisibility();
          renderInspector();
          renderRail();
        } else if (a === "clearSel") {
          const wasAlone = !!state.isolatedKey;
          state.selected = null;
          state.isolatedKey = null;
          showAllHidden();
          if (selectedMuscleMid >= 0) highlightMuscleMid(-1);
          if (state.mode === "whole") applyWholeBodyVisibility();
          else { applyOrganStyles(); if (wasAlone) frameCameraToBox(visibleBox(), camera.position.clone().sub(controls.target), false); }
          applyVisibility();
          renderInspector();
          renderRail();
        } else if (a === "focus") {
          focusSelected(false);
        }
        return;
      }

      const rsBtn = e.target.closest("[data-restore]");
      if (rsBtn) { restoreHidden(rsBtn.getAttribute("data-restore")); return; }

      const latBtn = e.target.closest("[data-lat]");
      if (latBtn) {
        state.laterality = latBtn.getAttribute("data-lat");
        applyOrganStyles();
        renderInspector();
        return;
      }

      const partBtn = e.target.closest("[data-part-key]");
      if (partBtn) {
        unhide("organ:" + state.organId, partBtn.getAttribute("data-part-key"), partBtn.getAttribute("data-part-side") || "");
        state.sheetOpen = true;
        state.selected = {
          type: "part",
          organId: state.organId,
          name: partBtn.getAttribute("data-part-name") || "",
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
      if (e.target.closest("[data-clear-search]")) {
        searchInputEl.value = "";
        renderSearchHits("");
        searchInputEl.focus();
        return;
      }
      const btn = e.target.closest("[data-hit-idx]");
      if (!btn || !searchResultsEl._hits) return;
      const hit = searchResultsEl._hits[Number(btn.getAttribute("data-hit-idx"))];
      if (hit) handleSearchHit(hit);
    });

    if (umHudEl) {
      umHudEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-um]");
        if (!btn) return;
        const act = btn.getAttribute("data-um");
        if (act === "toggle") {
          state.umPlaying = !state.umPlaying;
          if (state.umPlaying) state.umManualOrbit = false;
          renderUmHud();
        } else if (act === "restart") {
          state.umDir = 1;
          state.umManualOrbit = false;
          applyUmFrame(0, true);
          renderUmHud();
        } else if (act === "dir") {
          state.umDir = state.umDir > 0 ? -1 : 1;
          state.umPlaying = true;
          state.umManualOrbit = false;
          renderUmHud();
        } else if (act === "speed") {
          state.umSpeed = state.umSpeed === 1 ? 1.5 : (state.umSpeed === 1.5 ? 0.5 : 1);
          renderUmHud();
        }
      });
      umHudEl.addEventListener("input", (e) => {
        if (e.target && e.target.id === "asUmScrubber") {
          const val = Math.max(0, Math.min(1000, Number(e.target.value) || 0));
          state.umPlaying = false;
          state.umManualOrbit = false;
          applyUmFrame(val / 1000, true);
          const pctEl = umHudEl.querySelector(".as-um-step-txt");
          if (pctEl) pctEl.textContent = Math.round((val / 1000) * 100) + "%";
        }
      });
    }

    // Canvas click picking vs orbit drag (also pauses μM·Atlas auto-play for free manual orbit)
    let downX = 0;
    let downY = 0;
    canvasEl.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
      cancelGlide();
      if (state.umActive) {
        state.umManualOrbit = true;
        if (state.umPlaying) {
          state.umPlaying = false;
          renderUmHud();
          announce("Paused zoom for manual inspection");
        }
      }
    });
    canvasEl.addEventListener("pointerup", (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
        pickAtClientPoint(e.clientX, e.clientY);
      }
    });

    wireSheetDrag();
  }

  function switchMode(nextMode) {
    if (nextMode === "molecule" || nextMode === "um") nextMode = "whole"; // Mol and muM-Atlas removed; Cell keeps ER + mitochondria
    state.isolatedKey = null;
    state.selected = null;
    if (window.innerWidth < 768) state.sheetOpen = false;
    if (nextMode === "cell") {
      loadCellView(state.cellId || "mito");
      return;
    }
    state.umActive = false;
    state.umPlaying = false;
    state.umManualOrbit = false;
    umScene = null;
    state.mode = nextMode;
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
      setStatus("AnatoScale could not be loaded. Close it, check the connection and open it again.", { error: true });
      return false;
    }

    if (opts && opts.mode === "cell") {
      await loadCellView(opts.cellId || "mito");
    } else if (opts && opts.mode === "organ" && opts.organId) {
      await loadOrganView(opts.organId);
    } else {
      if (opts && (opts.mode === "molecule" || opts.mode === "um")) announce("That section has been removed. Showing the whole body.");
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
    // Mol and muM-Atlas removed (owner 2026-12-27): old calls open the whole
    // body instead of crashing. ER + mitochondria live in the Cell tab.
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
    loadToken++; // a load finishing after close must not repaint the overlay
    closeSheet();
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
        const bgR = state.theme === "light" ? 243 : 14;
        const bgG = state.theme === "light" ? 244 : 15;
        const bgB = state.theme === "light" ? 246 : 18;
        const dr = Math.abs(px[0] - bgR);
        const dg = Math.abs(px[1] - bgG);
        const db = Math.abs(px[2] - bgB);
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
    setTheme: applyTheme,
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
        theme: state.theme,
        mode: state.mode,
        organId: state.organId,
        molId: state.molId,
        molCut: state.molCut,
        molCompare: state.molCompare,
        molMembrane: state.molMembrane,
        molDocked: state.molDocked,
        octState: state.octState,
        layers: Object.assign({}, state.layers),
        selected: state.selected,
        hidden: state.hiddenParts.map((e) => ({ scope: e.scope, key: e.key, side: e.side, label: e.label })),
        selectedMuscleMid,
        sheetOpen: state.sheetOpen,
        sheetFull: state.sheetFull,
        showLabels: state.showLabels,
        playing: state.playing,
        explode: state.explode,
        colorByRegion: state.colorByRegion,
        heartBpm: state.heartBpm,
        umActive: state.umActive,
        umChainId: state.umChainId,
        umT: state.umT,
        umDir: state.umDir,
        umPlaying: state.umPlaying,
        umSpeed: state.umSpeed,
        umReady: !!umScene,
        labelCount: labelAnchors.length,
        labelProof,
        swellShift: [contentGroup.position.x + explodeCenter.x * (contentGroup.scale.x - 1), contentGroup.position.y + explodeCenter.y * (contentGroup.scale.y - 1)],
        pxPerCm: camera && stageEl ? stageEl.clientHeight / (2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) : 0,
        labelMs: seeCost,
        labelsSettled: !!labelAnchors.length && !seeDirty && !!camera && seeView === viewKey(),
        framedFor: framed ? framed.part : 0,
        freeSpace: stageEl ? freeSpace() : null,
        loadingMsg: state.loadingMsg,
        errorCount: state.errorCount,
        meshCount: activeMeshes.length,
        shownKeys: Array.from(new Set(activeMeshes.filter((m) => m.visible).map((m) => m.userData.key))),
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
