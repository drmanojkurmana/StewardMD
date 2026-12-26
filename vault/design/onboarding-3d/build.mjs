// Builds the single offline file: node build.mjs  (needs `npm i esbuild` in NODE_DIR, default this folder)
// three.js is the copy the app already ships (vendor/three), not a second version.
import { gzipSync } from 'node:zlib'; import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), nd = process.env.NODE_DIR || here, req = createRequire(join(nd, 'x.js')), es = req('esbuild');
const V = join(here, '../../../vendor/three');
// Rollup drops the parts of three.js this page never uses; esbuild then minifies.
const { rollup } = req('rollup');
const bundle = await rollup({ input: join(here, 'src/main.js'), onwarn() {}, treeshake: { moduleSideEffects: false, propertyReadSideEffects: false, unknownGlobalSideEffects: false }, plugins: [{ name: 'app-three', resolveId: i => i === 'three' ? join(V, 'three.module.min.js') : i.startsWith('three/examples/jsm') ? join(V, 'addons') + i.slice(18) : null }] });
const chunk = (await bundle.generate({ format: 'iife' })).output[0], own = Object.entries(chunk.modules).filter(([k]) => !k.includes('vendor/three')).reduce((a, [, m]) => a + m.renderedLength, 0);
// shaders for materials that are never created here
const unused = ['meshtoon_vert', 'meshtoon_frag', 'meshmatcap_vert', 'meshmatcap_frag', 'meshphong_vert', 'meshphong_frag', 'meshlambert_vert', 'meshlambert_frag', 'meshnormal_vert', 'meshnormal_frag', 'linedashed_vert', 'linedashed_frag', 'points_vert', 'points_frag', 'lights_toon_pars_fragment', 'lights_toon_fragment', 'lights_phong_pars_fragment', 'lights_phong_fragment', 'lights_lambert_pars_fragment', 'lights_lambert_fragment'];
const never = /^#(?:ifdef|if defined\(?) ?\(? ?USE_(?:ALPHAHASH|BATCHING|SKINNING|MORPH\w*|TRANSMISSION|IRIDESCENCE\w*|BUMPMAP|NORMALMAP\w*|DISPLACEMENTMAP|LIGHTMAP|AOMAP|METALNESSMAP|ROUGHNESSMAP|SPECULARMAP|ALPHAMAP|FOG|LOGDEPTHBUF|CLEARCOAT_NORMALMAP|CLEARCOATMAP|CLEARCOAT_ROUGHNESSMAP)/;
let code = chunk.code; for (const n of unused) code = code.replace(new RegExp(n + ':\\s*(?:"(?:[^"\\\\]|\\\\.)*"|`(?:[^`\\\\]|\\\\.)*`)'), n + ':""');
// shader pieces for features this page never turns on: only pieces that sit wholly inside one unused #ifdef are emptied. Tabs go too.
let cut = 0; code = code.replace(/\b([a-z]\w*):\s*(?:"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g, (all, name, q, t) => { const src = (t ?? q).replace(/\\n/g, '\n').replace(/\\t/g, '').trim(); if (!never.test(src) || !src.endsWith('#endif')) return all; let d = 0; const L = src.split('\n').map(x => x.trim()); for (let i = 0; i < L.length; i++) { if (/^#(if|ifdef|ifndef)\b/.test(L[i])) d++; if (/^#endif/.test(L[i])) d--; if (d === 1 && /^#(else|elif)/.test(L[i])) return all; if (!d && i < L.length - 1) return all; } cut += all.length; return `${name}:""`; }).replace(/\n[ \t]+/g, '\n').replace(/\\n(?:\\t)+/g, '\\n');
console.log('unused shader text removed', (cut / 1024).toFixed(1) + ' KB');
const r = { outputFiles: [{ text: (await es.transform(code, { minify: true, target: 'es2021', legalComments: 'none' })).code }] };
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), b64 = f => readFileSync(join(here, f)).toString('base64');
const out = readFileSync(join(here, 'index.html'), 'utf8').replace('__FONT__', b64('font-subset.woff2')).replace('__JS__', () => js) + '\n<!-- 3D: three.js, MIT License, Copyright 2010-2024 three.js authors. Font: Atkinson Hyperlegible Next, SIL Open Font License 1.1. -->\n';
writeFileSync(join(here, 'StewardMD-3D.html'), out); console.log('StewardMD-3D.html', (out.length / 1024).toFixed(0) + ' KB,', (gzipSync(out).length / 1024).toFixed(0) + ' KB zipped; our own code', (own / 1024).toFixed(0) + ' KB');
