// Endoscopy Clinical Reporting: speech timing and microphone options (endoreport-voice.js + native-bridge.js).
// The Whisper component is a stand-in here because these tests run in Node; the real one is native code.
// What is tested is the JavaScript contract: which options reach startTranscribe, how the uptime clock is
// mapped onto the capture clock, and which sentences get a measured time.
//   node --test test/endoreport-voice.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 5));

// endoreport-sync (for Clock) + endoreport-voice with a stand-in SMD_NATIVE.
function voiceWorld(nativeOpts = {}) {
  const w = { Math, JSON, Date, Promise, setTimeout, clearTimeout };
  w.window = w;
  let now = 1000;
  w.performance = { now: () => now };
  const fired = { opts: null, flushes: 0 };
  const rtts = nativeOpts.rtts || [30, 4, 12, 9];
  let k = 0;
  w.setInterval = () => 1; w.clearInterval = () => {};
  w.Capacitor = { Plugins: { Whisper: nativeOpts.clock === false ? {} : { clockNow: () => {} } } };
  w.SMD_NATIVE = {
    transcribeWhisper(o) { fired.opts = o; return () => {}; },
    whisperCanFlush: () => true,
    flushWhisper() { fired.flushes++; },
    stopWhisper() {}, cancelWhisper() {},
    whisperInputs: () => Promise.resolve([{ uid: 'bt1', name: 'Headset', type: 'BluetoothHFP', current: false }])
  };
  if (nativeOpts.clock !== false) {
    // Uptime runs 500 000 ms ahead of the capture clock; each call takes rtts[k] ms.
    w.SMD_NATIVE.whisperClock = () => {
      const rtt = rtts[k++ % rtts.length];
      const mid = now + rtt / 2;
      now += rtt;
      return Promise.resolve({ uptimeMs: mid + 500000 });
    };
  }
  vm.runInNewContext(read('endoreport-sync.js'), w);
  vm.runInNewContext(read('endoreport-voice.js'), w);
  return { w, fired, setNow: (t) => { now = t; }, getNow: () => now };
}

test('without a capture clock nothing asks for timing; options are only sent when chosen', async () => {
  const { w, fired } = voiceWorld();
  const got = [];
  const s = new w.ENDOREPORT_VOICE.Session({ onUtterance: (u) => got.push(u) });
  s.start();
  assert.equal(fired.opts.timing, false);
  assert.equal(fired.opts.allowBluetooth, false);
  assert.equal(fired.opts.inputUID, undefined);
  fired.opts.onFlush('Ulcer in the antrum.', { text: 'x', clock: 'uptime', speechStartMs: 501500, epoch: 'uptime-1' });
  assert.equal(got.length, 1);
  assert.equal(got[0].timing, 'none');
});

test('the clock reading with the shortest round trip is kept, and a slow bridge gives no mapping', async () => {
  const a = voiceWorld({ rtts: [30, 4, 12, 9] });
  const clockA = new a.w.ENDOREPORT_SYNC.Clock();
  const sa = new a.w.ENDOREPORT_VOICE.Session({ clock: clockA, allowBluetooth: true, inputUID: 'bt1' });
  sa.start();
  assert.equal(a.fired.opts.timing, true);
  assert.equal(a.fired.opts.allowBluetooth, true);
  assert.equal(a.fired.opts.inputUID, 'bt1');
  await tick();
  assert.ok(sa.timed());
  assert.equal(sa.map.rtt, 4);
  assert.equal(sa.map.offset, -500000);

  const b = voiceWorld({ rtts: [60, 80, 55, 90] });
  const sb = new b.w.ENDOREPORT_VOICE.Session({ clock: new b.w.ENDOREPORT_SYNC.Clock() });
  sb.start();
  await tick();
  assert.equal(sb.timed(), false);
});

test('whisper segments map onto the capture clock; only the first sentence of a segment is timed', async () => {
  const { w, fired, setNow } = voiceWorld();
  const clock = new w.ENDOREPORT_SYNC.Clock();
  const got = [];
  const s = new w.ENDOREPORT_VOICE.Session({ clock, onUtterance: (u) => got.push(u) });
  s.start();
  await tick();
  setNow(9000);
  fired.opts.onFlush('Ulcer in the antrum. Clean base. Polyp in the body.', {
    clock: 'uptime', epoch: 'uptime-1', speechStartMs: 503000,
    segments: [
      { t0Ms: 503000, t1Ms: 505000, text: 'Ulcer in the antrum. Clean base.' },
      { t0Ms: 506200, t1Ms: 507400, text: 'Polyp in the body.' }
    ]
  });
  assert.equal(got.length, 3);
  assert.equal(got[0].timing, 'measured');
  assert.equal(got[0].t0, 3000);
  assert.equal(got[0].epoch, clock.epoch);
  assert.equal(got[1].timing, 'none');          // second sentence of the same segment: start time unknown
  assert.equal(got[2].timing, 'measured');
  assert.equal(got[2].t0, 6200);
  assert.equal(got[2].t1, 7400);
});

