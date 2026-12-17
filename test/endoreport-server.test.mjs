// Endoscopy Clinical Reporting: the MaiK drafting route (/api/ai/extract, kind "endoscopy-report") and its checks.
// The model is a fetch stub here; the stub's reply is the input under test, not a claim about MaiK's output.
//   node --test test/endoreport-server.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPayload, looksIdentifying, sanitizeEndoReport, endoReportPrompt, endoTester } from '../functions/api/ai/_endoscopy-report.js';

const { onRequest } = await import(new URL('../functions/api/ai/[[path]].js', import.meta.url));

function fakeKv() {
  const m = new Map();
  return { _m: m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
}
const PAYLOAD = {
  kind: 'endoscopy-report', procedure: 'ogd', revision: 7,
  events: [{ id: 'e1a2b3c4', text: 'antrum ulcer 8 mm clean base' }, { id: 'e5d6e7f8', text: 'no varices' }],
  findings: [
    { id: 'f0a1b2c3', site: 'antrum', observation: 'ulcer', polarity: 'present', certainty: 'definite', count: 1, size: { value: 8, unit: 'mm' }, classification: { system: 'forrest', grade: 'III' }, evidence: ['e1a2b3c4'], confirmed: true },
    { id: 'f4d5e6f7', site: 'oesophagus', observation: 'varices', polarity: 'absent', certainty: 'definite', evidence: ['e5d6e7f8'], confirmed: true }
  ],
  fields: { indication: 'dyspepsia' }, sites: { antrum: 'abnormal', oesophagus: 'normal' }
};

let modelReply = null, modelCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, i) => {
  if (String(u).includes('generateContent')) { modelCalls++; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelReply) }] } }] }), { headers: { 'Content-Type': 'application/json' } }); }
  return realFetch(u, i);
};
async function call(body, envExtra, extraHeaders) {
  const env = Object.assign({ APP_GATE_KEY: 'app-secret', MAIK_KV: fakeKv(), AI_PROVIDER: 'developer', GEMINI_API_KEY: 'k' }, envExtra || {});
  const req = new Request('https://stewardmd.in/api/ai/extract', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'X-SMD-App': 'app-secret', 'X-SMD-Device': 'dev-endoreport-test' }, extraHeaders || {}), body: JSON.stringify(body) });
  const r = await onRequest({ request: req, env, params: { path: ['extract'] }, waitUntil: () => {} });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, json: j };
}
const body = (p) => ({ transcript: 'Endoscopy report draft.', kind: 'endoscopy-report', payload: p || PAYLOAD });

test('the route is off unless the server switches it on, and calls no model while off', async () => {
  modelCalls = 0;
  const r = await call(body());
  assert.equal(r.status, 403); assert.equal(r.json.error, 'disabled');
  assert.equal(modelCalls, 0);
});

test('a bad payload and an identifying payload are refused before any model call', async () => {
  modelCalls = 0;
  assert.equal((await call(body({ procedure: 'ercp', revision: 1, events: [] }), { ENDOREPORT_AI: '1' })).status, 400);
  const withName = JSON.parse(JSON.stringify(PAYLOAD)); withName.events[0].text = 'patient name is Ravi, antrum ulcer';
  const r = await call(body(withName), { ENDOREPORT_AI: '1' });
  assert.equal(r.status, 422); assert.equal(r.json.reason, 'name');
  const withMrn = JSON.parse(JSON.stringify(PAYLOAD)); withMrn.fields.indication = 'UHID 4417 dyspepsia';
  assert.equal((await call(body(withMrn), { ENDOREPORT_AI: '1' })).status, 422);
  const withLong = JSON.parse(JSON.stringify(PAYLOAD)); withLong.events[1].text = 'call 9876543210';
  assert.equal((await call(body(withLong), { ENDOREPORT_AI: '1' })).status, 422);
  assert.equal(modelCalls, 0);
});

