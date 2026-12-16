/* endoreport-pdf.js - Endoscopy Clinical Reporting: the A4 report.
   ES5. window.ENDOREPORT_PDF. Draws with jsPDF (vendor-jspdf.js, loaded on first use) and hands the file to the
   phone's share sheet (Save, Print, Share) through the app's Filesystem and Share plugins.

   Layout: hospital header on every page; patient and procedure details; findings by site on the left (about 70% of
   the width) and numbered photographs on the right (about 30%), four to six on page one; further photographs in an
   appendix; impression, recommendations and the signature block. Text is never shrunk to fit: it flows onto the next
   page. Every page carries the case reference, revision and page number. Until the report is signed, and in every
   build not yet validated for clinical use, each page carries a diagonal notice. */
(function (G) {
  "use strict";
  var A4W = 210, A4H = 297, M = 14, FS = 9.5, LH = 4.6;

  function loadJsPdf() {
    if ((G.jspdf && G.jspdf.jsPDF) || G.jsPDF) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = G.document.createElement("script"); s.src = "/vendor-jspdf.js?v=1"; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { rej(new Error("jspdf")); };
      G.document.head.appendChild(s);
    });
  }
  function ctor() { return (G.jspdf && G.jspdf.jsPDF) || G.jsPDF; }
  function clean(s) { return String(s == null ? "" : s).replace(/[—–]/g, ", ").replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, "?"); }
  function fmtTime(ms) { if (!ms) return ""; var d = new Date(ms); function p(n) { return n < 10 ? "0" + n : "" + n; } return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }

  // input: { report (ENDOREPORT_MODEL.reportModel), header: { patient fields }, brand: { name, unit, address, phone, logo (dataURL), footer },
  //          images: { photoId: { bytes: Uint8Array, w, h } }, validated: bool, author }
  function build(input) {
    var J = ctor(); if (!J) throw new Error("jspdf-missing");
    var r = input.report, b = input.brand || {}, h = input.header || {}, imgs = input.images || {};
    var doc = new J({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    var draftText = r.status !== "signed" ? "DRAFT, NOT SIGNED" : (input.validated ? "" : "VALIDATION BUILD, NOT FOR CLINICAL USE");
    var y = 0, page = 1, colW = (A4W - 2 * M), textW = colW * 0.68, imgX = M + textW + 4, imgW = colW - textW - 4;
    var figs = r.figures || [], firstPageFigs = figs.slice(0, 6), restFigs = figs.slice(6);
    var imgCursorY = 0, imgBottom = A4H - M - 18, onFirst = true;

    function font(style, size) { doc.setFont("helvetica", style || "normal"); doc.setFontSize(size || FS); }
    function header() {
      var top = M;
      if (b.logo) { try { doc.addImage(b.logo, logoFormat(b.logo), M, top, 18, 18); } catch (e) {} }
      var x = b.logo ? M + 21 : M;
      font("bold", 12.5); doc.setTextColor(20); doc.text(clean(b.name || "Hospital name not set"), x, top + 5);
      font("normal", 8.5); doc.setTextColor(80);
      var sub = [b.unit, b.address, b.phone].filter(Boolean).map(clean).join("  |  ");
      if (sub) doc.text(doc.splitTextToSize(sub, A4W - x - M), x, top + 10);
      font("bold", 11); doc.setTextColor(20); doc.text(clean(r.title + " report"), A4W - M, top + 5, { align: "right" });
      doc.setDrawColor(150); doc.setLineWidth(0.3); doc.line(M, top + 20, A4W - M, top + 20);
      y = top + 25;
      if (page > 1) {
        font("normal", 8.5); doc.setTextColor(60);
        doc.text(clean([h.name, h.id1, h.date].filter(Boolean).join("  |  ")), M, y); y += 5;
      }
      doc.setTextColor(20);
    }
    function footer(n, total) {
      font("normal", 7.5); doc.setTextColor(90);
      var left = "Case " + String(r.caseId).slice(0, 9) + "  |  revision " + r.revision + (r.signature ? "  |  signed " + fmtTime(r.signature.at) : "  |  not signed");
      doc.text(clean(left), M, A4H - 8);
      doc.text("Page " + n + " of " + total, A4W - M, A4H - 8, { align: "right" });
      if (b.footer) doc.text(doc.splitTextToSize(clean(b.footer), colW), M, A4H - 12);
      if (draftText) {
        doc.setTextColor(205); font("bold", 34);
        doc.text(draftText, A4W / 2, A4H / 2 + 20, { align: "center", angle: 35 });
      }
      doc.setTextColor(20);
    }
    function newPage() { doc.addPage(); page++; onFirst = false; header(); }
    function room(need) { if (y + need > A4H - M - 16) { newPage(); return true; } return false; }
    function width() { return onFirst && firstPageFigs.length ? textW : colW; }
    function para(text, style, size, indent) {
      font(style, size || FS);
      var lines = doc.splitTextToSize(clean(text), width() - (indent || 0));
      lines.forEach(function (ln) { room(LH); doc.text(ln, M + (indent || 0), y); y += LH * ((size || FS) / FS); });
    }
    function heading(t) { room(LH * 2.2); y += 1.5; font("bold", 10.5); doc.text(clean(t), M, y); y += 1.5; doc.setDrawColor(200); doc.line(M, y, M + width(), y); y += LH; }
    function kv(label, value, missing) {
      font("bold", FS); var lw = 38;
      var lines = doc.splitTextToSize(clean(value || ""), width() - lw);
      room(LH * Math.max(1, lines.length));
      doc.text(clean(label), M, y);
      font("normal", FS); if (missing) doc.setTextColor(150, 60, 30);
      lines.forEach(function (ln, i) { if (i) room(LH); doc.text(ln, M + lw, y); y += LH; });
      doc.setTextColor(20);
    }
    function figureBox(f, x, top, w, maxH) {
      var im = imgs[f.photoId];
      var capLines = doc.splitTextToSize(clean("Fig. " + f.n + (f.caption ? ". " + f.caption : "") + (f.source === "monitor-photo" ? " (monitor photograph)" : (f.source === "digital" ? " (digital capture)" : ""))), w);
      var capH = capLines.length * 3.4 + 1;
      var ih = maxH - capH, iw = w;
      if (im && im.w && im.h) { var k = Math.min(w / im.w, ih / im.h); iw = im.w * k; ih = im.h * k; }
      if (im && im.bytes) { try { doc.addImage(im.bytes, "JPEG", x + (w - iw) / 2, top, iw, ih); } catch (e) { doc.setDrawColor(180); doc.rect(x, top, w, ih); } }
      else { doc.setDrawColor(180); doc.rect(x, top, w, ih); font("normal", 7.5); doc.text("Image not available", x + 2, top + 5); }
      font("normal", 7.5); doc.setTextColor(60); doc.text(capLines, x, top + ih + 3.2); doc.setTextColor(20);
      return ih + capH + 3;
    }

    header();
    // patient and procedure block (two columns)
    var pairs = [["Patient", h.name], ["Hospital number", h.id1], ["Second identifier", h.id2], ["Age and sex", h.ageSex], ["Date and time", h.date], ["Referred by", h.referrer], ["Endoscopist", h.endoscopist], ["Assistant", h.assistant]];
    font("normal", 8.5);
    var half = (A4W - 2 * M) / 2, py = y;
    pairs.forEach(function (p, i) {
      var cx = M + (i % 2) * half, cy = py + Math.floor(i / 2) * 4.6;
      font("bold", 8.5); doc.text(clean(p[0]), cx, cy); font("normal", 8.5); doc.text(clean(p[1] || "Not recorded"), cx + 30, cy);
    });
    y = py + Math.ceil(pairs.length / 2) * 4.6 + 2;
    doc.setDrawColor(200); doc.line(M, y, A4W - M, y); y += 5;
    // photographs, right column on page one
    if (firstPageFigs.length) {
      imgCursorY = y;
      var each = Math.min(58, (imgBottom - y) / firstPageFigs.length);
      firstPageFigs.forEach(function (f) { imgCursorY += figureBox(f, imgX, imgCursorY, imgW, each); });
    }
    heading("Procedure");
    r.fields.forEach(function (f) { kv(f.label, f.value, f.missing); });
    heading("Findings");
    r.sites.forEach(function (s) {
      if (s.state === "undocumented" && s.lines.length === 1 && !s.lines[0].findingId) { kv(s.label, "Not documented", true); return; }
      kv(s.label, s.lines.map(function (l) { return l.text + (l.status && l.status !== "confirmed" ? " [not confirmed]" : ""); }).join(" "), false);
    });
    heading("Impression");
    if (r.impression.length) r.impression.forEach(function (im, i) { para((i + 1) + ". " + im.text + (im.status === "suggested" ? " [suggested, not accepted]" : ""), "normal"); });
    else para("Not documented.", "italic");
    heading("Recommendations and follow-up");
    para(r.recommendations || "Not documented.", r.recommendations ? "normal" : "italic");
    heading("Report status");
    if (r.signature) {
      kv("Signed by", r.signature.name + (r.signature.reg ? ", reg. " + r.signature.reg : ""));
      kv("Signed at", fmtTime(r.signature.at) + " (app authentication)");
    } else {
      kv("Signed by", "Not signed", true);
      kv("Open items", r.unresolved + " to resolve, " + r.warnings + " to review", r.unresolved > 0);
    }
    if (r.amendments && r.amendments.length) r.amendments.forEach(function (a) { kv("Amends", "Case " + String(a.caseId).slice(0, 9) + " revision " + a.revision + ": " + a.reason); });
    kv("Photographs", figs.length ? figs.length + " (monitor photographs are pictures of the screen, not the processor's own images)" : "None");
    if (!input.validated) para("This report was produced by a build that has not completed physical-device and clinical validation. It is not for clinical use.", "italic", 8);
    // appendix
    if (restFigs.length) {
      newPage();
      font("bold", 10.5); doc.text("Appendix: further photographs", M, y); y += 6;
      var cols = 3, gw = (colW - (cols - 1) * 4) / cols, gh = 70, i = 0;
      restFigs.forEach(function (f) {
        var col = i % cols;
        if (col === 0 && i > 0) y += gh + 2;
        if (y + gh > A4H - M - 16) { newPage(); y += 2; i = 0; col = 0; }
        figureBox(f, M + col * (gw + 4), y, gw, gh);
        i++;
      });
    }
    var total = doc.getNumberOfPages();
    for (var n = 1; n <= total; n++) { doc.setPage(n); footer(n, total); }
    return doc;
  }
  function logoFormat(dataUrl) { return /^data:image\/png/i.test(dataUrl) ? "PNG" : "JPEG"; }

  function bytesOf(doc) { return new Uint8Array(doc.output("arraybuffer")); }
  function b64(bytes) { var s = "", CH = 0x8000; for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return G.btoa(s); }
  // Share sheet on the phone (Save to Files, Print, AirDrop). In a browser the file is downloaded.
  // The temporary file is removed after the share sheet closes.
  function share(bytes, name) {
    var P = G.Capacitor && G.Capacitor.Plugins;
    var file = String(name || "endoscopy-report").replace(/[^\w.-]+/g, "-").replace(/\.pdf$/i, "") + ".pdf";
    if (P && P.Filesystem && P.Filesystem.writeFile && P.Share && P.Share.share) {
      return P.Filesystem.writeFile({ path: file, data: b64(bytes), directory: "CACHE" })
        .then(function () { return P.Filesystem.getUri({ path: file, directory: "CACHE" }); })
        .then(function (r) { return P.Share.share({ title: "Endoscopy report", files: [r.uri], dialogTitle: "Save PDF / Print / Share" }); })
        .then(function (x) { cleanup(file); return x; }, function (e) { cleanup(file); throw e; });
    }
    var blob = new G.Blob([bytes], { type: "application/pdf" }), url = G.URL.createObjectURL(blob);
    var a = G.document.createElement("a"); a.href = url; a.download = file; G.document.body.appendChild(a); a.click(); a.remove();
    G.setTimeout(function () { G.URL.revokeObjectURL(url); }, 30000);
    return Promise.resolve({ downloaded: true });
  }
  function cleanup(file) { try { var P = G.Capacitor.Plugins; if (P.Filesystem.deleteFile) P.Filesystem.deleteFile({ path: file, directory: "CACHE" }).catch(function () {}); } catch (e) {} }
  // A file name with no patient details in it.
  function fileName(r) { return "endoscopy-" + (r.procedure === "colon" ? "colonoscopy" : "ogd") + "-" + String(r.caseId).slice(1, 7) + "-r" + r.revision; }

  G.ENDOREPORT_PDF = { load: loadJsPdf, build: build, bytesOf: bytesOf, share: share, fileName: fileName, _clean: clean };
})(typeof window !== "undefined" ? window : this);
