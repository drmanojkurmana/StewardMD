import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FE = require('../research-figure-export.js');
const moduleText = await readFile(new URL('../research-figure-export.js', import.meta.url), 'utf8');

/* 1x1 transparent PNG (valid signature, IHDR and IEND). */
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function pngChunks(input) {
  const bytes = Buffer.from(input);
  const out = [];
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const len = bytes.readUInt32BE(pos);
    const type = bytes.subarray(pos + 4, pos + 8).toString('ascii');
    out.push({ type, len, start: pos, data: bytes.subarray(pos + 8, pos + 8 + len) });
    pos += 12 + len;
  }
  return out;
}

test('module is ES5 and exports the encoder surface', () => {
  assert.equal(typeof FE.withPngDpi, 'function');
  assert.equal(typeof FE.tiffFromRgb, 'function');
  assert.equal(typeof FE.pdfFromRgbFlate, 'function');
  assert.equal(typeof FE.pdfFromJpeg, 'function');
  assert.equal(typeof FE.prepareSvg, 'function');
  assert.doesNotMatch(moduleText, /\b(const|let)\s/);
  assert.doesNotMatch(moduleText, /=>/);
  assert.doesNotMatch(moduleText, /`/);
});

test('PNG pHYs carries 300 and 600 dpi, replacing any old pHYs', () => {
  const at300 = FE.withPngDpi(PNG_1x1, 300);
  const chunks300 = pngChunks(at300);
  const phys300 = chunks300.filter((c) => c.type === 'pHYs');
  assert.equal(phys300.length, 1);
  assert.equal(phys300[0].data.length, 9);
  assert.equal(phys300[0].data.readUInt32BE(0), 11811); // round(300 / 0.0254)
  assert.equal(phys300[0].data[8], 1);
  assert.equal(FE.pngDpi(at300), 300);
  // Inserted directly after IHDR.
  assert.equal(chunks300[0].type, 'IHDR');
  assert.equal(chunks300[1].type, 'pHYs');
  // Signature still first and IEND still last.
  assert.deepEqual([...at300.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(chunks300[chunks300.length - 1].type, 'IEND');

  const twice = FE.withPngDpi(at300, 600);
  assert.equal(pngChunks(twice).filter((c) => c.type === 'pHYs').length, 1);
  assert.equal(FE.pngDpi(twice), 600);
});

test('SVG sizing and export preparation are explicit', () => {
  const svg = '<svg class="x" viewBox="0 0 1040 480" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><text fill="var(--rmd-ink, #111)">A</text></svg>';
  assert.deepEqual(FE.svgDimensions(svg), { width: 1040, height: 480 });
  const out = FE.prepareSvg(svg, 2100, 970);
  assert.match(out, /width="2100"/);
  assert.match(out, /height="970"/);
  assert.doesNotMatch(out, /var\(--rmd-/);
  assert.match(out, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
});

test('TIFF header, IFD tags, resolution and pixels are correct', () => {
  const width = 2, height = 1;
  const rgb = Uint8Array.from([255, 0, 0, 0, 128, 255]);
  const tiff = Buffer.from(FE.tiffFromRgb(rgb, width, height, 300));
  assert.equal(tiff.toString('ascii', 0, 2), 'II');
  assert.equal(tiff.readUInt16LE(2), 42);
  const ifd = tiff.readUInt32LE(4);
  assert.equal(ifd, 8);
  const count = tiff.readUInt16LE(ifd);
  assert.equal(count, 13);

  const tags = {};
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    const tag = tiff.readUInt16LE(at);
    const type = tiff.readUInt16LE(at + 2);
    const n = tiff.readUInt32LE(at + 4);
    const value = type === 3 && n === 1 ? tiff.readUInt16LE(at + 8) : tiff.readUInt32LE(at + 8);
    tags[tag] = { type, n, value };
  }
  assert.equal(tags[256].value, width);
  assert.equal(tags[257].value, height);
  assert.equal(tags[259].value, 1); // uncompressed
  assert.equal(tags[262].value, 2); // RGB
  assert.equal(tags[277].value, 3);
  assert.equal(tiff.readUInt32LE(tags[282].value), 300); // rational numerator
  assert.equal(tiff.readUInt32LE(tags[282].value + 4), 1);
  assert.equal(tags[296].value, 2); // inches

  const strip = tags[273].value;
  const bytes = tags[279].value;
  assert.equal(bytes, width * height * 3);
  assert.deepEqual([...tiff.subarray(strip, strip + 6)], [...rgb]);
});

test('RGBA flattening composites transparency onto white', () => {
  const rgba = Uint8Array.from([255, 0, 0, 255, 255, 0, 0, 128, 255, 0, 0, 0]);
  const rgb = FE.rgbaToRgb(rgba, 3, 1);
  assert.deepEqual([...rgb], [255, 0, 0, 255, 127, 127, 255, 255, 255]);
});

test('PDF embeds a Flate RGB image with a physical-size page', () => {
  const width = 2100, height = 1050;
  const raw = Buffer.alloc(width * height * 3, 255);
  const compressed = deflateSync(raw);
  const pdf = Buffer.from(FE.pdfFromRgbFlate(compressed, width, height, 300));
  const text = pdf.toString('latin1');

  assert.match(text, /^%PDF-1\.4/);
  assert.match(text, /\/MediaBox \[0 0 504 252\]/); // 2100/300*72, 1050/300*72
  assert.match(text, /\/Width 2100 \/Height 1050/);
  assert.match(text, /\/ColorSpace \/DeviceRGB/);
  assert.match(text, /\/Filter \/FlateDecode/);
  assert.ok(text.indexOf(`/Length ${compressed.length}`) > 0);
  assert.ok(text.endsWith('%%EOF\n'));

  const sx = Number((text.match(/startxref\n(\d+)/) || [])[1]);
  assert.ok(sx > 0 && sx < pdf.length);
  assert.equal(pdf.toString('latin1', sx, sx + 4), 'xref');
  // Every xref object offset points at "n 0 obj".
  for (let n = 1; n <= 5; n++) {
    const line = text.slice(text.indexOf('xref\n0 6\n') + 10, text.indexOf('trailer'));
    const off = Number(line.split('\n')[n].slice(0, 10));
    assert.equal(pdf.toString('latin1', off, off + `${n} 0 obj`.length), `${n} 0 obj`);
  }
  // Image stream length matches the compressed payload exactly.
  const marker = '\nstream\n';
  const streamAt = pdf.indexOf(marker, text.indexOf('4 0 obj')) + marker.length;
  assert.ok(pdf.subarray(streamAt, streamAt + compressed.length).equals(compressed));
});

test('PDF can embed a JPEG stream', () => {
  const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);
  const pdf = Buffer.from(FE.pdfFromJpeg(jpeg, 1050, 525, 150));
  const text = pdf.toString('latin1');
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /\/MediaBox \[0 0 504 252\]/);
  assert.ok(pdf.includes(jpeg));
});