test('when on, a good reply comes back checked; invented numbers, findings and sign-off claims are dropped', async () => {
  modelReply = {
    revision: 7,
    sections: [
      { site: 'antrum', text: 'An 8 mm clean-based ulcer in the antrum.', findings: ['f0a1b2c3'], evidence: ['e1a2b3c4'] },
      { site: 'oesophagus', text: 'No varices.', findings: ['f4d5e6f7'], evidence: ['e5d6e7f8'] },
      { site: 'antrum', text: 'A 12 mm ulcer.', findings: ['f0a1b2c3'] },
      { site: 'bulb', text: 'A polyp in the bulb.', findings: [] },
      { site: 'antrum', text: 'Ulcer seen, see Figure 2.', findings: ['f0a1b2c3'] },
      { site: 'oesophagus', text: 'Varices present.', findings: ['f4d5e6f7'] }
    ],
    impression: [{ text: 'Antral ulcer, verified.', findings: ['f0a1b2c3'] }, { text: 'Clean-based antral ulcer.', findings: ['f0a1b2c3'] }],
    recommendations: 'Repeat endoscopy in 8 weeks.'
  };
  const r = await call(body(), { ENDOREPORT_AI: '1' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.kind, 'endoscopy-report');
  assert.equal(r.json.sections.length, 2);
  assert.equal(r.json.impression.length, 1);
  assert.equal(r.json.recommendations, '');
  const dropped = r.json.dropped.join(' | ');
  for (const why of ['number 12 not in evidence', 'names an unrecorded finding', 'mentions photographs', 'states an absent finding as present', 'claims sign-off', 'recommendations: contain numbers']) assert.ok(dropped.includes(why), 'missing drop: ' + why + ' in ' + dropped);
});

test('a reply for an older revision is thrown away whole', () => {
  const chk = checkPayload(PAYLOAD); assert.ok(chk.ok);
  const out = sanitizeEndoReport({ revision: 6, sections: [{ site: 'antrum', text: 'Ulcer.', findings: ['f0a1b2c3'] }] }, chk.payload);
  assert.equal(out.sections.length, 0); assert.deepEqual(out.dropped, ['revision mismatch']);
});

test('the prompt carries only the minimised payload', () => {
  const chk = checkPayload(Object.assign({}, PAYLOAD, { patient: { name: 'Ravi Kumar', mrn: '991122' } }));
  assert.ok(chk.ok); assert.equal(chk.payload.patient, undefined);
  const prompt = endoReportPrompt(chk.payload);
  assert.ok(!/Ravi|991122/.test(prompt)); assert.ok(prompt.includes('f0a1b2c3'));
  assert.equal(looksIdentifying(chk.payload), '');
});

test('tester accounts: only listed, verified emails; a token that merely claims a tester email is refused', async () => {
  assert.equal(endoTester('drmanojkurmana@gmail.com', {}), true);
  assert.equal(endoTester('MKKmanojkumar0@gmail.com ', {}), true);
  assert.equal(endoTester('someone@example.com', {}), false);
  assert.equal(endoTester('', {}), false);
  assert.equal(endoTester('someone@example.com', { ENDOREPORT_TESTERS: 'a@b.c, someone@example.com' }), true);
  // An unsigned token whose payload says a tester email does not verify, so the route stays off and no model is called.
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = b64({ alg: 'RS256', kid: 'x' }) + '.' + b64({ email: 'drmanojkurmana@gmail.com', email_verified: true, aud: 'stewardmd-498ec', iss: 'https://securetoken.google.com/stewardmd-498ec', sub: 'u1', exp: Math.floor(Date.now() / 1000) + 600 }) + '.sig';
  modelCalls = 0;
  const r = await call(body(), {}, { Authorization: 'Bearer ' + forged });
  assert.equal(r.status, 403); assert.equal(r.json.error, 'disabled');
  assert.equal(modelCalls, 0);
});
