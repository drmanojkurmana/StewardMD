// Endoscopy Clinical Reporting: the "live" dictation engine (endoreport-voice.js). English dictation uses Apple's
// streaming recogniser through the Whisper plugin's liveStart, so words show while spoken and the level meter moves.
// The plugin is a stand-in here; the contract tested is which engine is chosen, what reaches the screen callbacks,
// and that a phone where the live recogniser cannot start falls back to Whisper instead of going silent.
//   node --test test/endoreport-live-voice.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 5));

function world({ live = true, startFails = null, whisper = false } = {}) {
  const w = { Math, JSON, Date, Promise, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {} };
  w.window = w;
  const subs = {}; const calls = { liveStart: 0, liveStop: 0, whisper: 0 };
  const W = {
    clockNow: () => Promise.resolve({ uptimeMs: 1 }),
    addListener(ev, fn) { (subs[ev] = subs[ev] || []).push(fn); return { remove() { subs[ev] = (subs[ev] || []).filter((f) => f !== fn); } }; }
  };
  if (live) {
    W.liveStart = () => { calls.liveStart++; return startFails ? Promise.reject({ code: startFails }) : Promise.resolve({ ok: true }); };
    W.liveStop = () => { calls.liveStop++; return Promise.resolve({ ok: true }); };
  }
  w.Capacitor = { Plugins: { Whisper: W } };
  if (whisper) w.SMD_NATIVE = {
    transcribeWhisper() { calls.whisper++; return () => {}; },
    whisperCanFlush: () => true, flushWhisper() {}, stopWhisper() {}, cancelWhisper() {}
  };
  vm.runInNewContext(read('endoreport-voice.js'), w);
  const fire = (ev, d) => (subs[ev] || []).slice().forEach((f) => f(d));
  return { w, calls, fire, subs };
}
function session(w, extra = {}) {
  const got = { utt: [], partial: [], level: [], states: [], errors: [] };
  const s = new w.ENDOREPORT_VOICE.Session(Object.assign({
    language: 'en',
    onUtterance: (u) => got.utt.push(u), onPartial: (t) => got.partial.push(t), onLevel: (v) => got.level.push(v),
    onState: (st) => got.states.push(st), onError: (t) => got.errors.push(t)
  }, extra));
  return { s, got };
}

test('with no Whisper in the build, English uses the live engine; words show while spoken and settle into utterances', async () => {
  const { w, calls, fire } = world();
  const { s, got } = session(w);
  assert.equal(s.start(), 'live');
  assert.equal(calls.liveStart, 1); assert.equal(calls.whisper, 0);
  fire('liveState', { state: 'listening' });
  assert.equal(s.state, 'listening');
  fire('liveText', { text: 'antrum single eight', final: false });
  assert.equal(got.partial.at(-1), 'antrum single eight', 'volatile words reach the screen at once');
  assert.equal(got.utt.length, 0);
  fire('liveText', { text: 'Antrum, single 8 mm ulcer, clean base', final: true });
  assert.equal(got.utt.length, 1);
  assert.equal(got.utt[0].text, 'Antrum, single 8 mm ulcer, clean base');
  assert.equal(got.utt[0].engine, 'live');
  assert.equal(got.partial.at(-1), '', 'the live line clears once the words settle');
  fire('liveLevel', { level: 0.42 }); fire('liveLevel', { level: 7 });
  assert.deepEqual(got.level, [0.42, 1], 'level is clamped to 0..1');
});

test('a final segment with several sentences becomes one utterance each', () => {
  const { w, fire } = world();
  const { s, got } = session(w);
  s.start(); fire('liveState', { state: 'listening' });
  fire('liveText', { text: 'Oesophagus normal. Z line regular. Duodenum normal', final: true });
  assert.deepEqual(got.utt.map((u) => u.text), ['Oesophagus normal.', 'Z line regular.', 'Duodenum normal']);
});

test('pause stops the live recogniser; resume opens it again; stop drops every listener', async () => {
  const { w, calls, fire, subs } = world();
  const { s, got } = session(w);
  s.start(); fire('liveState', { state: 'listening' });
  s.pause();
  assert.equal(s.state, 'paused'); assert.equal(calls.liveStop, 1);
  assert.equal(got.level.at(-1), 0, 'meter drops to zero on pause');
  fire('liveText', { text: 'ignored while paused', final: true });
  assert.equal(got.utt.length, 0);
  s.resume();
  assert.equal(calls.liveStart, 2);
  s.stop();
  assert.equal(Object.values(subs).flat().length, 0, 'no listener left behind');
});

test('when the live recogniser cannot start, dictation moves to Whisper by itself', async () => {
  const { w, calls } = world({ startFails: 'live-unavailable', whisper: true });
  const { s, got } = session(w);
  s.start('live'); await tick();
  assert.equal(s.engine, 'whisper-flush');
  assert.equal(calls.whisper, 1);
  assert.equal(got.errors.length, 0, 'no error shown: the fallback is silent and works');
});

test('a live error before listening falls back too; after listening it is shown', async () => {
  const a = world({ whisper: true }); const A = session(a.w);
  A.s.start('live'); a.fire('liveError', { code: 'recogniser-failed' });
  assert.equal(A.s.engine, 'whisper-flush');
  const b = world(); const B = session(b.w);
  B.s.start(); b.fire('liveState', { state: 'listening' }); b.fire('liveError', { code: 'recogniser-failed' });
  assert.equal(B.s.state, 'error'); assert.equal(B.got.errors.length, 1);
});

test('microphone permission off is shown, not hidden behind a fallback', async () => {
  const { w, calls } = world({ startFails: 'mic-permission-denied', whisper: true });
  const { s, got } = session(w);
  s.start('live'); await tick();
  assert.equal(s.state, 'error'); assert.equal(calls.whisper, 0);
  assert.match(got.errors[0], /Microphone permission is off/);
});

test('Whisper writes the report whenever the build has it, in every language', () => {
  for (const language of ['en', 'hi', 'te', 'mixed']) {
    const { w } = world({ whisper: true }); const { s } = session(w, { language });
    assert.equal(s.start(), 'whisper-flush', language);
  }
  const { w } = world({ live: false, whisper: true }); const { s } = session(w);
  assert.equal(s.start(), 'whisper-flush');
});
