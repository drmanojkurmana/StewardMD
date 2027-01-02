#!/usr/bin/env node
/* Licence-fix guard (licneo): proves no dose or threshold number changed while
 * copied text was rewritten in our own words.
 *
 *   node scripts/neo/licneo-numbers.mjs --save   write test/neo-licence-baseline.json
 *   node scripts/neo/licneo-numbers.mjs --check  compare data/neo/*.json against the baseline
 *
 * The fingerprint covers every numeric JSON leaf outside `sources` and `review`,
 * skipping the structural keys the provenance validator skips (schema, order, idx,
 * version, rev, row, col, sort, page). Booleans and strings are not counted, so the
 * highAlert flags do not move it. Each file stores the count plus a SHA-256 of its
 * sorted numeric multiset; --check fails if either differs.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = join(ROOT, "data", "neo");
const BASE = join(ROOT, "test", "neo-licence-baseline.json");
const STRUCTURAL = new Set(["schema", "order", "idx", "version", "rev", "row", "col", "sort", "page"]);

export function numbersOf(node, out, key) {
  const acc = out || [];
  if (typeof node === "number") { if (!STRUCTURAL.has(key)) acc.push(node); return acc; }
  if (Array.isArray(node)) { node.forEach((x) => numbersOf(x, acc, null)); return acc; }
  if (!node || typeof node !== "object") return acc;
  for (const [k, v] of Object.entries(node)) {
    if (k === "sources" || k === "review") continue;
    numbersOf(v, acc, k);
  }
  return acc;
}

export function fingerprint(doc) {
  const nums = numbersOf(doc).sort((a, b) => a - b);
  const hash = createHash("sha256").update(JSON.stringify(nums)).digest("hex");
  return { count: nums.length, sha256: hash };
}

export function fingerprintAll() {
  const out = {};
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json")).sort()) {
    out[f] = fingerprint(JSON.parse(readFileSync(join(DIR, f), "utf8")));
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  if (mode === "--save") {
    writeFileSync(BASE, JSON.stringify(fingerprintAll(), null, 2) + "\n");
    console.log("wrote " + basename(BASE));
  } else if (mode === "--check") {
    if (!existsSync(BASE)) { console.log("FAIL baseline missing: " + BASE); process.exit(1); }
    const base = JSON.parse(readFileSync(BASE, "utf8"));
    const now = fingerprintAll();
    let bad = 0;
    for (const f of Object.keys(now)) {
      const b = base[f];
      if (!b || b.count !== now[f].count || b.sha256 !== now[f].sha256) {
        bad++;
        console.log(`FAIL ${f}: numbers changed (baseline ${b ? b.count + " values " + b.sha256.slice(0, 12) : "missing"} -> now ${now[f].count} values ${now[f].sha256.slice(0, 12)})`);
      }
    }
    for (const f of Object.keys(base)) if (!(f in now)) { bad++; console.log("FAIL " + f + ": file gone"); }
    console.log(`${Object.keys(now).length} file(s), ${bad} changed`);
    process.exit(bad ? 1 : 0);
  } else {
    console.log("usage: licneo-numbers.mjs --save | --check");
    process.exit(2);
  }
}
