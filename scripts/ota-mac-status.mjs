#!/usr/bin/env node
/* Reads (never writes) what is live and what is staged in R2, for scripts/ota-mac.sh.
 *   --changes REPO   also list the merges in the staged build that phones do not have yet
 *   --expect SHA     exit 1 unless SHA is the staged build */
import { execFileSync } from "node:child_process";
import { getR2Object, getR2Config } from "../tools/prep-r2-s3.mjs";

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ""; };
const read = async (key) => { const b = await getR2Object(key); return b ? JSON.parse(b.toString("utf8")) : null; };
const fail = (m) => { console.error("✗ " + m); process.exit(1); };

if (!getR2Config()) fail("~/.stewardmd-secrets/r2-s3.env does not hold R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
let live, cand;
try { [live, cand] = await Promise.all([read("ota/channels/stable.json"), read("ota/candidate.json")]); }
catch (e) { fail("the update store cannot be read with these keys: " + e.message); }
if (!live || !(live.version >= 1)) fail("the live channel is missing or has no version");
console.log(`live on phones: bundle ${live.version}, commit ${live.commit.slice(0, 9)}, ${live.publishedAt}`);
console.log(cand ? `staged, not sent: commit ${cand.commit.slice(0, 9)}, ${cand.builtAt}, ${cand.message}` : "staged, not sent: nothing");
const expect = arg("--expect");
if (expect && (!cand || cand.commit !== expect)) fail(`${expect.slice(0, 9)} is not the staged build: run stage first`);
const repo = arg("--changes");
if (repo && cand) {
  try {
    const log = execFileSync("git", ["-C", repo, "log", "--first-parent", "--format=  %h %s", `${live.commit}..${cand.commit}`], { encoding: "utf8" });
    console.log("new for phones in this build:\n" + (log || "  nothing"));
  } catch (e) { console.log("(the list of changes could not be made: the live commit is not in this clone)"); }
}
