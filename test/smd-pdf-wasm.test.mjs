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
  for (const f of ['Inter-400', 'Inter-700', 'NotoSansDevanagari-400', 'NotoSansDevanagari-700', 'NotoSansTelugu-400', 'NotoSansTelugu-700'])
    add('/vendor/smd-pdf/fonts/' + f + '.ttf', 'vendor/smd-pdf/fonts/' + f + '.ttf');
  ctx.SMD_PDF._setFiles(files);
  return ctx.SMD_PDF;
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
