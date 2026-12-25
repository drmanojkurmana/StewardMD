#!/usr/bin/env node
/* scripts/ota-publish.mjs — publish staged OTA candidate live to devices.
 *
 * Reads `ota/candidate.json` from R2 (staged by CI during ota-stage.mjs),
 * increments the version counter in `ota/channels/stable.json`, and records
 * an audit entry in `ota/history.json`.
 *
 * Requires: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and `wrangler` on PATH, or, without that token, the R2 keys in
 * ~/.stewardmd-secrets/r2-s3.env (the owner's Mac, scripts/ota-mac.sh).
 * Usage: node scripts/ota-publish.mjs [--expect SHA] [--dry-run]   --expect refuses any other candidate than that commit.
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { getR2Config, getR2Object, putR2Object } from "../tools/prep-r2-s3.mjs";

const BUCKET = "stewardmd-offline";
const DRY = process.argv.includes("--dry-run");
const EXPECT = process.argv.includes("--expect") ? process.argv[process.argv.indexOf("--expect") + 1] || "" : null;
const S3 = !process.env.CLOUDFLARE_API_TOKEN && !!getR2Config();

function wrangler(args, opts = {}) {
  return execFileSync("wrangler", args, { stdio: opts.quiet ? "pipe" : "inherit", encoding: "utf8" });
}

async function r2Get(key, fallback = null) {
  // Direct mode: only a real 404 means "not there". A dropped connection must throw: read as "no live version", it would
  // publish version 1 and every phone would ignore updates from then on.
  if (S3) { const b = await getR2Object(key); return b ? JSON.parse(b.toString("utf8")) : fallback; }
  const tmp = join(mkdtempSync(join(tmpdir(), "ota-")), "obj");
  try {
    execFileSync("wrangler", ["r2", "object", "get", `${BUCKET}/${key}`, "--remote", "--file", tmp], { stdio: "pipe" });
    const text = readFileSync(tmp, "utf8");
    rmSync(tmp, { force: true });
    return JSON.parse(text);
  } catch (e) {
    return fallback;
  }
}

async function r2PutJSON(key, obj) {
  const tmp = join(mkdtempSync(join(tmpdir(), "ota-")), "obj.json");
  writeFileSync(tmp, JSON.stringify(obj));
  if (DRY) {
    console.log(`  [dry-run] would write ${key} (${JSON.stringify(obj).length}B)`);
    return;
  }
  if (S3) { await putR2Object(key, tmp, "application/json"); return; }
  wrangler(["r2", "object", "put", `${BUCKET}/${key}`, "--file", tmp, "--content-type", "application/json", "--remote"], { quiet: true });
}

async function main() {
  console.log("▸ Reading candidate from R2…");
  const candidate = await r2Get("ota/candidate.json");
  if (!candidate || !candidate.manifestKey) {
    throw new Error("No candidate staged in R2 (ota/candidate.json missing or invalid). Push a commit to main first.");
  }
  if (EXPECT !== null && (!/^[0-9a-f]{7,40}$/.test(EXPECT) || !candidate.commit.startsWith(EXPECT))) {
    throw new Error(`the staged build is ${candidate.commit}, not ${EXPECT || "(no commit given)"}: nothing published`);
  }
  console.log(`▸ Candidate commit: ${candidate.commit} (${candidate.message || "no message"})`);

  console.log("▸ Verifying manifest exists in R2…");
  const manifest = await r2Get(candidate.manifestKey);
  if (!manifest) {
    throw new Error(`Manifest missing in R2 at ${candidate.manifestKey}`);
  }
  console.log(`  manifest has ${manifest.totalFiles || (manifest.files && manifest.files.length) || 0} files, zip: ${manifest.zipHash ? manifest.zipHash.slice(0, 12) + "…" : "none"}`);

  console.log("▸ Reading current live channel…");
  const prevChannel = await r2Get("ota/channels/stable.json", { version: 0, minNativeBuild: 0 });
  const prevVersion = Number.isFinite(prevChannel?.version) ? prevChannel.version : 0;
  if (S3 && prevVersion < 1) throw new Error("the live channel has no version number: refusing to publish");
  const history = await r2Get("ota/history.json", []) || [];   // read before anything is written
  const nextVersion = prevVersion + 1;
  const publishedAt = new Date().toISOString();
  const by = process.env.GITHUB_ACTOR || process.env.USER || "owner";

  const nextChannel = {
    version: nextVersion,
    commit: candidate.commit,
    manifestKey: candidate.manifestKey,
    message: candidate.message || "",
    minNativeBuild: prevChannel?.minNativeBuild || 0,
    rollout: 100,
    publishedAt,
    publishedBy: by,
  };

  console.log(`▸ Publishing v${nextVersion} (was v${prevVersion}) to ota/channels/stable.json…`);
  await r2PutJSON("ota/channels/stable.json", nextChannel);

  console.log("▸ Updating audit trail in ota/history.json…");
  history.unshift({ ...nextChannel, action: "publish", rollbackOf: null });
  await r2PutJSON("ota/history.json", history.slice(0, 200));

  console.log(`\n🎉 SUCCESS: Live OTA channel updated to version ${nextVersion}!`);
  console.log(`   Commit: ${candidate.commit}`);
  console.log(`   Published: ${publishedAt} by ${by}`);
  console.log(`   Devices will download this update on next app launch.\n`);
}

main().catch((err) => {
  console.error("✗ ota-publish failed:", err.message);
  process.exit(1);
});
