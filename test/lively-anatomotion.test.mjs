import assert from 'node:assert'; import fs from 'node:fs';
const mjs=fs.readFileSync(new URL('../anatomotion.mjs',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../anatomotion.css',import.meta.url),'utf8');
assert(mjs.includes('Move with <em>anatomy.</em>'));
assert(mjs.includes('data-am-count')&&mjs.includes('animateCounts'));
assert(mjs.includes('prefers-reduced-motion'));
assert(css.includes('.am-headline em')&&css.includes('@keyframes am-rise'));
assert(!/\.am-(lively|stat|limb)[^{]*\{[^}]*#[0-9a-f]{3,8}/i.test(css.slice(css.indexOf('lively home'))),'zero new colours');
console.log('lively-anatomotion assertions pass');
