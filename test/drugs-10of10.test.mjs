import assert from 'node:assert'; import fs from 'node:fs'; import {createRequire} from 'node:module';
const require=createRequire(import.meta.url); const S=require('../drugs-safety.js');
const ok={age:54,weightKg:68,pregnancy:'no',egfr:72,hepatic:'none'};
assert.equal(S.gate(ok).ok,true,'valid adult passes');
assert.equal(S.gate({...ok,age:9}).ok,false,'child blocked');
assert.match(S.gate({...ok,age:9}).block.join(' '),/Child/);
assert.equal(S.gate({...ok,pregnancy:'yes'}).ok,false,'pregnancy blocked');
assert.equal(S.gate({...ok,pregnancy:'unknown'}).ok,false,'unknown pregnancy blocked');
assert.equal(S.gate({...ok,egfr:18}).ok,false,'severe renal blocked');
assert.equal(S.gate({...ok,hepatic:'severe'}).ok,false,'severe hepatic blocked');
assert.equal(S.gate({}).ok,false,'empty fails closed');
assert.ok(S.gate({...ok,egfr:45}).caution.length,'moderate renal caution');
const cov=S.coverage([{severity:'major',source:'x'},{severity:'contraindicated',signedBy:'Dr A',source:'y'},{severity:'minor',active:false}]);
assert.deepEqual([cov.active,cov.high,cov.highUnsigned],[2,2,1]);
assert.match(S.coverageText(cov),/awaiting clinician sign-off/); assert.match(S.coverageText(cov),/not a guarantee/);
assert.match(S.freshness(''),/not recorded/); assert.match(S.freshness('2026-12-01'),/NPPA ceiling/);
assert.match(S.countLabel(0),/stale/); assert.equal(S.severityLabel('major').word.includes('Major'),true);
assert.equal(S.matchWhy('panto','Pantoprazole','Molecule'),'Molecule starts with your search');
assert.equal(S.esc('<b>"x"'), '&lt;b&gt;&quot;x&quot;');
const safety=fs.readFileSync(new URL('../drugs-safety.js',import.meta.url),'utf8');
const api=fs.readFileSync(new URL('../api.js',import.meta.url),'utf8');
assert.ok(!api.includes('data-count="412224"'),'no hardcoded brand count');
assert.ok(api.includes('Ward shortlist')&&api.includes('db-kind')&&api.includes('price date not recorded'));
assert.ok(api.includes('["Meal"')&&api.includes('["Renal"')&&api.includes('["Hepatic"'),'old quick facts labels kept');
assert.ok(!safety.includes('.db-qf{')&&!safety.includes('.db-msec{'),'no monograph UI CSS override');
const med=fs.readFileSync(new URL('../medlist.js',import.meta.url),'utf8');
assert.ok(med.includes('coverageText')&&med.includes('Patient context not yet assessed'));
const renal=fs.readFileSync(new URL('../renal-dose.js',import.meta.url),'utf8');
assert.ok(renal.includes('openGate'),'renal dose gated');
const idx=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
assert.ok(idx.includes('drugs-safety.js?v=drg10v3'));
console.log('drugs-10of10 assertions pass');
// Dangerous combinations must be caught by the real rule engine; a benign pair must not alarm.
globalThis.window = globalThis;
require('../interaction-rules.js'); require('../interactions.js');
const hits = p => { const r = globalThis.INTERACTIONS.checkInteractions(p.map(g=>({generic:g})),{}); return r.critical.length + r.major.length; };
assert.ok(hits(['warfarin','aspirin']) > 0, 'warfarin+aspirin caught');
assert.ok(hits(['simvastatin','clarithromycin']) > 0, 'simvastatin+clarithromycin caught');
assert.ok(hits(['methotrexate','trimethoprim']) > 0, 'methotrexate+trimethoprim caught');
assert.equal(hits(['pantoprazole','paracetamol']), 0, 'benign pair no false alarm');
const realCov = S.coverage(globalThis.INTERACTION_RULES);
assert.ok(realCov.active >= 300 && realCov.sourced === realCov.active, 'real rules sourced');
console.log('coverage:', S.coverageText(realCov));

// --- monograph emphasis: bold dose/danger, italic monitoring, data unchanged ---
const strip = h => h.replace(/<\/?(strong|em)>/g, '');
const samples = [
  ['Paracetamol 500-1000 mg every 6 hours, maximum 4 g/day.', 'adult_dose', /<strong>500-1000 mg<\/strong>/],
  ['Metformin 500 mg twice daily with food; do not use if eGFR under 30.', 'adult_dose', /<strong>twice daily<\/strong>/],
  ['Warfarin: major interaction, monitor closely and adjust the dose; INR target 2-3.', 'interactions', /<strong>major<\/strong>/],
  ['Insulin 0.1 units/kg/hour infusion, then 10 units subcutaneously.', 'dosage', /<strong>0\.1 units\/kg\/hour<\/strong>/],
  ['Amoxicillin 250-500 mg three times daily for 5-7 days; rash in 5% of patients.', 'dosage', /<strong>5%<\/strong>/],
  ['Contraindicated in severe hepatic impairment. Avoid in pregnancy.', 'contraindications', /<strong>Contraindicated<\/strong>/],
  ['Pregnancy: use with caution. Renal: reduce dose if CrCl under 30 mL/min.', 'pregnancy', /<strong>Pregnancy:<\/strong>/],
  ['Check eGFR, potassium and blood pressure at baseline and every 3 months.', 'monitoring', /<em>eGFR<\/em>/],
  ['Take 1/2 tablet once daily; strength 0.5% cream, 2 puffs BD.', 'adult_dose', /<strong>1\/2 tablet<\/strong>/],
];
for (const [txt, sec, re] of samples) {
  const out = S.emphasise(txt, sec);
  assert.match(out, re, 'emphasis: ' + txt);
  assert.equal(strip(out), S.esc(txt), 'text/numbers unchanged: ' + txt);
  assert.ok(!/<strong>[^<]*<strong>/.test(out), 'no nested bold: ' + txt);
}
assert.match(S.emphasise('Check eGFR and potassium at baseline.', 'monitoring'), /<em>potassium<\/em>/);
assert.match(S.emphasise('Major bleeding risk; monitor closely.', 'interactions'), /<strong>monitor closely<\/strong>/);
assert.equal(S.emphasise('<img src=x onerror=alert(1)> 10 mg', 'dosage').includes('<img'), false, 'no HTML injection');
assert.equal(S.emphasise('A plain sentence about the drug class.', 'summary').includes('<strong>'), false, 'not everything bold');
assert.equal(S.emphasise('', 'dosage'), ''); assert.equal(S.emphasise(null, 'dosage'), '');
const api2 = fs.readFileSync(new URL('../api.js', import.meta.url), 'utf8');
const mono2 = fs.readFileSync(new URL('../drug-mono-plus.js', import.meta.url), 'utf8');
assert.ok((api2.match(/emph\(/g) || []).length >= 20, 'api monograph paths emphasised');
assert.ok(mono2.includes('emph(x.slice(i), "boxed_warning")'), 'boxed warning emphasised');
assert.ok(idx.includes('drugs-safety.js?v=drg10v3'), 'safety loads before api/mono-plus');
console.log('monograph emphasis assertions pass');
