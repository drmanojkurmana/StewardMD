// Builds the single offline file: node build.mjs  (needs `npm i esbuild` in NODE_DIR, default this folder)
// three.js is the copy the app already ships (vendor/three), not a second version.
import { gzipSync } from 'node:zlib'; import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), nd = process.env.NODE_DIR || here, req = createRequire(join(nd, 'x.js')), es = req('esbuild');
const V = join(here, '../../../vendor/three');
// Rollup drops the parts of three.js this page never uses; esbuild then minifies.
const { rollup } = req('rollup'), { MARK } = await import('./src/logo.js');
const bundle = await rollup({ input: join(here, 'src/main.js'), onwarn() {}, treeshake: { moduleSideEffects: false, propertyReadSideEffects: false, unknownGlobalSideEffects: false }, plugins: [{ name: 'app-three', resolveId: i => i === 'three' ? join(V, 'three.module.min.js') : i.startsWith('three/examples/jsm') ? join(V, 'addons') + i.slice(18) : null }] });
const chunk = (await bundle.generate({ format: 'iife' })).output[0], own = Object.entries(chunk.modules).filter(([k]) => !k.includes('vendor/three')).reduce((a, [, m]) => a + m.renderedLength, 0);
// shaders for materials that are never created here
const unused = ['meshtoon_vert', 'meshtoon_frag', 'meshmatcap_vert', 'meshmatcap_frag', 'meshphong_vert', 'meshphong_frag', 'meshlambert_vert', 'meshlambert_frag', 'meshnormal_vert', 'meshnormal_frag', 'linedashed_vert', 'linedashed_frag', 'points_vert', 'points_frag', 'lights_toon_pars_fragment', 'lights_toon_fragment', 'lights_phong_pars_fragment', 'lights_phong_fragment', 'lights_lambert_pars_fragment', 'lights_lambert_fragment'];
let code = chunk.code; for (const n of unused) code = code.replace(new RegExp(n + ':\\s*(?:"(?:[^"\\\\]|\\\\.)*"|`(?:[^`\\\\]|\\\\.)*`)'), n + ':""');
const r = { outputFiles: [{ text: (await es.transform(code, { minify: true, target: 'es2021', legalComments: 'none' })).code }] };
const all = [...MARK.M, ...MARK.S, ...MARK.D], X = all.map(p => p[0]), Y = all.map(p => p[1]), k = 236 / (Math.max(...Y) - Math.min(...Y)), cx = (Math.max(...X) + Math.min(...X)) / 2, cy = (Math.max(...Y) + Math.min(...Y)) / 2;
const logo = 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><path fill="#fff" d="${['M', 'S', 'D'].map(n => 'M' + MARK[n].map(p => ((p[0] - cx) * k + 128).toFixed(1) + ' ' + ((cy - p[1]) * k + 128).toFixed(1)).join('L') + 'Z').join('')}"/></svg>`).toString('base64');
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), b64 = f => readFileSync(join(here, f)).toString('base64');
const out = readFileSync(join(here, 'index.html'), 'utf8').replace('__FONT__', b64('font-subset.woff2')).replace('__LOGO__', () => logo).replace('__JS__', () => js) + '\n<!-- 3D: three.js, MIT License, Copyright 2010-2024 three.js authors. Font: Atkinson Hyperlegible Next, SIL Open Font License 1.1. -->\n';
writeFileSync(join(here, 'StewardMD-3D.html'), out); console.log('StewardMD-3D.html', (out.length / 1024).toFixed(0) + ' KB,', (gzipSync(out).length / 1024).toFixed(0) + ' KB zipped; our own code', (own / 1024).toFixed(0) + ' KB');
