// FASTUP 3.4 Rust PDF maker through its WebAssembly build and the app wrapper (smd-pdf.js), as the phone runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url).pathname;
function wrapper(ls = {}) {
  const ctx = { window: undefined, location: { search: '' }, localStorage: { getItem: (k) => (k in ls ? ls[k] : null) },
    WebAssembly, TextEncoder, TextDecoder, Uint8Array, Promise, JSON, Object, Error };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(ROOT + 'smd-pdf.js', 'utf8'), ctx);
  const files = {};
  const add = (url, path) => { const b = fs.readFileSync(ROOT + path); files[url] = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  add('/vendor/smd-pdf/smd_pdf.wasm', 'vendor/smd-pdf/smd_pdf.wasm');
  for (const f of fs.readdirSync(ROOT + 'vendor/smd-pdf/fonts').filter(n => n.endsWith('.ttf')))
    add('/vendor/smd-pdf/fonts/' + f, 'vendor/smd-pdf/fonts/' + f);
  ctx.SMD_PDFMAKE._setFiles(files);
  return ctx.SMD_PDFMAKE;
}

test('makes a PDF with English, Hindi and Telugu text and a table', async () => {
  const P = wrapper();
  const r = await P.make({ title: 'Rx', footer: { text: 'Page {p} of {n}', align: 'center' }, blocks: [
    { t: 'text', text: 'Dr A. Kumar, MD', b: true, size: 14 },
    { t: 'text', text: 'खाना खाने के बाद लें / భోజనం తర్వాత' },
    { t: 'table', cols: [3, 2], header: 1, rows: [{ cells: [{ text: 'Drug', b: true }, { text: 'Dose', b: true }] }, { cells: [{ text: 'Amoxicillin' }, { text: '500 mg TDS' }] }] },
  ] });
  assert.equal(r.ok, true, r.error);
  const head = Buffer.from(r.bytes.slice(0, 5)).toString();
  assert.equal(head, '%PDF-');
  assert.ok(r.bytes.length > 2000 && r.bytes.length < 80000, String(r.bytes.length));
});

test('a character no font has fails cleanly, so the caller falls back', async () => {
  const r = await wrapper().make({ blocks: [{ t: 'text', text: '患者' }] });
  assert.equal(r.ok, false);
  assert.match(r.error, /^missing_glyph: U\+60A3/);
});

test('switched off: no engine load, the caller falls back', async () => {
  const r = await wrapper({ smd_rust_pdf_make: '0' }).make({ blocks: [] });
  assert.deepEqual({ ...r }, { ok: false, error: 'off' });
});

test('the same engine makes many documents in a row (fonts registered once)', async () => {
  const P = wrapper();
  for (let i = 0; i < 5; i++) { const r = await P.make({ blocks: [{ t: 'text', text: 'Document ' + i }] }); assert.equal(r.ok, true); }
});

test('each Indian script loads its own font only when a document uses it', async () => {
  const P = wrapper();
  assert.deepEqual([...P._needed('Plain English')], ['Inter']);
  assert.deepEqual([...P._needed('Hello తెలుగు')], ['Inter', 'NotoSansTelugu']);
  const lines = ['हिन्दी', 'తెలుగు', 'தமிழ்', 'ಕನ್ನಡ', 'മലയാളം', 'বাংলা', 'ગુજરાતી', 'ਪੰਜਾਬੀ', 'ଓଡ଼ିଆ'];
  const r = await P.make({ blocks: lines.map(s => ({ t: 'text', runs: [{ s: s + ' ' }, { s, b: true }] })) });
  assert.equal(r.ok, true, r.error);
  // nine scripts in regular and bold, plus Inter regular for the spaces (no bold Latin, so no Inter bold)
  assert.equal((Buffer.from(r.bytes).toString('latin1').match(/\/FontFile2/g) || []).length, 19);
});

test('check boxes and heavy ticks use the symbols font (one weight, bold too)', async () => {
  const P = wrapper();
  assert.deepEqual([...P._needed('☐ Patient ID ✔')], ['Inter', 'NotoSansSymbols2']);
  const r = await P.make({ blocks: [{ t: 'text', runs: [{ s: '☐ Patient ID ' }, { s: '✔ done', b: true }] }] });
  assert.equal(r.ok, true, r.error);
});

test('Code Blue sheet: the whole timeline on as many pages as it needs (no "+ N further events")', async () => {
  const { createRequire } = await import('node:module');
  const S = createRequire(import.meta.url)('../codeblue-sheet.js');
  const events = [];
  for (let i = 0; i < 140; i++) events.push({ id: 'e' + i, elapsed: i * 10, kind: i % 2 ? 'drug' : 'rhythm', label: 'Event number ' + i });
  const st = S.parsePayload({ v: 2, mode: 'adult', startedAt: '2026-10-01T10:00:00Z', durationSeconds: 1400, cycles: 2, events });
  const doc = S.buildDoc(st);
  const r = await wrapper().make(doc);
  assert.equal(r.ok, true, r.error);
  const f = (await import('node:os')).tmpdir() + '/smd-codesheet-' + process.pid + '.pdf';
  fs.writeFileSync(f, r.bytes);
  try {
    const { execFileSync } = await import('node:child_process');
    let t; try { t = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }); } catch (e) { return; }
    assert.ok(t.includes('Event number 0') && t.includes('Event number 139'), 'first and last event');
    assert.ok(!/further events/.test(t));
    assert.ok(/Page 2 of \d/.test(t));
    assert.ok(t.includes('Totals: epinephrine'));
  } finally { fs.unlinkSync(f); }
});
