// Endoscopy Clinical Reporting: the report engine (endoreport-model.js). Dictation parsing in English, Hindi and
// Telugu, corrections, the safety rules (no silent guesses, no invented grades, no voice signing), review and
// contradiction checks, photo isolation between cases, and the MaiK boundary.
//   node --test test/endoreport-model.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
function load() { const w = {}; w.window = w; vm.runInNewContext(read('endoreport-model.js'), { window: w, Math, JSON, Date, crypto: globalThis.crypto }); return w.ENDOREPORT_MODEL; }
const M = load();
const say = (c, text, lang = 'en', extra = {}) => M.addUtterance(c, Object.assign({ text, lang }, extra));
const live = (c) => M.liveFindings(c);

test('a plain English finding becomes one provisional finding with site, count and size', () => {
  const c = M.newCase({ procedure: 'ogd' });
  const r = say(c, 'Antrum, single eight millimetre ulcer, clean base.');
  const f = live(c)[0];
  assert.equal(live(c).length, 1);
  assert.equal(f.site, 'antrum'); assert.equal(f.observation, 'ulcer'); assert.equal(f.count, 1);
  assert.deepEqual([f.size.value, f.size.unit], [8, 'mm']);
  assert.equal(f.status, 'provisional', 'nothing is confirmed until the clinician confirms it');
  assert.ok(r.effects.some((e) => e.type === 'finding' && e.created));
});

test('a spoken correction changes the size, keeps the history and needs confirming again', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  say(c, 'Correction, eighteen millimetre.');
  const f = live(c)[0];
  assert.equal(f.size.value, 18);
  assert.equal(f.status, 'needs-confirm');
  assert.ok(f.history.length >= 1 && f.history[0].from.value === 8);
});

test('"second ulcer, same site" makes a second finding at the same site', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  say(c, 'Second ulcer, same site.');
  assert.equal(live(c).length, 2);
  assert.equal(live(c)[1].site, 'antrum');
});

test('a misheard site is never guessed: it is held with a suggestion, and an unnamed grade is not invented', () => {
  const c = M.newCase({ procedure: 'ogd' });
  const r = say(c, 'Antrus has grade C ulcer.');
  const f = live(c)[0];
  assert.equal(f.site, null, 'no silent site');
  assert.ok(f.issues.includes('site-unclear'));
  assert.equal(f.siteSuggest && f.siteSuggest.site, 'antrum');
  assert.ok(f.issues.includes('grade-system-unclear'));
  assert.ok(!f.classification.system, 'no grading system invented');
  assert.ok(r.effects.some((e) => e.type === 'ask'));
  assert.equal(M.confirmFinding(c, f.id).ok, false, 'cannot be confirmed while the site and grade are unclear');
});

test('named grading systems are read, including spoken digits', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Duodenal bulb, ulcer Forrest 2a.');
  const f = live(c)[0];
  assert.equal(f.classification.system, 'forrest');
  assert.equal(f.classification.grade, 'IIa');
  assert.notEqual(f.count, 2, 'the 2 in Forrest 2a is not a count');
  const c2 = M.newCase({ procedure: 'ogd' });
  say(c2, 'Lower oesophagus, Los Angeles grade B oesophagitis.');
  assert.equal(live(c2)[0].classification.grade, 'B');
});

test('negation, uncertainty, history and teaching remarks', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'No varices.');
  say(c, 'Possible Barretts in the lower oesophagus.');
  say(c, 'Known case of duodenal ulcer last year.');
  const fs = live(c);
  assert.equal(fs[0].polarity, 'absent');
  assert.equal(fs[1].certainty, 'possible');
  assert.equal(fs.length, 2, 'history is not a finding of this procedure');
});

test('"rest of the stomach normal" marks the other gastric sites normal but not the abnormal one', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  say(c, 'Rest of the stomach normal.');
  assert.equal(c.sites.antrum.state, 'abnormal');
  assert.equal(c.sites.fundus.state, 'normal');
  assert.equal(c.sites.body.state, 'normal');
});

