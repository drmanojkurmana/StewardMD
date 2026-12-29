/* kb/ai/maik-book-vec.js — window.SMD_MAIK_BOOK_VEC
 *
 * Meaning search over the offline book, for the ONE case where keyword search carries the answer
 * alone: the router named no disease. MaiK Lite's book search (maik-local.js retrieveGrounding)
 * then fuses its keyword pool with the nearest book rows by EmbeddingGemma 2 vectors.
 *
 * Measured 2026-11-21 (scripts bench, real book, phone-identical prefixes, int8 vectors):
 *   router-miss key points 49.0% -> 54.5%; 390 cancer questions 42.7% -> 50.6%.
 *   When the router DID name a disease, fusion did not help (85.4% -> 84.8%), so it never runs then.
 *
 * Runs only when ALL hold, else every call yields null and retrieval is exactly as before:
 *   - flag smd_maik_book_vec === "1" (default OFF)
 *   - the active book is the one these vectors were built for (meta.bookSha256 === KB store SHA256)
 *   - the On-phone search pack is installed and the native embed() exists (window.SMD_EMBED_LOCAL)
 * Vectors: 55,385 x 768 int8 (42.5 MB) fetched once from models.stewardmd.in and kept in IndexedDB
 * under their sha256. Never dequantised in memory: dot products run on the int8 rows.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SMD_MAIK_BOOK_VEC = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FLAG = "smd_maik_book_vec";
  /* One vector file per book (2026-11-30: guide1 added). Picked from the KB store's active book at call time. */
  var VEC = {
    onco1: { base: "https://models.stewardmd.in/maik/maik-lite-kb-onco1.vec-q8", sha: "25a4558667efe3a8" },
    guide1: { base: "https://models.stewardmd.in/maik/maik-kb-guide1.vec-q8", sha: "12e012f9a9d21af2" }
  };
  function kbStore() { return g().SMD_MAIK_KB_STORE || null; }
  function guideBook() { var K = kbStore(); return !!(K && K.GUIDE); }
  function cfg() { return guideBook() ? VEC.guide1 : VEC.onco1; }
  var DIMS = 768;
  var POOL = 30;                          // dense candidates fused with the keyword pool
  var RRF_K = 60;
  var MIN_ROW_CHARS = 250;                // same floor Book.search applies (maik-lite-rag.js MIN_CHUNK)
  var IDB = "smd-maik-bookvec", STORE = "v";

  function g() { return (typeof window !== "undefined") ? window : (typeof self !== "undefined" ? self : {}); }
  function lget(k) { try { return g().localStorage.getItem(k); } catch (e) { return null; } }
  // The guideline book is built to be searched by meaning, so it needs no separate switch.
  function flagOn() { return guideBook() || lget(FLAG) === "1"; }
  function embedder() { var E = g().SMD_EMBED_LOCAL; return (E && E.packReady && E.packReady() && E.embedAvailable && E.embedAvailable()) ? E : null; }

  var _meta = null, _vec = null, _p = null;
  // Download state for the Settings button (maik-engine.js): progress while fetching, and a marker
  // (the vector file's sha) once it is stored, so the row can say "downloaded" without opening IndexedDB.
  var MARK = "smd_maik_book_vec_have";
  var _st = { downloading: false, frac: 0, err: null }, _subs = [];
  function emit() { _subs.slice().forEach(function (fn) { try { fn(_st); } catch (e) {} }); }
  function subscribe(fn) { _subs.push(fn); return function () { _subs = _subs.filter(function (f) { return f !== fn; }); }; }
  function state() { return _st; }
  function downloaded() { return lget(MARK) === cfg().sha; }
  function readWithProgress(r, total) {
    if (!r.body || !r.body.getReader || !total) return r.arrayBuffer();
    var reader = r.body.getReader(), buf = new Uint8Array(total), got = 0;
    function pump() {
      return reader.read().then(function (x) {
        if (x.done) return buf.buffer;
        if (got + x.value.length > total) throw new Error("vector file larger than expected");
        buf.set(x.value, got); got += x.value.length;
        _st = { downloading: true, frac: got / total, err: null }; emit();
        return pump();
      });
    }
    return pump();
  }

  /** Cheap synchronous gate: flag, search pack, native embed. The book check happens in load(). */
  function available() { return flagOn() && !!embedder(); }

  function idb(mode, fn) {
    return new Promise(function (res) {
      try {
        var rq = indexedDB.open(IDB, 1);
        rq.onupgradeneeded = function () { try { rq.result.createObjectStore(STORE); } catch (e) {} };
        rq.onsuccess = function () {
          try {
            var t = rq.result.transaction(STORE, mode), r = fn(t.objectStore(STORE));
            t.oncomplete = function () { res(r && ("result" in Object(r)) ? r.result : null); };
            t.onerror = function () { res(null); };
          } catch (e) { res(null); }
        };
        rq.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }

  /** Meta + int8 rows, or rejects. Cached in memory and IndexedDB; a different book rejects. */
  function load(opt) {
    if (_vec) return Promise.resolve({ meta: _meta, vec: _vec });
    if (_p) return _p;
    var fx = (opt && opt.fetch) || g().fetch;
    if (typeof fx !== "function") return Promise.reject(new Error("no fetch"));
    var kbSha = (opt && opt.bookSha) || (g().SMD_MAIK_KB_STORE && g().SMD_MAIK_KB_STORE.SHA256);
    var C = cfg(), BASE = C.base, META_SHA = C.sha;
    _p = fx(BASE + ".json").then(function (r) { if (!r.ok) throw new Error("meta " + r.status); return r.json(); })
      .then(function (m) {
        if (!m || m.dims !== DIMS || !(m.scale > 0) || !m.rows) throw new Error("bad meta");
        if (m.bookSha256 !== kbSha) throw new Error("vectors are for another book");
        if (String(m.sha256 || "").slice(0, 16) !== META_SHA) throw new Error("unexpected vector file");
        return (opt && opt.store === false ? Promise.resolve(null) : idb("readonly", function (s) { return s.get(META_SHA); }))
          .then(function (cached) {
            if (cached && cached.byteLength === m.rows * DIMS) return { m: m, ab: cached };
            _st = { downloading: true, frac: 0, err: null }; emit();
            return fx(BASE + ".i8").then(function (r) { if (!r.ok) throw new Error("vectors " + r.status); return readWithProgress(r, m.rows * DIMS); })
              .then(function (ab) {
                if (ab.byteLength !== m.rows * DIMS) throw new Error("vector size " + ab.byteLength);
                if (!(opt && opt.store === false)) {
                  idb("readwrite", function (s) { s.clear(); return s.put(ab, META_SHA); }).then(function () {
                    try { g().localStorage.setItem(MARK, META_SHA); } catch (e) {}
                    emit();
                  });
                }
                return { m: m, ab: ab };
              });
          });
      }).then(function (x) {
        _meta = x.m; _vec = new Int8Array(x.ab);
        _st = { downloading: false, frac: 1, err: null }; emit();
        return { meta: _meta, vec: _vec };
      })
      .catch(function (e) { _p = null; _st = { downloading: false, frac: 0, err: String((e && e.message) || e) }; emit(); throw e; });
    return _p;
  }

  /** Top-k row indices by cosine to a unit query vector, int8 rows (score scaled back to cosine). */
  function topRowsFor(qv, vec, meta, k, rows) {
    var n = meta.rows, s = new Float32Array(n), i, d, o, acc;
    for (i = 0; i < n; i++) {
      acc = 0; o = i * DIMS;
      for (d = 0; d < DIMS; d++) acc += vec[o + d] * qv[d];
      s[i] = acc / meta.scale;
    }
    var idx = [];
    // rows: the JS book's rows, or the native book's rowOk(i) (no rows in memory there)
    for (i = 0; i < n; i++) if (!rows || (typeof rows === "function" ? rows(i) : (rows[i] && String(rows[i].text || "").length >= MIN_ROW_CHARS))) idx.push(i);
    idx.sort(function (a, b) { return s[b] - s[a]; });
    var out = [];
    for (i = 0; i < Math.min(k, idx.length); i++) out.push([s[idx[i]], idx[i]]);
    return out;
  }

  /** Dense pool for a question: [[cosine, row], ...] best first, or null when anything is missing. */
  function topRows(question, k, rows, opt) {
    if (!available() && !(opt && opt.force)) return Promise.resolve(null);
    var E = (opt && opt.embedder) || embedder();
    var lp;
    try { lp = load(opt); } catch (e) { return Promise.resolve(null); }   // never throw into the search
    return lp.then(function (x) {
      return E.embedText(String(question || "")).then(function (qv) {
        if (!qv || qv.length !== DIMS) return null;
        return topRowsFor(qv, x.vec, x.meta, k || POOL, rows);
      });
    }).catch(function () { return null; });
  }

  /** The question's embedding only (the native book searches the vectors itself, kb/ai/maik-book-native.js). */
  function queryVec(question, opt) {
    if (!available() && !(opt && opt.force)) return Promise.resolve(null);
    var E = (opt && opt.embedder) || embedder();
    if (!E) return Promise.resolve(null);   // force skips the check above, and a null here threw away the whole answer
    return E.embedText(String(question || "")).then(function (qv) { return (qv && qv.length === DIMS) ? qv : null; }, function () { return null; });
  }

  /** Reciprocal-rank fusion of the keyword pool and the dense pool, in Book.search's [score, row]
   * shape. Keyword hits keep their own score; dense-only rows get a keyword-scale score so the
   * MIN_SCORE gate and the rerank downstream treat them like any other candidate. */
  function fuse(bm, dense, k, minScore, rrfK) {
    if (!dense || !dense.length) return bm.slice(0, k);
    var rrf = {}, order = [], bmScore = {}, sim = {}, top = bm.length ? bm[0][0] : minScore, K = rrfK || RRF_K;
    function add(i, r) { if (!(i in rrf)) { rrf[i] = 0; order.push(i); } rrf[i] += 1 / (K + r); }
    bm.forEach(function (h, r) { bmScore[h[1]] = h[0]; add(h[1], r); });
    dense.forEach(function (h, r) { sim[h[1]] = h[0]; add(h[1], r); });
    order.sort(function (a, b) { return rrf[b] - rrf[a]; });
    return order.slice(0, k).map(function (i) {
      return [(i in bmScore) ? bmScore[i] : Math.max(minScore, top * sim[i]), i];
    });
  }

  function reset() { _meta = null; _vec = null; _p = null; }

  return { FLAG: FLAG, DIMS: DIMS, POOL: POOL, BYTES: 55385 * DIMS, available: available, load: load, topRows: topRows,
           state: state, subscribe: subscribe, downloaded: downloaded,
           topRowsFor: topRowsFor, queryVec: queryVec, fuse: fuse, reset: reset };
});
