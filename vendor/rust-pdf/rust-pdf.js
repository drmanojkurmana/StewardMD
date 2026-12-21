/* StewardMD - the Rust PDF reader on the phone (window.SMD_RUST_PDF). ES5, no build step.
 * research_pdf.wasm is built from backend/research/rust-pdf (see its README). It reads a PDF's text layer the same way
 * the ResearchMD server reader (backend/research/worker/research_worker/extract.py) does, word for word and
 * table for table, so the phone and the server give the same result. It does not draw pages or read scans:
 * pdf.js and the phone's own OCR still do that.
 *   SMD_RUST_PDF.extract(u8, { maxPages, maxBytes }) -> Promise(extract.py result, or null)
 *   SMD_RUST_PDF.lines(u8, [pageNumbers], { maxBytes })
 *     -> Promise({ pages: [{ n, lines: [{ tx, size, bold, italic, caps }] }], total }, or null)
 *     Each line: tx text, size font size (pt, 0.1), and how it looks, for finding headings (true/false):
 *       bold    more than half of its letters are in a bold font (font name such as Bold, Black, Heavy,
 *               Semibold, Demi, TeX CMBX; FontWeight 600 or more; ForceBold flag) or drawn as "fake bold"
 *               (text render mode 2, fill and stroke)
 *       italic  more than half in an italic / oblique / slanted font (name, Italic flag or ItalicAngle)
 *       caps    at least two letters and none of them lower case ("CHAPTER 3", "RESULTS")
 *     A heading usually shows as bold and/or caps and/or a larger size than the body text; use them together.
 *   SMD_RUST_PDF.pages(u8, [pageNumbers], { maxBytes })
 *     -> Promise({ pages: [{ n, w, h, text, scan, error }], total }, or null)
 *     For each page: text (rows in reading order, "" when the page has no text layer), or for a scanned page
 *     scan = { jpeg (base64), pw, ph, rot }: the page's own JPEG, turned rot degrees clockwise to stand upright,
 *     so the phone's OCR reads it without pdf.js drawing the page. scan is null for a page with no text that is
 *     not one plain JPEG (draw it with pdf.js). error = this one page could not be read (read it with pdf.js).
 *   SMD_RUST_PDF.pageCount(u8, { maxBytes }) -> Promise(number, or null)
 *   SMD_RUST_PDF.scanDataUrl(scan, maxLong) -> Promise(JPEG data URL, upright, long edge at most maxLong px)
 *   SMD_RUST_PDF.readForOcr(u8, [pageNumbers], { maxLong })
 *     -> Promise({ total, pages: [{ n, text } | { n, image } | { n, render: true }] }, or null)
 *     What each page needs before it can be read: its text (nothing to draw or OCR), a scan picture ready for OCR
 *     (no drawing), or render: draw it with pdf.js as before. A scanner app's page (picture + invisible OCR text)
 *     comes as image (or render) with its hidden text too: { n, image | render, text, hidden: true }.
 * null means "use the old reader": the reader is off, failed to load, or met a PDF feature it does not copy.
 * Kill switch: localStorage smd_rust_pdf = "0" (or ?rust_pdf=0) turns it off on this device.
 * Nothing here sends anything anywhere. No em or en dashes. */