test('Hindi and Telugu dictation (script and romanised) give English findings; number mismatches are held', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'एंट्रम में एक आठ मिलीमीटर अल्सर', 'hi');
  let f = live(c)[0];
  assert.equal(f.site, 'antrum'); assert.equal(f.observation, 'ulcer'); assert.equal(f.size.value, 8);
  const c2 = M.newCase({ procedure: 'ogd' });
  say(c2, 'antrum lo oka enimidi millimetre ulcer', 'te');
  f = live(c2)[0];
  assert.equal(f.site, 'antrum'); assert.equal(f.size.value, 8);
  const x = M.crossCheck('antrum mein aath millimetre ulcer', 'antrum 18 mm ulcer');
  assert.equal(x.numbersMatch, false, 'an 8 that became 18 in English is caught');
});

test('voice commands are recognised and "sign" is never a way to sign', () => {
  const c = M.newCase({ procedure: 'ogd' });
  const cmds = ['Capture.', 'Pause dictation.', 'Finish procedure.'].map((t) => say(c, t).effects.filter((e) => e.type === 'command').map((e) => e.command)[0]);
  assert.deepEqual(cmds, ['capture', 'pause', 'finish']);
  const r = M.sign(c, { name: 'Dr A' }, { viaVoice: true, identityConfirmed: true, authenticated: true, pdfReviewed: true });
  assert.equal(r.ok, false); assert.equal(r.reason, 'never-by-voice');
});

test('a photograph made for one case is refused by another', () => {
  const a = M.newCase({ procedure: 'ogd' }), b = M.newCase({ procedure: 'ogd' });
  assert.equal(M.addPhoto(b, { caseId: a.id, storeKey: 'k' }), null);
  assert.ok(M.addPhoto(a, { caseId: a.id, storeKey: 'k' }));
});

test('signing needs identity, authentication, a previewed PDF and no blockers', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  const who = { name: 'Dr A' };
  const ok = { identityConfirmed: true, authenticated: true, pdfReviewed: true };
  assert.equal(M.sign(c, who, Object.assign({}, ok, { identityConfirmed: false })).reason, 'identity-not-reconfirmed');
  assert.equal(M.sign(c, who, Object.assign({}, ok, { authenticated: false })).reason, 'not-authenticated');
  assert.equal(M.sign(c, who, Object.assign({}, ok, { pdfReviewed: false })).reason, 'pdf-not-reviewed');
  assert.equal(M.sign(c, who, ok).reason, 'unresolved', 'an unconfirmed finding blocks signing');
  ['indication', 'consent', 'sedation', 'extent', 'complications'].forEach((k) => M.setField(c, k, 'Recorded'));
  const f = live(c)[0];
  assert.equal(M.confirmFinding(c, f.id).ok !== false, true);
  M.setNoPhotoReason(c, f.id, 'view obscured');
  M.TEMPLATES.ogd.sites.forEach((s) => { if (!c.sites[s]) M.setSite(c, s, 'normal'); });
  M.setImpression(c, [{ text: 'Antral ulcer.', findings: [f.id] }]);
  const blk = M.blockers(c);
  assert.equal(blk.length, 0, 'no blockers left: ' + blk.map((b) => b.text).join(' | '));
  const r = M.sign(c, who, Object.assign({ validationBuild: true }, ok));
  assert.equal(r.ok, true);
  assert.equal(c.signature.validationBuild, true);
  assert.equal(M.addUtterance(c, { text: 'Antrum, erosion.' }).utterance, null, 'a signed report takes no more dictation');
  const next = M.amend(c, who, 'size correction');
  assert.ok(next && next.id !== c.id && next.amends.caseId === c.id && next.status === 'draft');
  assert.equal(c.status, 'signed', 'the signed version stays as it was');
});

test('contradictions are blockers: a normal impression with abnormal findings', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  M.setImpression(c, [{ text: 'Normal study.' }]);
  assert.ok(M.review(c).some((x) => x.kind === 'contradiction' && x.level === 'block'));
});

