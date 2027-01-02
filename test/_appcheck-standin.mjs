// Loaded by the test runner (--import). Since 2026-12-22 the server refuses every request without a Firebase App Check token, so a
// test of anything behind that door needs one. Here the door is open inside the test process only: functions/_appcheck.js is changed
// in memory, never on disk. A test file that mentions App Check is about the door itself and always gets the real one.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const file = process.argv[1] || "";
let real = !/\.test\.mjs$/.test(file);
try { real = real || /app-?check/i.test(readFileSync(file, "utf8")); } catch { real = true; }
if (!real) registerHooks({
  load(url, context, next) {
    if (!/\/functions\/_appcheck\.js(\?|$)/.test(url)) return next(url, context);
    const door = "export async function requireAppCheck(request, env) {\n", source = readFileSync(fileURLToPath(url.split("?")[0]), "utf8");
    if (!source.includes(door)) throw new Error("test/_appcheck-standin.mjs: requireAppCheck in functions/_appcheck.js has changed, update this file");
    return { format: "module", shortCircuit: true, source: source.replace(door, door + "  return null;\n") };
  }
});
