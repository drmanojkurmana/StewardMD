import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
test("pilot invite feature is deleted", () => {
  for (const f of ["research-screen-projects.js","research-phase1-guided.js","research.js","fastup-lazy.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/pilot invite|rmd_pilot_invite|pilotInvite|external doctors/i.test(src), f);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, "test/pilot-unblocking-invite-rescue.test.mjs")));
});
