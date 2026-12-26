// Every tool in the app's home.js must have exactly one home and one picture of its own model here: node check.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { PLACES, TOOL, ROLES, PLAIN, roomOf } from './src/data.js';
import { KITS, SPECS } from './src/gen.js';
const r = f => readFileSync(new URL(f, import.meta.url), 'utf8'), home = r('../../../home.js'), a = home.indexOf('var HOME_TOOLS = ['), src = home.slice(a, home.indexOf('\n  ];', a));
const app = [...src.matchAll(/^\s*\{ act: "(\w+)"/gm)].map(m => m[1]), here = PLACES.flatMap(p => p.tools), ids = here.map(t => t[0]), bad = [];
for (const id of app) { const n = ids.filter(x => x === id).length; if (n !== 1) bad.push(`${id}: ${n} homes`); }
for (const id of ids) if (!app.includes(id)) bad.push(`${id}: not in the app`);
const cap = r('../../../onboard-3d.js') && new Set(readdirSync(new URL('../../../onboard-3d/', import.meta.url)));
for (const [id, n] of here) { if (!TOOL[n]) bad.push(`${id}: no description`); if (!PLAIN[n]) bad.push(`${id}: no plain words`); for (const f of [`t-${id}.webp`, `t-${id}-d.webp`, `s-${id}.webp`]) if (!cap.has(f)) bad.push(`${id}: picture ${f} is missing`); }
for (const s of SPECS) for (const f of [`${roomOf(s)}.webp`, `${roomOf(s)}-d.webp`]) if (!cap.has(f)) bad.push(`${s}: picture ${f} is missing`);
const named = new Set(here.map(t => t[1])); for (const x of ROLES) for (const k in x.choices) for (const n of x.choices[k]) if (!named.has(n)) bad.push(`${x.id} ${k}: ${n} has no home`);
const tries = r('src/tries.js'); for (const n of named) if (!tries.includes(`\n  '${n}': `)) bad.push(`${n}: no working example`); for (const k in KITS) { if (KITS[k].length !== 8) bad.push(`${k}: ${KITS[k].length} tools`); for (const n of KITS[k]) if (!named.has(n)) bad.push(`${k}: ${n} unknown`); }
console.log(bad.length ? 'FAIL\n' + bad.join('\n') : `ok: ${app.length} app tools, ${ids.length} homes, ${named.size} objects, ${PLACES.length} places, ${named.size} working examples, ${Object.keys(KITS).length} role kits`); process.exit(bad.length ? 1 : 0);
