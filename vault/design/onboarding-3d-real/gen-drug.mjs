// node gen-drug.mjs : the one drug page the intro shows, word for word from the app's own offline library
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const d = JSON.parse(gunzipSync(readFileSync(new URL('../../../data/offline-clinical.json.gz', import.meta.url)))).struct.Metformin;
writeFileSync(new URL('./src/drug.js', import.meta.url), `// from data/offline-clinical.json.gz by gen-drug.mjs: do not edit\nexport const METFORMIN = ${JSON.stringify(d)};\n`);
