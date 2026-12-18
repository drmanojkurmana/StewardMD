// Endoscopy Clinical Reporting: how the module is wired into the app, and that it stays off by default.
//   node --test test/endoreport-wiring.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const INDEX = read('index.html');
const MODULE = ['endoreport-model.js', 'endoreport-sync.js', 'endoreport-store.js', 'endoreport-capture.js', 'endoreport-voice.js', 'endoreport-pdf.js', 'endoreport.js'];

function boot(search, stored, email) {
  const ls = new Map(Object.entries(stored || {}));
  const w = { location: { search: search || '' }, localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) } };
  w.window = w;
  if (email !== undefined) w.SMD_AUTH = { currentUser: email ? { email } : null };
  vm.runInNewContext(read('endoreport-flags.js'), { window: w, location: w.location, localStorage: w.localStorage, module: undefined });
  vm.runInNewContext(read('endoreport-loader.js'), { window: w });
  return w;
}

test('every clinical flag is off by default, and clinical use is not validated', () => {
  const w = boot();
  const F = w.SMD_ENDOREPORT_FLAGS;
  for (const k of Object.keys(F.DEFS)) { assert.equal(F.DEFS[k].def, false, k); assert.equal(F.bool(k), false, k); }
  assert.equal(F.CLINICAL_VALIDATED, false);
  assert.ok(/FLIP-BEFORE-RELEASE/.test(read('endoreport-flags.js')));
  assert.ok(/var CLINICAL_VALIDATED = false;/.test(read('endoreport-flags.js')));
});

test('with the flag off, opening does nothing and loads nothing', () => {
  const w = boot();
  assert.equal(w.ENDOREPORT_LOADER.enabled(), false);
  assert.equal(w.ENDOREPORT.open(), false);
  assert.equal(w.ENDOREPORT.isOpen(), false);
});

test('tester accounts get the module and the MaiK step on by default; nobody else does; network sources stay off', () => {
  for (const e of ['drmanojkurmana@gmail.com', 'MKKmanojkumar0@gmail.com']) {
    const F = boot('', {}, e).SMD_ENDOREPORT_FLAGS;
    assert.equal(F.isTester(), true, e);
    assert.equal(F.bool('smd_endoreport'), true, e); assert.equal(F.bool('smd_endoreport_cloud'), true, e);
    assert.equal(F.bool('smd_endoreport_net'), false, e);
    assert.equal(F.CLINICAL_VALIDATED, false);
  }
  for (const e of ['someone@example.com', 'stewardmd.in@gmail.com', 'kdiwakar45@gmail.com', '']) {
    const F = boot('', {}, e).SMD_ENDOREPORT_FLAGS;
    assert.equal(F.bool('smd_endoreport'), false, e); assert.equal(F.bool('smd_endoreport_cloud'), false, e);
  }
  // A tester can still switch it off on the phone.
  assert.equal(boot('', { smd_endoreport: '0' }, 'drmanojkurmana@gmail.com').SMD_ENDOREPORT_FLAGS.bool('smd_endoreport'), false);
});

test('a tester turns it on per device, by query or local setting', () => {
  assert.equal(boot('?endoreport=1').ENDOREPORT_LOADER.enabled(), true);
  assert.equal(boot('', { smd_endoreport: '1' }).ENDOREPORT_LOADER.enabled(), true);
  assert.equal(boot('?endoreport=0', { smd_endoreport: '1' }).ENDOREPORT_LOADER.enabled(), false);
});

test('only the flags and the loader load at boot; the loader lists every module file at one token', () => {
  assert.ok(/<script src="\/endoreport-flags\.js\?v=erp\d+" defer><\/script>/.test(INDEX));
  assert.ok(/<script src="\/endoreport-loader\.js\?v=erp\d+" defer><\/script>/.test(INDEX));
  for (const f of MODULE) assert.ok(!INDEX.includes('/' + f + '?'), f + ' must not load at boot');
  const w = boot();
  assert.equal(w.ENDOREPORT_LOADER.JS.join(','), MODULE.join(','));
  assert.equal(w.ENDOREPORT_LOADER.CSS.join(','), 'endoreport.css,endovision.css');
  for (const f of MODULE.concat(['endoreport.css'])) assert.ok(read(f).length > 100, f + ' exists');
});

test('the Endoscopy Lab hub shows the clinical entry only when the flag is on', () => {
  const src = read('endolab.js');
  const card = src.slice(src.indexOf('function clinicalCard'), src.indexOf('function clinicalCard') + 900);
  assert.ok(/if \(!on\) return "";/.test(card));
  assert.ok(/act === "clinical"/.test(src));
});

test('app back, home close and the loader screen know the module', () => {
  assert.ok(/ENDOREPORT/.test(read('swipe-back.js')));
  assert.ok(/ENDOREPORT/.test(read('home.js')));
  assert.ok(/ENDOREPORT/.test(read('smd-loader.js')));
});

test('no em-dash in app-facing text of the module', () => {
  for (const f of MODULE.concat(['endoreport.css', 'endoreport-flags.js', 'endoreport-loader.js'])) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const strings = s.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g) || [];
    for (const str of strings) assert.ok(!str.includes('—'), f + ': ' + str.slice(0, 60));
  }
});

test('the module never writes patient details to the console or to a URL', () => {
  for (const f of MODULE) {
    const s = read(f);
    assert.ok(!/console\.(log|info|debug)\(/.test(s), f + ' logs to the console');
    assert.ok(!/location\.(href|search|hash)\s*=/.test(s), f + ' writes to the address bar');
  }
});
