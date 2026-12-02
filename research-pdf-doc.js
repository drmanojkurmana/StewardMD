/* StewardMD - ResearchMD Pure-ES5 Multi-Page PDF Document Generator
 * Produces valid PDF 1.4 files (A4, Helvetica / Helvetica-Bold, inline bold,
 * wrapped paragraphs, markdown & structured tables with proportional column widths,
 * optional JPEG figure XObjects, page headers, and "Page X of Y" footers)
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

  function stripMdBold(s) {
    return String(s == null ? "" : s).replace(/\*\*([^*]+)\*\*/g, "$1");
  }

  function pdfEsc(s) {
    return asciiSafe(s)
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  /* Approximate average character width in Helvetica (points) for wrapping. */
  function maxCharsForWidth(widthPt, fontSize, isBold) {
    var avg = fontSize * (isBold ? 0.56 : 0.50);
    return Math.max(12, Math.floor(widthPt / avg));
  }

  /* Split a single line into inline { text, bold } runs preserving **bold** spans. */
  function parseInlineRuns(line) {
    var s = asciiSafe(line);
    var out = [];
    var re = /\*\*([^*\n]+?)\*\*/g;
    var last = 0;
    var m;
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) {
        out.push({ text: s.slice(last, m.index), bold: false });
      }
      if (m[1]) out.push({ text: m[1], bold: true });
      last = re.lastIndex;
    }
    if (last < s.length) {
      out.push({ text: s.slice(last), bold: false });
    }
    if (!out.length) out.push({ text: "", bold: false });
    return out;
  }

  /* Estimate rendered width of a string in Helvetica (regular or bold). */
  function estWidthPt(str, fontSize, isBold) {
    var s = String(str || "");
    var w = 0;
    var scale = fontSize / 1000;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var c = ch.charCodeAt(0);
      var adv = isBold ? 575 : 520;
      if (ch === " ") adv = 278;
      else if (ch === "i" || ch === "l" || ch === "I" || ch === "." || ch === "," || ch === ":" || ch === ";" || ch === "|" || ch === "'" || ch === "!") adv = isBold ? 290 : 260;
      else if (ch === "f" || ch === "t" || ch === "r" || ch === "j" || ch === "-" || ch === "(" || ch === ")" || ch === "[" || ch === "]") adv = isBold ? 370 : 340;
      else if (ch === "m" || ch === "w" || ch === "M" || ch === "W" || ch === "%") adv = isBold ? 880 : 810;
      else if (c >= 65 && c <= 90) adv = isBold ? 710 : 660;
      else if (c >= 48 && c <= 57) adv = 556;
      w += adv * scale;
    }
    return w;
  }

  /* Wrap a line with mixed **bold** segments into array of lines of runs. */
  function wrapStyledLine(line, widthPt, fontSize) {
    var runs = parseInlineRuns(line);
    var tokens = [];
    for (var r = 0; r < runs.length; r++) {
      var run = runs[r];
      var parts = run.text.split(/(\s+)/);
      for (var p = 0; p < parts.length; p++) {
        var tok = parts[p];
        if (!tok) continue;
        if (/^\s+$/.test(tok)) {
          tokens.push({ text: " ", bold: run.bold, isSpace: true });
        } else {
          tokens.push({ text: tok, bold: run.bold, isSpace: false });
        }
      }
    }
    var lines = [];
    var cur = [];
    var curW = 0;
    for (var ti = 0; ti < tokens.length; ti++) {
      var t = tokens[ti];
      if (t.isSpace && !cur.length) continue;
      var tw = estWidthPt(t.text, fontSize, t.bold);
      if (cur.length && curW + tw > widthPt && !t.isSpace) {
        while (cur.length && cur[cur.length - 1].isSpace) cur.pop();
        if (cur.length) lines.push(mergeRuns(cur));
        cur = [t];
        curW = tw;
      } else {
        if (!t.isSpace && tw > widthPt && !cur.length) {
          var maxC = maxCharsForWidth(widthPt, fontSize, t.bold);
          var rem = t.text;
          while (rem.length > maxC) {
            lines.push([{ text: rem.slice(0, maxC), bold: t.bold }]);
            rem = rem.slice(maxC);
          }
          if (rem) {
            cur = [{ text: rem, bold: t.bold, isSpace: false }];
            curW = estWidthPt(rem, fontSize, t.bold);
          }
        } else {
          cur.push(t);
          curW += tw;
        }
      }
    }
    while (cur.length && cur[cur.length - 1].isSpace) cur.pop();
    if (cur.length) lines.push(mergeRuns(cur));
    return lines;
  }

  function mergeRuns(toks) {
    var merged = [];
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i];
      var b = !!tk.bold;
      if (merged.length && merged[merged.length - 1].bold === b) {
        merged[merged.length - 1].text += tk.text;
      } else {
        merged.push({ text: tk.text, bold: b });
      }
    }
    return merged;
  }

  function wrapLines(text, widthPt, fontSize, isBold) {
    var maxC = maxCharsForWidth(widthPt, fontSize, isBold);
    var paras = asciiSafe(stripMdBold(text)).split("\n");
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

  function strBytes(str) {
    var arr = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xFF;
    }
    return arr;
  }

  function concatUint8(chunks) {
    var total = 0;
    for (var i = 0; i < chunks.length; i++) total += chunks[i].length;
    var out = new Uint8Array(total);
    var off = 0;
    for (var j = 0; j < chunks.length; j++) {
      out.set(chunks[j], off);
      off += chunks[j].length;
    }
    return out;
  }

  function isPipeTableRow(line) {
    var s = String(line || "").trim();
    return s.indexOf("|") >= 0 && s.split("|").length >= 3;
  }

  function isPipeSepRow(line) {
    var s = String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "");
    if (!s || s.indexOf("-") < 0) return false;
    return /^[|\s:-]+$/.test(s);
  }

  function parsePipeCells(line) {
    var s = String(line || "").trim();
    if (s.charAt(0) === "|") s = s.slice(1);
    if (s.charAt(s.length - 1) === "|") s = s.slice(0, -1);
    return s.split("|").map(function (c) { return stripMdBold(c).trim(); });
  }

  function computeColWidths(headers, rows, totalW) {
    var cols = headers.length || (rows[0] ? rows[0].length : 0);
    if (!cols) return [];
    var weights = [];
    var sumW = 0;
    for (var c = 0; c < cols; c++) {
      var mx = String(headers[c] || "").length;
      for (var r = 0; r < rows.length; r++) {
        var cellLen = String((rows[r] && rows[r][c]) || "").length;
        if (cellLen > mx) mx = cellLen;
      }
      var wt = Math.max(7, Math.min(34, mx));
      if (c === 0) wt = Math.max(wt, 18);
      weights.push(wt);
      sumW += wt;
    }
    return weights.map(function (wt) { return (wt / sumW) * totalW; });
  }

  function buildPdfBytes(title, sections, extras) {
    extras = extras || {};
    var pageW = 595.28;
    var marginL = 54;
    var marginR = 54;
    var topY = 780;
    var bottomY = 58;
    var contentW = pageW - marginL - marginR;

    var pages = [];
    var pageImgRefs = [];
    var curOps = [];
    var curImgs = {};
    var y = topY;

    var imgObjs = [];
    var imgCounter = 0;

    function newPage() {
      if (curOps.length) {
        pages.push(curOps);
        pageImgRefs.push(curImgs);
      }
      curOps = [];
      curImgs = {};
      y = topY;
    }

    function ensureSpace(needPt) {
      if (y - needPt < bottomY) newPage();
    }

    function drawText(x, yPos, txt, fontKey, size, r, g, b) {
      var col = (r != null) ? (r.toFixed(2) + " " + g.toFixed(2) + " " + b.toFixed(2) + " rg ") : "0.07 0.11 0.27 rg ";
      curOps.push("BT /" + fontKey + " " + size + " Tf " + col + x.toFixed(2) + " " + yPos.toFixed(2) + " Td (" + pdfEsc(txt) + ") Tj ET");
    }

    function drawStyledLine(x, yPos, runs, size, r, g, b) {
      var col = (r != null) ? (r.toFixed(2) + " " + g.toFixed(2) + " " + b.toFixed(2) + " rg ") : "0.12 0.16 0.23 rg ";
      var cmds = ["BT " + col + x.toFixed(2) + " " + yPos.toFixed(2) + " Td"];
      for (var i = 0; i < runs.length; i++) {
        var fk = runs[i].bold ? "F2" : "F1";
        cmds.push("/" + fk + " " + size + " Tf (" + pdfEsc(runs[i].text) + ") Tj");
      }
      cmds.push("ET");
      curOps.push(cmds.join(" "));
    }

    function drawRect(x, yPos, w, h, fillRgb, strokeRgb) {
      var op = "";
      if (fillRgb) op += fillRgb + " rg " + x.toFixed(2) + " " + yPos.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re f ";
      if (strokeRgb) op += "0.5 w " + strokeRgb + " RG " + x.toFixed(2) + " " + yPos.toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re S ";
      if (op) curOps.push(op);
    }

    // Document Title Block
    var titleText = asciiSafe(stripMdBold(title || "ResearchMD Document")).trim();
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

    function addHeading(heading, sizePt) {
      var sz = sizePt || 12;
      var hLines = wrapLines(heading, contentW, sz, true);
      ensureSpace(hLines.length * (sz + 4) + 26);
      y -= 4;
      for (var i = 0; i < hLines.length; i++) {
        drawText(marginL, y, hLines[i], "F2", sz, 0.07, 0.11, 0.27);
        y -= (sz + 4);
      }
      y -= 2;
    }

    function addStyledParagraph(text, indentPt) {
      var ix = indentPt || 0;
      var raw = String(text || "").replace(/\s+/g, " ").trim();
      if (!raw) return;
      var lines = wrapStyledLine(raw, contentW - ix, 10.5);
      for (var i = 0; i < lines.length; i++) {
        ensureSpace(15);
        drawStyledLine(marginL + ix, y, lines[i], 10.5, 0.12, 0.16, 0.23);
        y -= 14.5;
      }
      y -= 5;
    }

    var tblCounter = 1;
    function addTable(tbl, explicitNo) {
      var headers = (tbl && Array.isArray(tbl.headers)) ? tbl.headers : [];
      var rows = (tbl && Array.isArray(tbl.rows)) ? tbl.rows : [];
      var cols = headers.length || (rows[0] ? rows[0].length : 0);
      if (!cols) return;
      var colWidths = computeColWidths(headers, rows, contentW);
      var tblNo = explicitNo || tblCounter++;
      if (tbl.caption) {
        var capClean = stripMdBold(tbl.caption).trim();
        var hasPrefix = /^Table\s+\d+\b/i.test(capClean);
        ensureSpace(40);
        addStyledParagraph("**" + (hasPrefix ? capClean : ("Table " + tblNo + ". " + capClean)) + "**", 0);
      }
      function measureRow(cells, isHdr) {
        var wrappedCols = [];
        var maxL = 1;
        for (var c = 0; c < cols; c++) {
          var cw = Math.max(24, (colWidths[c] || (contentW / cols)) - 8);
          var wl = wrapLines(cells[c] != null ? String(cells[c]) : "", cw, 8.2, isHdr);
          if (!wl.length) wl = [""];
          wrappedCols.push(wl);
          if (wl.length > maxL) maxL = wl.length;
        }
        return { wrappedCols: wrappedCols, rowH: Math.max(16, maxL * 10.5 + 6) };
      }
      function drawMeasuredRow(mRow, isHdr) {
        var boxY = y - mRow.rowH + 10;
        drawRect(marginL, boxY, contentW, mRow.rowH, isHdr ? "0.94 0.96 0.98" : null, "0.80 0.84 0.88");
        var cx = marginL;
        for (var c2 = 0; c2 < cols; c2++) {
          var lines = mRow.wrappedCols[c2];
          for (var l = 0; l < lines.length; l++) {
            drawText(cx + 4, y - l * 10.5, lines[l], isHdr ? "F2" : "F1", 8.2, 0.07, 0.11, 0.27);
          }
          cx += colWidths[c2];
        }
        y -= mRow.rowH;
      }
      var hdrMeasured = headers.length ? measureRow(headers, true) : null;
      if (hdrMeasured) {
        ensureSpace(hdrMeasured.rowH + 22);
        drawMeasuredRow(hdrMeasured, true);
      }
      for (var r = 0; r < rows.length; r++) {
        var rm = measureRow(rows[r] || [], false);
        if (y - (rm.rowH + 4) < bottomY) {
          newPage();
          if (hdrMeasured) {
            drawMeasuredRow(hdrMeasured, true);
          }
        }
        drawMeasuredRow(rm, false);
      }
      y -= 10;
    }

    function addParagraph(body) {
      var rawLines = asciiSafe(body).split("\n");
      var paraBuf = [];
      function flushPara() {
        if (!paraBuf.length) return;
        addStyledParagraph(paraBuf.join(" "), 0);
        paraBuf = [];
      }
      var i = 0;
      while (i < rawLines.length) {
        var ln = rawLines[i].trim();
        if (!ln) {
          flushPara();
          i++;
          continue;
        }
        // Detect Markdown pipe table (header row + separator row)
        if (isPipeTableRow(ln) && i + 1 < rawLines.length && isPipeSepRow(rawLines[i + 1])) {
          var capTxt = "";
          if (paraBuf.length === 1 && /^\*?\*?Table\s+\d+/i.test(stripMdBold(paraBuf[0]))) {
            capTxt = paraBuf.pop();
          }
          flushPara();
          var headers = parsePipeCells(ln);
          i += 2;
          var tRows = [];
          while (i < rawLines.length && isPipeTableRow(rawLines[i])) {
            if (!isPipeSepRow(rawLines[i])) tRows.push(parsePipeCells(rawLines[i]));
            i++;
          }
          addTable({ caption: capTxt, headers: headers, rows: tRows });
          continue;
        }
        // Markdown subheadings (## or ###)
        var hm = ln.match(/^#{2,4}\s+(.+)$/);
        if (hm) {
          flushPara();
          addHeading(hm[1], 10.8);
          i++;
          continue;
        }
        // Bullet item
        var bm = ln.match(/^[-*]\s+(.+)$/);
        if (bm) {
          flushPara();
          addStyledParagraph("- " + bm[1], 10);
          i++;
          continue;
        }
        paraBuf.push(ln);
        i++;
      }
      flushPara();
    }

    function addFigure(fig, figNo) {
      var cap = "Figure " + figNo + ". " + ((fig && fig.caption) || "Study figure.");
      if (fig && fig.jpegBytes && fig.jpegBytes.length && fig.width > 0 && fig.height > 0) {
        var maxW = Math.min(contentW, 450);
        var drawW = maxW;
        var drawH = drawW * (fig.height / fig.width);
        if (drawH > 330) {
          drawH = 330;
          drawW = drawH * (fig.width / fig.height);
        }
        var capLines = wrapStyledLine(cap, contentW, 9.5);
        var needPt = drawH + capLines.length * 13 + 22;
        ensureSpace(needPt);
        var imgX = marginL + (contentW - drawW) / 2;
        var imgY = y - drawH + 8;
        imgCounter++;
        var imName = "Im" + imgCounter;
        imgObjs.push({ name: imName, width: Math.round(fig.jpegWidth || fig.width), height: Math.round(fig.jpegHeight || fig.height), jpegBytes: fig.jpegBytes });
        curImgs[imName] = true;
        drawRect(imgX - 1, imgY - 1, drawW + 2, drawH + 2, "1.00 1.00 1.00", "0.85 0.88 0.92");
        curOps.push("q " + drawW.toFixed(2) + " 0 0 " + drawH.toFixed(2) + " " + imgX.toFixed(2) + " " + imgY.toFixed(2) + " cm /" + imName + " Do Q");
        y = imgY - 12;
        for (var cl = 0; cl < capLines.length; cl++) {
          drawStyledLine(marginL, y, capLines[cl], 9.5, 0.25, 0.30, 0.38);
          y -= 13;
        }
        y -= 8;
      } else {
        addStyledParagraph(cap, 0);
      }
    }

    var secs = Array.isArray(sections) ? sections : [];
    for (var s = 0; s < secs.length; s++) {
      var sec = secs[s];
      if (!sec) continue;
      if (sec.heading) addHeading(sec.heading);
      if (sec.text) addParagraph(sec.text);
      if (sec.table) addTable(sec.table);
    }

    var extraTables = Array.isArray(extras.tables) ? extras.tables : [];
    if (extraTables.length) {
      addHeading("Tables");
      for (var ti = 0; ti < extraTables.length; ti++) {
        addTable(extraTables[ti]);
      }
    }

    var extraFigs = Array.isArray(extras.figures) ? extras.figures : [];
    if (extraFigs.length) {
      addHeading("Figures and Legends");
      for (var fi = 0; fi < extraFigs.length; fi++) {
        addFigure(extraFigs[fi], fi + 1);
      }
    }

    if (Array.isArray(extras.references) && extras.references.length) {
      addHeading("References");
      for (var ri = 0; ri < extras.references.length; ri++) {
        addStyledParagraph((ri + 1) + ". " + String(extras.references[ri] || ""), 0);
      }
    }

    if (extras.disclosure) {
      addHeading("AI Use Disclosure");
      addParagraph(extras.disclosure);
    }

    if (curOps.length) {
      pages.push(curOps);
      pageImgRefs.push(curImgs);
    }
    if (!pages.length) {
      pages.push(["BT /F1 11 Tf 0.1 0.1 0.1 rg 54 780 Td (" + pdfEsc(titleText) + ") Tj ET"]);
      pageImgRefs.push({});
    }

    // Running header (p>=2) and "Page X of Y" footer on EVERY page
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

    // Assemble PDF 1.4 objects (binary-safe chunks for optional JPEG XObjects)
    var objs = [];
    var pageObjIds = [];
    var nextId = 5;
    var imgObjIdByName = {};
    for (var ii = 0; ii < imgObjs.length; ii++) {
      var im = imgObjs[ii];
      var imId = nextId++;
      imgObjIdByName[im.name] = imId;
      objs.push({
        id: imId,
        head: "<< /Type /XObject /Subtype /Image /Width " + im.width + " /Height " + im.height +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + im.jpegBytes.length + " >>\nstream\n",
        bin: im.jpegBytes,
        tail: "\nendstream"
      });
    }
    for (var pi = 0; pi < pages.length; pi++) {
      var pageObjId = nextId++;
      var contentObjId = nextId++;
      pageObjIds.push(pageObjId);
      var streamStr = pages[pi].join("\n");
      var imMap = pageImgRefs[pi] || {};
      var imKeys = Object.keys(imMap);
      var xobjRes = "";
      if (imKeys.length) {
        xobjRes = " /XObject << " + imKeys.map(function (k) { return "/" + k + " " + imgObjIdByName[k] + " 0 R"; }).join(" ") + " >>";
      }
      objs.push({ id: pageObjId, body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + xobjRes + " >> /Contents " + contentObjId + " 0 R >>" });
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

    var chunks = [strBytes("%PDF-1.4\n")];
    var offsets = [0];
    var pos = chunks[0].length;
    for (var oi = 0; oi < allObjs.length; oi++) {
      var obj = allObjs[oi];
      offsets[obj.id] = pos;
      var openB = strBytes(obj.id + " 0 obj\n");
      chunks.push(openB);
      pos += openB.length;
      if (obj.bin) {
        var hB = strBytes(obj.head);
        var tB = strBytes(obj.tail + "\nendobj\n");
        chunks.push(hB, obj.bin, tB);
        pos += hB.length + obj.bin.length + tB.length;
      } else {
        var bB = strBytes(obj.body + "\nendobj\n");
        chunks.push(bB);
        pos += bB.length;
      }
    }
    var xrefPos = pos;
    var xref = ["xref\n0 " + (allObjs.length + 1) + "\n0000000000 65535 f \n"];
    for (var xi = 1; xi <= allObjs.length; xi++) {
      var offStr = String(offsets[xi] || 0);
      while (offStr.length < 10) offStr = "0" + offStr;
      xref.push(offStr + " 00000 n \n");
    }
    xref.push("trailer\n<< /Size " + (allObjs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");
    chunks.push(strBytes(xref.join("")));
    return concatUint8(chunks);
  }

  SMD.pdfFromSections = buildPdfBytes;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { pdfFromSections: buildPdfBytes };
  }
})(typeof window !== "undefined" ? window : globalThis);
