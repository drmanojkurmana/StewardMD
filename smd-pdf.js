/* StewardMD - the Rust PDF maker on the phone (window.SMD_PDF). ES5, no build step. vault/plans/FASTUP.md 3.4.
 * smd_pdf.wasm is built from rust/smd-pdf (see its README). It turns a small JSON document (text runs, tables, images,
 * rules, page breaks, a footer with page numbers) into a PDF with real, searchable text; Hindi and Telugu are shaped.
 * Fonts (Inter, Noto Sans Devanagari, Noto Sans Telugu; regular and bold) load with the engine on first use.
 *
 *   SMD_PDF.make(doc) -> Promise({ ok: true, bytes: Uint8Array } | { ok: false, error: "missing_glyph: U+738B" ... })
 *     doc: { title, footer: { text: "Page {p} of {n}" }, size, blocks: [...] }; "fonts" is filled in here.
 *   SMD_PDF.on() -> false when switched off (localStorage smd_rust_pdf_make = "0" or ?rustpdfmake=0).
 * Never throws: any failure resolves { ok: false }, and the caller makes the document the other way (the phone's own
 * print engine, then html2canvas). Nothing here sends anything anywhere. */
(function (G) {
  "use strict";
  var BASE = "/vendor/smd-pdf/";
  var FONT_FILES = ["Inter-400", "Inter-700", "NotoSansDevanagari-400", "NotoSansDevanagari-700", "NotoSansTelugu-400", "NotoSansTelugu-700"];
  var FONTS = { regular: [0, 2, 4], bold: [1, 3, 5] };
  var _ready = null, _inject = null;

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
    _ready = get(BASE + "smd_pdf.wasm").then(function (b) { return WebAssembly.instantiate(b, {}); }).then(function (r) {
      var x = (r && r.instance) ? r.instance.exports : r.exports;
      return Promise.all(FONT_FILES.map(function (f) { return get(BASE + "fonts/" + f + ".ttf"); })).then(function (fonts) {
        for (var i = 0; i < fonts.length; i++) {
          var u8 = new Uint8Array(fonts[i]);
          x.pdf_add_font(copyIn(x, u8), u8.length);
        }
        return x;
      });
    }).then(null, function () { _ready = null; return null; });
    return _ready;
  }
  function make(doc) {
    if (!on()) return Promise.resolve({ ok: false, error: "off" });
    return load().then(function (x) {
      if (!x) return { ok: false, error: "engine_unavailable" };
      var d = {}, k;
      for (k in doc) if (Object.prototype.hasOwnProperty.call(doc, k)) d[k] = doc[k];
      d.fonts = FONTS;
      var json = new TextEncoder().encode(JSON.stringify(d));
      var out = x.pdf_make(copyIn(x, json), json.length);
      var len = x.rs_result_len(), ok = x.pdf_ok() === 1;
      var bytes = new Uint8Array(x.memory.buffer, out, len).slice();
      x.rs_free(out, len);
      if (ok) return { ok: true, bytes: bytes };
      return { ok: false, error: new TextDecoder("utf-8").decode(bytes) };
    }).then(null, function (e) { return { ok: false, error: "exception: " + (e && e.message || e) }; });
  }
  // Tests (Node) hand the files in by URL.
  function _setFiles(map) { _inject = map; _ready = null; }
  G.SMD_PDF = { make: make, on: on, load: load, _setFiles: _setFiles, FONTS: FONTS };
})(typeof window !== "undefined" ? window : globalThis);