(function (G) {
  "use strict";

  var WASM_URL = "/vendor/rust-pdf/research_pdf.wasm";
  var DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
  var _ready = null;
  var _wasmBytes = null;

  function isEnabled() {
    try {
      if (typeof location !== "undefined" && location.search) {
        var m = location.search.match(/[?&]rust_pdf=([^&]+)/);
        if (m != null) return m[1] === "1" || m[1] === "on" || m[1] === "true";
      }
    } catch (e) {}
    try {
      if (typeof localStorage !== "undefined") return localStorage.getItem("smd_rust_pdf") !== "0";
    } catch (e2) {}
    return true;
  }

  // Tests (Node) hand the wasm bytes in; the app fetches them from the bundle.
  function setWasm(bytes) { _wasmBytes = bytes; _ready = null; }

  function load() {
    if (_ready) return _ready;
    if (typeof WebAssembly === "undefined") return Promise.resolve(null);
    var bytesP = _wasmBytes ? Promise.resolve(_wasmBytes)
      : (typeof fetch === "function" ? fetch(WASM_URL).then(function (r) {
          if (!r.ok) throw new Error("wasm " + r.status);
          return r.arrayBuffer();
        }) : Promise.reject(new Error("no fetch")));
    _ready = bytesP.then(function (bytes) {
      return WebAssembly.instantiate(bytes, {});
    }).then(function (r) {
      return (r && r.instance) ? r.instance.exports : r.exports;
    }).catch(function () {
      _ready = null;
      return null;
    });
    return _ready;
  }

  function call(x, run) {
    var len = x.rs_result_len();
    var out = run;
    var text = new TextDecoder("utf-8").decode(new Uint8Array(x.memory.buffer, out, len).slice());
    x.rs_free(out, len);
    return JSON.parse(text);
  }

  function copyIn(x, u8) {
    var ptr = x.rs_alloc(u8.length);
    new Uint8Array(x.memory.buffer, ptr, u8.length).set(u8);
    return ptr;
  }

  function extract(u8, opts) {
    opts = opts || {};
    if (!isEnabled()) return Promise.resolve(null);
    return load().then(function (x) {
      if (!x) return null;
      try {
        var maxPages = typeof opts.maxPages === "number" && opts.maxPages > 0 ? Math.floor(opts.maxPages) : 60;
        var maxBytes = typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? Math.floor(opts.maxBytes) : DEFAULT_MAX_BYTES;
        var ptr = copyIn(x, u8);
        var res = call(x, x.rs_run_limits(ptr, u8.length, maxPages, maxBytes));
        return res && Array.isArray(res.pages) ? res : null;
      } catch (e) {
        _ready = null; // a trap can leave the module unusable; load a fresh one next time
        return null;
      }
    });
  }

  function lines(u8, pages, opts) {
    opts = opts || {};
    if (!isEnabled()) return Promise.resolve(null);
    return load().then(function (x) {
      if (!x) return null;
      try {
        var maxBytes = typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? Math.floor(opts.maxBytes) : 50 * 1024 * 1024;
        var list = (pages || []).filter(function (p) { return p >= 1 && p === Math.floor(p); });
        var ptr = copyIn(x, u8);
        var pp = x.rs_alloc(list.length * 4);
        var view = new DataView(x.memory.buffer, pp, list.length * 4);
        for (var i = 0; i < list.length; i++) view.setUint32(i * 4, list[i], true);
        var res = call(x, x.rs_lines(ptr, u8.length, pp, list.length, maxBytes));
        return res && Array.isArray(res.pages) ? res : null;
      } catch (e) {
        _ready = null;
        return null;
      }
    });
  }

  function pageList(x, pages) {
    var list = (pages || []).filter(function (p) { return p >= 1 && p === Math.floor(p); });
    var pp = x.rs_alloc(list.length * 4);
    var view = new DataView(x.memory.buffer, pp, list.length * 4);
    for (var i = 0; i < list.length; i++) view.setUint32(i * 4, list[i], true);
    return { ptr: pp, n: list.length };
  }

  // Text or scan JPEG for the chosen pages (1-based). A page the reader cannot copy comes back with error,
  // and the caller reads that page the old way; the others are still used.
  function pages(u8, nums, opts) {
    opts = opts || {};
    if (!isEnabled()) return Promise.resolve(null);
    return load().then(function (x) {
      if (!x || !x.rs_pages) return null;
      try {
        var maxBytes = typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? Math.floor(opts.maxBytes) : 50 * 1024 * 1024;
        var ptr = copyIn(x, u8);
        var pl = pageList(x, nums);
        var res = call(x, x.rs_pages(ptr, u8.length, pl.ptr, pl.n, maxBytes));
        return res && Array.isArray(res.pages) ? res : null;
      } catch (e) {
        _ready = null;
        return null;
      }
    });
  }

  function pageCount(u8, opts) {
    opts = opts || {};
    if (!isEnabled()) return Promise.resolve(null);
    return load().then(function (x) {
      if (!x || !x.rs_page_count) return null;
      try {
        var maxBytes = typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? Math.floor(opts.maxBytes) : 50 * 1024 * 1024;
        var ptr = copyIn(x, u8);
        var res = call(x, x.rs_page_count(ptr, u8.length, maxBytes));
        return res && typeof res.total === "number" ? res.total : null;
      } catch (e) {
        _ready = null;
        return null;
      }
    });
  }

  // A scan page's JPEG as a data URL the OCR can read: as it is when it is upright and small enough,
  // otherwise turned and/or scaled on a canvas (the phone decodes the JPEG natively). Rejects if the
  // picture cannot be decoded, so the caller draws the page with pdf.js instead.
  function scanDataUrl(scan, maxLong) {
    var url = "data:image/jpeg;base64," + scan.jpeg;
    var rot = (scan.rot | 0) % 360;
    var long = Math.max(scan.pw, scan.ph);
    if (!rot && (!maxLong || long <= maxLong)) return Promise.resolve(url);
    if (typeof document === "undefined" || typeof Image === "undefined") return Promise.reject(new Error("no canvas"));
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () {
        try {
          var k = maxLong && long > maxLong ? maxLong / long : 1;
          var w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
          var side = rot === 90 || rot === 270;
          var cv = document.createElement("canvas");
          cv.width = side ? h : w; cv.height = side ? w : h;
          var g = cv.getContext("2d");
          g.translate(cv.width / 2, cv.height / 2);
          g.rotate(rot * Math.PI / 180);
          g.drawImage(im, -w / 2, -h / 2, w, h);
          res(cv.toDataURL("image/jpeg", 0.9));
        } catch (e) { rej(e); }
      };
      im.onerror = function () { rej(new Error("jpeg")); };
      im.src = url;
    });
  }

  function readForOcr(u8, nums, opts) {
    opts = opts || {};
    return pages(u8, nums, opts).then(function (r) {
      if (!r) return null;
      return Promise.all(r.pages.map(function (p) {
        if (p.error) return { n: p.n, render: true };
        var hasText = !!(p.text && /\S/.test(p.text));
        // A scanner app's page (its picture plus invisible OCR text) is still read from the picture, as before;
        // its hidden text rides along for callers that only want words.
        if (hasText && !(p.hidden && p.scan)) return { n: p.n, text: p.text };
        if (!p.scan) return hasText ? { n: p.n, text: p.text, hidden: true, render: true } : { n: p.n, render: true };
        return scanDataUrl(p.scan, opts.maxLong || 0).then(function (url) {
          return hasText ? { n: p.n, image: url, text: p.text, hidden: true } : { n: p.n, image: url };
        }, function () { return hasText ? { n: p.n, text: p.text, hidden: true, render: true } : { n: p.n, render: true }; });
      })).then(function (list) { return { total: r.total, pages: list }; });
    }, function () { return null; });
  }

  var API = { readForOcr: readForOcr, isEnabled: isEnabled, load: load, setWasm: setWasm, extract: extract, lines: lines, pages: pages,
    pageCount: pageCount, scanDataUrl: scanDataUrl, WASM_URL: WASM_URL };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (G) G.SMD_RUST_PDF = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
