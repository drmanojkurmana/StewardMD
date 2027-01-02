import {readFileSync} from 'fs'; import assert from 'assert';
const atm=readFileSync('maik-atmosphere.css','utf8'), prep=readFileSync('prep.css','utf8'),
      idx=readFileSync('index.html','utf8'), sw=readFileSync('sw.js','utf8'), pol=readFileSync('maik-polish.css','utf8');
assert(!atm.includes('rgba(255,255,255,.45) 75%'),'veil no longer truncates gradient');
assert(atm.includes('rgba(255,255,255,.14) 100%'),'light veil full height');
assert(atm.includes('rgba(20,24,33,.14) 100%'),'dark veil full height');
assert(atm.includes('rgba(180,81,10,.28)'),'gradient colours untouched');
assert(prep.includes('data-m="read"] .pn-tide { -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 150px)'),'search gradient full');
assert.match(idx,/maik-atmosphere\.css\?v=[^"]*-gradientfull(?:-[^"]*)?"/,'atmosphere token');
assert.match(idx,/prep-loader\.js\?v=prep\d+(?:-[^"]*)?"/,'prep token');
assert.match(sw,/-gradientfull1(?:-[^"]*)?"/,'sw cache token');
assert(!pol.includes('Composer compact row'),'buttons untouched: no compact-row CSS');
console.log('maik-gradient assertions pass');