test('the report model numbers figures and quotes only confirmed links', () => {
  const c = M.newCase({ procedure: 'ogd' });
  say(c, 'Antrum, single eight millimetre ulcer.');
  const f = live(c)[0];
  const p = M.addPhoto(c, { caseId: c.id, storeKey: 'k1' });
  M.link(c, p.id, f.id, 'auto', 0.8);
  let r = M.reportModel(c);
  assert.ok(!/Fig\./.test(r.sites.find((s) => s.site === 'antrum').lines[0].text), 'a suggested photo is not cited yet');
  M.confirmLink(c, p.id, f.id);
  r = M.reportModel(c);
  assert.match(r.sites.find((s) => s.site === 'antrum').lines[0].text, /Fig\. 1/);
  assert.equal(r.figures.length, 1);
});

test('the MaiK payload needs the case opt-in, carries no identifiers and uses random IDs', () => {
  const c = M.newCase({ procedure: 'ogd', patient: { name: 'Ramesh Kumar', mrn: 'UH778812' } });
  say(c, 'Antrum, single eight millimetre ulcer.');
  assert.equal(M.maikPayload(c).ok, false, 'off unless the case allowed cloud drafting');
  c.flags.cloudDraft = true;
  say(c, 'Patient Ramesh mentioned pain.');
  const pl = M.maikPayload(c, { allowPartial: true });
  assert.equal(pl.ok, true);
  const s = JSON.stringify(pl.payload);
  assert.ok(!/ramesh|kumar|UH778812/i.test(s), 'no name or hospital number leaves the phone');
  assert.ok(pl.payload.events.every((e) => /^e[0-9a-f]+$/.test(e.id)));
  assert.ok(pl.payload.findings.every((f) => /^f[0-9a-f]+$/.test(f.id)));
});

test('a MaiK reply with an invented number or a stale revision is not accepted', () => {
  const c = M.newCase({ procedure: 'ogd', cloudDraft: true });
  say(c, 'Antrum, single eight millimetre ulcer.');
  const pl = M.maikPayload(c);
  const fid = pl.payload.findings[0].id, eid = pl.payload.events[0].id;
  const good = M.validateMaik(c, pl, { revision: pl.payload.revision, sections: [], impression: [{ text: 'Antral ulcer, 8 mm.', findings: [fid], evidence: [eid] }], recommendations: '' });
  assert.equal(good.suggestions.impression.length, 1);
  const bad = M.validateMaik(c, pl, { revision: pl.payload.revision, sections: [], impression: [{ text: 'Antral ulcer, 12 mm.', findings: [fid], evidence: [eid] }], recommendations: '' });
  assert.equal(bad.suggestions.impression.length, 0);
  say(c, 'Bulb normal.');
  const stale = M.validateMaik(c, pl, { revision: pl.payload.revision, sections: [], impression: [], recommendations: '' });
  assert.equal(stale.stale, true);
});

test('no app-facing text in the module uses an em-dash', () => {
  ['endoreport.js', 'endoreport-model.js', 'endoreport-pdf.js', 'endoreport-capture.js', 'endoreport-voice.js', 'endoreport-flags.js', 'endoreport-loader.js'].forEach((f) => {
    const lines = read(f).split('\n').filter((l) => l.includes('—') && !/\\u2014|\[—|—–|\[\^/.test(l) && !/^\s*(\/\/|\/\*|\*)/.test(l));
    assert.deepEqual(lines, [], f);
  });
});

test('a decimal measurement stays attached to its finding',()=>{
  const c=M.newCase({procedure:'ogd'});
  say(c,'Antrum, single 1.5 cm ulcer, clean base.');
  assert.equal(live(c).length,1);
  const f=live(c)[0];
  assert.deepEqual([f.size.value,f.size.unit],[1.5,'cm']);
});

test('mixed digits and spoken decimal parts preserve measurements',()=>{
  for(const [text,expected] of [['1 point five',1.5],['one point 5',1.5],['2 point zero five',2.05]]){
    const c=M.newCase({procedure:'ogd'});
    say(c,'Antrum, single '+text+' cm ulcer, clean base.');
    assert.deepEqual([live(c)[0].size.value,live(c)[0].size.unit],[expected,'cm']);
  }
});
