// Every tool in the app's home.js must have exactly one home and one 3D object here: node check.mjs
import { readFileSync } from 'node:fs';
import { PLACES, TOOL, ROLES } from './src/data.js';
import { KITS } from './src/gen.js';
const r = f => readFileSync(new URL(f, import.meta.url), 'utf8'), home = r('../../../home.js'), a = home.indexOf('var HOME_TOOLS = ['), src = home.slice(a, home.indexOf('\n  ];', a));
const app = [...src.matchAll(/^\s*\{ act: "(\w+)"/gm)].map(m => m[1]), here = PLACES.flatMap(p => p.tools), ids = here.map(t => t[0]), bad = [];
for (const id of app) { const n = ids.filter(x => x === id).length; if (n !== 1) bad.push(`${id}: ${n} homes`); }
for (const id of ids) if (!app.includes(id)) bad.push(`${id}: not in the app`);
const models = r('src/tools.js') + r('src/tools2.js') + r('src/tools3.js') + r('src/tools4.js'); for (const [id, n] of here) { if (!TOOL[n]) bad.push(`${id}: no description`); if (!models.includes(`'${n}': `)) bad.push(`${id}: no 3D object`); }
const named = new Set(here.map(t => t[1])); for (const x of ROLES) for (const k in x.choices) for (const n of x.choices[k]) if (!named.has(n)) bad.push(`${x.id} ${k}: ${n} has no home`);
const tries = r('src/tries.js'); for (const n of named) if (!tries.includes(`\n  '${n}': `)) bad.push(`${n}: no working example`); for (const k in KITS) { if (KITS[k].length !== 8) bad.push(`${k}: ${KITS[k].length} tools`); for (const n of KITS[k]) if (!named.has(n)) bad.push(`${k}: ${n} unknown`); }
console.log(bad.length ? 'FAIL\n' + bad.join('\n') : `ok: ${app.length} app tools, ${ids.length} homes, ${named.size} objects, ${PLACES.length} places, ${named.size} working examples, ${Object.keys(KITS).length} role kits`); process.exit(bad.length ? 1 : 0);
