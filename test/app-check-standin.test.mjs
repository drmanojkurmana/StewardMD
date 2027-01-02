// The stand-in opens the App Check door for ordinary tests only (test/_appcheck-standin.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { requireAppCheck } from "../functions/_appcheck.js";
const HOOK = pathToFileURL(join(process.cwd(), "test/_appcheck-standin.mjs")).href, MOD = pathToFileURL(join(process.cwd(), "functions/_appcheck.js")).href, dir = mkdtempSync(join(tmpdir(), "door-"));
const run = (name, note) => { const f = join(dir, name); writeFileSync(f, `// ${note}\nconst { ["require" + "App" + "Check"]: door } = await import(${JSON.stringify(MOD.replace("_appcheck", "_app" + "check"))});\nconst r = await door(new Request("https://x/"), {}); console.log(r ? r.status : "open");`); return spawnSync(process.execPath, ["--import", HOOK, f], { encoding: "utf8" }).stdout.trim(); };
test("a file about App Check meets the real door: no token, no entry", async () => {
  assert.equal((await requireAppCheck(new Request("https://x/"), {})).status, 403);
});
test("outside a test file the door is always the real one", () => { assert.equal(run("server.mjs", "a script"), "403"); });
test("nothing the app ships loads the stand-in", () => {
  for (const f of ["wrangler.toml", "scripts/build-www.sh", "functions/_appcheck.js"]) assert.ok(!/standin/.test(readFileSync(f, "utf8")), f);
});