test('an unfinished sentence keeps the time of the piece where it started', async () => {
  const { w, fired, setNow } = voiceWorld();
  const clock = new w.ENDOREPORT_SYNC.Clock();
  const got = [];
  const s = new w.ENDOREPORT_VOICE.Session({ clock, onUtterance: (u) => got.push(u) });
  s.start();
  await tick();
  setNow(12000);
  fired.opts.onFlush('There is a 6 mm', { clock: 'uptime', epoch: 'uptime-1', speechStartMs: 508000 });
  assert.equal(got.length, 0);
  fired.opts.onFlush('polyp in the sigmoid.', { clock: 'uptime', epoch: 'uptime-1', speechStartMs: 511000 });
  assert.equal(got.length, 1);
  assert.equal(got[0].text, 'There is a 6 mm polyp in the sigmoid.');
  assert.equal(got[0].t0, 8000);
});

test('speech from before the capture clock restarted, or from the future, is not timed', async () => {
  const { w, fired, setNow } = voiceWorld();
  const clock = new w.ENDOREPORT_SYNC.Clock();
  const got = [];
  const s = new w.ENDOREPORT_VOICE.Session({ clock, onUtterance: (u) => got.push(u) });
  s.start();
  await tick();
  setNow(20000);
  clock.restart('source');                     // video source changed at t = 20000
  setNow(21000);
  fired.opts.onFlush('Varices in the lower oesophagus.', { clock: 'uptime', epoch: 'uptime-1', speechStartMs: 519000 });
  fired.opts.onFlush('Erosions in the antrum.', { clock: 'uptime', epoch: 'uptime-1', speechStartMs: 530000 });
  fired.opts.onFlush('Normal duodenum.', { clock: 'uptime', epoch: 'uptime-1', speechStartMs: 520500 });
  assert.deepEqual(got.map((u) => u.timing).join(','), 'none,none,measured');
  assert.equal(got[2].epoch, clock.epoch);
});

test('a build without the native clock keeps every utterance untimed', async () => {
  const { w, fired } = voiceWorld({ clock: false });
  const clock = new w.ENDOREPORT_SYNC.Clock();
  const got = [];
  const s = new w.ENDOREPORT_VOICE.Session({ clock, onUtterance: (u) => got.push(u) });
  s.start();
  await tick();
  assert.equal(w.ENDOREPORT_VOICE.canTime(), false);
  fired.opts.onFinal('Normal stomach.', { clock: 'uptime', speechStartMs: 501000 });
  assert.equal(got.length, 1);
  assert.equal(got[0].timing, 'none');
  assert.equal(s.timed(), false);
});

test('times already on the shared clock still pass through (typed or harness input)', () => {
  const { w } = voiceWorld();
  const t = w.ENDOREPORT_VOICE.timingOf({ speechStartMs: 1200, speechEndMs: 1800, epoch: 2 });
  assert.equal(t.kind, 'measured');
  assert.equal(t.t0, 1200);
  assert.equal(w.ENDOREPORT_VOICE.timingOf({ speechStartMs: 1200, epoch: 2, clock: 'uptime' }).kind, 'none');
});

// native-bridge: the extra options reach startTranscribe only when asked for.
function bridge() {
  const calls = [];
  const W = {
    isModelInstalled: async () => ({ installed: true }),
    startTranscribe: async (a) => { calls.push(a); return { ok: true }; },
    addListener: () => ({ remove() {} }),
    clockNow: async () => ({ uptimeMs: 42, clock: 'uptime' }),
    audioInputs: async () => ({ inputs: [{ uid: 'b', name: 'Headset', type: 'BluetoothHFP', current: true }] })
  };
  const quiet = { info() {}, log() {}, warn() {}, error() {} };
  const w = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { Whisper: W } },
    console: quiet, setTimeout, clearTimeout, setInterval, clearInterval, Promise,
    requestAnimationFrame: (f) => setTimeout(f, 0),
    document: { addEventListener() {}, readyState: 'complete', querySelector: () => null, getElementById: () => null, documentElement: { classList: { add() {}, remove() {} } } },
    addEventListener() {}, navigator: { userAgent: '' },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }
  };
  w.window = w;
  try { vm.runInNewContext(read('native-bridge.js'), w); } catch (e) { /* later browser-only boot code; SMD_NATIVE is defined first */ }
  return { N: w.SMD_NATIVE, calls, W };
}

