// Builds the single offline file: node build.mjs  (needs `npm i three@0.188 esbuild` in NODE_DIR, default this folder)
import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), nd = process.env.NODE_DIR || here, req = createRequire(join(nd, 'x.js')), es = req('esbuild');
const r = await es.build({ entryPoints: [join(here, 'src/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2021', write: false, nodePaths: [join(nd, 'node_modules')], legalComments: 'eof' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), b64 = f => readFileSync(join(here, f)).toString('base64');
const out = readFileSync(join(here, 'index.html'), 'utf8').replace('__FONT__', b64('../../../assets/fonts/atkinson-next-latin.woff2')).replace('__LOGO__', () => b64('logo-white.png')).replace('__JS__', () => js) + '\n<!-- 3D: three.js, MIT License, Copyright 2010-2026 three.js authors. Font: Atkinson Hyperlegible Next, SIL Open Font License 1.1. -->\n';
writeFileSync(join(here, 'StewardMD-3D.html'), out); console.log('StewardMD-3D.html', (out.length / 1024).toFixed(0) + ' KB');
