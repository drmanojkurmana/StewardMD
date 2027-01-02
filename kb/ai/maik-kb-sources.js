/* kb/ai/maik-kb-sources.js - window.SMD_MAIK_KB_SOURCES
 * Independent Knowledge Base sources behind flag smd_maik_kb_sources (default OFF).
 * Each source lives in exactly one place: no passage repeats across sources.
 * ES5 only. Say "Knowledge Base", never the other word, in user text.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SMD_MAIK_KB_SOURCES = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var FLAG = "smd_maik_kb_sources";
  var TICK_PREFIX = "smd_maik_kb_src_";
  var NEAR_THRESHOLD = 0.8;

  function sourcesOn(store) {
    try {
      var ls = store || (typeof localStorage !== "undefined" ? localStorage : null);
      return !!(ls && ls.getItem(FLAG) === "1");
    } catch (e) { return false; }
  }

  /* Sizes and sha256 of the split build (out2, 2026-12-22). The .mbx is the slim index (pairs on <3 rows dropped). */
  var SOURCES = [
    { id: "standard", label: "Standard Knowledge Base", sub: "Core medicine. Searched by words.",
      tickDefault: true, hasVectors: false,
      files: [{ name: "maik-kb-standard.jsonl", bytes: 38490811, sha: "5805d798632449992f31152d809fd8d74052d6b494feb508bcbe0a24b9b443a3", rows: 42143 }] },
    { id: "cancer", label: "Cancer notes", sub: "Cancer only. Searched by words.",
      tickDefault: false, hasVectors: false,
      files: [{ name: "maik-kb-cancer.jsonl", bytes: 7070635, sha: "8a5628524744744482924c51766453a404bc7bc42b44320f4800b4b792cd9776", rows: 13209 }] },
    { id: "guidelines", label: "Guidelines and textbooks", sub: "Guidelines and textbooks only. Word index and meaning vectors included.",
      tickDefault: false, hasVectors: true,
      files: [
        { name: "maik-kb-guidelines.jsonl", bytes: 110714810, sha: "b365805664a2f251cf249d6c6a98b602c2c0925ed558fe1406e8bc28dd5fc9f1", rows: 64266 },
        { name: "maik-kb-guidelines.mbx", bytes: 109018834, sha: "1862244e1a9581baca89cff678bb7045b04d242120c354faf60976c4204c6e33" },
        { name: "maik-kb-guidelines.mbd", bytes: 6677554, sha: "d34f083424322cc90e9adf26b76c51304a28b8e3560b12f84e7980284b7a0b32" },
        { name: "maik-kb-guidelines.vec-q8.i8", bytes: 49356288, sha: "a95e630f929ba335e8024c5932f93e41688adf1274c3fdd9d6bdcc416f5fbb1d", vec: { dims: 768, scale: 350.97271728515625 } }
      ] },
    { id: "meaning", label: "Meaning search pack", sub: "Finds passages that mean the same thing. Needs a ticked reference with vectors.",
      tickDefault: false, hasVectors: false, isPack: true,
      files: [{ name: "embedding-gemma-2", bytes: 210000000, sha: "PENDING", packId: "embedding-gemma-2" }] }
  ];
  /* Old nested files, deleted on first run of the new code when the flag is on. */
  var OLD_NESTED_FILES = ["maik-lite-kb-onco1.jsonl", "maik-kb-guide1.jsonl", "maik-kb-guide1.mbx", "maik-kb-guide1.mbd", "maik-kb-guide1.vec-q8.i8", "maik-lite-kb-onco1.vec-q8.i8", "maik-lite-kb-onco1.vec-q8.json", "maik-kb-guide1.vec-q8.i8", "maik-kb-guide1.vec-q8.json"];
  /* The base file stays: it becomes the Standard source file after the split build renames it.
     Until then the old base name is kept so flag-off behaviour is untouched. */
  var OLD_MARK_KEYS = ["smd_maik_kb_installed", "smd_maik_kb_sha"];

  function byId(id) { for (var i = 0; i < SOURCES.length; i++) if (SOURCES[i].id === id) return SOURCES[i]; return null; }
  function totalBytes(src) { return src.files.reduce(function (a, f) { return a + (f.bytes || 0); }, 0); }
  function sizeLabel(src) { var b = totalBytes(src); return b ? (Math.round(b / 100000) / 10) + " MB" : "size pending"; }
  function tickKey(id) { return TICK_PREFIX + id; }
  function isTicked(id, store) {
    var s = byId(id); if (!s) return false;
    try { var ls = store || (typeof localStorage !== "undefined" ? localStorage : null); var v = ls && ls.getItem(tickKey(id)); if (v === "1") return true; if (v === "0") return false; } catch (e) {}
    return !!s.tickDefault;
  }
  function setTicked(id, on, store) {
    try { var ls = store || (typeof localStorage !== "undefined" ? localStorage : null); if (ls) ls.setItem(tickKey(id), on ? "1" : "0"); } catch (e) {}
    return isTicked(id, store);
  }
  function tickedIds(store) { return SOURCES.filter(function (s) { return isTicked(s.id, store); }).map(function (s) { return s.id; }); }

  /* Meaning search is on only when the pack is ticked and installed and a ticked, installed source has vectors. */
  function meaningOn(state, store) {
    state = state || {};
    if (!isTicked("meaning", store) || !state.meaning) return false;
    return SOURCES.some(function (s) { return s.hasVectors && isTicked(s.id, store) && !!state[s.id]; });
  }

  /* --- dedup: a passage lives in exactly one source, the most specific one --- */
  function normalizeText(t) {
    return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function textHash(t) {
    var s = normalizeText(t), h1 = 0x811c9dc5, h2 = 5381, i, c;
    for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = (Math.imul(h2, 33) ^ c) >>> 0; }
    return ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + h2.toString(16)).slice(-8) + ":" + s.length;
  }
  function shingles(t, n) {
    var w = normalizeText(t).split(" ").filter(Boolean), out = {}, i;
    n = n || 5;
    if (!w.length) return out;
    if (w.length < n) { out[w.join(" ")] = 1; return out; }
    for (i = 0; i + n <= w.length; i++) out[w.slice(i, i + n).join(" ")] = 1;
    return out;
  }
  function jaccard(a, b) {
    var ka = Object.keys(a), kb = Object.keys(b), inter = 0, i;
    if (!ka.length && !kb.length) return 1;
    for (i = 0; i < ka.length; i++) if (b[ka[i]]) inter++;
    var uni = ka.length + kb.length - inter;
    return uni ? inter / uni : 0;
  }
  function isNearDup(aText, bText, threshold) {
    return jaccard(shingles(aText), shingles(bText)) >= (threshold == null ? NEAR_THRESHOLD : threshold);
  }
  var CANCER_RE = /cancer|carcinoma|oncolog|tumou?r|neoplasm|lymphoma|leukaemia|leukemia|sarcoma|melanoma|myeloma|metasta/i;
  var GUIDE_RE = /guideline|recommendation|CMDT|DeVita|Nelson|API textbook|textbook/i;
  function classify(row) {
    var src = row && row.source;
    if (src === "standard" || src === "cancer") return src;
    if (src === "guidelines" || src === "guideline" || src === "textbook") return "guidelines";
    var head = String((row && (row.headings || []).join(" ")) || "");
    var hay = head + " " + String((row && row.text) || "");
    if (GUIDE_RE.test(head)) return "guidelines";
    if (CANCER_RE.test(hay)) return "cancer";
    if (GUIDE_RE.test(hay)) return "guidelines";
    return "standard";
  }
  var SPECIFICITY = { standard: 0, guidelines: 1, cancer: 2 };
  /* Split rows into sources. Exact dup = normalised hash. Near dup = 5-word shingle Jaccard >= 0.8.
     Most specific wins: cancer > guidelines > standard. Returns {sources, report}. */
  function splitRows(rows) {
    var out = { standard: [], cancer: [], guidelines: [] };
    var seen = {}, kept = [], report = { input: rows.length, exactRemoved: 0, nearRemoved: 0, pairs: {}, threshold: NEAR_THRESHOLD, method: "normalised hash + 5-word shingle Jaccard (8-hash min-hash candidates)" };
    function pairKey(a, b) { return [a, b].sort().join("+"); }
    function bump(a, b) { var k = pairKey(a, b); report.pairs[k] = (report.pairs[k] || 0) + 1; }
    // Min-hash sketch: each row is indexed by its 8 smallest shingle hashes, and only rows sharing one get a full Jaccard
    // (all-pairs was 7e9 checks on 120k rows; indexing every shingle overflowed memory). Rows with Jaccard >= 0.8 share the
    // smallest hash with probability 0.8 on its own, so near-duplicates are found almost always.
    var post = new Map();   // build-script only
    function hnum(str) { var x = 2166136261; for (var i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
    function hashSet(sh) { var a = Object.keys(sh).map(hnum).sort(function (x, y) { return x - y; }), o = [], i; for (i = 0; i < a.length; i++) if (!i || a[i] !== a[i - 1]) o.push(a[i]); return o; }
    function jacInts(a, b) { var i = 0, j = 0, n = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { n++; i++; j++; } else if (a[i] < b[j]) i++; else j++; } var u = a.length + b.length - n; return u ? n / u : 1; }
    function index(idx, hs) { for (var j = 0, a; j < hs.length && j < 8; j++) { a = post.get(hs[j]); if (!a) post.set(hs[j], a = []); a.push(idx); } }
    rows.forEach(function (row) {
      var dest = classify(row), h = textHash(row && row.text);
      if (seen[h]) {
        var prev = seen[h];
        bump(prev.dest, dest); report.exactRemoved++;
        if (SPECIFICITY[dest] > SPECIFICITY[prev.dest]) { prev.row = row; prev.dest = dest; }
        return;
      }
      var hs = hashSet(shingles(row && row.text)), near = null, tried = {}, j, k, p;
      for (j = 0; j < hs.length && j < 8 && !near; j++) {
        p = post.get(hs[j]); if (!p) continue;
        for (k = 0; k < p.length; k++) { if (tried[p[k]]) continue; tried[p[k]] = 1; if (jacInts(hs, kept[p[k]].hs) >= NEAR_THRESHOLD) { near = kept[p[k]]; break; } }
      }
      if (near) {
        bump(near.dest, dest); report.nearRemoved++;
        if (SPECIFICITY[dest] > SPECIFICITY[near.dest]) { near.row = row; near.dest = dest; near.hs = hs; near.hash = h; seen[h] = near; index(near.idx, hs); }
        return;
      }
      var rec = { row: row, dest: dest, hs: hs, hash: h, idx: kept.length };
      seen[h] = rec; kept.push(rec); index(rec.idx, hs);
    });
    kept.forEach(function (r) { out[r.dest].push(r.row); });
    report.kept = kept.length;
    report.counts = { standard: out.standard.length, cancer: out.cancer.length, guidelines: out.guidelines.length };
    return { sources: out, report: report };
  }
  function hashesOverlap(aRows, bRows) {
    var s = {}, i;
    for (i = 0; i < aRows.length; i++) s[textHash(aRows[i].text)] = 1;
    for (i = 0; i < bRows.length; i++) if (s[textHash(bRows[i].text)]) return true;
    return false;
  }

  /* Merge [score,row] hits from many books. tagged: [{source, hits:[[score,localRow]]}]
     Output rows are "source:localRow" so cite can route back. One source: order unchanged. */
  function mergeHits(tagged, k) {
    var all = [];
    (tagged || []).forEach(function (t, si) {
      (t.hits || []).forEach(function (h, ri) { all.push({ score: h[0], row: t.source + ":" + h[1], si: si, ri: ri }); });
    });
    all.sort(function (a, b) { return (b.score - a.score) || (a.si - b.si) || (a.ri - b.ri); });
    return all.slice(0, k || all.length).map(function (x) { return [x.score, x.row]; });
  }
  function parseRowRef(ref) { var s = String(ref), i = s.indexOf(":"); return i < 0 ? { source: "", row: Number(s) || 0 } : { source: s.slice(0, i), row: Number(s.slice(i + 1)) || 0 }; }

  /* BM25 scores from separate Books are NOT comparable until their statistics agree: each Book
     computes idf over its own rows only and normalises by its own average length, so a merged
     sort by raw score favours whichever source's scale runs hot (measured 2026-12-22, real books:
     separate sources vs the single guide1 book, top-3 overlap 79.1%, right-page@3 61.7% vs 63.8%).
     unifyBookStats rewrites every book's idf/avg to the statistics of the union corpus - the same
     formula Book uses, idf = log(1 + (N - df + 0.5) / (df + 0.5)) with df summed across sources -
     so a passage scores exactly as it would in the single book and mergeHits can sort by score.
     Each book's idfOf is also pointed at the union vocabulary: Book.search prepares its query
     (spelling repair, word-pair filter, coverage denominator, must terms) from idfOf, and a term
     absent from one source would otherwise change that source's query and rescale every score.
     Books must expose their terms (Map tid, or sortedTid's _terms/_starts); if one cannot be
     enumerated nothing is mutated and null is returned. */
  function bookTerms(book) {
    var tid = book && book.tid, out = [], i;
    if (!tid) return null;
    if (typeof tid.forEach === "function") { tid.forEach(function (id, term) { out[id] = term; }); return out; }
    if (tid._terms != null && tid._starts && tid._termAt) { for (i = 0; i < tid._starts.length - 1; i++) out[i] = tid._termAt(i); return out; }
    return null;
  }
  function unifyBookStats(books) {
    books = (books || []).filter(Boolean);
    if (!books.length) return null;
    var perBook = [], n = 0, totalLen = 0, gdf = {}, i, j, terms, df;
    for (i = 0; i < books.length; i++) {
      terms = bookTerms(books[i]);
      if (!terms || !books[i].off || !books[i].idf) return null;
      perBook.push(terms); n += books[i].n; totalLen += books[i].avg * books[i].n;
      for (j = 0; j < terms.length; j++) { df = books[i].off[j + 1] - books[i].off[j]; if (df) gdf[terms[j]] = (gdf[terms[j]] || 0) + df; }
    }
    var avg = totalLen / Math.max(1, n), gidf = {};
    for (var t in gdf) gidf[t] = Math.log(1 + (n - gdf[t] + 0.5) / (gdf[t] + 0.5));
    for (i = 0; i < books.length; i++) {
      terms = perBook[i];
      for (j = 0; j < terms.length; j++) books[i].idf[j] = gidf[terms[j]];
      books[i].avg = avg;
      (function (bk) { bk.idfOf = function (w) { return gidf[w]; }; })(books[i]);
    }
    return { n: n, avg: avg, books: books.length };
  }

  function cleanupPlan(existingNames) {
    var have = {}; (existingNames || []).forEach(function (n) { have[n] = 1; });
    return OLD_NESTED_FILES.filter(function (n) { return have[n]; });
  }
  /* Row state for the settings screen. st: {installed, downloading, frac, err} */
  function rowState(src, st) {
    st = st || {};
    if (st.err) return { status: "error", text: "Download failed: " + st.err, action: "Retry" };
    if (st.downloading) return { status: "downloading", text: "Downloading " + Math.round((st.frac || 0) * 100) + "%", action: "Cancel" };
    if (st.installed) return { status: "installed", text: "On this phone, " + sizeLabel(src) + ".", action: "Remove" };
    return { status: "none", text: "Not on this phone, " + sizeLabel(src) + ".", action: "Download" };
  }

  return { FLAG: FLAG, SOURCES: SOURCES, OLD_NESTED_FILES: OLD_NESTED_FILES, OLD_MARK_KEYS: OLD_MARK_KEYS,
    NEAR_THRESHOLD: NEAR_THRESHOLD, sourcesOn: sourcesOn, byId: byId, totalBytes: totalBytes, sizeLabel: sizeLabel,
    isTicked: isTicked, setTicked: setTicked, tickedIds: tickedIds, meaningOn: meaningOn,
    normalizeText: normalizeText, textHash: textHash, shingles: shingles, jaccard: jaccard, isNearDup: isNearDup,
    classify: classify, splitRows: splitRows, hashesOverlap: hashesOverlap, mergeHits: mergeHits, parseRowRef: parseRowRef, unifyBookStats: unifyBookStats,
    cleanupPlan: cleanupPlan, rowState: rowState };
});
