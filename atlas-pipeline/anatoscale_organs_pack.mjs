#!/usr/bin/env node
/* Puts the organ models made by anatoscale_organs.py into the app: gzips them under a content hash, writes their entry in
   atlas/anatoscale/manifest.json (title, molecules and CT links stay as they are), refreshes their rows in ANATOSCALE_PROVENANCE.md
   and removes the packs they replace.   node atlas-pipeline/anatoscale_organs_pack.mjs <folder with <organ>.glb> [organ ...] */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { parseGlb } from "../anatoscale.mjs";
const DIR = "atlas/anatoscale", MAN = join(DIR, "manifest.json"), PROV = "ANATOSCALE_PROVENANCE.md";
const CREDIT_ALL = "Organ models adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0";
const CREDIT = "Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0";
const from = process.argv[2], only = process.argv.slice(3), man = JSON.parse(readFileSync(MAN, "utf8")); let prov = readFileSync(PROV, "utf8");
man.wholeBody = man.wholeBody.filter((o) => o.id !== "hair"); prov = prov.split("\n").filter((l) => !/`hair`/.test(l)).join("\n"); // a wig on a glass body
for (const o of [...man.organs, ...man.wholeBody]) {
  const src = join(from, o.id + ".glb"); if ((only.length && !only.includes(o.id)) || !existsSync(src)) continue;
  const raw = readFileSync(src), gz = gzipSync(raw, { level: 9 }), sha = createHash("sha256").update(gz).digest("hex"), file = `glb-${o.id}.${sha.slice(0, 8)}.bin.gz`, was = o.url.split("/").pop(), g = parseGlb(raw), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let tri = 0;
  for (const n of g.nodes) { tri += n.indices.length / 3; const m = n.matrix; for (let i = 0; i < n.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = n.positions[i + k] * m[k * 5] + m[12 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
  Object.assign(o, { url: `/atlas/anatoscale/${file}`, rawBytes: raw.length, gzBytes: gz.length, sha256: sha, nodeCount: g.nodeCount, triCount: tri });
  if (man.organs.includes(o)) Object.assign(o, { center: o.id === "organ" ? o.center : lo.map((v, k) => Math.round((v + hi[k]) * 500) / 1000), parts: g.nodes.map((n) => ({ name: n.name, key: n.key, label: n.label, side: n.side, fma: n.fma })) });
  writeFileSync(join(DIR, file), gz); if (was !== file && existsSync(join(DIR, was))) unlinkSync(join(DIR, was));
  prov = prov.split("\n").map((l) => l.split("|")[2] === ` \`${o.id}\` ` ? `| ${l.split("|")[1].trim()} | \`${o.id}\` | \`${file}\` | ${raw.length} | ${gz.length} | \`${sha}\` | ${g.nodeCount} parts, ${tri} triangles | ${CREDIT} |` : l).join("\n");
  console.log(o.id, was, "->", file, g.nodeCount, "parts", tri, "triangles", gz.length, "bytes");
}
const sum = (k) => [...man.wholeBody, ...man.organs, ...man.molecules].reduce((a, e) => a + (e[k] || 0), 0), size = (n) => `${n.toLocaleString("en-US")} (${(n / 1048576).toFixed(2)} MiB)`;
man.credits.organs = CREDIT_ALL;
prov = prov.replace(/- Total raw bytes: .*/, "- Total raw bytes: " + size(sum("rawBytes"))).replace(/- Total gzip bytes: .*/, "- Total gzip bytes: " + size(sum("gzBytes")));
writeFileSync(MAN, JSON.stringify(man, null, readFileSync(MAN, "utf8").startsWith("{\n") ? 2 : 0) + (readFileSync(MAN, "utf8").endsWith("\n") ? "\n" : "")); writeFileSync(PROV, prov);
