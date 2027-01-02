import fs from 'fs'; import assert from 'assert';
const css=fs.readFileSync(new URL('../tokos.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../specialty-learn.js',import.meta.url),'utf8');
assert(css.includes('tk-lively-in')&&css.includes('sp-serif-i')&&css.includes('prefers-reduced-motion'));
assert(js.includes('livelyCounts')&&js.includes('data-count')&&js.includes('sp-today-prog'));
const pilot=css.slice(css.indexOf('Lively pilot'));
assert(!/#[0-9a-f]{3,8}\b/i.test(pilot),'no new colour literals in pilot CSS');
console.log('lively-pilot assertions pass');
