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
    const r = next(url, context);
    if (!url.endsWith("/functions/_appcheck.js")) return r;
    const src = String(r.source);
    if (!src.includes(SIG)) throw new Error("test/helpers/app-check-open.mjs: requireAppCheck changed, update SIG");
    return { ...r, source: src.replace(SIG, SIG + " return null;") };
  },
});
