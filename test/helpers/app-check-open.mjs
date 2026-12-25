/* Test-only preload (node --import): route suites have no Firebase App Check token, so requireAppCheck()
 * would answer 403 before the code under test runs. This opens that one gate inside the test process and
 * changes nothing that ships. A suite that names App Check keeps the REAL gate, so the gate stays tested. */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const SIG = "export async function requireAppCheck(request, env) {";
let real = false;
try { real = /app-?check/i.test(readFileSync(process.argv[1], "utf8")); } catch (e) { /* no suite file: keep it open */ }
if (!real) registerHooks({
  load(url, context, next) {
    if (!url.split("?")[0].endsWith("/functions/_appcheck.js")) return next(url, context);
    // Read from disk: Node 22 hands this hook a null or byte-array source, Node 26 a string.
    const src = readFileSync(new URL(url), "utf8");
    if (!src.includes(SIG)) throw new Error("test/helpers/app-check-open.mjs: requireAppCheck changed, update SIG");
    return { format: "module", shortCircuit: true, source: src.replace(SIG, SIG + " return null;") };
  },
});
