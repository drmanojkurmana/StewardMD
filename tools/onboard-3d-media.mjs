#!/usr/bin/env node
/* The 3D welcome's places and models (vault/design/onboarding-3d-real/app/onboard-3d, about 58 MB) are not in the app and not in a
 * phone update. A new doctor's phone downloads them at the start, with a real progress bar (onboard-3d.js). Owner 2026-12-28:
 * "make it progress download at start and only start after everything is downloaded to full".
 * They run BEFORE sign-in, so they are on the public media bucket (media.stewardmd.in, like the RadioAnatome files), not behind the
 * signed-in route of tools/upload-app-media.mjs.
 *
 *   node tools/onboard-3d-media.mjs                  # writes onboard-3d-pack.json (the list the app checks every byte against)
 *   node tools/onboard-3d-media.mjs --out <folder>   # also writes the parts there, for a local test
 *   node tools/onboard-3d-media.mjs --upload         # puts the missing parts on the bucket (CLOUDFLARE_API_TOKEN). Never deletes.
 *   node tools/onboard-3d-media.mjs --check          # every part answers from media.stewardmd.in with the right bytes, for the app's origins
 *   GitHub: Actions > "App media upload", folders = onboard-3d.
 *
 * All files stand one after another and are cut into 512 KB parts. A part's name is the hash of its bytes, so an older app keeps
 * reading its own parts, a new one never mixes with them, and an unchanged part is never sent twice. */
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), FROM = process.env.OB3D_FROM || path.join(ROOT, "vault/design/onboarding-3d-real/app/onboard-3d"), LIST = path.join(ROOT, "onboard-3d-pack.json");
const PART = +process.env.OB3D_PART || 524288, BUCKET = "stewardmd-public-media", PREFIX = "onboard-3d/", LIVE = "https://media.stewardmd.in/" + PREFIX;
const TAB = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const walk = (d, rel = "") => fs.readdirSync(path.join(d, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => e.isDirectory() ? walk(d, rel + e.name + "/") : [rel + e.name]);
export function pack(from = FROM) {
  const files = {}, bufs = []; let at = 0;
  for (const f of walk(from)) { const b = fs.readFileSync(path.join(from, f)); files[f] = [at, b.length]; at += b.length; bufs.push(b); }
  const all = Buffer.concat(bufs), parts = [], data = [];
  for (let i = 0; i < all.length; i += PART) { const b = all.subarray(i, i + PART); parts.push([createHash("sha256").update(b).digest("hex").slice(0, 20), b.length, crc32(b)]); data.push(b); }
  return { list: { v: 1, total: all.length, part: PART, parts, files }, data };
}
const pool = async (n, items, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function upload({ list, data }) {
  const tok = process.env.CLOUDFLARE_API_TOKEN; if (!tok) throw new Error("no CLOUDFLARE_API_TOKEN");
  const API = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID || "5476a757e49205bd1cce40b144eb59a9"}/r2/buckets/${BUCKET}/objects`, H = { Authorization: "Bearer " + tok }, have = new Set(); let cur = "";
  do { const r = await (await fetch(`${API}?prefix=${encodeURIComponent(PREFIX)}&per_page=1000${cur ? "&cursor=" + cur : ""}`, { headers: H })).json(); if (!r.success) throw new Error("list failed: " + JSON.stringify(r.errors).slice(0, 200)); r.result.forEach((o) => have.add(o.key)); cur = r.result_info && r.result_info.cursor; } while (cur);
  let sent = 0; await pool(4, list.parts, async ([name], k) => {
    const key = PREFIX + name + ".bin"; if (have.has(key)) return;
    for (let t = 0; ; t++) { const r = await fetch(`${API}/${key}`, { method: "PUT", headers: { ...H, "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" }, body: data[k] }); if (r.ok) break; if (t > 5) throw new Error(`${key}: HTTP ${r.status}`); await nap(r.status === 429 ? 60000 : 1500 * (t + 1)); }
    sent++; });
  console.log(`sent ${sent} parts, ${list.parts.length - sent} were there already`);
}
async function check({ list }) {
  let bad = 0, bytes = 0; await pool(8, list.parts, async ([name, len, crc]) => { try { const r = await fetch(LIVE + name + ".bin"), b = new Uint8Array(await r.arrayBuffer()); if (!r.ok || b.length !== len || crc32(b) !== crc) throw new Error(`HTTP ${r.status}, ${b.length} bytes`); bytes += len; } catch (e) { bad++; console.error("BAD", name, e.message); } });
  for (const o of ["capacitor://localhost", "https://localhost"]) { const r = await fetch(LIVE + list.parts[0][0] + ".bin", { headers: { Origin: o } }); await r.arrayBuffer(); console.log(`origin ${o}: allow-origin ${r.headers.get("access-control-allow-origin")}, cache ${r.headers.get("cache-control")}`); }
  for (const o of ["https://stewardmd.in", "https://www.stewardmd.in", "https://claude-onboard-3d-on.stewardmd.pages.dev"]) { const r = await fetch(LIVE + list.parts[0][0] + ".bin", { headers: { Origin: o } }); await r.arrayBuffer(); console.log(`site ${o}: allow-origin ${r.headers.get("access-control-allow-origin")}`); }   // for the record only: the app is what counts
  console.log(`${list.parts.length - bad} of ${list.parts.length} parts right, ${(bytes / 1e6).toFixed(1)} MB`); if (bad) process.exit(1);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), P = pack(), out = a.includes("--out") ? a[a.indexOf("--out") + 1] : null;
  if (a.includes("--upload")) await upload(P); else if (a.includes("--check")) await check(P);
  else { fs.writeFileSync(process.env.OB3D_LIST || LIST, JSON.stringify(P.list)); console.log(`${Object.keys(P.list.files).length} files, ${P.list.parts.length} parts, ${(P.list.total / 1e6).toFixed(1)} MB; the list is ${(JSON.stringify(P.list).length / 1024).toFixed(0)} KB`); if (out) { fs.mkdirSync(out, { recursive: true }); P.list.parts.forEach(([n], k) => fs.writeFileSync(path.join(out, n + ".bin"), P.data[k])); } }
}
