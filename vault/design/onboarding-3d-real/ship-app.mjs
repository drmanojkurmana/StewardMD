// Lays out what the app ships in onboard-3d/ at the repository root, from the finished folder of places and models: node ship-app.mjs <folder> <repository root>
// Each place becomes three files: place.json, shapes.bin (zipped shapes) and light.bin (its light pictures, one after another).
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, statSync, copyFileSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const [from, root] = process.argv.slice(2), to = join(root, 'onboard-3d'); rmSync(to, { recursive: true, force: true }); mkdirSync(join(to, 'models'), { recursive: true }); const say = {};
for (const d of readdirSync(from).sort()) { const D = join(from, d), pj = join(D, 'place.json');
  if (d === 'models') { for (const f of readdirSync(D)) copyFileSync(join(D, f), join(to, 'models', f)); continue; }
  if (!existsSync(pj)) continue; mkdirSync(join(to, d)); const J = JSON.parse(readFileSync(pj, 'utf8')), B = {}, pack = {}, out = []; let at = 0;
  for (const f of readdirSync(D).filter(f => /^light-/.test(f))) Object.assign(B, JSON.parse(readFileSync(join(D, f), 'utf8')));
  for (const f of Object.keys(J.pack)) { const b = Buffer.from(B[f], 'base64'); pack[f] = [at, b.length]; at += b.length; out.push(b); }
  writeFileSync(join(to, d, 'light.bin'), Buffer.concat(out)); copyFileSync(join(D, 'shapes.bin'), join(to, d, 'shapes.bin')); J.size = { 'shapes.bin': J.size['shapes.bin'], 'light.bin': at }; J.pack = pack; J.bin = 1; writeFileSync(join(to, d, 'place.json'), JSON.stringify(J)); }
const sz = p => statSync(p).isDirectory() ? readdirSync(p).reduce((a, f) => a + sz(join(p, f)), 0) : statSync(p).size;
for (const d of readdirSync(to)) say[d] = +(sz(join(to, d)) / 1e6).toFixed(2); console.log(say, 'total MB', (sz(to) / 1e6).toFixed(1));
