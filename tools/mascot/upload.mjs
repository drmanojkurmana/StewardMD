/* tools/mascot/upload.mjs: put a mascot pack (tools/mascot/pack.py output) in the public R2 bucket stewardmd-public-media,
 * served at https://media.stewardmd.in/mascots/<id>/<version>/ (prep-mascot-pack.js). Every file is immutable: atlases
 * are content-addressed and a new pack version is a new folder, so an installed phone never sees a file change under it.
 * Uploads only keys that are missing, then reads every file back through media.stewardmd.in (with the app's Origin, so
 * CORS is checked too) and compares sizes.
 * Auth: CLOUDFLARE_API_TOKEN (R2 edit) or the local wrangler login.
 * Run: node tools/mascot/upload.mjs <pack dir> [--dry]   (the pack dir holds manifest.json) */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const dir = process.argv[2], dry = process.argv.includes("--dry");
if (!dir || !fs.existsSync(path.join(dir, "manifest.json"))) { console.error("usage: node tools/mascot/upload.mjs <pack dir> [--dry]"); process.exit(2); }
const man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
if (!/^[a-z0-9-]{2,30}$/.test(man.id) || !(man.version > 0)) { console.error("manifest needs id and version"); process.exit(2); }
const prefix = `mascots/${man.id}/${man.version}/`;
const files = ["manifest.json", "thumb.webp", ...Object.values(man.actions).map((a) => a.file),
  ...(man.cinemas || []).flatMap((c) => [c.stack, c.webm, c.mp4].filter(Boolean).map((f) => f.file))];   // the full-screen celebrations (tools/mascot/cinema.py)
// the Study buddy sheet's preview (tools/mascot/preview.py): optional, in the pack folder next to the atlases
if (fs.existsSync(path.join(dir, "preview.webp"))) files.push("preview.webp");
// --only <file>: add one file to an already published version (a new preview), nothing else touched
const only = process.argv.indexOf("--only") > 0 ? process.argv[process.argv.indexOf("--only") + 1] : null;
if (only) files.splice(0, files.length, only);
for (const f of files) if (!fs.existsSync(path.join(dir, f))) { console.error("missing " + f); process.exit(2); }

const wcfg = os.homedir() + "/Library/Preferences/.wrangler/config/default.toml";
const readTok = () => process.env.CLOUDFLARE_API_TOKEN || (fs.existsSync(wcfg) && (/oauth_token = "([^"]+)"/.exec(fs.readFileSync(wcfg, "utf8")) || [])[1]);
if (!readTok()) { console.error("no Cloudflare token (CLOUDFLARE_API_TOKEN or wrangler login)"); process.exit(2); }
const A = process.env.CLOUDFLARE_ACCOUNT_ID || "5476a757e49205bd1cce40b144eb59a9";
const API = `https://api.cloudflare.com/client/v4/accounts/${A}/r2/buckets/stewardmd-public-media/objects`;
const H = { Authorization: `Bearer ${readTok()}` };
// A wrangler login token lasts about an hour: on a 401/403 refresh it and read it again.
function refresh() { if (process.env.CLOUDFLARE_API_TOKEN) return; try { execSync("npx wrangler whoami", { stdio: "ignore" }); } catch (e) {} H.Authorization = `Bearer ${readTok()}`; }
const type = (f) => (f.endsWith(".json") ? "application/json" : f.endsWith(".webm") ? "video/webm" : f.endsWith(".mp4") ? "video/mp4" : "image/webp");

async function have() {
  const r = await fetch(`${API}?prefix=${encodeURIComponent(prefix)}&per_page=1000`, { headers: H });
  if (r.status === 401 || r.status === 403) { refresh(); return have(); }
  const j = await r.json(); if (!j.success) throw new Error("list failed " + JSON.stringify(j.errors));
  return new Map(j.result.map((o) => [o.key, o.size]));
}
async function put(f) {
  const body = fs.readFileSync(path.join(dir, f));
  for (let t = 0; t < 5; t++) {
    const r = await fetch(`${API}/${prefix}${f}`, { method: "PUT", headers: { ...H, "Content-Type": type(f), "Cache-Control": "public, max-age=31536000, immutable" }, body });
    if (r.ok) return;
    if (r.status === 401 || r.status === 403) refresh();
    if (t === 4) throw new Error(`put ${f}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    await new Promise((s) => setTimeout(s, r.status === 429 ? 60000 : 2000));
  }
}

const got = await have();
let up = 0, bytes = 0;
for (const f of files) {
  const size = fs.statSync(path.join(dir, f)).size, key = prefix + f;
  if (got.get(key) === size) continue;
  if (got.has(key)) { console.error(`${key} exists with a different size: bump the pack version instead of overwriting`); process.exit(1); }
  console.log((dry ? "would put " : "put ") + key + " " + (size / 1024).toFixed(1) + " KB");
  if (!dry) await put(f);
  up++; bytes += size;
}
console.log(`${up} of ${files.length} files ${dry ? "to upload" : "uploaded"}, ${(bytes / 1048576).toFixed(2)} MB`);
if (dry) process.exit(0);

// read back through the public host, as the app does
let bad = 0;
for (const f of files) {
  const r = await fetch(`https://media.stewardmd.in/${prefix}${f}`, { headers: { Origin: "capacitor://localhost" } });
  const b = Buffer.from(await r.arrayBuffer()), want = fs.statSync(path.join(dir, f)).size;
  const cors = r.headers.get("access-control-allow-origin");
  if (!r.ok || b.length !== want || !cors) { bad++; console.error(`BAD ${f}: HTTP ${r.status}, ${b.length}/${want} bytes, CORS ${cors}`); }
}
console.log(bad ? `${bad} files failed the read-back` : `read-back ok: ${files.length} files through media.stewardmd.in with CORS`);
process.exit(bad ? 1 : 0);
