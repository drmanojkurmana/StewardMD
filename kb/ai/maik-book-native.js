/* MaiK offline book on native Rust (owner 2026-11-30: "using rust rather than javascript", then "Go ahead native").
 *
 * Why: the 155 MB guideline book as JS rows + a JS-built index needs ~1.7 GB, past the iOS WebView limit, so the app restarted.
 * Here the heavy parts never enter the WebView: the posting lists and the passage text stay in files that the Rust core
 * (local-plugins/capacitor-maik-book, rust/maik-book) memory-maps, so iOS pages them in and out like any file.
 *
 * Split, so results match the JS Book exactly (checked by test/maik-book-native-parity.test.mjs on the real book):
 *   JS (this file):  the term dictionary (~50 MB: sorted terms, idf) and the query side of Book.search - stopwords, UK/US
 *                    spelling, spelling repair, expansion, bigrams, must terms, topic and intent matching. idfOf()/us() stay
 *                    synchronous because anchorsFor()/expansionTerms() in maik-local.js call them synchronously.
 *   Rust:            BM25 over the mmapped postings, coverage, the must/noise/topic/intent multipliers, the stable sort and
 *                    the per-page cap - the loops that touched every posting - and reading passages by byte offset.
 * A NativeBook is async where the JS Book is sync: searchP()/loadRows() return promises; cite()/rowOk() are sync once
 * loadRows() has fetched the ids. maik-local.js uses the P forms for both kinds of book.
 *
 * dict (from the .mbd file, see scripts/build-maik-book-native.mjs):
 *   { n, T, avg, terms (string), starts Int32Array(T+1), idf Float64Array(T), topicIds Uint32Array(n), topics [string],
 *     textLen Uint32Array(n) }
 * backend: { search(req) -> Promise<[[score, idx]]>, rows(ids) -> Promise<[jsonLine]> } (the Capacitor plugin, or the CLI in tests)
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SMD_MAIK_BOOK_NATIVE = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* .mbd: "MBD1", u32 header length, header JSON {n,T,avg,topics,termsBytes}, zero pad to 8, then
   * f64 idf[T], i32 starts[T+1], u32 topicIds[n], u32 textLen[n], utf8 terms. */
  function parseDict(ab) {
    var dv = new DataView(ab), u8 = new Uint8Array(ab);
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== "MBD1") throw new Error("not a MaiK book dictionary");
    var hl = dv.getUint32(4, true);
    var h = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
    var o = (8 + hl + 7) & ~7, n = h.n, T = h.T;
    var idf = new Float64Array(ab, o, T); o += 8 * T;
    var starts = new Int32Array(ab, o, T + 1); o += 4 * (T + 1);
    var topicIds = new Uint32Array(ab, o, n); o += 4 * n;
    var textLen = new Uint32Array(ab, o, n); o += 4 * n;
    var terms = new TextDecoder().decode(u8.subarray(o, o + h.termsBytes));
    return { n: n, T: T, avg: h.avg, topics: h.topics, terms: terms, starts: starts, idf: idf, topicIds: topicIds, textLen: textLen };
  }

  function NativeBook(dict, backend, RAG) {
    this.native = true;
    this.n = dict.n; this.avg = dict.avg; this.idf = dict.idf;
    this.topics = dict.topics; this.topicIds = dict.topicIds; this.textLen = dict.textLen;
    this.tid = RAG.sortedTid(dict.terms, dict.starts);
    this.RAG = RAG; this.be = backend;
    this.cache = new Map();
    var self = this;
    // The meaning search's row filter (maik-book-vec.js topRowsFor): same 250-char floor as Book.search.
    this.rowOk = function (i) { return self.textLen[i] >= RAG.MIN_CHUNK; };
  }
  NativeBook.prototype.idfOf = function (w) { var id = this.tid.get(w); return id === undefined ? undefined : this.idf[id]; };
  NativeBook.prototype.us = function (w) { return this.RAG.Book.prototype.us.call(this, w); };

  /** The request Rust scores. Mirrors Book.search line for line up to the scoring loop. */
  NativeBook.prototype.request = function (q, k) {
    var RAG = this.RAG, self = this, i;
    k = k || 5;
    var wantMask = 0;
    for (i = 0; i < RAG.INTENT.length; i++) if (RAG.INTENT[i][0].test(q)) wantMask |= (1 << i);
    var rawWords = q.split(/\s+/).filter(Boolean).filter(function (w) { return !RAG.QSTOP.has(w.toLowerCase()); });
    var usq = rawWords.map(function (w) { return self.us(w); }).join(" ");
    var pair = RAG.expand(usq), qExp = pair[0], extra = pair[1];
    var ql = " " + qExp.toLowerCase() + " ";
    var topicHit = [];
    for (i = 0; i < this.topics.length; i++) { var t = this.topics[i]; if (t && t.length > 4 && ql.indexOf(t.toLowerCase()) !== -1) topicHit.push(i); }
    var qbase = RAG.toks(qExp + " " + extra);
    var qtBigrams = RAG.bigrams(RAG.toks(qExp)).filter(function (g) {
      return g.split("_").every(function (w) { return (self.idfOf(w) || 0) > 3.0; });
    });
    var qt = qbase.concat(qtBigrams);
    // Rust does the rest of Book.search from here (qw, totalIdf, must, scoring): it holds the full dictionary incl. word pairs.
    return { k: k, k1: 1.5, b: 0.75, qt: qt, topicHit: topicHit, wantMask: wantMask, pageCap: RAG.PAGE_CAP };
  };

  NativeBook.prototype.searchP = function (q, k) { return this.be.search(this.request(q, k)); };
  /** Meaning search in Rust over the memory-mapped vectors: [[cosine, row]] best first, or null when this app build has no
   * native vector search (the caller then uses maik-book-vec.js). qv is the query embedding. */
  NativeBook.prototype.vecTopP = function (qv, k) { return this.be.vec ? this.be.vec(qv, k) : Promise.resolve(null); };

  /** Fetch passages (only the ones not cached) so cite() can run synchronously. */
  NativeBook.prototype.loadRows = function (ids) {
    var self = this, need = [];
    if (self.cache.size > 400) self.cache.clear();   // shortcut: drop all first (a question needs ~40 rows); LRU if it ever matters
    ids.forEach(function (i) { if (!self.cache.has(i) && need.indexOf(i) < 0) need.push(i); });
    if (!need.length) return Promise.resolve();
    return this.be.rows(need).then(function (lines) {
      need.forEach(function (i, j) { self.cache.set(i, JSON.parse(lines[j])); });
    });
  };

  NativeBook.prototype.cite = function (i) {
    var r = this.cache.get(i);
    if (!r) throw new Error("row " + i + " not loaded");
    var raw = (r.headings || []).join(" > "), t = this.topics[this.topicIds[i]];
    var head = (t && t !== raw) ? (t + " > " + raw) : raw;
    var pages = r.pages || [];
    var mn = pages.length ? Math.min.apply(null, pages) : null, mx = pages.length ? Math.max.apply(null, pages) : null;
    var pg = mn == null ? "" : ("p." + mn + (pages.length > 1 && mx !== mn ? ("–" + mx) : ""));
    return { heading: head || "(untitled)", page: pg, text: r.text, chunk: r.i != null ? r.i : i };
  };

  return { NativeBook: NativeBook, parseDict: parseDict };
});
