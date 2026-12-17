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

  var _cachedKannadaBytes = null;
  var _cachedKannadaPromise = null;

  function setKannadaFontBytes(bytes) {
    if (bytes && bytes.length) {
      _cachedKannadaBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    }
  }

  function ensureKannadaFontBytes() {
    if (_cachedKannadaBytes) return Promise.resolve(_cachedKannadaBytes);
    if (_cachedKannadaPromise) return _cachedKannadaPromise;
    if (typeof G !== "undefined" && G.__SMD_KANNADA_TTF__) {
      setKannadaFontBytes(G.__SMD_KANNADA_TTF__);
      if (_cachedKannadaBytes) return Promise.resolve(_cachedKannadaBytes);
    }
    try {
      if (typeof require === "function" && typeof __dirname === "string") {
        var nfs = require("fs");
        var npath = require("path");
        var fpath = npath.join(__dirname, "assets", "fonts", "NotoSansKannada-Regular.ttf");
        if (nfs.existsSync(fpath)) {
          setKannadaFontBytes(nfs.readFileSync(fpath));
          return Promise.resolve(_cachedKannadaBytes);
        }
      }
    } catch (eFs) {}
    if (typeof G.fetch === "function") {
      _cachedKannadaPromise = G.fetch("/assets/fonts/NotoSansKannada-Regular.ttf").then(function (resp) {
        if (!resp || !resp.ok) return null;
        return resp.arrayBuffer();
      }).then(function (buf) {
        if (buf && buf.byteLength) setKannadaFontBytes(new Uint8Array(buf));
        return _cachedKannadaBytes;
      }).catch(function () { return null; });
      return _cachedKannadaPromise;
    }
    return Promise.resolve(null);
  }

  function tryLoadKannadaSync() {
    if (_cachedKannadaBytes) return _cachedKannadaBytes;
    if (typeof G !== "undefined" && G.__SMD_KANNADA_TTF__) {
      setKannadaFontBytes(G.__SMD_KANNADA_TTF__);
      return _cachedKannadaBytes;
    }
    try {
      if (typeof require === "function" && typeof __dirname === "string") {
        var nfs = require("fs");
        var npath = require("path");
        var fpath = npath.join(__dirname, "assets", "fonts", "NotoSansKannada-Regular.ttf");
        if (nfs.existsSync(fpath)) {
          setKannadaFontBytes(nfs.readFileSync(fpath));
          return _cachedKannadaBytes;
        }
      }
    } catch (eFs2) {}
    return null;
  }

  function parseTtfForPdf(rawBytes) {
    if (!rawBytes || rawBytes.length < 64) return null;
    var u8 = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    function u16(o) { return ((u8[o] << 8) | u8[o + 1]) >>> 0; }
    function i16(o) { var v = u16(o); return v >= 0x8000 ? v - 0x10000 : v; }
    function u32(o) { return (((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0); }
    var nTbl = u16(4);
    var tbls = {};
    for (var ti = 0; ti < nTbl; ti++) {
      var off = 12 + ti * 16;
      var tag = String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);
      tbls[tag] = { offset: u32(off + 8), len: u32(off + 12) };
    }
    if (!tbls.head || !tbls.hhea || !tbls.maxp || !tbls.hmtx || !tbls.cmap) return null;
    var upem = u16(tbls.head.offset + 18) || 1000;
    var bbox = [
      Math.round(i16(tbls.head.offset + 36) * 1000 / upem),
      Math.round(i16(tbls.head.offset + 38) * 1000 / upem),
      Math.round(i16(tbls.head.offset + 40) * 1000 / upem),
      Math.round(i16(tbls.head.offset + 42) * 1000 / upem)
    ];
    var asc = Math.round(i16(tbls.hhea.offset + 4) * 1000 / upem);
    var desc = Math.round(i16(tbls.hhea.offset + 6) * 1000 / upem);
    var nhm = u16(tbls.hhea.offset + 34);
    var nGlyphs = u16(tbls.maxp.offset + 4);
    var cmapOff = tbls.cmap.offset;
    var nSub = u16(cmapOff + 2);
    var fmt4Off = 0;
    for (var si = 0; si < nSub; si++) {
      var sOff = cmapOff + 4 + si * 8;
      var pid = u16(sOff);
      var eid = u16(sOff + 2);
      var subOff = cmapOff + u32(sOff + 4);
      var fmt = u16(subOff);
      if (fmt === 4 && ((pid === 3 && eid === 1) || (pid === 0 && eid === 3))) {
        fmt4Off = subOff;
        if (pid === 3 && eid === 1) break;
      }
    }
    if (!fmt4Off) return null;
    var segCount = u16(fmt4Off + 6) >>> 1;
    var endOff = fmt4Off + 14;
    var startOff = endOff + segCount * 2 + 2;
    var deltaOff = startOff + segCount * 2;
    var rangeOff = deltaOff + segCount * 2;
    var glyphMap = {};
    for (var sg = 0; sg < segCount; sg++) {
      var sc = u16(startOff + sg * 2);
      var ec = u16(endOff + sg * 2);
      if (sc === 0xFFFF && ec === 0xFFFF) continue;
      var dl = i16(deltaOff + sg * 2);
      var ro = u16(rangeOff + sg * 2);
      for (var cp = sc; cp <= ec; cp++) {
        if (cp < 0x0C80 || cp > 0x0CFF) continue;
        var gid = 0;
        if (ro === 0) {
          gid = (cp + dl) & 0xFFFF;
        } else {
          var gAddr = (rangeOff + sg * 2) + ro + (cp - sc) * 2;
          if (gAddr + 1 < u8.length) {
            gid = u16(gAddr);
            if (gid !== 0) gid = (gid + dl) & 0xFFFF;
          }
        }
        if (gid > 0 && gid < nGlyphs) glyphMap[cp] = gid;
      }
    }
    function gidWidth1000(gid) {
      var idx = gid < nhm ? gid : (nhm - 1);
      if (idx < 0) return 600;
      var aw = u16(tbls.hmtx.offset + idx * 4);
      return Math.round(aw * 1000 / upem);
    }
    return {
      u8: u8,
      asc: asc,
      desc: desc,
      bbox: bbox,
      charToGid: function (cp) { return glyphMap[cp] || 0; },
      gidWidth1000: gidWidth1000
    };
  }

  function hex4(n) {
    var s = Number(n || 0).toString(16).toUpperCase();
    while (s.length < 4) s = "0" + s;
    return s;
  }

  function buildToUnicodeStream(gidToCp) {
    var gids = Object.keys(gidToCp).map(function (k) { return parseInt(k, 10); }).sort(function (a, b) { return a - b; });
    var lines = [
      "/CIDInit /ProcSet findresource begin",
      "12 dict begin",
      "begincmap",
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
      "/CMapName /Adobe-Identity-UCS def",
      "/CMapType 2 def",
      "1 begincodespacerange",
      "<0000> <FFFF>",
      "endcodespacerange"
    ];
    for (var bi = 0; bi < gids.length; bi += 100) {
      var chunk = gids.slice(bi, bi + 100);
      lines.push(chunk.length + " beginbfchar");
      for (var cj = 0; cj < chunk.length; cj++) {
        var g = chunk[cj];
        lines.push("<" + hex4(g) + "> <" + hex4(gidToCp[g]) + ">");
      }
      lines.push("endbfchar");
    }
    lines.push("endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end");
    return lines.join("\n");
  }

  function asciiSafe(s) {
    var txt = String(s == null ? "" : s)
      .replace(/\r\n?/g, "\n")
      .replace(/[\u2014\u2013\u2212]/g, "-")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2022\u00B7]/g, "-")
      .replace(/\u2295/g, "+")
      .replace(/\u25EF/g, "o")
      .replace(/\u2026/g, "...")
      .replace(/\u2260/g, "!=")
      .replace(/\u2248/g, "~")
      .replace(/\u2192/g, "->")
      .replace(/\u2190/g, "<-")
      .replace(/\u00B3/g, "^3")
      .replace(/[\u00B5\u03BC]/g, "u")
      .replace(/\u00B0/g, " deg")
      .replace(/\u2030/g, " per mille")
      .replace(/\u03B1/g, "alpha")
      .replace(/\u03B2/g, "beta")
      .replace(/\u03B3/g, "gamma")
      .replace(/\u03B4/g, "delta")
      .replace(/\u03BB/g, "lambda")
      .replace(/\u03BA/g, "kappa")
      .replace(/\u03C3/g, "sigma")
      .replace(/\u0394/g, "Delta")
      .replace(/\u03C4/g, "tau")
      .replace(/\u03C1/g, "rho")
      .replace(/\u03C7/g, "chi")
      .replace(/\u00DF/g, "ss")
      .replace(/\u00E6/g, "ae")
      .replace(/\u00C6/g, "AE")
      .replace(/\u00F8/g, "o")
      .replace(/\u00D8/g, "O")
      .replace(/\u0142/g, "l")
      .replace(/\u0141/g, "L");
    if (typeof txt.normalize === "function") {
      txt = txt.normalize("NFKD").replace(/[\u0300-\u036F]/g, "");
    }
    txt = txt
      .replace(/\s*\+\/-\s*/g, " \u00B1 ")
      .replace(/>=/g, "\u2265")
      .replace(/<=/g, "\u2264")
      .replace(/\btau\^?2\b/g, "\u03C4\u00B2")
      .replace(/\bI\^?2\b/g, "I\u00B2")
      .replace(/\bkg\/m\^?2\b/g, "kg/m\u00B2")
      .replace(/\bm\^?2\b/g, "m\u00B2")
      .replace(/(\d+(?:\.\d+)?)\s*x\s*(ULN)\b/g, "$1 \u00D7 $2");
    return txt.replace(/[^\x20-\x7E\u00B0\u00B1\u00B2\u00B5\u00D7\u2264\u2265\u03C4\u0C80-\u0CFF\n]/g, " ");
  }

  function stripMdBold(s) {
    return String(s == null ? "" : s)
      .replace(/\*\*\*([^*]+?)\*\*\*/g, "$1")
      .replace(/\*\*([^*]+?)\*\*/g, "$1")
      .replace(/\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*/g, "$1")
      .replace(/\*\*/g, "");
  }

  function pdfEsc(s) {
    return asciiSafe(s)
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)")
      .replace(/\u00B0/g, "\\260")
      .replace(/\u00B1/g, "\\261")
      .replace(/\u00B2/g, "\\262")
      .replace(/\u00B5/g, "\\265")
      .replace(/\u00D7/g, "\\327");
  }

  /* Approximate average character width in Helvetica (points) for wrapping. */
  function maxCharsForWidth(widthPt, fontSize, isBold) {
    var avg = fontSize * (isBold ? 0.56 : 0.50);
    return Math.max(12, Math.floor(widthPt / avg));
  }

  /* Split a single line into inline { text, bold, italic } runs preserving ***bi***, **bold**, and *italic* spans. */
  function parseInlineRuns(line) {
    var s = asciiSafe(line);
    var out = [];
    var re = /\*\*\*([^*\n]+?)\*\*\*|\*\*([^*\n]+?)\*\*|\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*/g;
    var last = 0;
    var m;
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) {
        out.push({ text: s.slice(last, m.index).replace(/\*\*/g, ""), bold: false, italic: false });
      }
      if (m[1]) out.push({ text: m[1], bold: true, italic: true });
      else if (m[2]) out.push({ text: m[2], bold: true, italic: false });
      else if (m[3]) out.push({ text: m[3], bold: false, italic: true });
      last = re.lastIndex;
    }
    if (last < s.length) {
      out.push({ text: s.slice(last).replace(/\*\*/g, ""), bold: false, italic: false });
    }
    if (!out.length) out.push({ text: "", bold: false, italic: false });
    return out;
  }

  /* Estimate rendered width of a string in Helvetica (regular, bold, or oblique). */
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
      else if (c >= 0x0C80 && c <= 0x0CFF) adv = 760;
      w += adv * scale;
    }
    return w;
  }

  /* Wrap a line with mixed **bold** / *italic* segments into array of lines of runs. */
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
          tokens.push({ text: " ", bold: run.bold, italic: !!run.italic, isSpace: true });
        } else {
          tokens.push({ text: tok, bold: run.bold, italic: !!run.italic, isSpace: false });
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
            lines.push([{ text: rem.slice(0, maxC), bold: t.bold, italic: t.italic }]);
            rem = rem.slice(maxC);
          }
          if (rem) {
            cur = [{ text: rem, bold: t.bold, italic: t.italic, isSpace: false }];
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
      var it = !!tk.italic;
      if (merged.length && merged[merged.length - 1].bold === b && !!merged[merged.length - 1].italic === it) {
        merged[merged.length - 1].text += tk.text;
      } else {
        merged.push({ text: tk.text, bold: b, italic: it });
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
        if (cut < Math.floor(maxC * 0.45)) {
          var uCut = line.lastIndexOf("_", maxC);
          cut = (uCut >= Math.floor(maxC * 0.35)) ? (uCut + 1) : maxC;
        }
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

  function computeColWidths(headers, rows, totalW, preferredWeights) {
    var cols = headers.length || (rows[0] ? rows[0].length : 0);
    if (!cols) return [];
    var weights = [];
    var sumW = 0;
    var c;
    if (Array.isArray(preferredWeights) && preferredWeights.length === cols) {
      for (c = 0; c < cols; c++) {
        var pw = Number(preferredWeights[c]);
        var wVal = (isFinite(pw) && pw > 0) ? pw : 10;
        weights.push(wVal);
        sumW += wVal;
      }
      if (sumW > 0) return weights.map(function (wt) { return (wt / sumW) * totalW; });
    }
    for (c = 0; c < cols; c++) {
      var mx = String(headers[c] || "").length;
      for (var r = 0; r < rows.length; r++) {
        var cellLen = String((rows[r] && rows[r][c]) || "").length;
        if (cellLen > mx) mx = cellLen;
      }
      var wt = Math.max(9, Math.min(34, mx));
      if (c === 0) wt = Math.max(wt, 18);
      weights.push(wt);
      sumW += wt;
    }
    return weights.map(function (wt) { return (wt / sumW) * totalW; });
  }

  function toRoman(num) {
    var n = Math.floor(Number(num) || 0);
    if (n <= 0) return "";
    var vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
    var syms = ["m", "cm", "d", "cd", "c", "xc", "l", "xl", "x", "ix", "v", "iv", "i"];
    var out = "";
    for (var i = 0; i < vals.length; i++) {
      while (n >= vals[i]) { out += syms[i]; n -= vals[i]; }
    }
    return out;
  }

  function buildPdfBytes(title, sections, extras) {
    extras = extras || {};
    var acStyle = (extras.academicStyle && typeof extras.academicStyle === "object") ? extras.academicStyle : {};
    var useTimes = acStyle.fontFamily === "times";
    var pageW = 595.28;
    var marginL = Number(acStyle.marginLeftPt) >= 36 ? Number(acStyle.marginLeftPt) : 54;
    var marginR = Number(acStyle.marginRightPt) >= 36 ? Number(acStyle.marginRightPt) : 54;
    var topY = Number(acStyle.marginTopPt) >= 36 ? Math.max(660, 841.89 - Number(acStyle.marginTopPt)) : 780;
    var bottomY = Number(acStyle.marginBottomPt) >= 36 ? Math.max(48, Math.min(120, Number(acStyle.marginBottomPt))) : 58;
    var contentW = pageW - marginL - marginR;
    var bodySizePt = Number(acStyle.bodySizePt || acStyle.bodyFontSizePt) >= 9 ? Number(acStyle.bodySizePt || acStyle.bodyFontSizePt) : (useTimes ? 11.5 : 11);
    var bodyLineMult = Number(acStyle.lineSpacing) >= 1.0 && Number(acStyle.lineSpacing) <= 2.5 ? Number(acStyle.lineSpacing) : 1.44;

    function fontId(isBold, isItalic, forceTimes) {
      var tm = (forceTimes != null) ? !!forceTimes : useTimes;
      if (tm) return (isBold && isItalic) ? "F8" : (isBold ? "F6" : (isItalic ? "F7" : "F5"));
      return (isBold && isItalic) ? "F4" : (isBold ? "F2" : (isItalic ? "F3" : "F1"));
    }

    var pages = [];
    var pageImgRefs = [];
    var pageMeta = [];
    var secPageTrack = [];
    var curOps = [];
    var curImgs = {};
    var curPageMeta = { isCover: false, isFrontMatter: false, drawDoubleBorder: !!acStyle.doubleBorder, drawBorder: !!acStyle.pageBorder };
    var y = topY;

    var imgObjs = [];
    var imgCounter = 0;

    function extendObj(dst, src) {
      var out = {};
      var k;
      if (dst) for (k in dst) if (Object.prototype.hasOwnProperty.call(dst, k)) out[k] = dst[k];
      if (src) for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
      return out;
    }

    function newPage(nextMeta) {
      if (curOps.length) {
        pages.push(curOps);
        pageImgRefs.push(curImgs);
        pageMeta.push(curPageMeta);
      }
      curOps = [];
      curImgs = {};
      curPageMeta = extendObj({
        isCover: false,
        isFrontMatter: false,
        drawDoubleBorder: !!acStyle.doubleBorder,
        drawBorder: !!acStyle.pageBorder
      }, nextMeta || {});
      y = topY;
    }

    function ensureSpace(needPt) {
      if (y - needPt < bottomY) {
        newPage({ isCover: false, isFrontMatter: curPageMeta.isFrontMatter });
      }
    }

    var knFont = parseTtfForPdf(extras.kannadaFontBytes || tryLoadKannadaSync());
    var usedKannadaGids = {};

    function emitSymbolRuns(rawStr, baseFk, size) {
      var s = asciiSafe(rawStr);
      var parts = s.split(/([\u2264\u2265\u03C4]|[\u0C80-\u0CFF]+)/);
      var out = [];
      for (var pi = 0; pi < parts.length; pi++) {
        var p = parts[pi];
        if (!p) continue;
        if (p === "\u2264") out.push("/F9 " + size + " Tf (\\243) Tj");
        else if (p === "\u2265") out.push("/F9 " + size + " Tf (\\263) Tj");
        else if (p === "\u03C4") out.push("/F9 " + size + " Tf (\\164) Tj");
        else if (/[\u0C80-\u0CFF]/.test(p)) {
          if (knFont) {
            var hexSeq = "";
            for (var ki = 0; ki < p.length; ki++) {
              var cp = p.charCodeAt(ki);
              var gid = knFont.charToGid(cp);
              if (gid) usedKannadaGids[gid] = cp;
              hexSeq += hex4(gid);
            }
            out.push("/F10 " + size + " Tf <" + hexSeq + "> Tj");
          } else {
            out.push("/" + baseFk + " " + size + " Tf ( ) Tj");
          }
        } else {
          out.push("/" + baseFk + " " + size + " Tf (" + pdfEsc(p) + ") Tj");
        }
      }
      return out.join(" ");
    }

    function drawText(x, yPos, txt, fontKey, size, r, g, b) {
      var col = (r != null) ? (r.toFixed(2) + " " + g.toFixed(2) + " " + b.toFixed(2) + " rg ") : "0.07 0.11 0.27 rg ";
      curOps.push("BT " + col + x.toFixed(2) + " " + yPos.toFixed(2) + " Td " + emitSymbolRuns(txt, fontKey, size) + " ET");
    }

    function drawCenteredLines(text, yPos, size, fKey, widthLim, stepPt, r, g, b, isBold) {
      var effW = widthLim * 0.86;
      var lines = wrapLines(text, effW, size, !!isBold);
      var yy = yPos;
      for (var i = 0; i < lines.length; i++) {
        var lw = estWidthPt(lines[i], size, !!isBold);
        var cx = Math.max(marginL, (pageW - lw) / 2);
        drawText(cx, yy, lines[i], fKey, size, r, g, b);
        yy -= stepPt;
      }
      return yy;
    }

    function drawStyledLine(x, yPos, runs, size, r, g, b) {
      var col = (r != null) ? (r.toFixed(2) + " " + g.toFixed(2) + " " + b.toFixed(2) + " rg ") : "0.12 0.16 0.23 rg ";
      var cmds = ["BT " + col + x.toFixed(2) + " " + yPos.toFixed(2) + " Td"];
      for (var i = 0; i < runs.length; i++) {
        var run = runs[i];
        var fk = fontId(run.bold, run.italic);
        cmds.push(emitSymbolRuns(run.text, fk, size));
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

    var titleLinesRaw = asciiSafe(stripMdBold(title || "ResearchMD Document")).trim().split(/\r?\n+/);
    var titleUnique = [];
    for (var tui = 0; tui < titleLinesRaw.length; tui++) {
      var tlClean = titleLinesRaw[tui].trim();
      if (tlClean && titleUnique.indexOf(tlClean) < 0) titleUnique.push(tlClean);
    }
    var titleText = titleUnique.join("\n") || "ResearchMD Document";

    // Optional Academic Cover Page (for PG Thesis Protocols, Theses, Full Reports)
    if (extras.coverPage && typeof extras.coverPage === "object") {
      var cp = extras.coverPage;
      var cpStyle = cp.style || "modern_card";
      if (cpStyle !== "modern_card") {
        curPageMeta = {
          isCover: true,
          isFrontMatter: false,
          drawDoubleBorder: !!cp.doubleBorder,
          drawBorder: !!cp.doubleBorder || !!acStyle.pageBorder
        };
        var covW = pageW - 144;
        var fB = fontId(true, false, true);
        var fI = fontId(false, true, true);
        var fR = fontId(false, false, true);
        var cy = 748;
        if (cp.previewBannerText) {
          cy = drawCenteredLines(String(cp.previewBannerText), cy, 8.5, fB, covW, 11.5, 0.72, 0.11, 0.11, true);
          cy -= 6;
        }
        var quotedTitle = "\"" + String(cp.title || titleText).replace(/^"+|"+$/g, "").toUpperCase() + "\"";
        cy = drawCenteredLines(quotedTitle, cy, 13.5, fB, covW, 18.5, 0.05, 0.05, 0.05, true);
        cy -= 8;

        function placeCenteredLogo(logoObj, maxW, maxH, scalePct) {
          if (!logoObj || !logoObj.jpegBytes || !logoObj.jpegBytes.length) return;
          var pct = Math.max(50, Math.min(200, Number(scalePct) || 115)) / 100;
          var effW = maxW * pct;
          var effH = maxH * pct;
          var lw0 = Number(logoObj.width) || 120;
          var lh0 = Number(logoObj.height) || 120;
          var sc = Math.min(effW / lw0, effH / lh0);
          var dw = Math.max(24, lw0 * sc);
          var dh = Math.max(24, lh0 * sc);
          var lx = (pageW - dw) / 2;
          var ly = cy - dh;
          imgCounter++;
          var lName = "Im" + imgCounter;
          imgObjs.push({ name: lName, width: Math.round(lw0), height: Math.round(lh0), jpegBytes: logoObj.jpegBytes });
          curImgs[lName] = true;
          curOps.push("q " + dw.toFixed(2) + " 0 0 " + dh.toFixed(2) + " " + lx.toFixed(2) + " " + ly.toFixed(2) + " cm /" + lName + " Do Q");
          cy = ly - 16;
        }

        placeCenteredLogo(cp.universityLogo, 96, 82, cp.universityLogoScale);
        if (!cp.universityLogo) cy -= 8;

        if (cp.docHeading) {
          cy = drawCenteredLines(cp.docHeading, cy, 12.5, fB, covW, 17, 0.05, 0.05, 0.05, true);
          cy -= 4;
        }
        if (cp.submittedVerb) {
          cy = drawCenteredLines(cp.submittedVerb, cy, 11, fI, covW, 15, 0.15, 0.15, 0.15, false);
        }
        var uFull = (cp.universityName || "") + (cp.universityCity ? (", " + cp.universityCity) : "");
        if (uFull) {
          cy = drawCenteredLines(uFull.toUpperCase(), cy, 12.5, fB, covW, 17, 0.05, 0.05, 0.05, true);
          cy -= 8;
        }
        if (cp.fulfillmentLine) {
          cy = drawCenteredLines(cp.fulfillmentLine, cy, 10.5, fI, covW, 14.5, 0.15, 0.15, 0.15, false);
          cy -= 2;
        }
        if (cp.degreeLine) {
          cy = drawCenteredLines(cp.degreeLine, cy, 12, fB, covW, 16, 0.05, 0.05, 0.05, true);
          cy -= 12;
        }
        if (cp.candidate) {
          cy = drawCenteredLines("By", cy, 10.5, fI, covW, 14, 0.15, 0.15, 0.15, false);
          cy = drawCenteredLines(cp.candidate.toUpperCase(), cy, 12.5, fB, covW, 16, 0.05, 0.05, 0.05, true);
        }
        if (cp.regNo) {
          cy = drawCenteredLines("Registration No.: " + cp.regNo, cy, 10.5, fR, covW, 14, 0.15, 0.15, 0.15, false);
        }
        if (cp.dateOfJoining) {
          cy = drawCenteredLines("Date of Joining: " + cp.dateOfJoining, cy, 10, fR, covW, 13.5, 0.15, 0.15, 0.15, false);
        }
        cy -= 12;
        if (cp.guide) {
          cy = drawCenteredLines("Under the Guidance of", cy, 10.5, fI, covW, 14, 0.15, 0.15, 0.15, false);
          cy = drawCenteredLines(cp.guide, cy, 11.5, fB, covW, 15.5, 0.05, 0.05, 0.05, true);
        }
        if (cp.coGuide) {
          cy = drawCenteredLines("Co-Guide: " + cp.coGuide, cy, 10.5, fR, covW, 14.5, 0.10, 0.10, 0.10, false);
        }
        cy -= 10;
        if (cpStyle === "dual_logo_bordered" || cpStyle === "nbems_dual") {
          placeCenteredLogo(cp.collegeLogo, 96, 72, cp.collegeLogoScale);
        }
        var footY = Math.min(cy, 170);
        if (footY < 105) footY = 105;
        cy = footY;
        if (cp.department) {
          cy = drawCenteredLines(cp.department.toUpperCase(), cy, 11, fB, covW, 15, 0.05, 0.05, 0.05, true);
        }
        if (cp.institution) {
          cy = drawCenteredLines(cp.institution.toUpperCase() + (cp.place ? (", " + cp.place.toUpperCase()) : ""), cy, 11, fB, covW, 15, 0.05, 0.05, 0.05, true);
        }
        if (cp.session) {
          cy -= 4;
          drawCenteredLines(cp.session, cy, 11.5, fB, covW, 15, 0.05, 0.05, 0.05, true);
        }
        newPage({ isCover: false, isFrontMatter: !!(secs && secs[0] && secs[0].isFrontMatter) });
      } else {
        curPageMeta = { isCover: true, isFrontMatter: false, drawDoubleBorder: false, drawBorder: false };
        // Top institutional accent bar (modern_card)
        drawRect(0, 826, pageW, 16, "0.118 0.251 0.686", null);
        drawRect(0, 822, pageW, 4, "0.016 0.357 0.263", null);
        y = 776;
        if (cp.previewBannerText) {
          var banLines = wrapLines(String(cp.previewBannerText), contentW, 9, true);
          for (var bli = 0; bli < banLines.length; bli++) {
            drawText(marginL, y, banLines[bli], fontId(true, false), 9, 0.72, 0.11, 0.11);
            y -= 13;
          }
          y -= 6;
        }
        if (cp.category) {
          drawText(marginL, y, String(cp.category).toUpperCase(), fontId(true, false), 9.5, 0.118, 0.251, 0.686);
          y -= 20;
        }
        var cpTitleLines = wrapLines(cp.title || titleText, contentW, 18, true);
        for (var ctl = 0; ctl < cpTitleLines.length; ctl++) {
          drawText(marginL, y, cpTitleLines[ctl], fontId(true, false), 18, 0.067, 0.110, 0.267);
          y -= 24;
        }
        if (cp.subtitle || extras.subtitle) {
          var cpSubLines = wrapLines(cp.subtitle || extras.subtitle, contentW, 10.5, false);
          for (var csl = 0; csl < cpSubLines.length; csl++) {
            drawText(marginL, y, cpSubLines[csl], fontId(false, true), 10.5, 0.30, 0.35, 0.43);
            y -= 15;
          }
        }
        y -= 8;
        curOps.push("1.2 w 0.118 0.251 0.686 RG " + marginL + " " + y.toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + y.toFixed(2) + " l S");
        y -= 18;
        var cpFields = Array.isArray(cp.fields) ? cp.fields : [];
        if (cpFields.length) {
          var cardRows = [];
          var totalCardH = 14;
          for (var cfi = 0; cfi < cpFields.length; cfi++) {
            var cf = cpFields[cfi];
            if (!cf || !cf.value) continue;
            var cfValLines = wrapLines(String(cf.value), contentW - 150, 9.8, false);
            if (!cfValLines.length) cfValLines = ["-"];
            var rowH = Math.max(16, cfValLines.length * 13.5 + 4);
            cardRows.push({ label: String(cf.label || ""), lines: cfValLines, h: rowH });
            totalCardH += rowH;
          }
          if (cardRows.length) {
            drawRect(marginL, y - totalCardH + 12, contentW, totalCardH, "0.972 0.978 0.992", "0.84 0.87 0.93");
            drawRect(marginL, y - totalCardH + 12, 3, totalCardH, "0.118 0.251 0.686", null);
            y -= 6;
            for (var cri = 0; cri < cardRows.length; cri++) {
              var cr = cardRows[cri];
              drawText(marginL + 12, y, cr.label, fontId(true, false), 9.5, 0.067, 0.110, 0.267);
              for (var cln = 0; cln < cr.lines.length; cln++) {
                drawText(marginL + 138, y - cln * 13.5, cr.lines[cln], fontId(false, false), 9.8, 0.15, 0.20, 0.28);
              }
              y -= cr.h;
            }
            y -= 16;
          }
        }
        var tocList = Array.isArray(cp.toc) ? cp.toc : [];
        if (tocList.length && y > bottomY + 120) {
          drawText(marginL, y, "DOCUMENT CONTENTS", fontId(true, false), 9.5, 0.118, 0.251, 0.686);
          y -= 14;
          var halfCol = Math.ceil(tocList.length / 2);
          var colW2 = (contentW - 16) / 2;
          var tocStartY = y;
          var tocMaxRows = Math.min(halfCol, Math.floor((y - bottomY - 12) / 12.5));
          for (var ti2 = 0; ti2 < tocList.length; ti2++) {
            var colIdx = ti2 < halfCol ? 0 : 1;
            var rowIdx = ti2 < halfCol ? ti2 : (ti2 - halfCol);
            if (rowIdx >= tocMaxRows) continue;
            var txPos = marginL + colIdx * (colW2 + 16);
            var tyPos = tocStartY - rowIdx * 12.5;
            var tocTxt = asciiSafe(stripMdBold(String(tocList[ti2] || ""))).trim();
            if (estWidthPt(tocTxt, 8.3, false) > colW2) tocTxt = tocTxt.slice(0, 46) + "...";
            drawText(txPos, tyPos, tocTxt, fontId(false, false), 8.3, 0.22, 0.27, 0.36);
          }
        }
        newPage({ isCover: false, isFrontMatter: !!(secs && secs[0] && secs[0].isFrontMatter) });
      }
    } else {
      // Document Title Block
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
      if (extras.frontMatter && typeof extras.frontMatter === "object") {
        var fm = extras.frontMatter;
        var fmItems = [];
        var isSubPdf = !!extras.submissionMode;
        if (fm.articleType) fmItems.push("**Article type:** " + String(fm.articleType));
        if (!isSubPdf && fm.runningHead) fmItems.push("**Running head:** " + String(fm.runningHead));
        if (!isSubPdf && fm.wordCountSummary) fmItems.push("**Word count:** " + String(fm.wordCountSummary));
        if (fm.keywords) fmItems.push("**Keywords:** " + String(fm.keywords));
        if (fmItems.length) {
          y -= 4;
          for (var fmi = 0; fmi < fmItems.length; fmi++) {
            var fmLines = wrapStyledLine(fmItems[fmi], contentW, 9.5);
            for (var fml = 0; fml < fmLines.length; fml++) {
              ensureSpace(14);
              drawStyledLine(marginL, y, fmLines[fml], 9.5, 0.22, 0.27, 0.36);
              y -= 13;
            }
          }
        }
      }
      // Thin rule under title
      y -= 2;
      curOps.push("0.75 w 0.80 0.84 0.88 RG " + marginL + " " + y.toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + y.toFixed(2) + " l S");
      y -= 16;
    }

    // Optional JAMA Key Points / CARE Learning Points Callout Box
    var kpData = extras.keyPoints;
    var kpItems = Array.isArray(kpData) ? kpData : (kpData && Array.isArray(kpData.items) ? kpData.items : []);
    if (kpItems.length) {
      var kpTitle = (kpData && !Array.isArray(kpData) && kpData.title) ? String(kpData.title) : "Key Points";
      var kpWrapped = [];
      var kpBoxH = 26;
      for (var kpi = 0; kpi < kpItems.length; kpi++) {
        var kpiObj = kpItems[kpi];
        var kpiLine = typeof kpiObj === "string"
          ? kpiObj
          : ("**" + String(kpiObj.label || "Point") + ":** " + String(kpiObj.text || ""));
        var wlKp = wrapStyledLine(kpiLine, contentW - 22, 9.6);
        kpWrapped.push(wlKp);
        kpBoxH += wlKp.length * 13 + 3;
      }
      ensureSpace(kpBoxH + 14);
      drawRect(marginL, y - kpBoxH + 10, contentW, kpBoxH, "0.955 0.968 0.995", "0.82 0.87 0.95");
      drawRect(marginL, y - kpBoxH + 10, 3.0, kpBoxH, "0.118 0.251 0.686", null);
      y -= 6;
      drawText(marginL + 11, y, kpTitle.toUpperCase(), "F2", 9.0, 0.118, 0.251, 0.686);
      y -= 14;
      for (var kwi = 0; kwi < kpWrapped.length; kwi++) {
        var klSet = kpWrapped[kwi];
        for (var klj = 0; klj < klSet.length; klj++) {
          drawStyledLine(marginL + 11, y, klSet[klj], 9.6, 0.10, 0.14, 0.22);
          y -= 13;
        }
        y -= 3;
      }
      y -= 14;
    }

    function addHeading(heading, sizePt, isSubheading, centeredAcademic) {
      var sz = sizePt || (isSubheading ? 11.5 : (centeredAcademic ? 15.0 : 13.8));
      var hLines = wrapLines(heading, contentW - ((isSubheading || centeredAcademic) ? 0 : 8), sz, true);
      ensureSpace(hLines.length * (sz + 4.5) + (isSubheading ? 44 : 56));
      y -= (isSubheading ? 6 : (centeredAcademic ? 14 : 10));
      if (centeredAcademic && !isSubheading) {
        var useLeft = acStyle.headingAlign === "left";
        for (var ci0 = 0; ci0 < hLines.length; ci0++) {
          var lw0 = estWidthPt(hLines[ci0], sz, true);
          var hx0 = useLeft ? marginL : Math.max(marginL, marginL + (contentW - lw0) / 2);
          drawText(hx0, y, hLines[ci0], fontId(true, false), sz, 0.067, 0.110, 0.267);
          y -= (sz + 5.5);
        }
        curOps.push("0.75 w 0.25 0.30 0.38 RG " + marginL.toFixed(2) + " " + (y + 2).toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + (y + 2).toFixed(2) + " l S");
        y -= 18;
        return;
      }
      if (!isSubheading) {
        var barH = hLines.length * (sz + 4) + 2;
        curOps.push("0.118 0.251 0.686 rg " + marginL.toFixed(2) + " " + (y - barH + sz + 1).toFixed(2) + " 2.50 " + barH.toFixed(2) + " re f");
      }
      var tx = isSubheading ? marginL : (marginL + 8);
      for (var i = 0; i < hLines.length; i++) {
        if (isSubheading) {
          drawText(tx, y, hLines[i], fontId(true, false), sz, 0.118, 0.251, 0.686);
        } else {
          drawText(tx, y, hLines[i], fontId(true, false), sz, 0.067, 0.110, 0.267);
        }
        y -= (sz + 4.5);
      }
      if (!isSubheading) {
        curOps.push("0.40 w 0.89 0.86 0.80 RG " + marginL + " " + (y + 1).toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + (y + 1).toFixed(2) + " l S");
        y -= 6;
      } else {
        y -= 2;
      }
    }

    function addStyledParagraph(text, indentPt, sizePt, extraGapPt) {
      var ix = indentPt || 0;
      var isFm = !!curPageMeta.isFrontMatter;
      var sz = sizePt || (isFm ? Math.max(12.2, bodySizePt) : bodySizePt);
      var lineH = sz * (isFm ? Math.max(1.72, bodyLineMult) : bodyLineMult);
      var raw = String(text || "").replace(/\s+/g, " ").trim();
      if (!raw) return;
      var lines = wrapStyledLine(raw, contentW - ix, sz);
      for (var i = 0; i < lines.length; i++) {
        ensureSpace(lineH + 1);
        drawStyledLine(marginL + ix, y, lines[i], sz, 0.10, 0.14, 0.22);
        y -= lineH;
      }
      y -= (extraGapPt != null ? extraGapPt : (isFm ? 13 : 7));
    }

    var tblCounter = 1;
    function isNumericAlignCol(cIdx, hdr, tRows) {
      if (cIdx === 0 || !tRows || !tRows.length) return false;
      var hLow = String(hdr || "").toLowerCase();
      if (/\b(p|p-value|weight|events?|n|rate|auc|month|year)\b/.test(hLow)) return true;
      var matches = 0, totalNonEmpty = 0;
      for (var r = 0; r < tRows.length; r++) {
        var val = String((tRows[r] && tRows[r][cIdx]) || "").trim();
        if (!val || val === "-" || /^N\/A$/i.test(val)) continue;
        totalNonEmpty++;
        if (/^(?:[-+<>=~]?\d|0?\.\d)/.test(val) && val.length <= 30) matches++;
      }
      return totalNonEmpty > 0 && (matches / totalNonEmpty) >= 0.85;
    }

    function addTable(tbl, explicitNo) {
      var headers = (tbl && Array.isArray(tbl.headers)) ? tbl.headers : [];
      var rows = (tbl && Array.isArray(tbl.rows)) ? tbl.rows : [];
      var cols = headers.length || (rows[0] ? rows[0].length : 0);
      if (!cols) return;
      var colWidths = computeColWidths(headers, rows, contentW, tbl.colWidths);
      var rawCapCheck = (tbl && tbl.caption) ? stripMdBold(tbl.caption).trim() : "";
      var explicitCapNumM = rawCapCheck.match(/^Table\s+(\d+)\b/i);
      var tblNo = explicitNo || (explicitCapNumM ? parseInt(explicitCapNumM[1], 10) : ((rawCapCheck || (!curPageMeta.isFrontMatter && !curSecIsAnnexure && headers.length)) ? tblCounter++ : 0));
      if (tblNo > 0) tblCounter = Math.max(tblCounter, tblNo + 1);
      var alignRight = [];
      for (var ac = 0; ac < cols; ac++) {
        alignRight.push(isNumericAlignCol(ac, headers[ac], rows));
      }
      var isFmTbl = !!curPageMeta.isFrontMatter;
      var tFontSz = isFmTbl ? 9.8 : 8.2;
      var tLineH = isFmTbl ? 13.5 : 10.5;
      var tPadH = isFmTbl ? 12 : 6;
      var tMinRowH = isFmTbl ? 25 : 16;
      function measureRow(cells, isHdr) {
        var wrappedCols = [];
        var maxL = 1;
        for (var c = 0; c < cols; c++) {
          var cw = Math.max(24, (colWidths[c] || (contentW / cols)) - 8);
          var wl = wrapLines(cells[c] != null ? String(cells[c]) : "", cw, tFontSz, isHdr);
          if (!wl.length) wl = [""];
          wrappedCols.push(wl);
          if (wl.length > maxL) maxL = wl.length;
        }
        return { wrappedCols: wrappedCols, rowH: Math.max(tMinRowH, maxL * tLineH + tPadH) };
      }
      function drawBooktabsRule(yLine, weightPt, rgbStr) {
        curOps.push(weightPt.toFixed(2) + " w " + rgbStr + " RG " + marginL.toFixed(2) + " " + yLine.toFixed(2) + " m " + (marginL + contentW).toFixed(2) + " " + yLine.toFixed(2) + " l S");
      }
      function drawMeasuredRow(mRow, isHdr, rowIndex) {
        var boxY = y - mRow.rowH + (isFmTbl ? 13 : 10);
        var fillCol = isHdr ? "0.95 0.96 0.99" : ((rowIndex % 2 === 1) ? "0.985 0.987 0.994" : null);
        if (fillCol) drawRect(marginL, boxY, contentW, mRow.rowH, fillCol, null);
        if (isHdr) drawBooktabsRule(y + (isFmTbl ? 13 : 10), 1.1, "0.07 0.11 0.27");
        var cx = marginL;
        for (var c2 = 0; c2 < cols; c2++) {
          var lines = mRow.wrappedCols[c2];
          var cw2 = colWidths[c2] || (contentW / cols);
          for (var l = 0; l < lines.length; l++) {
            var tx2 = cx + 4;
            if (alignRight[c2]) {
              var lw = estWidthPt(lines[l], tFontSz, isHdr);
              if (lw <= cw2 - 10) tx2 = Math.max(cx + 4, cx + cw2 - 5 - lw);
            }
            drawText(tx2, y - l * tLineH, lines[l], fontId(isHdr, false), tFontSz, 0.07, 0.11, 0.27);
          }
          cx += cw2;
        }
        y -= mRow.rowH;
        if (isHdr) drawBooktabsRule(y + (isFmTbl ? 13 : 10), 0.65, "0.45 0.50 0.60");
      }
      var hdrMeasured = headers.length ? measureRow(headers, true) : null;
      var firstRowMeasured = rows.length ? measureRow(rows[0] || [], false) : null;
      var minKeepPt = (hdrMeasured ? hdrMeasured.rowH : 16) + (firstRowMeasured ? firstRowMeasured.rowH : 16) + 12;
      var effectiveCap = (tbl && tbl.caption) ? tbl.caption : ((!curPageMeta.isFrontMatter && !curSecIsAnnexure && headers.length) ? (stripMdBold(headers[0]).replace(/\s*\(.*?\)\s*$/, "").trim() || "Summary") : "");
      if (effectiveCap) {
        var capClean = stripMdBold(effectiveCap).trim();
        var hasPrefix = /^Table\s+\d+\b/i.test(capClean);
        var capStr = "**" + (hasPrefix ? capClean : ("Table " + tblNo + ". " + capClean)) + "**";
        var capLines = wrapStyledLine(capStr, contentW, 10.2);
        ensureSpace(capLines.length * 14.5 + minKeepPt + 8);
        for (var ci = 0; ci < capLines.length; ci++) {
          drawStyledLine(marginL, y, capLines[ci], 10.2, 0.07, 0.11, 0.27);
          y -= 14.2;
        }
        y -= 4;
      } else {
        ensureSpace(minKeepPt);
      }
      if (hdrMeasured) {
        drawMeasuredRow(hdrMeasured, true, 0);
      } else {
        drawBooktabsRule(y + 10, 1.1, "0.07 0.11 0.27");
      }
      for (var r = 0; r < rows.length; r++) {
        var rm = (r === 0 && firstRowMeasured) ? firstRowMeasured : measureRow(rows[r] || [], false);
        if (y - (rm.rowH + 4) < bottomY) {
          drawBooktabsRule(y + 10, 1.0, "0.07 0.11 0.27");
          newPage();
          if (hdrMeasured) {
            drawMeasuredRow(hdrMeasured, true, 0);
          } else {
            drawBooktabsRule(y + 10, 1.1, "0.07 0.11 0.27");
          }
        }
        drawMeasuredRow(rm, false, r);
      }
      drawBooktabsRule(y + 10, 1.0, "0.07 0.11 0.27");
      var fns = Array.isArray(tbl.footnotes) ? tbl.footnotes : (tbl.footnotes ? [String(tbl.footnotes)] : []);
      if (fns.length) {
        y -= 2;
        for (var fi2 = 0; fi2 < fns.length; fi2++) {
          var fnTxt = String(fns[fi2] || "").trim();
          if (!fnTxt) continue;
          var fnLines = wrapLines(fnTxt, contentW, 8.2, false);
          for (var fli = 0; fli < fnLines.length; fli++) {
            ensureSpace(12);
            drawText(marginL, y, fnLines[fli], fontId(false, true), 8.2, 0.30, 0.35, 0.43);
            y -= 11;
          }
        }
      }
      y -= 10;
    }

    function splitStructuredSubLabels(lineText) {
      var labelRe = /(\*\*(?:Background|Importance|Objective|Objectives|Design,\s*Setting,\s*and\s*Participants|Intervention|Main\s*Outcomes\s*and\s*Measures|Methods|Case\s*Presentation|Results|Conclusions\s*and\s*Relevance|Conclusions|Conclusion|Trial\s*Registration):\*\*)/g;
      var replaced = String(lineText || "").replace(labelRe, "\n$1").replace(/^\n+/, "");
      return replaced.split("\n");
    }

    function addParagraph(body) {
      var rawLines = asciiSafe(body).split("\n");
      var paraBuf = [];
      function flushPara() {
        if (!paraBuf.length) return;
        var joined = paraBuf.join(" ");
        paraBuf = [];
        var subParas = splitStructuredSubLabels(joined);
        for (var sp = 0; sp < subParas.length; sp++) {
          var pt = subParas[sp].trim();
          if (pt) addStyledParagraph(pt, 0);
        }
      }
      var i = 0;
      var pendingCapTxt = "";
      function extractCleanTableCaption(rawLine) {
        var s = stripMdBold(rawLine).trim();
        if (!s || s.length > 210) return "";
        if (/^(?:Table\s+\d+[:.\s-]|Serial |Updated |Differential |Paired |Multivariable |Dose-response |Baseline |Twelve-month |Characteristics |Summary |Comparison )/i.test(s) || /\(Table\s+\d+\)\.?$/i.test(s)) {
          return s.replace(/^Table\s+\d+\s*[:.\-\u2013]\s*/i, "").replace(/\s*\(Table\s+\d+\)\.?$/i, ".").replace(/\.\.$/, ".").trim();
        }
        return "";
      }
      while (i < rawLines.length) {
        var ln = rawLines[i].trim();
        if (!ln) {
          if (paraBuf.length === 1 && i + 2 < rawLines.length && isPipeTableRow(rawLines[i + 1].trim()) && isPipeSepRow(rawLines[i + 2].trim())) {
            var candCap = extractCleanTableCaption(paraBuf[0]);
            if (candCap) {
              pendingCapTxt = candCap;
              paraBuf.pop();
            }
          }
          flushPara();
          i++;
          continue;
        }
        // Detect Markdown pipe table (header row + separator row)
        if (isPipeTableRow(ln) && i + 1 < rawLines.length && isPipeSepRow(rawLines[i + 1])) {
          var capTxt = pendingCapTxt;
          pendingCapTxt = "";
          if (!capTxt && paraBuf.length >= 1) {
            var candInline = extractCleanTableCaption(paraBuf[paraBuf.length - 1]);
            if (candInline) {
              capTxt = candInline;
              paraBuf.pop();
            }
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
          addHeading(hm[1], 11.5, true);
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
      var rawCap = String((fig && fig.caption) || "Study figure.").replace(/^Figure\s+\d+\.?\s*/i, "");
      var cap = "**Figure " + figNo + ".** " + rawCap;
      if (fig && fig.jpegBytes && fig.jpegBytes.length && fig.width > 0 && fig.height > 0) {
        var maxW = Math.min(contentW, 460);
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
        y -= 10;
      } else {
        addStyledParagraph(cap, 0);
      }
    }

    var curSecIsAnnexure = false;
    var secs = Array.isArray(sections) ? sections : [];
    for (var s = 0; s < secs.length; s++) {
      var sec = secs[s];
      if (!sec) continue;
      curSecIsAnnexure = !!(sec.isAnnexure || /^Annexure\s+/i.test(String(sec.heading || "")));
      var secIsSub = !!(sec.level && Number(sec.level) > 1);
      var secFm = !!sec.isFrontMatter;
      var wantBreak = !!sec.pageBreakBefore || (!secIsSub && acStyle.sectionPageBreak && (s > 0 || curPageMeta.isFrontMatter !== secFm));
      if (wantBreak && curOps.length && y < topY - 4) {
        newPage({ isCover: false, isFrontMatter: secFm });
      } else if (curOps.length === 0 || y >= topY - 4) {
        curPageMeta.isFrontMatter = secFm;
      }
      if (sec.heading) addHeading(sec.heading, null, secIsSub, useTimes && secFm);
      if (sec.heading && !secIsSub) {
        secPageTrack.push({ heading: String(sec.heading), isFrontMatter: secFm, pageIndex: pages.length });
      }
      if (sec.text) addParagraph(sec.text);
      if (sec.table) addTable(sec.table);
    }
    curSecIsAnnexure = false;

    var extraTables = Array.isArray(extras.tables) ? extras.tables : [];
    if (extraTables.length) {
      ensureSpace(120);
      addHeading("Tables");
      for (var ti = 0; ti < extraTables.length; ti++) {
        addTable(extraTables[ti]);
      }
    }

    var extraFigs = Array.isArray(extras.figures) ? extras.figures : [];
    if (extraFigs.length) {
      var f0 = extraFigs[0];
      var f0Need = 72;
      if (f0 && f0.jpegBytes && f0.jpegBytes.length && f0.width > 0 && f0.height > 0) {
        var f0W = Math.min(contentW, 460);
        var f0H = f0W * (f0.height / f0.width);
        if (f0H > 330) f0H = 330;
        f0Need = Math.min(460, f0H + 64);
      }
      ensureSpace(46 + f0Need);
      addHeading("Figures and Legends");
      for (var fi = 0; fi < extraFigs.length; fi++) {
        addFigure(extraFigs[fi], fi + 1);
      }
    }

    if (Array.isArray(extras.references) && extras.references.length) {
      if (acStyle.sectionPageBreak && curOps.length && y < topY - 4) {
        newPage({ isCover: false, isFrontMatter: false });
      }
      addHeading("References");
      secPageTrack.push({ heading: "References", isFrontMatter: false, pageIndex: pages.length });
      var refIndent = 24;
      for (var ri = 0; ri < extras.references.length; ri++) {
        var refBody = String(extras.references[ri] || "").replace(/^\s*\d+\.\s*/, "").trim();
        var refLines = wrapStyledLine(refBody, contentW - refIndent, 10.2);
        if (!refLines.length) refLines = [[{ text: "", bold: false }]];
        ensureSpace(16);
        drawText(marginL, y, (ri + 1) + ".", "F2", 10.2, 0.118, 0.251, 0.686);
        for (var rl = 0; rl < refLines.length; rl++) {
          if (rl > 0) ensureSpace(15);
          drawStyledLine(marginL + refIndent, y, refLines[rl], 10.2, 0.10, 0.14, 0.22);
          y -= 14.5;
        }
        y -= 4;
      }
    }

    if (extras.disclosure) {
      addHeading("AI Use Disclosure");
      addParagraph(extras.disclosure);
    }

    if (curOps.length) {
      pages.push(curOps);
      pageImgRefs.push(curImgs);
      pageMeta.push(curPageMeta);
    }
    if (!pages.length) {
      pages.push(["BT /F1 11 Tf 0.1 0.1 0.1 rg 54 780 Td (" + pdfEsc(titleText) + ") Tj ET"]);
      pageImgRefs.push({});
      pageMeta.push({ isCover: false, isFrontMatter: false });
    }

    /* Brand vector logos for every-page footer (matches research.js RMD_MARK_PATHS and index.html sbs-logo-trace). */
    function drawResearchMdLogo(ops, x0, y0, hPt) {
      var s = hPt / 589;
      var k = 0.55228475;
      function px(x) { return (x0 + x * s).toFixed(2); }
      function py(y) { return (y0 + (589 - y) * s).toFixed(2); }
      ops.push("q 0.118 0.251 0.686 rg");
      ops.push(px(0) + " " + py(589) + " " + (110 * s).toFixed(2) + " " + (589 * s).toFixed(2) + " re f");
      ops.push(
        px(135) + " " + py(0) + " m " +
        px(257) + " " + py(0) + " l " +
        px(257 + k * 175) + " " + py(0) + " " + px(432) + " " + py(175 - k * 175) + " " + px(432) + " " + py(175) + " c " +
        px(432) + " " + py(175 + k * 175) + " " + px(257 + k * 175) + " " + py(350) + " " + px(257) + " " + py(350) + " c " +
        px(135) + " " + py(350) + " l " +
        px(135) + " " + py(265) + " l " +
        px(257) + " " + py(265) + " l " +
        px(257 + k * 90) + " " + py(265) + " " + px(347) + " " + py(175 + k * 90) + " " + px(347) + " " + py(175) + " c " +
        px(347) + " " + py(175 - k * 90) + " " + px(257 + k * 90) + " " + py(85) + " " + px(257) + " " + py(85) + " c " +
        px(135) + " " + py(85) + " l h f"
      );
      ops.push(px(135) + " " + py(372) + " m " + px(195) + " " + py(372) + " l " + px(335) + " " + py(589) + " l " + px(275) + " " + py(589) + " l h f");
      ops.push(px(250) + " " + py(372) + " m " + px(330) + " " + py(372) + " l " + px(470) + " " + py(589) + " l " + px(390) + " " + py(589) + " l h f");
      ops.push("Q");
      return 470 * s;
    }

    var STEWARD_PATHS = [
      "M143 53 Q143 53 145.4 53.45 L156.6 55.55 Q159 56 161.25 57.05 L171.75 61.95 Q174 63 179.4 68.25 L204.6 92.75 Q210 98 210 98.45 L210 100.55 Q210 101 208.05 102.5 L198.95 109.5 Q197 111 196.4 111 L193.6 111 Q193 111 188.95 106.8 L170.05 87.2 Q166 83 163.45 81.8 L151.55 76.2 Q149 75 145.85 75 L131.15 75 Q128 75 125.6 76.05 L114.4 80.95 Q112 82 110.2 83.8 L101.8 92.2 Q100 94 99.25 95.5 L95.75 102.5 Q95 104 94.7 104.9 L93.3 109.1 Q93 110 93 113.15 L93 127.85 Q93 131 94.5 133.85 L101.5 147.15 Q103 150 107.05 153.9 L125.95 172.1 Q130 176 127.75 177.95 L117.25 187.05 Q115 189 109.9 183.9 L86.1 160.1 Q81 155 79.65 151.1 L73.35 132.9 Q72 129 72.15 125.55 L72.85 109.45 Q73 106 74.2 103 L79.8 89 Q81 86 83.7 83 L96.3 69 Q99 66 102.45 64.35 L118.55 56.65 Q122 55 125.15 54.7 L139.85 53.3 Q143 53 143 53 Z",
      "M186 171 Q186 171 176.85 178.95 L134.15 216.05 Q125 224 122.75 225.35 L112.25 231.65 Q110 233 108.05 233.45 L98.95 235.55 Q97 236 95.05 235.85 L85.95 235.15 Q84 235 82.5 234.55 L75.5 232.45 Q74 232 72.2 230.8 L63.8 225.2 Q62 224 62 223.7 L62 222.3 Q62 222 64.25 220.35 L74.75 212.65 Q77 211 78.35 211.6 L84.65 214.4 Q86 215 89 214.7 L103 213.3 Q106 213 122.05 199.65 L196.95 137.35 Q213 124 216.3 123.1 L231.7 118.9 Q235 118 238.15 118.3 L252.85 119.7 Q256 120 258.7 121.35 L271.3 127.65 Q274 129 275.5 130.35 L282.5 136.65 Q284 138 284 138.45 L284 140.55 Q284 141 282.05 142.5 L272.95 149.5 Q271 151 270.55 151 L268.45 151 Q268 151 266.65 149.8 L260.35 144.2 Q259 143 257.5 142.4 L250.5 139.6 Q249 139 246.15 139 L232.85 139 Q230 139 227.9 140.05 L218.1 144.95 Q216 146 211.5 149.75 L190.5 167.25 Q186 171 186 171 Z",
      "M180 201 Q180 201 180.75 200.4 L184.25 197.6 Q185 197 185.6 197 L188.4 197 Q189 197 190.65 198.95 L198.35 208.05 Q200 210 194.75 214.35 L170.25 234.65 Q165 239 164.85 239.45 L164.15 241.55 Q164 242 169.1 247.1 L192.9 270.9 Q198 276 199.05 276.75 L203.95 280.25 Q205 281 207.25 281.6 L217.75 284.4 Q220 285 223 284.55 L237 282.45 Q240 282 242.25 280.2 L252.75 271.8 Q255 270 256.2 267.75 L261.8 257.25 Q263 255 263.15 252.6 L263.85 241.4 Q264 239 262.8 236 L257.2 222 Q256 219 249.4 212.4 L218.6 181.6 Q212 175 213.95 173.2 L223.05 164.8 Q225 163 225.45 163 L227.55 163 Q228 163 234.6 169.45 L265.4 199.55 Q272 206 273.05 207.65 L277.95 215.35 Q279 217 279.75 219.25 L283.25 229.75 Q284 232 284 235.45 L284 251.55 Q284 255 282.8 258.15 L277.2 272.85 Q276 276 274.2 278.25 L265.8 288.75 Q264 291 262.2 292.2 L253.8 297.8 Q252 299 249.6 299.9 L238.4 304.1 Q236 305 233.9 305.15 L224.1 305.85 Q222 306 219 305.4 L205 302.6 Q202 302 199.45 300.5 L187.55 293.5 Q185 292 177.5 284.5 L142.5 249.5 Q135 242 135.15 241.55 L135.85 239.45 Q136 239 137.05 238.4 L141.95 235.6 Q143 235 148.55 229.9 L174.45 206.1 Q180 201 180 201 Z"
    ];

    function drawStewardMdLogo(ops, x0, y0, hPt) {
      var minX = 62, minY = 53, spanW = 222, spanH = 253;
      var s = hPt / spanH;
      function sx(x) { return x0 + (x - minX) * s; }
      function sy(y) { return y0 + (spanH - (y - minY)) * s; }
      ops.push("q 0.016 0.357 0.263 rg");
      for (var pi = 0; pi < STEWARD_PATHS.length; pi++) {
        var toks = STEWARD_PATHS[pi].match(/[MQLZ]|-?\d+(?:\.\d+)?/g) || [];
        var segs = [];
        var cx = 0, cy = 0;
        var ti = 0;
        while (ti < toks.length) {
          var cmd = toks[ti++];
          if (cmd === "M") {
            cx = parseFloat(toks[ti++]);
            cy = parseFloat(toks[ti++]);
            segs.push(sx(cx).toFixed(2) + " " + sy(cy).toFixed(2) + " m");
          } else if (cmd === "L") {
            cx = parseFloat(toks[ti++]);
            cy = parseFloat(toks[ti++]);
            segs.push(sx(cx).toFixed(2) + " " + sy(cy).toFixed(2) + " l");
          } else if (cmd === "Q") {
            var qx = parseFloat(toks[ti++]), qy = parseFloat(toks[ti++]);
            var ex = parseFloat(toks[ti++]), ey = parseFloat(toks[ti++]);
            var c1x = cx + (2 / 3) * (qx - cx), c1y = cy + (2 / 3) * (qy - cy);
            var c2x = ex + (2 / 3) * (qx - ex), c2y = ey + (2 / 3) * (qy - ey);
            segs.push(
              sx(c1x).toFixed(2) + " " + sy(c1y).toFixed(2) + " " +
              sx(c2x).toFixed(2) + " " + sy(c2y).toFixed(2) + " " +
              sx(ex).toFixed(2) + " " + sy(ey).toFixed(2) + " c"
            );
            cx = ex; cy = ey;
          } else if (cmd === "Z") {
            segs.push("h");
          }
        }
        ops.push(segs.join(" ") + " f");
      }
      ops.push("Q");
      return spanW * s;
    }

    function drawFooterText(ops, x, y, text, size, bold, r, g, b) {
      ops.push("BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " +
        r.toFixed(3) + " " + g.toFixed(3) + " " + b.toFixed(3) + " rg " +
        x.toFixed(2) + " " + y.toFixed(2) + " Td (" + pdfEsc(text) + ") Tj ET");
      return estWidthPt(text, size, bold);
    }

    // Running header (p>=2, body pages) and branded footer + optional borders & Roman/Arabic numbering on EVERY page
    var totalPages = pages.length;
    var rhPref = (extras.frontMatter && extras.frontMatter.runningHead) ? String(extras.frontMatter.runningHead).trim() : "";
    var shortHdr = rhPref || titleText;
    if (shortHdr.length > 74) {
      var ws = shortHdr.lastIndexOf(" ", 72);
      shortHdr = (ws > 35 ? shortHdr.slice(0, ws) : shortHdr.slice(0, 72)).replace(/[:;,\-]+$/, "").trim();
    }
    var useRomanFm = !!acStyle.romanFrontMatter;
    var frontMatterOrd = 0;
    var bodyOrd = 0;
    var pageLabels = [];
    for (var pIdx = 0; pIdx < totalPages; pIdx++) {
      var pOps = pages[pIdx];
      var pm = pageMeta[pIdx] || {};
      if (pm.drawBorder || pm.drawDoubleBorder) {
        if (pm.isCover && pm.drawDoubleBorder) {
          pOps.push("q 1.6 w 0.10 0.10 0.12 RG 36 48 " + (pageW - 72).toFixed(2) + " " + (841.89 - 84).toFixed(2) + " re S Q");
          pOps.push("q 0.65 w 0.10 0.10 0.12 RG 41 53 " + (pageW - 82).toFixed(2) + " " + (841.89 - 94).toFixed(2) + " re S Q");
        } else if (!pm.isCover && pm.drawBorder) {
          pOps.push("q 0.55 w 0.78 0.81 0.87 RG 40 50 " + (pageW - 80).toFixed(2) + " " + (841.89 - 90).toFixed(2) + " re S Q");
        }
      }
      if (pIdx > 0 && !pm.isCover && !pm.isFrontMatter) {
        pOps.push("BT /" + fontId(false, true) + " 8.5 Tf 0.42 0.48 0.56 rg " + marginL + " 812 Td (" + pdfEsc(shortHdr) + ") Tj ET");
        pOps.push("q 0.88 0.90 0.94 RG 0.35 w " + marginL + " 805 m " + (pageW - marginR).toFixed(2) + " 805 l S Q");
      }
      if (!pm.isCover) {
        pOps.push("q 0.85 0.88 0.92 RG 0.45 w " + marginL + " 44 m " + (pageW - marginR).toFixed(2) + " 44 l S Q");
      }
      var isSubmissionPdf = !!extras.submissionMode;
      var wmText = String(extras.watermark || "").trim();
      if (wmText) {
        pOps.push("q 0.90 0.91 0.94 rg BT /F2 26 Tf 0.707 0.707 -0.707 0.707 115 240 Tm (" + pdfEsc(wmText) + ") Tj ET Q");
      }
      var fxCur = pm.isCover ? 36 : marginL;
      var fSize = 8.0;
      var fyBase = 29.5;
      if (!isSubmissionPdf) {
        var rmdW = drawResearchMdLogo(pOps, fxCur, 28.0, 9.8);
        fxCur += rmdW + 4.0;
        fxCur += drawFooterText(pOps, fxCur, fyBase, "Created using", fSize, false, 0.40, 0.45, 0.53) + 3.2;
        fxCur += drawFooterText(pOps, fxCur, fyBase, "ResearchMD", fSize, true, 0.118, 0.251, 0.686) + 4.5;
        fxCur += drawFooterText(pOps, fxCur, fyBase, "|  Powered by", fSize, false, 0.40, 0.45, 0.53) + 4.0;
        var smdW = drawStewardMdLogo(pOps, fxCur, 27.6, 10.5);
        fxCur += smdW + 3.5;
        drawFooterText(pOps, fxCur, fyBase, "StewardMD", fSize, true, 0.016, 0.357, 0.263);
      }
      var ftr = "";
      if (useRomanFm && pm.isCover) {
        ftr = "";
      } else if (useRomanFm && pm.isFrontMatter) {
        frontMatterOrd++;
        ftr = toRoman(frontMatterOrd);
      } else if (useRomanFm) {
        bodyOrd++;
        ftr = String(bodyOrd);
      } else {
        ftr = "Page " + (pIdx + 1) + " of " + totalPages;
      }
      pageLabels[pIdx] = ftr || String(pIdx + 1);
      if (ftr) {
        var ftrW = estWidthPt(ftr, 8.5, false);
        drawFooterText(pOps, pageW - (pm.isCover ? 36 : marginR) - ftrW, fyBase, ftr, 8.5, false, 0.25, 0.30, 0.38);
      }
    }

    if (!extras._tocPass && acStyle.romanFrontMatter && secPageTrack.length) {
      var tocIdx = -1;
      for (var tsi = 0; tsi < secs.length; tsi++) {
        if (secs[tsi] && String(secs[tsi].heading || "").trim() === "Table of Contents") {
          tocIdx = tsi;
          break;
        }
      }
      if (tocIdx >= 0) {
        var dynTocRows = [
          "| S.No. | Chapter / Particular | Page No. |",
          "|---|---|---|"
        ];
        var fmRomanIdx = 0;
        var bodyArabicIdx = 0;
        var fmNumSyms = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
        for (var pti = 0; pti < secPageTrack.length; pti++) {
          var pt = secPageTrack[pti];
          if (!pt || !pt.heading) continue;
          var lblPg = pageLabels[pt.pageIndex] || String(pt.pageIndex + 1);
          var snoCell = "";
          if (pt.isFrontMatter) {
            snoCell = fmNumSyms[fmRomanIdx] || String(fmRomanIdx + 1);
            fmRomanIdx++;
          } else {
            bodyArabicIdx++;
            snoCell = String(bodyArabicIdx);
          }
          var titleClean = String(pt.heading).replace(/\|/g, "/").trim();
          if (titleClean.length > 68) titleClean = titleClean.slice(0, 65) + "...";
          dynTocRows.push("| " + snoCell + " | " + titleClean + " | " + lblPg + " |");
        }
        var nextSecs = secs.slice();
        nextSecs[tocIdx] = {
          id: secs[tocIdx].id,
          heading: secs[tocIdx].heading,
          isFrontMatter: !!secs[tocIdx].isFrontMatter,
          pageBreakBefore: !!secs[tocIdx].pageBreakBefore,
          text: dynTocRows.join("\n")
        };
        var nextExtras = {};
        for (var ek in extras) {
          if (Object.prototype.hasOwnProperty.call(extras, ek)) nextExtras[ek] = extras[ek];
        }
        nextExtras._tocPass = true;
        return buildPdfBytes(title, nextSecs, nextExtras);
      }
    }

    // Assemble PDF 1.4 objects (binary-safe chunks for optional JPEG XObjects)
    var objs = [];
    var pageObjIds = [];
    var nextId = 12;
    var f10FontObjId = 0;
    var usedGidKeys = Object.keys(usedKannadaGids);
    if (knFont && usedGidKeys.length) {
      var ff2Id = nextId++;
      var fdId = nextId++;
      var tuId = nextId++;
      var cidId = nextId++;
      f10FontObjId = nextId++;
      objs.push({
        id: ff2Id,
        head: "<< /Length " + knFont.u8.length + " /Length1 " + knFont.u8.length + " >>\nstream\n",
        bin: knFont.u8,
        tail: "\nendstream"
      });
      objs.push({
        id: fdId,
        body: "<< /Type /FontDescriptor /FontName /NotoSansKannada /Flags 4 /FontBBox [" + knFont.bbox.join(" ") + "] /ItalicAngle 0 /Ascent " + knFont.asc + " /Descent " + knFont.desc + " /CapHeight " + Math.min(800, knFont.asc) + " /StemV 80 /FontFile2 " + ff2Id + " 0 R >>"
      });
      var tuStr = buildToUnicodeStream(usedKannadaGids);
      objs.push({
        id: tuId,
        body: "<< /Length " + tuStr.length + " >>\nstream\n" + tuStr + "\nendstream"
      });
      var wArr = [];
      for (var gi = 0; gi < usedGidKeys.length; gi++) {
        var gNum = parseInt(usedGidKeys[gi], 10);
        wArr.push(gNum + " [" + knFont.gidWidth1000(gNum) + "]");
      }
      objs.push({
        id: cidId,
        body: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSansKannada /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + fdId + " 0 R /DW 750 /CIDToGIDMap /Identity /W [ " + wArr.join(" ") + " ] >>"
      });
      objs.push({
        id: f10FontObjId,
        body: "<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansKannada /Encoding /Identity-H /DescendantFonts [ " + cidId + " 0 R ] /ToUnicode " + tuId + " 0 R >>"
      });
    }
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
    var f10Res = f10FontObjId ? (" /F10 " + f10FontObjId + " 0 R") : "";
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
      objs.push({ id: pageObjId, body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R /F6 8 0 R /F7 9 0 R /F8 10 0 R /F9 11 0 R" + f10Res + " >>" + xobjRes + " >> /Contents " + contentObjId + " 0 R >>" });
      objs.push({ id: contentObjId, body: "<< /Length " + streamStr.length + " >>\nstream\n" + streamStr + "\nendstream" });
    }
    var kidsStr = pageObjIds.map(function (id) { return id + " 0 R"; }).join(" ");
    var allObjs = [
      { id: 1, body: "<< /Type /Catalog /Pa" + "ges 2 0 R >>" },
      { id: 2, body: "<< /Type /Pa" + "ges /Kids [" + kidsStr + "] /Count " + pageObjIds.length + " >>" },
      { id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>" },
      { id: 4, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>" },
      { id: 5, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>" },
      { id: 6, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>" },
      { id: 7, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>" },
      { id: 8, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>" },
      { id: 9, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>" },
      { id: 10, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-BoldItalic /Encoding /WinAnsiEncoding >>" },
      { id: 11, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>" }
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
  SMD.pdfDoc = {
    setKannadaFontBytes: setKannadaFontBytes,
    ensureKannadaFontBytes: ensureKannadaFontBytes,
    parseTtfForPdf: parseTtfForPdf
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      pdfFromSections: buildPdfBytes,
      setKannadaFontBytes: setKannadaFontBytes,
      ensureKannadaFontBytes: ensureKannadaFontBytes
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
