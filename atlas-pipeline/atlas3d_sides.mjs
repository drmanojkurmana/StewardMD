#!/usr/bin/env node
/* Puts right the parts that the source datasets name for the wrong side (left is +x) or file under the wrong system. Run after every rebuild of atlas/3d/manifest.json:
   node atlas-pipeline/atlas3d_sides.mjs   It looks at where each part lies, so a second run changes nothing. test/atlas3d-sides.test.mjs watches over it. */
import { readFileSync, writeFileSync } from "node:fs";
const FILE = "atlas/3d/manifest.json", raw = readFileSync(FILE, "utf8"), man = JSON.parse(raw), P = man.parts, at = new Map(P.map((p, i) => [p[0], i]));
// pairs whose names are exchanged in the source, and one left vein that is called right
const PAIRS = [["FJ1469", "FJ1469M"], ["FJ3493", "FJ3589"], ["FJ1735", "FJ1736"], ["FJ2742", "FJ2754"], ["ZA_Lateral_temporomandibular_ligament_l", "ZA_Lateral_temporomandibular_ligament_r"]], ALONE = [["FJ2190", "FJ2184"]];
const side = (p) => (/\bleft\b/i.test(p[1]) ? 1 : -1), lies = (p) => Math.sign(p[8][0] + p[8][3]), own = (fma) => man.concepts.find((c) => c[0] === fma);
const move = (i, from, to) => { const a = from && own(from), b = to && own(to); if (a) a[2] = a[2].filter((x) => x !== i); if (b && !b[2].includes(i)) b[2].push(i), b[2].sort((x, y) => x - y); };
let n = 0;
for (const [x, y] of PAIRS) {
  const i = at.get(x), j = at.get(y), a = P[i], b = P[j]; if (side(a) === lies(a) && side(b) === lies(b)) continue;
  const fa = a[2], fb = b[2]; [a[1], b[1]] = [b[1], a[1]]; [a[2], b[2]] = [fb, fa]; if (a.length > 11) [a[11], b[11]] = [b[11], a[11]];
  move(i, fa, fb); move(j, fb, fa); n++; console.log("exchanged", x, y, "->", a[1], "/", b[1]);
}
for (const [x, like] of ALONE) { const i = at.get(x), a = P[i], b = P[at.get(like)]; if (side(a) === lies(a)) continue; move(i, a[2], b[2]); console.log("renamed", x, a[1], "->", b[1]); a[1] = b[1]; a[2] = b[2]; n++; }
// Parts that the source's display table files under the wrong system: muscles, gums and fascia as skeleton or airway, liver as veins. The source's own FMA concept says which are muscles.
const SYS = man.systems.map((s) => s.id), refile = (i, sys) => { const k = SYS.indexOf(sys); if (P[i][3] === k) return; console.log("refiled", P[i][1], SYS[P[i][3]], "->", sys); P[i][3] = k; n++; };
for (const i of own("FMA5022")[2]) if (!P[i][10]) refile(i, "muscular");
P.forEach((p, i) => { if (!p[10] && /^hepatovenous segment/i.test(p[1])) refile(i, "digestive"); });                       // liver tissue, not veins
for (const i of own("FMA7088")[2]) if (!P[i][10] && SYS[P[i][3]] === "muscular") refile(i, "cardiac");                     // papillary muscles
for (const i of own("FMA5018")[2]) if (!P[i][10]) refile(i, "skeletal");                                                 // the inferior nasal conchae are bones
for (const id of ["FJ1423", "FJ1423M"]) refile(at.get(id), "connective");
for (const id of ["FJ1252", "FJ1253"]) refile(at.get(id), "digestive");
// The atlas body (Z-Anatomy) has its own: bowel under reproductive, gallbladder under urinary, pituitary under digestive, the eye and inner ear under nervous.
const ATLAS = [[/^(ascending|descending|transverse|sigmoid) colon|^duodenum|^jejunum|^ileum|^vermiform appendix|taenia$|^gallbladder/i, "digestive"], [/^(suprarenal gland|adenohypophysis|neurohypophysis|pineal gland)/i, "endocrine"], [/^ejaculatory duct/i, "reproductive"],
  [/eyeball|^(cornea|lens|sclera|iris|retina|zonular fibres|lacrimal gland|lacrimal sac|lacrimal canaliculus|ampulla of lacrimal|nasolacrimal duct|cochlea|vestibule|tympanic membrane|auditory tube|superior tarsus|inferior tarsus)\b/i, "sensory"]];
P.forEach((p, i) => { if (p[10] === 3) for (const [rx, sys] of ATLAS) if (rx.test(p[1])) { refile(i, sys); break; } });
// Marks of the source's own editing, and three parts whose names it lost: those are described by where they lie, not named.
const LOST = { ZA_x_r: "Artery beside the nasal septum, not named in the source (right)", ZA_x_l: "Artery beside the nasal septum, not named in the source (left)", ZA_: "Cardiac vein over the right ventricle, not named in the source" };
for (const p of P) if (p[10] === 3) { const was = p[1]; p[1] = LOST[p[0]] || was.replace("(//Posterior '')", "(posterior)").replace(/\*/g, "").replace(/'$/, "").replace(/\.( \((left|right)\))$/, "$1").replace(/\s+/g, " ").trim(); if (p[1] !== was) { n++; console.log("renamed", JSON.stringify(was), "->", p[1]); } }
{ // the skeleton of the lower limb is bones only
  const L = man.canon.LOWER_LIMB, bones = (l) => l.filter((i) => SYS[P[i][3]] === "skeletal"); for (const o of [L, L.left, L.right]) if (o && o.parts && bones(o.parts).length < o.parts.length) { o.parts = bones(o.parts); n++; }
}
if (n) writeFileSync(FILE, JSON.stringify(man) + (raw.endsWith("\n") ? "\n" : "")); console.log(n, "corrections");
