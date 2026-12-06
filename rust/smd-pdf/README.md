# smd-pdf (Rust)

The app's PDF maker (FASTUP 3.4, `vault/plans/FASTUP.md`). A JSON document in, a PDF out, on the phone through
WebAssembly (`smd-pdf.js`, `window.SMD_PDFMAKE`). If it cannot make a document (a character no font has, a bad image,
the engine failing to load) it says so and the app makes the document the other way: the phone's own print engine,
then html2canvas.

- Text runs with bold, size and colour; Latin, Devanagari and Telugu shaped with rustybuzz (HarfBuzz port).
- Each character uses the first font that has it: Inter, then the Noto Sans font of each Indian script the
  document uses (Devanagari, Telugu, Tamil, Kannada, Malayalam, Bengali, Gujarati, Gurmukhi, Odia).
  `smd-pdf.js` loads a script's font the first time a document needs it.
- Fonts are embedded as subsets with a ToUnicode map, and multi-glyph clusters carry ActualText, so the PDF's
  text can be searched and copied (a Hindi i-matra copies back in the right order).
- Tables (relative column widths, cell fills, borders, spans; cells hold text or images; header rows repeat on
  every page), PNG (alpha kept as a soft mask) and JPEG images, rules, spaces, page breaks, a footer with
  `{p}` / `{n}` page numbers. A4 by default.

## Document

```json
{ "title": "Prescription", "size": 10, "footer": { "text": "Page {p} of {n}", "align": "center" },
  "blocks": [
    { "t": "text", "text": "Dr A. Kumar", "b": true, "size": 14 },
    { "t": "text", "runs": [{ "s": "Advice: " , "b": true }, { "s": "खाना खाने के बाद लें" }] },
    { "t": "table", "cols": [3, 2], "header": 1, "rows": [
      { "cells": [{ "text": "Drug", "b": true }, { "text": "Dose", "b": true }], "fill": "#eef2f5" },
      { "cells": [{ "text": "Amoxicillin" }, { "text": "500 mg TDS" }] } ] },
    { "t": "image", "data": "<base64 PNG/JPEG>", "w": 80 },
    { "t": "rule" }, { "t": "space", "h": 12 }, { "t": "pagebreak" } ] }
```
`fonts` (registered font ids in fallback order) is filled in by `smd-pdf.js`. `stamp` (blocks) is drawn at the foot of
every page, and the body ends above it (the prescription's verification QR).

## Build

```sh
cargo test --release                                       # native tests; uses pdftotext/pdfinfo if installed
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/smd_pdf.wasm ../../vendor/smd-pdf/
node --test test/smd-pdf-wasm.test.mjs                     # from the repo root
```
Errors are codes: `bad_document: ...`, `no_font: N`, `missing_glyph: U+XXXX`, `bad_image: ...`, `too_tall: H`
(a table row or image taller than a page, which cannot be split). A table may set `w` (pt) and `align`
(`center`, `right`) to keep a narrow width.
