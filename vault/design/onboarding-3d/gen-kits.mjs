// Refreshes only the toolkits in src/gen.js from onboard-persona.js; the pictures there stay as they are.  node gen-kits.mjs
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { PLACES } from './src/data.js';
const root = fileURLToPath(new URL('../../../', import.meta.url)), P = createRequire(root + 'x.js')('./onboard-persona.js'), KITS = {}, T = PLACES.flatMap(p => p.tools), ids = T.map(t => t[0]);
const ALL = [...readFileSync(root + 'profile-setup.js', 'utf8').match(/var SPECIALITIES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]).filter(s => s !== 'Other');
for (const r of P.ROLES) for (const s of (P.needsSpecialty(r.id) ? ALL : [''])) KITS[r.id + '|' + s] = P.personaFor(r.id, s).tools.map(t => { const i = ids.indexOf(t.act || t); if (i < 0) throw Error('no home for ' + (t.act || t)); return String.fromCharCode(48 + i); }).join('');
const f = new URL('./src/gen.js', import.meta.url), L = readFileSync(f, 'utf8').split('\n').filter(l => !/^(export const KITS|const K_|export const TOP)/.test(l));
L.splice(1, 0, `const K_ = ${JSON.stringify(KITS)}, N_ = ${JSON.stringify(T.map(t => t[1]))};`, `export const TOP = ${JSON.stringify(P.TOP_SPECS)}, SPECS = ${JSON.stringify(ALL)}, KITS = Object.fromEntries(Object.entries(K_).map(([k, v]) => [k, [...v].map(c => N_[c.charCodeAt(0) - 48])]));`);
writeFileSync(f, L.join('\n')); console.log(Object.keys(KITS).length, 'toolkits,', ALL.length, 'specialties');
