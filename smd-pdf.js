/* StewardMD - the Rust PDF maker on the phone (window.SMD_PDFMAKE). ES5, no build step. vault/plans/FASTUP.md 3.4.
 * smd_pdf.wasm is built from rust/smd-pdf (see its README). It turns a small JSON document (text runs, tables, images,
 * rules, page breaks, a footer with page numbers) into a PDF with real, searchable text; Hindi and Telugu are shaped.
 * Fonts: Inter loads with the engine on first use; the Noto font of an Indian script (Devanagari, Telugu, Tamil,
 * Kannada, Malayalam, Bengali, Gujarati, Gurmukhi, Odia; regular and bold) loads the first time a document uses it.
 *
 *   SMD_PDFMAKE.make(doc) -> Promise({ ok: true, bytes: Uint8Array } | { ok: false, error: "missing_glyph: U+738B" ... })
 *     doc: { title, footer: { text: "Page {p} of {n}" }, size, blocks: [...] }; "fonts" is filled in here.
 *   SMD_PDFMAKE.on() -> false when switched off (localStorage smd_rust_pdf_make = "0" or ?rustpdfmake=0).
 * Never throws: any failure resolves { ok: false }, and the caller makes the document the other way (the phone's own
 * print engine, then html2canvas). Nothing here sends anything anywhere. */
(function (G) {
  "use strict";
  var BASE = "/vendor/smd-pdf/";
  // Fallback order. Inter always; a script's Noto font loads (and registers) only when a document uses that script.
  var SCRIPTS = [
    { f: "Inter", re: null },
    { f: "NotoSansDevanagari", re: /[\u0900-\u097F\uA8E0-\uA8FF]/ },
    { f: "NotoSansTelugu", re: /[\u0C00-\u0C7F]/ },
    { f: "NotoSansTamil", re: /[\u0B80-\u0BFF]/ },
    { f: "NotoSansKannada", re: /[\u0C80-\u0CFF]/ },
    { f: "NotoSansMalayalam", re: /[\u0D00-\u0D7F]/ },
    { f: "NotoSansBengali", re: /[\u0980-\u09FF]/ },
    { f: "NotoSansGujarati", re: /[\u0A80-\u0AFF]/ },
    { f: "NotoSansGurmukhi", re: /[\u0A00-\u0A7F]/ },
    { f: "NotoSansOriya", re: /[\u0B00-\u0B7F]/ },
    // symbols Inter lacks (check boxes, heavy ticks, dingbats); one weight, used for bold too
    { f: "NotoSansSymbols2", one: true, re: /[\u2190-\u21FF\u2300-\u23FF\u2460-\u27BF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF]/ }
  ];
  var ONE = {}; for (var si = 0; si < SCRIPTS.length; si++) if (SCRIPTS[si].one) ONE[SCRIPTS[si].f] = 1;
  var _ready = null, _inject = null, _ids = {}, _pending = {};

  function on() {
    try { var m = (G.location && G.location.search || "").match(/[?&]rustpdfmake=([01])/); if (m) return m[1] === "1"; } catch (e) {}
    try { return G.localStorage.getItem("smd_rust_pdf_make") !== "0"; } catch (e2) { return true; }
  }
  function get(url) {
    if (_inject && _inject[url]) return Promise.resolve(_inject[url]);
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.arrayBuffer(); });
  }
  function copyIn(x, u8) {
    var p = x.rs_alloc(u8.length);
    new Uint8Array(x.memory.buffer, p, u8.length).set(u8);
    return p;
  }
  function load() {
    if (_ready) return _ready;
    if (typeof WebAssembly === "undefined") return Promise.resolve(null);
    _ids = {}; _pending = {};
    _ready = get(BASE + "smd_pdf.wasm").then(function (b) { return WebAssembly.instantiate(b, {}); }).then(function (r) {
      var x = (r && r.instance) ? r.instance.exports : r.exports;
      return fonts(x, ["Inter"]).then(function () { return x; });
    }).then(null, function () { _ready = null; return null; });
    return _ready;
  }
  // register the regular and bold files of these families (once each); resolves when all are in
  function fonts(x, fams) {
    return Promise.all(fams.map(function (fam) {
      if (_ids[fam]) return _ids[fam];
      if (!_pending[fam]) {
        var files = ONE[fam] ? [get(BASE + "fonts/" + fam + "-400.ttf")] : [get(BASE + "fonts/" + fam + "-400.ttf"), get(BASE + "fonts/" + fam + "-700.ttf")];
        _pending[fam] = Promise.all(files).then(function (bufs) {
          var ids = bufs.map(function (buf) { var u8 = new Uint8Array(buf); return x.pdf_add_font(copyIn(x, u8), u8.length); });
          if (ids.length === 1) ids.push(ids[0]);
          _ids[fam] = ids;
          return ids;
        }, function (e) { delete _pending[fam]; throw e; });
      }
      return _pending[fam];
    }));
  }
  function needed(json) {
    var out = [];
    for (var i = 0; i < SCRIPTS.length; i++) if (!SCRIPTS[i].re || SCRIPTS[i].re.test(json)) out.push(SCRIPTS[i].f);
    return out;
  }
  function make(doc) {
    if (!on()) return Promise.resolve({ ok: false, error: "off" });
    return load().then(function (x) {
      if (!x) return { ok: false, error: "engine_unavailable" };
      var d = {}, k;
      for (k in doc) if (Object.prototype.hasOwnProperty.call(doc, k) && k !== "fonts") d[k] = doc[k];
      var fams = needed(JSON.stringify(d));
      return fonts(x, fams).then(function (pairs) {
        d.fonts = { regular: pairs.map(function (p) { return p[0]; }), bold: pairs.map(function (p) { return p[1]; }) };
        var json = new TextEncoder().encode(JSON.stringify(d));
        var out = x.pdf_make(copyIn(x, json), json.length);
        var len = x.rs_result_len(), ok = x.pdf_ok() === 1;
        var bytes = new Uint8Array(x.memory.buffer, out, len).slice();
        x.rs_free(out, len);
        if (ok) return { ok: true, bytes: bytes };
        return { ok: false, error: new TextDecoder("utf-8").decode(bytes) };
      });
    }).then(null, function (e) { return { ok: false, error: "exception: " + (e && e.message || e) }; });
  }
  // Tests (Node) hand the files in by URL.
  function _setFiles(map) { _inject = map; _ready = null; }
  G.SMD_PDFMAKE = { make: make, on: on, load: load, _setFiles: _setFiles, SCRIPTS: SCRIPTS, _needed: needed };
})(typeof window !== "undefined" ? window : globalThis);
