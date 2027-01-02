/* scripts/wardsynq-build-stamp.mjs - writes build.json into a wardsynq.com build.
 *
 * wardsynq.com is published by hand and stewardmd.in deploys on every merge, so the two can run different copies of
 * ward.js without anyone noticing. The stamp lists the hash of every script and style in the build;
 * scripts/check-wardsynq-deploy.mjs compares them with what stewardmd.in is serving. Hashes and a date only: every
 * file named here is already public, and no commit id is published (same rule as functions/api/health.js).
 *
 *   node scripts/wardsynq-build-stamp.mjs <build folder>
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const sha = (buf) => createHash("sha256").update(buf).digest("hex");

/** Every .js and .css under dir, as { "/ward.js": "<sha256>" }, sorted. _worker.js is not a served file. */
export function hashFiles(dir) {
  const out = {};
  const names = readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join("/")).sort();
  for (const f of names) if (/\.(js|css)$/.test(f) && f !== "_worker.js") out["/" + f] = sha(readFileSync(path.join(dir, f)));
  return out;
}

export function stamp(dir, now = new Date()) {
  const files = hashFiles(dir);
  return { site: "wardsynq.com", builtAt: now.toISOString(), build: sha(JSON.stringify(files)).slice(0, 12), files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node scripts/wardsynq-build-stamp.mjs <build folder>"); process.exit(2); }
  const s = stamp(dir);
  writeFileSync(path.join(dir, "build.json"), JSON.stringify(s, null, 1) + "\n");
  console.log("build " + s.build + " (" + Object.keys(s.files).length + " scripts and styles)");
}
