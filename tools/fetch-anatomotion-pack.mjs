#!/usr/bin/env node
/* Fetch the AnatoMotion 3D geometry packs for tests and CI.
 *
 * The packs are not in git (owner 2026-12-18: "loads from server only on app so no one can steal it"). They live on R2
 * at prep-bank/app/anatomotion/ (tools/upload-app-media.mjs) and the app reads them signed in. Tests need the bytes, so
 * this reads every pack named by an anatomotion/*.json manifest through the bank with the tool credential
 * ($SMD_TOOL_TOKEN or ~/.config/stewardmd/tool-token, see tools/_bank-token.mjs), checks size and sha256 against the
 * manifest, and writes it beside the manifest (gitignored). A pack already present and correct is left alone.
 *
 *   node tools/fetch-anatomotion-pack.mjs
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { readToken } from "./_bank-token.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "anatomotion");
const HOST = "https://stewardmd.in/api/prep/bank/app/anatomotion/";

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const ok = (b, man) => b.length === man.gz && sha(b) === man.sha256;

const mans = fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"))).filter((m) => m && m.bin && m.sha256);
let bad = 0;
for (const man of mans) {
  const out = path.join(DIR, man.bin);
  if (fs.existsSync(out) && ok(fs.readFileSync(out), man)) { console.log(`have ${man.bin}`); continue; }
  const tok = readToken();
  if (!tok) { console.error(`no tool token: cannot fetch ${man.bin} (set SMD_TOOL_TOKEN)`); bad++; continue; }
  let buf = null;
  for (let t = 1; t <= 3 && !buf; t++) {
    try {
      const r = await fetch(HOST + man.bin, { headers: { "X-SMD-Tool": tok } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      buf = Buffer.from(await r.arrayBuffer());
    } catch (e) { if (t === 3) console.error(`fetch ${man.bin}: ${e.message}`); else await new Promise((r) => setTimeout(r, 2000 * t)); }
  }
  if (!buf) {
    // The body surface pack is uploaded by the owner after the PR (surface-provenance.md); until then CI
    // still runs and the Body surface toggle shows its plain unavailable note.
    if (man.bin.startsWith('surface.')) { console.log(`skip ${man.bin}: not uploaded yet (owner step)`); continue; }
    bad++; continue;
  }
  if (!ok(buf, man)) { console.error(`${man.bin}: size or sha256 does not match the manifest`); bad++; continue; }
  fs.writeFileSync(out, buf);
  console.log(`fetched ${man.bin} (${(buf.length / 1048576).toFixed(1)} MB)`);
}
process.exit(bad ? 1 : 0);
