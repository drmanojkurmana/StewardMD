/* FASTUP 3.4: the app's own "Share PDF" documents through the Rust PDF maker (smd-pdf-html.js + smd-pdf.js),
 * in the real app (Playwright Chromium).
 *   - protocol sheets (English, and oral instructions in Telugu and Hindi) and a MaiK-style answer become PDFs
 *     whose text holds the document's key lines (pdftotext), in order, with Indic text copied back as written;
 *   - a document the maker cannot carry (positioned text) says no, so the app uses the phone's print engine;
 *   - SMD_NATIVE.sharePdfFromHtml with a fake Filesystem/Share shares a .pdf written by the Rust path, and with
 *     smd_rust_pdf_make = "0" goes to the phone's print engine (VisionOcr.htmlToPdf) instead.
 * Page images for a look by eye: OUT=<dir> node test/run-rust-pdf-html-ui.mjs (Rust and Chromium print side by side).
 *   - the prescription (the app's own CSS) with the verification stamp on every page, and the logbook QR (a table
 *     of coloured cells) still scanning from the PDF (jsQR + pngjs; JSQR= / PNGJS= point at them if not installed).
 * USAGE: node test/run-rust-pdf-html-ui.mjs   (serves the repo itself; needs pdftotext, pdftoppm)
 */
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const port = 9007;
const ROOT = new URL('../', import.meta.url).pathname;
const srv = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, ROOT, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const OUT = process.env.OUT || mkdtempSync(join(tmpdir(), 'smdpdf-'));
const b = await chromium.launch(); let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const text = f => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
const flat = s => s.replace(/\s+/g, ' ');
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  // the bridge only sets up inside the app: present a minimal native shell (no plugins until the share test)
  await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', platform: 'android', Plugins: {} }; });
  await p.goto(`http://localhost:${port}/index.html`, { waitUntil: 'load', timeout: 300000 });
  await p.waitForFunction(() => window.SMD_RUST_PDF_FROM_HTML && window.SMD_NATIVE, null, { timeout: 120000 });
  // the protocol sheet loads with the oncology module; load it directly
  await p.evaluate(() => window.SMD_PROTOSHEET || new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/protocol-sheet.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));

  const gyn = JSON.parse(readFileSync(join(ROOT, 'kb/protocols/gyn-carbo-paclitaxel.json'), 'utf8'));
  const cape = JSON.parse(readFileSync(join(ROOT, 'kb/protocols/breast-capecitabine.json'), 'utf8'));
  const docs = await p.evaluate(({ gyn, cape }) => {
    const A = window.SMD_PROTOSHEET, out = {};
    A._st.protocol = gyn;
    A._st.patient = { caseNo: 'ONC-0001', name: 'Test Patient', age: 58, sex: 'female', heightCm: 162, weightKg: 64, creatinine: 0.85,
      diagnosis: 'Serous ovarian carcinoma IIIC', intent: 'curative', consultant: 'Dr Test' };
    out.sheet = A.buildExportHtml();
    A._st.protocol = cape; A._st.patient = { heightCm: 165, weightKg: 65, age: 55, sex: 'female' };
    for (const L of ['te', 'ta', 'kn', 'hi', 'ml']) { A._st.oralLang = L; out['sheet_' + L] = A.buildExportHtml(); }
    out.maik = '<!doctype html><html><head><meta charset="utf-8"><title>MaiK</title><style>body{font:14px sans-serif;color:#14202b}' +
      'h1{font-size:20px;border-bottom:2px solid #0f766e;padding-bottom:4px}.q{background:#eef6f5;padding:8px;border-radius:6px}' +
      '.row{display:flex;gap:12px}.row>div{flex:1;border:1px solid #cbd5e1;padding:6px}.printonly{display:none}' +
      '@media screen{.noprint{display:none}}@media print{.printonly{display:block}}</style></head><body>' +
      '<h1>MaiK conversation</h1><div class="q"><b>Question:</b> Empirical therapy for CAP with sepsis?</div>' +
      '<p>Start <b>ceftriaxone 2 g IV OD</b> plus <i>azithromycin 500 mg</i>.</p><ul><li>Check lactate</li><li>Blood cultures before antibiotics</li></ul>' +
      '<ol><li>First</li><li>Second</li></ol><div class="row"><div>Left box</div><div>Right box</div></div>' +
      '<table border="1" style="border-collapse:collapse"><thead><tr><th>Drug</th><th>Dose</th></tr></thead><tbody>' +
      '<tr><td>Ceftriaxone</td><td>2 g OD</td></tr><tr><td>Azithromycin</td><td>500 mg OD</td></tr></tbody></table>' +
      '<p class="printonly">Printed copy</p><p>Temp 38.5 °C, SpO₂ ≥ 94% · reassess at 48 h</p></body></html>';
    out.positioned = '<!doctype html><html><body><p>Text</p><div style="position:absolute;top:0;left:0">Watermark</div></body></html>';
    return out;
  }, { gyn, cape });

  const expect = {
    sheet: ['Carboplatin', 'Paclitaxel', 'Auto BSA', 'Test Patient'],
    sheet_te: ['Capecitabine', 'మాత్రలను నమలకుండా'],
    sheet_ta: ['மாத்திரைகளை மெல்லவோ'],
    sheet_kn: ['ಮಾತ್ರೆಗಳನ್ನು ಅಗಿಯಬೇಡಿ'],
    sheet_hi: ['गोलियों को चबाएं'],
    sheet_ml: ['ഗുളികകൾ ചവച്ചരയ്ക്കാനോ'],
    maik: ['MaiK conversation', 'Question: Empirical therapy', 'ceftriaxone 2 g IV OD', '• Check lactate', '1. First', '2. Second',
      'Left box', 'Right box', 'Drug', 'Azithromycin', 'Printed copy', 'SpO₂ ≥ 94%']
  };
  for (const k of Object.keys(expect)) {
    const t0 = Date.now();
    const r = await p.evaluate(async (h) => {
      const bytes = await window.SMD_RUST_PDF_FROM_HTML(h, 'Test');
      return { bytes: bytes ? Array.from(bytes) : null, last: window.SMD_RUST_PDF_LAST };
    }, docs[k]);
    const ms = Date.now() - t0;
    ok(!!r.bytes, `${k}: Rust PDF made (${r.bytes ? r.bytes.length : 0} bytes, ${ms} ms)` + (r.bytes ? '' : ' ' + JSON.stringify(r.last)));
    if (!r.bytes) continue;
    const f = join(OUT, k + '-rust.pdf'); writeFileSync(f, Buffer.from(r.bytes));
    const t = flat(text(f));
    for (const e of expect[k]) ok(t.includes(e), `${k}: text has "${e}"`);
    if (k === 'maik') {
      ok(!t.includes('Watermark'), 'maik: nothing from other documents');
      ok(t.indexOf('Check lactate') < t.indexOf('Left box') && t.indexOf('Left box') < t.indexOf('Azithromycin'), 'maik: reading order kept');
    }
    if (process.env.OUT) {
      const q = await ctx.newPage(); await q.setContent(docs[k], { waitUntil: 'load' });
      await q.pdf({ path: join(OUT, k + '-chromium.pdf'), format: 'A4', printBackground: true }); await q.close();
    }
  }

  const pos = await p.evaluate(async (h) => { const x = await window.SMD_RUST_PDF_FROM_HTML(h, 'T'); return { made: !!x, last: window.SMD_RUST_PDF_LAST }; }, docs.positioned);
  ok(!pos.made && /positioned/.test(pos.last.error || ''), `positioned text: Rust says no (${pos.last.error}), the phone's print engine takes it`);

  // the prescription: laid out by the app's own CSS, verification block stamped on every page
  await p.evaluate(() => window.SMD_RX || new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/prescription.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
  const rx = await p.evaluate(async () => {
    // opening the prescription pad puts its stylesheet (rxCss) in the page, as it is when a doctor exports
    try { window.SMD_RX.open({}); } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
    const css = !!document.getElementById('rxCss');
    const lines = [];
    for (let i = 0; i < 26; i++) lines.push({ drug: 'Amoxicillin ' + i, brand: 'Mox', dose: '500 mg', freq: 'TDS', duration: '5 days' });
    lines.push({ advice: true, text: 'खाना खाने के बाद लें. Drink plenty of water.' });
    const node = window.SMD_RX._rxDoc('Fever', 'REG-12345', null, null, { rxData: { lines, name: 'Test Patient', age: '40 y', dx: 'Acute fever' }, includeSafety: false });
    node.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;background:#fff;z-index:-1'; document.body.appendChild(node);
    const stamp = document.createElement('div');
    stamp.style.cssText = 'position:fixed;left:-9999px;top:0;width:700px;background:#fff;z-index:-1';
    stamp.innerHTML = '<table style="width:100%;border-collapse:collapse"><tr><td style="width:78px"><svg width="72" height="72" viewBox="0 0 8 8"><rect x="0" y="0" width="3" height="3"/><rect x="5" y="5" width="3" height="3"/></svg></td>' +
      '<td><div style="font:700 12.5px monospace">RX-CODE-7Q2</div><div style="font-size:10.5px">Scan to verify · stewardmd.in/verify</div></td></tr></table>';
    document.body.appendChild(stamp);
    const t0 = performance.now();
    const bytes = await window.SMD_RUST_PDF_FROM_NODE(node, stamp, 'Prescription');
    const ms = Math.round(performance.now() - t0);
    node.remove(); stamp.remove();
    return { css, bytes: bytes ? Array.from(bytes) : null, ms, last: window.SMD_RUST_PDF_LAST, left: document.querySelectorAll('[data-smdpdf-root],[data-smdpdf-b]').length };
  });
  ok(!!rx.bytes, `prescription: Rust PDF made (${rx.bytes ? rx.bytes.length : 0} bytes, ${rx.ms} ms) ` + (rx.bytes ? '' : JSON.stringify(rx.last)));
  ok(rx.css, 'prescription: the pad\'s stylesheet is in the page');
  ok(rx.left === 0, 'prescription: no marks left on the page');
  if (rx.bytes) {
    const f = join(OUT, 'rx-rust.pdf'); writeFileSync(f, Buffer.from(rx.bytes));
    const t = flat(text(f));
    const pages = +(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f], { encoding: 'utf8' })) || [])[1];
    for (const e of ['Test Patient', 'Amoxicillin 0', 'Amoxicillin 25', '500 mg', 'REG-12345', 'खाना खाने के बाद लें'])
      ok(t.includes(e), `prescription: text has "${e}"`);
    ok(pages >= 2 && (t.match(/RX-CODE-7Q2/g) || []).length === pages, `prescription: verification stamp on each of ${pages} pages`);
  }

  // the logbook QR is a table of coloured cells: it must still scan from the PDF
  const qrUrl = 'https://stewardmd.in/v/PGL-TEST-42';
  const qrHtml = await p.evaluate((u) => window.SMD_PGLOG_QR ? '<!doctype html><html><head><style>' + SMD_PGLOG_QR.tableCss(3) +
    '</style></head><body><h2>Logbook</h2><div style="text-align:center">' + SMD_PGLOG_QR.toTableHtml(u, { scale: 3 }) + '</div><p>Scan to verify</p></body></html>' : null, qrUrl);
  if (qrHtml) {
    const q = await p.evaluate(async (h) => { const b = await window.SMD_RUST_PDF_FROM_HTML(h, 'QR'); return { bytes: b ? Array.from(b) : null, last: window.SMD_RUST_PDF_LAST }; }, qrHtml);
    ok(!!q.bytes, 'logbook QR: Rust PDF made ' + (q.bytes ? '' : JSON.stringify(q.last)));
    let jsQR = null, PNG = null;
    try { jsQR = require(process.env.JSQR || 'jsqr'); PNG = require(process.env.PNGJS || 'pngjs').PNG; } catch (e) {}
    if (q.bytes && jsQR) {
      const f = join(OUT, 'qr-rust.pdf'); writeFileSync(f, Buffer.from(q.bytes));
      execFileSync('pdftoppm', ['-r', '200', '-png', '-singlefile', f, join(OUT, 'qr')]);
      const img = PNG.sync.read(readFileSync(join(OUT, 'qr.png')));
      const code = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
      ok(code && code.data === qrUrl, 'logbook QR: scans from the PDF (' + (code ? code.data : 'no code') + ')');
    } else console.log('  (QR scan check skipped: jsqr/pngjs not installed)');
  } else console.log('  (QR check skipped: pglog-qr.js not loaded)');

  // the share chain with fake plugins
  const chain = await p.evaluate(async (h) => {
    const calls = [];
    const fake = {
      Filesystem: { writeFile: async (o) => { calls.push('write:' + o.path + ':' + (o.encoding || 'base64') + ':' + o.data.slice(0, 8)); },
        getUri: async (o) => ({ uri: 'file:///cache/' + o.path }) },
      Share: { share: async (o) => { calls.push('share:' + o.files[0]); } },
      VisionOcr: { htmlToPdf: async (o) => { calls.push('native:' + o.filename); return { uri: 'file:///cache/native.pdf' }; } }
    };
    const real = window.Capacitor;
    window.Capacitor = Object.assign({}, real || {}, { Plugins: fake });
    const res = {};
    try {
      await window.SMD_NATIVE.sharePdfFromHtml(h, 'Test doc', 'T'); res.on = calls.splice(0);
      localStorage.setItem('smd_rust_pdf_make', '0');
      await window.SMD_NATIVE.sharePdfFromHtml(h, 'Test doc', 'T'); res.off = calls.splice(0);
      localStorage.removeItem('smd_rust_pdf_make');
    } finally { window.Capacitor = real; }
    return res;
  }, docs.maik);
  ok(chain.on.length === 2 && /^write:Test-doc\.pdf:base64:JVBERi0x/.test(chain.on[0]) && chain.on[1] === 'share:file:///cache/Test-doc.pdf',
    'share: Rust PDF written as a .pdf and shared ' + JSON.stringify(chain.on));
  ok(chain.off.length === 2 && chain.off[0] === 'native:Test-doc' && chain.off[1] === 'share:file:///cache/native.pdf',
    'switch off: the phone\'s print engine makes it ' + JSON.stringify(chain.off));
  console.log('  PDFs in ' + OUT);
  await ctx.close();
} catch (e) { console.log('ERROR ' + (e.stack || e.message)); fails++; }
await b.close(); srv.kill();
console.log(fails ? fails + ' FAILURE(S)' : 'ALL PASS'); process.exit(fails ? 1 : 0);