test('native bridge sends timing and microphone options only when they are chosen', async () => {
  const { N, calls } = bridge();
  assert.equal(typeof N.transcribeWhisper, 'function');
  N.transcribeWhisper({ language: 'en' });
  await tick();
  N.transcribeWhisper({ language: 'te', timing: true, allowBluetooth: true, inputUID: 'b' });
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual(Object.keys(calls[0]).sort().join(','), 'initialPrompt,language,model,silenceEndpointMs');
  assert.equal(calls[1].timing, true);
  assert.equal(calls[1].allowBluetooth, true);
  assert.equal(calls[1].inputUID, 'b');
  const c = await N.whisperClock();
  assert.equal(c.uptimeMs, 42);
  const ins = await N.whisperInputs();
  assert.equal(ins.length, 1);
  assert.equal(ins[0].name, 'Headset');
});

test('native bridge reports no clock and no inputs on older builds', async () => {
  const { N, W } = bridge();
  delete W.clockNow; delete W.audioInputs;
  await assert.rejects(N.whisperClock());
  const ins = await N.whisperInputs();
  assert.equal(ins.length, 0);
});

test('the iOS Whisper change is opt-in and keeps the old event shape', () => {
  const eng = read('local-plugins/capacitor-whisper/ios/Sources/WhisperPlugin/WhisperEngine.swift');
  const plug = read('local-plugins/capacitor-whisper/ios/Sources/WhisperPlugin/WhisperPlugin.swift');
  // Bluetooth input only when asked; default stays built-in microphone.
  assert.match(eng, /if allowBluetooth \{ opts\.insert\(AVAudioSession\.CategoryOptions\(rawValue: 0x4\)\) \}/);
  assert.match(eng, /allowBluetooth: Bool = false/);
  // Segment timestamps only for timed sessions; Scribe and MaiK Ask decode as before.
  assert.match(eng, /params\.no_timestamps = !wantTiming/);
  assert.match(eng, /guard wantTiming, let m = mark, m\.origin >= 0 else \{ return \[:\] \}/);
  // Events keep `text`; timing keys ride alongside.
  assert.match(plug, /d\["text"\] = t\s*\n\s*self\?\.notifyListeners\("whisperFinal", data: d\)/);
  // New methods appended after the last existing one (registration is positional).
  const start = plug.indexOf('= [', plug.indexOf('pluginMethods'));
  const list = plug.slice(start, plug.indexOf('\n    ]', start));
  const order = [...list.matchAll(/name: "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(order.slice(-4).join(','), 'liveHush,clockNow,audioInputs,flushAtPause');
  assert.ok(/@objc func clockNow\(/.test(plug) && /@objc func audioInputs\(/.test(plug));
});

test('dictation keeps decimal measurements together across partial results',()=>{
  const split=voiceWorld().w.ENDOREPORT_VOICE.sentences;
  assert.equal(split('Antrum 1.').rest,'Antrum 1.');
  assert.deepEqual([...split('Antrum 1.5 cm ulcer. Body normal.').done],['Antrum 1.5 cm ulcer.','Body normal.']);
});

test('invalid speech clocks cannot pick photos',()=>{
  const V=voiceWorld().w.ENDOREPORT_VOICE;
  for(const speechStartMs of [null,'',false,-1,NaN,Infinity,200]){
    const event={speechStartMs,speechEndMs:100,epoch:1};
    assert.equal(V.timingOf(event).kind,'none');
    assert.equal(V.mapUptime(event,{offset:0},{now:()=>300}).kind,'none');
  }
});

test('model choices follow published registry entries and exact keys', async () => {
  const { w, fired } = voiceWorld({ clock: false });
  const { N } = bridge();
  w.SMD_NATIVE.WHISPER_MODELS = N.WHISPER_MODELS;
  const V = w.ENDOREPORT_VOICE;
  assert.equal(V.voiceModels().find(m => m.key === 'small.en-q5_1').language, 'en');
  assert.equal(V.voiceModels().find(m => m.key === 'hindi-small-q8_0').language, 'hi');
  N.WHISPER_MODELS['Future-1'] = { file: 'new.bin', sha256: 'a'.repeat(64) };
  assert.ok(V.voiceModels().some(m => m.key === 'Future-1'));
  new V.Session({ model: 'Future-1' }).start();
  await tick();
  assert.equal(fired.opts.model, 'Future-1');
  assert.equal(fired.opts.requireModel, true);
});

test('explicit selection downloads even when Small is installed', async () => {
  const { N, W, calls } = bridge();
  const downloaded = [];
  W.isModelInstalled = async ({model}) => ({installed: model === 'small-q8_0'});
  W.downloadModel = async ({model}) => downloaded.push(model);
  N.transcribeWhisper({ model: 'large-v3-turbo-q5_0', requireModel: true });
  await tick();
  assert.deepEqual(downloaded, ['large-v3-turbo-q5_0']);
  assert.equal(calls[0].model, downloaded[0]);
  N.transcribeWhisper({ model: 'tiny-q5_1' });
  await tick();
  assert.equal(calls[1].model, 'small-q8_0');
});
