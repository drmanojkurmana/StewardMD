/* The Rust PDF reader's page reader (rs_pages / SMD_RUST_PDF.pages, readForOcr), owner 2026-12-20:
 * "We need rust pdf reader to run fast on phone".
 *
 * For each page it gives the page's own text, or for a scanned page the page's own JPEG (never decoded, so
 * nothing is lost) with the turn that stands it upright, so the phone's OCR reads it without pdf.js drawing
 * the page. Anything it cannot hand over as it is (a PNG-style image, two images, a mirrored picture, a bad
 * page) comes back for pdf.js to draw, as before.
 *
 * Run: node --test test/rust-pdf-pages.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const R = require("../vendor/rust-pdf/rust-pdf.js");
R.setWasm(readFileSync(new URL("../vendor/rust-pdf/research_pdf.wasm", import.meta.url)));

// 16 x 24 grey JPEG (no EXIF), made with Pillow.
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//wAALCAAYABABAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/AOX/AOFfeK/+gV/5MRf/ABVH/CvvFf8A0Cv/ACYi/wDiq92ooor/2Q==", "base64");

/* A PDF from pages. Each page: { box: [w, h], rotate, content, images: { name: { bytes, dict } }, font: true } */
function makePdf(pages) {
  const objs = [];
  const add = (b) => { objs.push(b); return objs.length; };
  const cat = add(null), root = add(null);
  const font = add(Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"));
  const kids = [];
  for (const p of pages) {
    const xo = [];
    for (const [name, im] of Object.entries(p.images || {})) {
      const id = add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image ${im.dict} /Length ${im.bytes.length} >>\nstream\n`), im.bytes, Buffer.from("\nendstream")]));
      xo.push(`/${name} ${id} 0 R`);
    }
    const c = Buffer.from(p.content);
    const cid = add(Buffer.concat([Buffer.from(`<< /Length ${c.length} >>\nstream\n`), c, Buffer.from("\nendstream")]));
    const [w, h] = p.box || [595, 842];
    const pid = add(Buffer.from(`<< /Type /Page /Parent ${root} 0 R /MediaBox [0 0 ${w} ${h}]${p.rotate ? " /Rotate " + p.rotate : ""} /Resources << /Font << /F1 ${font} 0 R >> /XObject << ${xo.join(" ")} >> >> /Contents ${cid} 0 R >>`));
    kids.push(pid);
  }
  objs[cat - 1] = Buffer.from(`<< /Type /Catalog /Pages ${root} 0 R >>`);
  objs[root - 1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`);
  const parts = [Buffer.from("%PDF-1.4\n")];
  let off = parts[0].length;
  const offs = [];
  objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]); offs.push(off); off += b.length; parts.push(b); });
  let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  x += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${off}\n%%EOF\n`;
  parts.push(Buffer.from(x));
  return new Uint8Array(Buffer.concat(parts));
}
const gray = (extra = "") => ({ bytes: JPEG, dict: `/Width 16 /Height 24 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode ${extra}` });
const scanPage = (cm, extra = {}) => ({ content: `q ${cm} cm /Im0 Do Q`, images: { Im0: gray() }, ...extra });

test("text pages give their text, rows in reading order, with the page count", async () => {
  const pdf = makePdf([
    { content: "BT /F1 11 Tf 72 760 Td (Sodium 131 mmol/L 135-145) Tj ET BT /F1 11 Tf 72 740 Td (Potassium 5.9 mmol/L) Tj ET" },
    { content: "BT /F1 11 Tf 72 760 Td (pH 7.21  PaCO2 58) Tj ET" },
  ]);
  const r = await R.pages(pdf, [1, 2, 3]);
  assert.equal(r.total, 2);
  assert.deepEqual(r.pages.map((p) => p.n), [1, 2], "a page past the end is left out");
  assert.match(r.pages[0].text, /^Sodium 131 mmol\/L 135-145\nPotassium 5\.9 mmol\/L$/);
  assert.equal(r.pages[0].scan, null);
  assert.equal(r.pages[0].hidden, false);
  assert.equal(await R.pageCount(pdf), 2);
});

test("a scanned page hands over its own JPEG, byte for byte, with its pixel size", async () => {
  const r = await R.pages(makePdf([scanPage("595 0 0 842 0 0")]), [1]);
  const p = r.pages[0];
  assert.equal(p.text, "");
  assert.ok(p.scan, "one JPEG covering the page");
  assert.deepEqual([p.scan.pw, p.scan.ph, p.scan.rot], [16, 24, 0]);
  assert.ok(Buffer.from(p.scan.jpeg, "base64").equals(JPEG), "the file's own bytes, not a re-encode");
});

test("the turn that stands a sideways or upside-down scan upright", async () => {
  // drawn rotated on the page
  const turns = {
    "0 -595 842 0 0 595": 90,   // image x axis pointing down the page
    "-595 0 0 -842 595 842": 180,
    "0 595 -842 0 842 0": 270,
  };
  for (const [cm, want] of Object.entries(turns)) {
    const box = want === 180 ? [595, 842] : [842, 595];
    const r = await R.pages(makePdf([{ ...scanPage(cm), box }]), [1]);
    assert.equal(r.pages[0].scan && r.pages[0].scan.rot, want, "cm " + cm);
  }
  // stored sideways in a landscape page that /Rotate 90 shows as portrait (a phone scanner's way)
  const r2 = await R.pages(makePdf([{ ...scanPage("842 0 0 595 0 0"), box: [842, 595], rotate: 90 }]), [1]);
  assert.equal(r2.pages[0].scan.rot, 90);
  assert.deepEqual([r2.pages[0].w, r2.pages[0].h], [595, 842], "page size as shown");
});

test("anything that is not one plain upright-able JPEG is left for pdf.js to draw", async () => {
  const cases = {
    mirrored: scanPage("-595 0 0 842 595 0"),
    small: scanPage("200 0 0 300 50 50"),
    two_images: { content: "q 595 0 0 842 0 0 cm /Im0 Do Q q 50 0 0 50 10 10 cm /Im1 Do Q", images: { Im0: gray(), Im1: gray() } },
    drawn_over: { content: "q 595 0 0 842 0 0 cm /Im0 Do Q 10 10 m 500 500 l S", images: { Im0: gray() } },
    masked: { content: "q 595 0 0 842 0 0 cm /Im0 Do Q", images: { Im0: gray("/Decode [1 0]") } },
    cmyk: { content: "q 595 0 0 842 0 0 cm /Im0 Do Q", images: { Im0: { bytes: JPEG, dict: "/Width 16 /Height 24 /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /DCTDecode" } } },
    flate: { content: "q 595 0 0 842 0 0 cm /Im0 Do Q", images: { Im0: { bytes: Buffer.from("x"), dict: "/Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode" } } },
  };
  for (const [name, page] of Object.entries(cases)) {
    const r = await R.pages(makePdf([page]), [1]);
    assert.equal(r.pages[0].scan, null, name);
    const o = await R.readForOcr(makePdf([page]), [1]);
    assert.deepEqual(o.pages[0], { n: 1, render: true }, name + ": drawn by pdf.js");
  }
});

test("a scanner app's page (picture + invisible OCR text) is still read from its picture", async () => {
  const page = { content: "q 595 0 0 842 0 0 cm /Im0 Do Q BT 3 Tr /F1 11 Tf 72 760 Td (Sodium 131) Tj ET", images: { Im0: gray() } };
  const r = await R.pages(makePdf([page]), [1]);
  assert.equal(r.pages[0].hidden, true);
  assert.ok(r.pages[0].scan, "the picture is handed over too");
  assert.match(r.pages[0].text, /Sodium 131/);
  const o = await R.readForOcr(makePdf([page]), [1]);
  assert.match(o.pages[0].image, /^data:image\/jpeg;base64,\/9j\//, "the picture goes to OCR, as before");
  assert.equal(o.pages[0].hidden, true);
  // visible text over a picture is a text page
  const vis = { content: "q 595 0 0 842 0 0 cm /Im0 Do Q BT /F1 11 Tf 72 760 Td (Sodium 131) Tj ET", images: { Im0: gray() } };
  const v = await R.readForOcr(makePdf([vis]), [1]);
  assert.deepEqual(v.pages[0], { n: 1, text: "Sodium 131" });
});

test("readForOcr: text, a ready picture, or render, page by page", async () => {
  const pdf = makePdf([
    { content: "BT /F1 11 Tf 72 760 Td (Creatinine 2.1 mg/dL) Tj ET" },
    scanPage("595 0 0 842 0 0"),
    scanPage("-595 0 0 842 595 0"),
  ]);
  const o = await R.readForOcr(pdf, [1, 2, 3]);
  assert.equal(o.total, 3);
  assert.deepEqual(o.pages[0], { n: 1, text: "Creatinine 2.1 mg/dL" });
  assert.equal(o.pages[1].image, "data:image/jpeg;base64," + JPEG.toString("base64"), "an upright scan needs no canvas");
  assert.deepEqual(o.pages[2], { n: 3, render: true });
});

test("junk, the kill switch and a missing reader all mean: use the old reader", async () => {
  assert.equal((await R.pages(new Uint8Array([1, 2, 3]), [1])), null, "junk bytes: unsupported, so null");
  assert.equal(await R.pageCount(new Uint8Array([1, 2, 3])), null);
  assert.equal(await R.readForOcr(new Uint8Array([1, 2, 3]), [1]), null);
  const g = globalThis;
  const prev = g.localStorage;
  g.localStorage = { getItem: (k) => (k === "smd_rust_pdf" ? "0" : null) };
  try {
    assert.equal(await R.pages(makePdf([scanPage("595 0 0 842 0 0")]), [1]), null);
    assert.equal(await R.readForOcr(makePdf([scanPage("595 0 0 842 0 0")]), [1]), null);
  } finally { if (prev === undefined) delete g.localStorage; else g.localStorage = prev; }
});

test("ICU import reads PDF text with the on-device parser and scans from their own JPEG, with pdf.js as fallback", () => {
  const ICU = readFileSync(new URL("../icu.js", import.meta.url), "utf8");
  const AI = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
  assert.match(ICU, /R\.readForOcr\(u8, nums, \{ maxLong: 2000 \}\)/, "the Rust reader reads the pages");
  assert.match(ICU, /if \(!fast \|\| !fast\.items\.length\) return pdfjsImport\(kind, u8\)/, "no Rust result: the whole PDF the old way");
  assert.match(ICU, /SMD_AI\.readTextLocal\(it\.text, "all"\)/, "a text page goes to the on-device parser");
  assert.match(ICU, /p\.text && !p\.hidden/, "a scanner app's hidden text does not replace OCR of its picture");
  assert.match(ICU, /renderPdfPageToImage\(pdf, p\.n, res\)/, "pages the reader cannot hand over are drawn by pdf.js");
  assert.match(AI, /readTextLocal: function \(text, kind\)/);
  const fn = AI.slice(AI.indexOf("readTextLocal: function"), AI.indexOf("readTextLocal: function") + 900);
  assert.match(fn, /parseFieldsOnDevice\(/, "the same parser as OCR text");
  assert.match(fn, /if \(kind === "all"\) delete f0\.vitals/, "no vitals from flattened text, as for OCR without boxes");
  assert.doesNotMatch(fn, /fetch\(|vision\(/, "nothing is uploaded");
  assert.match(fn, /replace\(\/\\u2082\/g, "2"\)/, "PaCO₂ reads as PaCO2, as OCR gives it");
  assert.doesNotMatch(fn, /normalize\("NFKC"\)/, "no full fold: HCO₃ must stay HCO₃ (Bicarbonate (HCO3-) 18 would read as 3)");
});

test("MaiK on-device reads every page's text; MaiK Cloud still gets page 1's picture only", () => {
  const HOME = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  const ENG = readFileSync(new URL("../maik-engine.js", import.meta.url), "utf8");
  const LOC = readFileSync(new URL("../maik-local.js", import.meta.url), "utf8");
  assert.match(HOME, /maikPdfRead\(file\)\.then\(function \(r\) \{ _pendingDocText = r\.text \|\| ""; return r\.dataUrl; \}\)/);
  assert.match(HOME, /docText: function \(\) \{ return _pendingDocText; \}/);
  assert.match(HOME, /isPdf \? maikPdfPage1\(f\) : maikFileDataUrl\(f\)/, "cloud: page 1's picture (fast path), no text");
  assert.doesNotMatch(HOME.slice(HOME.indexOf("function maikStageCloudImages"), HOME.indexOf("function maikStageCloudImages") + 1500), /docText|maikPdfRead/);
  assert.match(ENG, /var dt = IM\.docText \? IM\.docText\(\) : ""; if \(dt\) o\.docText = dt;/);
  assert.match(LOC, /if \(images\.length && opts && opts\.docText\) prompt = "TEXT OF THE ATTACHED PDF/);
  assert.match(LOC, /function docClip\(t, packId\)/, "clipped to fit the context");
});
