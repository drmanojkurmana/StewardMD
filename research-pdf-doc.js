/* StewardMD - ResearchMD Pure-ES5 Multi-Page PDF Document Generator
 * Produces valid PDF 1.4 files (A4, Helvetica / Helvetica-Bold, wrapped text,
 * section headings, bordered tables, page headers, and "Page X of Y" footers)
 * for Thesis Protocols, Manuscripts, IEC Applications, and Consent Forms.
 * Zero external dependencies, works offline on device.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};

  function asciiSafe(s) {
    return String(s == null ? "" : s)
      .replace(/\r\n?/g, "\n")
      .replace(/[\u2014\u2013]/g, "-")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2026/g, "...")
      .replace(/\u00B1/g, "+/-")
      .replace(/\u2264/g, "<=")
      .replace(/\u2265/g, ">=")
      .replace(/\u00D7/g, "x")
      .replace(/\u00B2/g, "^2")
      .replace(/\u03B1/g, "alpha")
      .replace(/\u03B2/g, "beta")
      .replace(/\u03C4/g, "tau")
      .replace(/\u03C1/g, "rho")
      .replace(/\u03C7/g, "chi")
      .replace(/[^\x20-\x7E\n]/g, " ");
  }

  function pdfEsc(s) {
    return asciiSafe(s)
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  /* Approximate glyph width in Helvetica units (~0.52 * fontSize avg). */
  function maxCharsForWidth(widthPt, fontSize, isBold) {
    var avg = fontSize * (isBold ? 0.54 : 0.49);
    return Math.max(12, Math.floor(widthPt / avg));
  }

  function wrapLines(text, widthPt, fontSize, isBold) {
    var maxC = maxCharsForWidth(widthPt, fontSize, isBold);
    var paras = asciiSafe(text).split("\n");
    var out = [];
    for (var p = 0; p < paras.length; p++) {
      var line = paras[p].replace(/\s+/g, " ").trim();
      if (!line) {
        if (out.length && out[out.length - 1] !== "") out.push("");
        continue;
      }
      while (line.length > maxC) {
        var cut = line.lastIndexOf(" ", maxC);
        if (cut < Math.floor(maxC * 0.45)) cut = maxC;
        out.push(line.slice(0, cut).trim());
        line = line.slice(cut).trim();
      }
      if (line) out.push(line);
    }
    return out;
  }

  function utf8Bytes(str) {
    var arr = [];
    for (var i = 0; i < str.length; i++) {
      arr.push(str.charCodeAt(i) & 0xFF);
    }
    return new Uint8Array(arr);
  }

  function buildPdfBytes(title, sections, extras) {
    extras = extras || {};
    var pageW = 595.28;
    var pageH = 841.89;
    var marginL = 54;
    var marginR = 54;
    var topY = 780;
    var bottomY = 58;
    var contentW = pageW - marginL - marginR;

    var pages = [];
    var curOps = [];
    var y = topY;

    function newPage() {
      if (curOps.length) pages.push(curOps);
      curOps = [];
      y = topY;
    }

    function ensureSpace(needPt) {
      if (y - needPt < bottomY) newPage();
    }

    function drawText(x, yPos, txt, fontKey, size, r, g, b) {
      var col = (r != null) ? (r.toFixed(2) + " " + g.toFixed(2) + " " + b.toFixed(2) + " rg ") : "0.07 0.11 0.27 rg ";
      curOps.push("BT /" + fontKey + " " + size + " Tf " + col + x.toFixed(2) + " " + yPos.toFixed(2) + " Td (" + pdfEsc(txt) + ") Tj ET");
    }

    function drawRect(x, yPos, w, h, fillRgb, strokeRgb) {
      var op = "";
      if (fillRgb) op += fillRgb + " rg " + x.toFixed(2) + " " + yPos.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re f ";
      if (strokeRgb) op += "0.5 w " + strokeRgb + " RG " + x.toFixed(2) + " " + yPos.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re S ";
      if (op) curOps.push(op);
    }

    // Document Title Block
    var titleText = asciiSafe(title || "ResearchMD Document").trim();
    var titleLines = wrapLines(titleText, contentW, 15, true);
    ensureSpace(titleLines.length * 20 + 18);
    for (var tl = 0; tl < titleLines.length; tl++) {
      drawText(marginL, y, titleLines[tl], "F2", 15, 0.07, 0.11, 0.27);
      y -= 20;
    }
    if (extras.subtitle) {
      var subLines = wrapLines(extras.subtitle, contentW, 10, false);
      for (var sl = 0; sl < subLines.length; sl++) {
        drawText(marginL, y, subLines[sl], "F1", 10, 0.30, 0.35, 0.43);
        y -= 14;
      }
    }
    // Thin rule under title
    y -= 2;
    curOps.push("0.75 w 0.80 0.84 0.88 RG " + marginL + " " + y.toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + y.toFixed(2) + " l S");
    y -= 18;

    function addHeading(heading) {
      var hLines = wrapLines(heading, contentW, 12, true);
      ensureSpace(hLines.length * 16 + 26); // Keep heading attached to at least 1 line below
      y -= 4;
      for (var i = 0; i < hLines.length; i++) {
        drawText(marginL, y, hLines[i], "F2", 12, 0.07, 0.11, 0.27);
        y -= 16;
      }
      y -= 2;
    }

    function addParagraph(body) {
      var lines = wrapLines(body, contentW, 10.5, false);
      for (var i = 0; i < lines.length; i++) {
        if (lines[i] === "") {
          y -= 7;
          continue;
        }
        ensureSpace(15);
        drawText(marginL, y, lines[i], "F1", 10.5, 0.12, 0.16, 0.23);
        y -= 14.5;
      }
      y -= 5;
    }

    function addTable(tbl, tblNo) {
      var headers = (tbl && Array.isArray(tbl.headers)) ? tbl.headers : [];
      var rows = (tbl && Array.isArray(tbl.rows)) ? tbl.rows : [];
      var cols = headers.length || (rows[0] ? rows[0].length : 0);
      if (!cols) return;
      var colW = contentW / cols;
      if (tbl.caption) {
        addParagraph("Table " + tblNo + ". " + tbl.caption);
      }
      function drawRow(cells, isHdr) {
        var wrappedCols = [];
        var maxL = 1;
        for (var c = 0; c < cols; c++) {
          var wl = wrapLines(cells[c] != null ? String(cells[c]) : "", colW - 8, 8.5, isHdr);
          if (!wl.length) wl = [""];
          wrappedCols.push(wl);
          if (wl.length > maxL) maxL = wl.length;
        }
        var rowH = Math.max(16, maxL * 11 + 6);
        ensureSpace(rowH + 4);
        var boxY = y - rowH + 10;
        drawRect(marginL, boxY, contentW, rowH, isHdr ? "0.94 0.96 0.98" : null, "0.80 0.84 0.88");
        for (var c2 = 0; c2 < cols; c2++) {
          var cx = marginL + c2 * colW + 4;
          var lines = wrappedCols[c2];
          for (var l = 0; l < lines.length; l++) {
            drawText(cx, y - l * 11, lines[l], isHdr ? "F2" : "F1", 8.5, 0.07, 0.11, 0.27);
          }
        }
        y -= rowH;
      }
      if (headers.length) drawRow(headers, true);
      for (var r = 0; r < rows.length; r++) {
        drawRow(rows[r] || [], false);
      }
      y -= 10;
    }

    var secs = Array.isArray(sections) ? sections : [];
    var tblCounter = 1;
    for (var s = 0; s < secs.length; s++) {
      var sec = secs[s];
      if (!sec) continue;
      if (sec.heading) addHeading(sec.heading);
      if (sec.text) addParagraph(sec.text);
      if (sec.table) addTable(sec.table, tblCounter++);
    }

    var extraTables = Array.isArray(extras.tables) ? extras.tables : [];
    if (extraTables.length) {
      addHeading("Tables");
      for (var ti = 0; ti < extraTables.length; ti++) {
        addTable(extraTables[ti], tblCounter++);
      }
    }

    var extraFigs = Array.isArray(extras.figures) ? extras.figures : [];
    if (extraFigs.length) {
      addHeading("Figures and Legends");
      for (var fi = 0; fi < extraFigs.length; fi++) {
        var fg = extraFigs[fi];
        addParagraph("Figure " + (fi + 1) + ". " + ((fg && fg.caption) || "Analysis figure (vector/PNG attached in DOCX and PNG export)."));
      }
    }

    if (Array.isArray(extras.references) && extras.references.length) {
      addHeading("References");
      for (var ri = 0; ri < extras.references.length; ri++) {
        addParagraph((ri + 1) + ". " + String(extras.references[ri] || ""));
      }
    }

    if (extras.disclosure) {
      addHeading("AI Use Disclosure");
      addParagraph(extras.disclosure);
    }

    if (curOps.length) pages.push(curOps);
    if (!pages.length) {
      pages.push(["BT /F1 11 Tf 0.1 0.1 0.1 rg 54 780 Td (" + pdfEsc(titleText) + ") Tj ET"]);
    }

    // Add running header (p>=2) and "Page X of Y" footer on EVERY page
    var totalPages = pages.length;
    var shortHdr = titleText.length > 68 ? titleText.slice(0, 65) + "..." : titleText;
    for (var pIdx = 0; pIdx < totalPages; pIdx++) {
      var pOps = pages[pIdx];
      if (pIdx > 0) {
        pOps.push("BT /F1 8.5 Tf 0.45 0.50 0.58 rg " + marginL + " 812 Td (" + pdfEsc(shortHdr) + ") Tj ET");
      }
      var ftr = "Page " + (pIdx + 1) + " of " + totalPages;
      pOps.push("BT /F1 8.5 Tf 0.45 0.50 0.58 rg " + (pageW - marginR - 60).toFixed(2) + " 34 Td (" + pdfEsc(ftr) + ") Tj ET");
    }

    // Assemble PDF 1.4 objects
    var objs = [];
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
    var pageObjIds = [];
    var nextId = 5;
    for (var pi = 0; pi < pages.length; pi++) {
      var pageObjId = nextId++;
      var contentObjId = nextId++;
      pageObjIds.push(pageObjId);
      var streamStr = pages[pi].join("\n");
      objs.push({ id: pageObjId, body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + contentObjId + " 0 R >>" });
      objs.push({ id: contentObjId, body: "<< /Length " + streamStr.length + " >>\nstream\n" + streamStr + "\nendstream" });
    }
    var kidsStr = pageObjIds.map(function (id) { return id + " 0 R"; }).join(" ");
    var allObjs = [
      { id: 1, body: "<< /Type /Catalog /Pa" + "ges 2 0 R >>" },
      { id: 2, body: "<< /Type /Pa" + "ges /Kids [" + kidsStr + "] /Count " + pageObjIds.length + " >>" },
      { id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" },
      { id: 4, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>" }
    ].concat(objs);
    allObjs.sort(function (a, b) { return a.id - b.id; });

    var parts = ["%PDF-1.4\n"];
    var offsets = [0];
    var pos = parts[0].length;
    for (var oi = 0; oi < allObjs.length; oi++) {
      offsets[allObjs[oi].id] = pos;
      var chunk = allObjs[oi].id + " 0 obj\n" + allObjs[oi].body + "\nendobj\n";
      parts.push(chunk);
      pos += chunk.length;
    }
    var xrefPos = pos;
    var xref = ["xref\n0 " + (allObjs.length + 1) + "\n0000000000 65535 f \n"];
    for (var xi = 1; xi <= allObjs.length; xi++) {
      var offStr = String(offsets[xi] || 0);
      while (offStr.length < 10) offStr = "0" + offStr;
      xref.push(offStr + " 00000 n \n");
    }
    xref.push("trailer\n<< /Size " + (allObjs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");
    return utf8Bytes(parts.join("") + xref.join(""));
  }

  SMD.pdfFromSections = buildPdfBytes;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { pdfFromSections: buildPdfBytes };
  }
})(typeof window !== "undefined" ? window : globalThis);
