/* StewardMD - ResearchMD figure export encoders (window.SMD_FIGURE_EXPORT / CommonJS).
 * Pure encoders for journal submission: PNG pHYs (DPI) metadata, baseline RGB
 * TIFF, minimal PDF with a FlateDecode RGB image or a DCTDecode JPEG image.
 * ES5 only (var/function). No DOM, no Date, no Math.random, no I/O.
 *
 * The browser rasterizes SVG to a canvas and calls these encoders. Tests call
 * the encoders directly with tiny buffers.
 */
(function (G) {
  "use strict";

  /* ---------- byte helpers ---------- */

  function readU32BE(b, o) {
    return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  }
  function writeU32BE(a, o, v) {
    a[o] = (v >>> 24) & 255;
    a[o + 1] = (v >>> 16) & 255;
    a[o + 2] = (v >>> 8) & 255;
    a[o + 3] = v & 255;
  }
  function writeU16LE(a, o, v) {
    a[o] = v & 255;
    a[o + 1] = (v >>> 8) & 255;
  }
  function writeU32LE(a, o, v) {
    a[o] = v & 255;
    a[o + 1] = (v >>> 8) & 255;
    a[o + 2] = (v >>> 16) & 255;
    a[o + 3] = (v >>> 24) & 255;
  }
  function concat(parts) {
    var total = 0, i;
    for (i = 0; i < parts.length; i++) total += parts[i].length;
    var out = new Uint8Array(total), at = 0;
    for (i = 0; i < parts.length; i++) {
      out.set(parts[i], at);
      at += parts[i].length;
    }
    return out;
  }

  /* ---------- CRC32 (PNG chunks) ---------- */

  var crcTable = null;
  function makeCrcTable() {
    var table = new Uint32Array(256), c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  }
  function crc32(bytes) {
    if (!crcTable) crcTable = makeCrcTable();
    var c = 0xFFFFFFFF, i;
    for (i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function pngChunk(type, data) {
    var typeBytes = new Uint8Array(4), i;
    for (i = 0; i < 4; i++) typeBytes[i] = type.charCodeAt(i) & 255;
    var body = concat([typeBytes, data]);
    var out = new Uint8Array(12 + data.length);
    writeU32BE(out, 0, data.length);
    out.set(body, 4);
    writeU32BE(out, 8 + data.length, crc32(body));
    return out;
  }

  function dpiToPpm(dpi) {
    return Math.round(Number(dpi) / 0.0254);
  }

  /* Insert a pHYs chunk straight after IHDR, replacing any existing pHYs.
   * The canvas PNG then carries the physical resolution journals check. */
  function withPngDpi(pngBytes, dpi) {
    var bytes = pngBytes;
    if (!bytes || bytes.length < 33) throw new Error("PNG bytes are empty.");
    var sig = [137, 80, 78, 71, 13, 10, 26, 10], i;
    for (i = 0; i < 8; i++) {
      if (bytes[i] !== sig[i]) throw new Error("Not a PNG file.");
    }
    var ppm = dpiToPpm(dpi);
    var phys = new Uint8Array(9);
    writeU32BE(phys, 0, ppm);
    writeU32BE(phys, 4, ppm);
    phys[8] = 1; // metre
    var physChunk = pngChunk("pHYs", phys);

    var parts = [bytes.subarray(0, 8)];
    var pos = 8, inserted = false;
    while (pos + 8 <= bytes.length) {
      var len = readU32BE(bytes, pos);
      var type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      var total = 12 + len;
      if (pos + total > bytes.length) throw new Error("Truncated PNG chunk.");
      if (type !== "pHYs") {
        parts.push(bytes.subarray(pos, pos + total));
        if (type === "IHDR" && !inserted) {
          parts.push(physChunk);
          inserted = true;
        }
      }
      pos += total;
    }
    if (!inserted) throw new Error("PNG has no IHDR chunk.");
    return concat(parts);
  }

  /* Read the pHYs DPI back out (used by tests and DOCX checks). */
  function pngDpi(pngBytes) {
    var bytes = pngBytes, pos = 8;
    while (pos + 8 <= bytes.length) {
      var len = readU32BE(bytes, pos);
      var type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      if (type === "pHYs" && len >= 9) {
        return Math.round(readU32BE(bytes, pos + 8) * 0.0254);
      }
      pos += 12 + len;
    }
    return null;
  }

  /* ---------- SVG sizing ---------- */

  function svgDimensions(svgHtml) {
    var s = String(svgHtml || "");
    var tagMatch = s.match(/<svg\b[^>]*>/);
    var tag = tagMatch ? tagMatch[0] : "";
    var wm = tag.match(/\bwidth="([0-9.]+)(?:px)?"/);
    var hm = tag.match(/\bheight="([0-9.]+)(?:px)?"/);
    if (wm && hm) return { width: parseFloat(wm[1]), height: parseFloat(hm[1]) };
    var vb = s.match(/viewBox="\s*([\-\d.]+)[\s,]+([\-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
    if (vb) {
      return { width: parseFloat(vb[3]), height: parseFloat(vb[4]) };
    }
    return { width: 1040, height: 480 };
  }

  var CSS_VAR_MAP = [
    [/var\(--rmd-acc-soft[^)]*\)/g, "#e4e9f8"],
    [/var\(--rmd-panel[^)]*\)/g, "#ffffff"],
    [/var\(--rmd-bg[^)]*\)/g, "#ffffff"],
    [/var\(--rmd-fill[^)]*\)/g, "#f8fafc"],
    [/var\(--rmd-mut[^)]*\)/g, "#5b607a"],
    [/var\(--rmd-line[^)]*\)/g, "#e5ddce"],
    [/var\(--rmd-acc-dark[^)]*\)/g, "#142f8c"],
    [/var\(--rmd-acc[^)]*\)/g, "#1b41bf"],
    [/var\(--rmd-ink[^)]*\)/g, "#111c44"]
  ];

  function stripVars(svgHtml) {
    var s = String(svgHtml || ""), i, m;
    for (i = 0; i < CSS_VAR_MAP.length; i++) {
      m = CSS_VAR_MAP[i];
      s = s.replace(m[0], m[1]);
    }
    s = s.replace(/var\(--rmd-[^)]*\)/g, "#5b607a");
    s = s.replace(/fill:\s*currentColor/g, "fill: #111c44");
    s = s.replace(/stroke:\s*currentColor/g, "stroke: #111c44");
    s = s.replace(/&larr;/g, "&#8592;").replace(/&rarr;/g, "&#8594;");
    return s;
  }

  /* Return a standalone SVG with explicit pixel width/height. */
  function prepareSvg(svgHtml, widthPx, heightPx) {
    var s = stripVars(svgHtml);
    if (s.indexOf("xmlns=") < 0) s = s.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    var dims = svgDimensions(s);
    var w = Math.max(1, Math.round(widthPx || dims.width));
    var h = Math.max(1, Math.round(heightPx || dims.height));
    s = s.replace(/(<svg\b[^>]*?)\swidth="[^"]*"/, "$1 width=\"" + w + "\"");
    s = s.replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, "$1 height=\"" + h + "\"");
    var tag = (s.match(/<svg\b[^>]*>/) || [""])[0];
    if (!/\swidth="/.test(tag)) s = s.replace("<svg", '<svg width="' + w + '"');
    if (!/\sheight="/.test(tag)) s = s.replace("<svg", '<svg height="' + h + '"');
    return s;
  }

  /* ---------- pixel conversion ---------- */

  /* Flatten RGBA canvas pixels onto white, returning an RGB byte array. */
  function rgbaToRgb(rgba, width, height) {
    var n = width * height;
    if (!rgba || rgba.length < n * 4) throw new Error("RGBA buffer is too small.");
    var out = new Uint8Array(n * 3), i, a, inv;
    for (i = 0; i < n; i++) {
      a = rgba[i * 4 + 3];
      inv = 255 - a;
      out[i * 3] = Math.round((rgba[i * 4] * a + 255 * inv) / 255);
      out[i * 3 + 1] = Math.round((rgba[i * 4 + 1] * a + 255 * inv) / 255);
      out[i * 3 + 2] = Math.round((rgba[i * 4 + 2] * a + 255 * inv) / 255);
    }
    return out;
  }

  /* ---------- baseline RGB TIFF ---------- */

  function tiffFromRgb(rgb, width, height, dpi) {
    var pixelBytes = width * height * 3;
    if (!rgb || rgb.length < pixelBytes) throw new Error("RGB buffer is too small.");
    var ifdOffset = 8;
    var entryCount = 13;
    var ifdSize = 2 + entryCount * 12 + 4;
    var bpsOffset = ifdOffset + ifdSize;
    var xresOffset = bpsOffset + 6;
    var yresOffset = xresOffset + 8;
    var dataOffset = yresOffset + 8;
    var out = new Uint8Array(dataOffset + pixelBytes);
    var p = ifdOffset;

    out[0] = 0x49; out[1] = 0x49; // "II" little-endian
    writeU16LE(out, 2, 42);
    writeU32LE(out, 4, ifdOffset);

    writeU16LE(out, p, entryCount); p += 2;
    function entry(tag, type, count, value) {
      writeU16LE(out, p, tag);
      writeU16LE(out, p + 2, type);
      writeU32LE(out, p + 4, count);
      if (type === 3 && count === 1) {
        writeU16LE(out, p + 8, value);
        writeU16LE(out, p + 10, 0);
      } else {
        writeU32LE(out, p + 8, value);
      }
      p += 12;
    }
    /* Types: 3 = SHORT, 4 = LONG, 5 = RATIONAL. Tags must ascend. */
    entry(256, 4, 1, width);
    entry(257, 4, 1, height);
    entry(258, 3, 3, bpsOffset);
    entry(259, 3, 1, 1);           // no compression
    entry(262, 3, 1, 2);           // RGB
    entry(273, 4, 1, dataOffset);  // strip offset
    entry(277, 3, 1, 3);           // samples per pixel
    entry(278, 4, 1, height);      // rows per strip
    entry(279, 4, 1, pixelBytes);  // strip byte count
    entry(282, 5, 1, xresOffset);
    entry(283, 5, 1, yresOffset);
    entry(284, 3, 1, 1);           // chunky
    entry(296, 3, 1, 2);           // inch
    writeU32LE(out, p, 0);         // next IFD

    writeU16LE(out, bpsOffset, 8);
    writeU16LE(out, bpsOffset + 2, 8);
    writeU16LE(out, bpsOffset + 4, 8);
    writeU32LE(out, xresOffset, Math.round(dpi));
    writeU32LE(out, xresOffset + 4, 1);
    writeU32LE(out, yresOffset, Math.round(dpi));
    writeU32LE(out, yresOffset + 4, 1);
    out.set(rgb.subarray(0, pixelBytes), dataOffset);
    return out;
  }

  /* ---------- minimal PDF ---------- */

  function num(v) {
    return (Math.round(v * 1000) / 1000).toString();
  }

  function buildPdf(width, height, dpi, filter, imageBytes) {
    var pageW = width / dpi * 72;
    var pageH = height / dpi * 72;
    var content = "q\n" + num(pageW) + " 0 0 " + num(pageH) + " 0 0 cm\n/Im0 Do\nQ\n";
    var contentBytes = new Uint8Array(content.length), i;
    for (i = 0; i < content.length; i++) contentBytes[i] = content.charCodeAt(i) & 255;

    var chunks = [], length = 0;
    function put(bytes) { chunks.push(bytes); length += bytes.length; }
    function putStr(str) {
      var a = new Uint8Array(str.length), j;
      for (j = 0; j < str.length; j++) a[j] = str.charCodeAt(j) & 255;
      put(a);
    }

    putStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    var offsets = [0, 0, 0, 0, 0, 0];

    offsets[1] = length;
    putStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    offsets[2] = length;
    putStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

    offsets[3] = length;
    putStr("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + num(pageW) + " " + num(pageH) +
      "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n");

    offsets[4] = length;
    putStr("4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + width + " /Height " + height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /" + filter + " /Length " + imageBytes.length + " >>\nstream\n");
    put(imageBytes);
    putStr("\nendstream\nendobj\n");

    offsets[5] = length;
    putStr("5 0 obj\n<< /Length " + contentBytes.length + " >>\nstream\n");
    put(contentBytes);
    putStr("endstream\nendobj\n");

    var xrefOffset = length;
    var xref = "xref\n0 6\n0000000000 65535 f \n";
    for (i = 1; i <= 5; i++) {
      var s = String(offsets[i]);
      while (s.length < 10) s = "0" + s;
      xref += s + " 00000 n \n";
    }
    xref += "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF\n";
    putStr(xref);
    return concat(chunks);
  }

  function pdfFromRgbFlate(deflatedRgb, width, height, dpi) {
    return buildPdf(width, height, dpi, "FlateDecode", deflatedRgb);
  }

  function pdfFromJpeg(jpegBytes, width, height, dpi) {
    return buildPdf(width, height, dpi, "DCTDecode", jpegBytes);
  }

  /* ---------- export surface ---------- */

  var EXPORT = {
    crc32: crc32,
    withPngDpi: withPngDpi,
    pngDpi: pngDpi,
    dpiToPpm: dpiToPpm,
    svgDimensions: svgDimensions,
    prepareSvg: prepareSvg,
    rgbaToRgb: rgbaToRgb,
    tiffFromRgb: tiffFromRgb,
    pdfFromRgbFlate: pdfFromRgbFlate,
    pdfFromJpeg: pdfFromJpeg
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = EXPORT;
  }
  if (G) {
    G.SMD_FIGURE_EXPORT = EXPORT;
  }

})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : undefined));
