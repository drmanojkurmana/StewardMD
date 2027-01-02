/* test/print-shots.mjs — print chosen small screenshots into the job log as base64, in chunks.
 * For reviewing CI pictures where the artifact store cannot be reached. Dev-only.
 *   node test/print-shots.mjs <dir> <regex>
 * Lines: "SHOT <name> <part>/<parts> <base64>". */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [dir, pat] = process.argv.slice(2);
const re = new RegExp(pat || '.');
const CH = 60000;
for (const f of readdirSync(dir).filter((n) => n.endsWith('.jpg') && re.test(n)).sort()) {
  const b = readFileSync(join(dir, f)).toString('base64');
  const n = Math.ceil(b.length / CH);
  for (let i = 0; i < n; i++) console.log(`SHOT ${f} ${i + 1}/${n} ${b.slice(i * CH, (i + 1) * CH)}`);
}
