#!/usr/bin/env node
/* Puts right the parts that the source datasets name for the wrong side (left is +x). Run after every rebuild of atlas/3d/manifest.json:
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
if (n) writeFileSync(FILE, JSON.stringify(man) + (raw.endsWith("\n") ? "\n" : "")); console.log(n, "corrections");
