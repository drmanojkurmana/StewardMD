/* kb/ai/maik-lite-kb-store.js — window.SMD_MAIK_KB_STORE
 *
 * Downloads and caches the book-chunk asset that kb/ai/maik-lite-rag.js searches, and builds
 * the in-memory BM25 index from it. A deliberately SMALL, single-purpose sibling to
 * maik-models.js's downloader rather than a reuse of it: this is a data asset, not a
 * selectable model, and does not belong in the MaiK model picker.
 *
 * SAME lesson as tonight's install-check bug (see vault/decisions/Decisions.md,
 * 2026-09-03): the "already downloaded" check must compare CONTENT (a stored sha256),
 * not just size, or a republished asset with the same byte count silently never
 * re-downloads. Applied here from the start rather than re-discovered later.
 *
 * Unlike the multi-GB model packs, this file is small enough (38 MB) that a real
 * SHA-256 verification via Web Crypto is cheap - no size+magic compromise needed.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SMD_MAIK_KB_STORE = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DIR = "DATA";                 // Directory.Data -> Documents on iOS, matches maik-models.js
  var SUBDIR = "maik-kb";
  // Two published books. "base" is the original 42,176-row book. "onco1" is the same rows plus
  // 13,209 oncology study notes rewritten from a cancer textbook (2026-11-21, owner approved).
  // Flag smd_maik_kb_onco = "1" picks onco1; anything else keeps the base book, byte for byte
  // the previous behaviour. Read once at load: a switch takes effect on the next app start, and
  // the SHA marker below makes the device fetch the other file (each keeps its own file name).
  var BOOKS = {
    base: { name: "maik-lite-kb.jsonl", bytes: 37976783, rows: 42176,
            sha: "96b4504ac62dfa50d672913aa7d52fbdb5f949de0b52dc9aed2fd73e74be480b" },
    onco1: { name: "maik-lite-kb-onco1.jsonl", bytes: 44952641, rows: 55385,
             sha: "9de2045d281fc05473b809401bd7dc2b3df9520505ab84c58be03d76dc5f4b43" },
    // guide1 (2026-11-30): onco1's rows unchanged, then 64,266 section-aware chunks from Indian and international guidelines and
    // four textbooks (CMDT 2025, DeVita, Nelson, API), near-duplicates merged. Searched with BM25 + EmbeddingGemma 2 vectors.
    guide1: { name: "maik-kb-guide1.jsonl", bytes: 154827810, rows: 119651,
              sha: "9842b4269611edaa9c3d24c91c87f43d6391e37396a26651b6725eb041bc8303",
              // Native search files (scripts/build-maik-book-native.mjs, rust/maik-book). On iOS the Rust core memory-maps the
              // index and the book, so this book never builds in WebView memory (owner 2026-11-30: the JS build restarted the app).
              native: [
                { name: "maik-kb-guide1.mbx", bytes: 317960438, sha: "3a5b2a682d22a1761ef3c818c3e5e623c42a9d1a2148c2f936e9afbcca0b4524" },
                { name: "maik-kb-guide1.mbd", bytes: 8045472, sha: "ecf6e746718673a97ec23715c347912706c157118a630a61d983656f9cad23ca" },
                // Meaning-search vectors as a FILE the Rust core maps (owner 2026-11-30: bring the load down). Same bytes as
                // maik-book-vec.js downloads into IndexedDB; on iOS they no longer sit in WebView memory.
                { name: "maik-kb-guide1.vec-q8.i8", bytes: 91891968, sha: "12e012f9a9d21af256047efa8b75c912f717b102094631bd2f46d74b564f1c74",
                  vec: { dims: 768, scale: 350.97271728515625 } }
              ] }
  };
  var FLAG_ONCO = "smd_maik_kb_onco";
  function oncoOn() { try { return localStorage.getItem(FLAG_ONCO) === "1"; } catch (e) { return false; } }
  /* Guideline book: an explicit switch wins ("1" on, "0" off); with no switch it follows the active pack, so MAiK Clinical
   * gets the hybrid guideline lookup it was tuned for without a separate step (owner 2026-11-30). */
  var FLAG_GUIDE = "smd_maik_kb_guide1";
  function guideOn() {
    try {
      var v = localStorage.getItem(FLAG_GUIDE);
      if (v === "1" || v === "0") return v === "1";
      return /^(maik-clinical|clinical-kompact-v1)$/.test(localStorage.getItem("stewardmd.maikPack") || "");   // same rule in maik-engine.js guideBookOn()
    } catch (e) { return false; }
  }
  /* Crash-loop guard (owner 2026-11-30: "app keeps restarting"). A build that runs out of WebView memory kills the page, Capacitor
   * reloads it, and the start-up warm-up began the same build again. INFLIGHT is set while the guideline book builds; finding it at
   * start means the last build died, so this session (and the next, until Retry) uses the smaller book and says why. */
  var INFLIGHT = "smd_maik_kb_build_inflight", CRASHED = "smd_maik_kb_guide_crash";
  var GUIDE_CRASHED = false;
  try {
    if (localStorage.getItem(INFLIGHT) === BOOKS.guide1.name) localStorage.setItem(CRASHED, "1");
    localStorage.removeItem(INFLIGHT);
    GUIDE_CRASHED = localStorage.getItem(CRASHED) === "1";
  } catch (e) {}
  var WANT_GUIDE = guideOn();
  /* The guideline book needs the native search on iOS: in the WebView it ran the phone out of memory. An iOS app build without
   * the MaikBook plugin (2.1 (66) and older, reached by OTA) keeps the cancer book and says an app update is needed. */
  function capP() { return (typeof window !== "undefined" && window.Capacitor) || null; }
  function iosApp() { var c = capP(); try { return !!(c && c.getPlatform && c.getPlatform() === "ios"); } catch (e) { return false; } }
  function nativeSearch() { var c = capP(); return !!(c && c.Plugins && c.Plugins.MaikBook); }
  function androidApp() { var c = capP(); try { return !!(c && c.getPlatform && c.getPlatform() === "android"); } catch (e) { return false; } }
  /* Android (owner 2026-12-13: "complete" the Android Rust book): an Android app build with the MaikBook plugin searches the
   * book in Rust like iOS. Older Android builds, and a phone whose Rust library would not load (NATIVE_OFF, set once by
   * loadBook), keep building the book in the WebView as before. Flag smd_maik_book_native_android = "0" also keeps that. */
  var NATIVE_OFF = "smd_maik_book_native_off", FLAG_NATIVE_ANDROID = "smd_maik_book_native_android";
  function androidNativeOk() {
    try { return localStorage.getItem(NATIVE_OFF) !== "1" && localStorage.getItem(FLAG_NATIVE_ANDROID) !== "0"; } catch (e) { return true; }
  }
  var GUIDE_NEEDS_UPDATE = WANT_GUIDE && iosApp() && !nativeSearch();
  var BOOK = (WANT_GUIDE && !GUIDE_CRASHED && !GUIDE_NEEDS_UPDATE) ? BOOKS.guide1 : oncoOn() || WANT_GUIDE ? BOOKS.onco1 : BOOKS.base;
  var NATIVE = !!(BOOK.native && nativeSearch() && (iosApp() || (androidApp() && androidNativeOk())));
  // Every file this book needs on this phone: the book itself first (keeps the old markers), then the native index files.
  var FILES = [{ name: BOOK.name, bytes: BOOK.bytes, sha: BOOK.sha, mark: "smd_maik_kb_installed", markSha: "smd_maik_kb_sha" }]
    .concat(NATIVE ? BOOK.native.map(function (f) { return { name: f.name, bytes: f.bytes, sha: f.sha, mark: "smd_maik_kb_installed:" + f.name, markSha: "smd_maik_kb_sha:" + f.name }; }) : []);
  var TOTAL_BYTES = FILES.reduce(function (a, f) { return a + f.bytes; }, 0);
  var NAME = BOOK.name;
  var URL = "https://models.stewardmd.in/maik/" + BOOK.name;
  var BYTES = BOOK.bytes;           // exact, from the upload
  var ROWS = BOOK.rows;             // exact line count of the upload; loadBook() requires it
  // Identifies WHICH published asset was verified (the staleness marker), not a live digest -
  // see the comment in ensure() for why the on-device hash was removed.
  var SHA256 = BOOK.sha;
  var CHUNK_BYTES = 2 * 1024 * 1024;
  var CHUNK_TRIES = 5;
  var MARK = "smd_maik_kb_installed";
  var MARK_SHA = "smd_maik_kb_sha";

  // ── persisted BM25 index (audit T25 follow-up, 2026-09-25) ──────────────────────────────────
  // The audit's stronger recommendation was a PRECOMPUTED index shipped with the app, so the
  // first offline question never pays the ~3s build. Not done that way: the 42,176-row book
  // (maik-lite-kb.jsonl) is not in this repo and is not a build-time asset - it is downloaded
  // once per device from models.stewardmd.in and its raw text/pages are needed at query time
  // regardless (Book.cite() reads rows[i].text), so a precomputed index would ship ALONGSIDE the
  // 38 MB download, not instead of it, and (per buildIndex()'s own comment: ~1.6M terms, mostly
  // bigrams) would be roughly as large as the corpus itself - a second big asset for a ~3s save.
  // Persisting the ALREADY-BUILT index to IndexedDB, keyed to the same SHA256 that pins the
  // download, gets the same outcome (only the first session ever tokenizes) for free: nothing
  // extra to ship, nothing extra to invalidate.
  var IDB_NAME = "smd-maik-kb";
  var IDB_STORE = "kb-index";
  // Risky-change flag (project convention): "0" is PURE PREVIOUS BEHAVIOUR - neither the
  // IndexedDB read nor the write ever happens, not just "ignore what's there". Default ON.
  var FLAG_IDX_CACHE = "smd_maik_kb_idx_cache";
  function idxCacheEnabled() { return lget(FLAG_IDX_CACHE) !== "0"; }

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("no indexedDB")); return; }
      var req;
      try { req = indexedDB.open(IDB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: "sha" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("indexedDB open failed")); };
    });
  }

  /** The persisted index for the CURRENTLY pinned SHA256, or null on any miss/mismatch/error - a
   * cache miss must never block loadBook(), only cost it the rebuild every session used to pay
   * before this. */
  function idbGetIndex() {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var store = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE);
          var req = store.get(SHA256);
          req.onsuccess = function () { resolve(req.result && req.result.sha === SHA256 ? req.result.idx : null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }).catch(function () { return null; });
  }

  /** Best-effort: persisting the index is an optimization, never a requirement, so any failure
   * (quota, private mode, no IndexedDB) is swallowed. Only one entry is ever kept - a stale
   * (superseded SHA256) entry is worthless, so the store is cleared before the new one goes in
   * rather than accumulating one per KB version ever shipped. */
  function idbPutIndex(idx) {
    return idbOpen().then(function (db) {
      try {
        var store = db.transaction(IDB_STORE, "readwrite").objectStore(IDB_STORE);
        store.clear();
        store.put({ sha: SHA256, idx: idx });
      } catch (e) {}
    }).catch(function () {});
  }

  /** Rough byte estimate of a buildIndex() result - each typed array's own .byteLength (free,
   * no copy) plus the sorted-terms string's worst-case UTF-16 size (2 bytes/code unit). NEVER
   * JSON.stringify(idx) here: that would allocate a second full copy of an 80MB+ structure just
   * to size the first one, exactly what this whole feature exists to avoid holding. */
  function idxByteSize(idx) {
    try {
      return idx.off.byteLength + idx.idf.byteLength + idx.pd.byteLength + idx.pf.byteLength +
        idx.len.byteLength + idx.starts.byteLength + idx.terms.length * 2;
    } catch (e) { return 0; }
  }

  /** True when there's roughly 3x the payload free in storage quota - the persisted index can be
   * 80MB+ (see the comment above), so writing it blind on a near-full device risks a
   * QuotaExceededError mid-write or evicting something else's data. Fails OPEN (permits the
   * write) when the Storage API is unavailable or the check itself throws: this is only ever a
   * pre-emptive skip, never a requirement - idbPutIndex's own try/catch already swallows a
   * QuotaExceededError from the write itself, so an unchecked device is no worse off than before
   * this existed. */
  function hasQuotaHeadroom(bytes) {
    try {
      if (!(typeof navigator !== "undefined" && navigator.storage && navigator.storage.estimate)) return Promise.resolve(true);
      return navigator.storage.estimate().then(function (est) {
        var free = (est && typeof est.quota === "number" && typeof est.usage === "number")
          ? (est.quota - est.usage) : Infinity;
        return free >= bytes * 3;
      }).catch(function () { return true; });
    } catch (e) { return Promise.resolve(true); }
  }

  /** Run `fn` once the current task has finished and the thread is otherwise idle - used so
   * persisting the index never delays handing the just-built Book back to the caller that is
   * waiting on it to answer a question. */
  function onIdle(fn) {
    if (typeof requestIdleCallback === "function") requestIdleCallback(function () { try { fn(); } catch (e) {} });
    else setTimeout(function () { try { fn(); } catch (e) {} }, 0);
  }

  /** Fire-and-forget: called from buildBookAsync's onIndex hook, deferred (onIdle) to run AFTER
   * the Book built from this same idx has already resolved to the caller. Flag- and quota-gated;
   * every failure past that point is swallowed inside idbPutIndex itself. */
  function persistIndexDeferred(idx) {
    if (!idxCacheEnabled()) return;
    onIdle(function () {
      hasQuotaHeadroom(idxByteSize(idx)).then(function (ok) { if (ok) idbPutIndex(idx); });
    });
  }

  function cap() { return (typeof window !== "undefined" && window.Capacitor) || null; }
  function isNative() { var c = cap(); return !!(c && c.isNativePlatform && c.isNativePlatform()); }
  function fs() { var c = cap(); return (c && c.Plugins && c.Plugins.Filesystem) || null; }
  function fetchImpl() {
    var plain = (typeof fetch !== "undefined") ? fetch : null, web = null;
    try { if (typeof window !== "undefined" && typeof window.CapacitorWebFetch === "function") web = window.CapacitorWebFetch.bind(window); } catch (e) {}
    if (!web || !plain || !androidApp()) return web || plain;
    // models.stewardmd.in refuses Android's origin (https://localhost), so a blocked request goes through the native fetch.
    return function (u, o) { return web(u, o).catch(function () { return plain(u, o); }); };
  }
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lrem(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function relPath(name) { return SUBDIR + "/" + (name || NAME); }

  function sizeOf(name) {
    var F = fs(); if (!F) return Promise.resolve(0);
    return F.stat({ path: relPath(name), directory: DIR }).then(function (s) { return (s && s.size) || 0; }).catch(function () { return 0; });
  }

  /** Same-size-but-stale detection: a republished KB asset must be re-fetched even though the
   * byte count did not change (found live, 2026-09-03, on the model download path - fixed here
   * from day one instead of waiting to hit it again). Per file since the native index files joined the book. */
  function staleF(f) { return lget(f.markSha) !== f.sha; }
  function stale() { return FILES.some(staleF); }
  function installedCached() { return FILES.every(function (f) { return lget(f.mark) === "1" && !staleF(f); }); }

  function installedF(f) {
    if (staleF(f)) { lset(f.mark, "0"); return Promise.resolve(false); }
    return sizeOf(f.name).then(function (n) { var ok = n === f.bytes; lset(f.mark, ok ? "1" : "0"); return ok; });
  }
  function installed() {
    if (!isNative() || !fs()) return Promise.resolve(false);
    return Promise.all(FILES.map(installedF)).then(function (r) { return r.every(Boolean); });
  }

  var _state = { downloading: false, frac: 0, note: "", err: null };
  var _subs = [];
  function emit() { _subs.slice().forEach(function (fn) { try { fn(_state); } catch (e) {} }); }
  function subscribe(fn) { _subs.push(fn); return function () { _subs = _subs.filter(function (f) { return f !== fn; }); }; }
  function state() { return _state; }

  function answering() { try { return document.body.classList.contains("maik-local-busy"); } catch (e) { return false; } }
  /** Download one file in 2 MB ranges, resuming a partial file. report(bytesOfThisFile) drives the overall progress. */
  function downloadFile(F, fx, f, report, isCancelled) {
    var url = "https://models.stewardmd.in/maik/" + f.name;
    return sizeOf(f.name).then(function (have) {
      if (have >= f.bytes) { return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {}).then(function () { return 0; }); }
      return have;
    }).then(function (have) {
      function chunk(offset, end, attempt) {
        return fx(url, { headers: { Range: "bytes=" + offset + "-" + end } }).catch(function (e) {
          if (attempt >= CHUNK_TRIES || isCancelled()) throw e;
          var wait = 800 * Math.pow(2, attempt - 1);
          return new Promise(function (res) { setTimeout(res, wait); }).then(function () { return chunk(offset, end, attempt + 1); });
        });
      }
      function step(offset) {
        if (isCancelled()) throw new Error("cancelled");
        if (offset >= f.bytes) return Promise.resolve();
        // Questions never wait for the guideline book, so its download can wait while the phone writes an answer.
        if (BOOK === BOOKS.guide1 && answering()) return new Promise(function (r) { setTimeout(r, 1000); }).then(function () { return step(offset); });
        var end = Math.min(offset + CHUNK_BYTES, f.bytes) - 1;
        return chunk(offset, end, 1).then(function (r) {
          if (!r || (r.status !== 206 && r.status !== 200)) throw new Error("download failed (" + (r && r.status) + ")");
          return r.arrayBuffer();
        }).then(function (ab) {
          // String.fromCharCode.apply(null, largeArray) blows the JS call-stack limit well
          // before 2 MiB of arguments (verified live: "Maximum call stack size exceeded" at
          // this exact chunk size) - sub-chunk in 0x8000-byte pieces, same fix already proven
          // in maik-models.js's abToB64().
          var bytes = new Uint8Array(ab), bin = "", CH = 0x8000;
          for (var bi = 0; bi < bytes.length; bi += CH) bin += String.fromCharCode.apply(null, bytes.subarray(bi, bi + CH));
          var b64 = btoa(bin);
          return F.appendFile({ path: relPath(f.name), directory: DIR, data: b64 }).then(function () {
            report(offset + ab.byteLength);
            return step(offset + ab.byteLength);
          });
        });
      }
      return step(have);
    }).then(function () {
      return sizeOf(f.name);
    }).then(function (n) {
      /* NO whole-file hash on device. The first version read the finished 38 MB file back as
       * ONE base64 string across the plugin bridge (~50 MB), then looped 38 million charCodeAt()
       * calls on the main thread to feed SubtleCrypto - minutes of a pegged UI thread and a memory
       * spike, which on the owner's iPhone was a jetsam kill (found live, 2026-09-03, on the
       * fresh-install path every earlier test had skipped). Same reasoning as maik-models.js: exact
       * byte count here, and loadBook() then proves the content (the JS book by parsing every line and
       * requiring the exact row count; the native index by the Rust core's size and offset checks). */
      if (n !== f.bytes) {
        return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {}).then(function () {
          throw new Error("KB download incomplete (" + n + " of " + f.bytes + " bytes), please retry");
        });
      }
      lset(f.mark, "1"); lset(f.markSha, f.sha);
    });
  }

  function ensure(onProgress) {
    var F = fs(), fx = fetchImpl();
    if (!isNative() || !F) return Promise.reject(new Error("on-device KB needs the native app"));
    if (!fx) return Promise.reject(new Error("no fetch available"));
    if (_state.downloading) return Promise.reject(new Error("already downloading"));

    return Promise.all(FILES.map(installedF)).then(function (oks) {
      if (oks.every(Boolean)) { _state = { downloading: false, frac: 1, note: "Ready", err: null }; emit(); return { installed: true }; }

      _state = { downloading: true, frac: 0, note: "Starting", err: null }; emit();
      var cancelled = false, done = 0;
      FILES.forEach(function (f, i) { if (oks[i]) done += f.bytes; });
      return F.mkdir({ path: SUBDIR, directory: DIR, recursive: true }).catch(function () {}).then(function () {
        return FILES.reduce(function (p, f, i) {
          if (oks[i]) return p;
          return p.then(function () {
            return downloadFile(F, fx, f, function (bytes) {
              _state = { downloading: true, frac: Math.min(1, (done + bytes) / TOTAL_BYTES), note: "Downloading knowledge base", err: null };
              emit(); if (onProgress) onProgress(_state.frac, _state.note);
            }, function () { return cancelled; }).then(function () { done += f.bytes; });
          });
        }, Promise.resolve());
      }).then(function () {
        _state = { downloading: false, frac: 1, note: "Ready", err: null }; emit();
        return { installed: true };
      }).catch(function (e) {
        _state = { downloading: false, frac: _state.frac, note: String((e && e.message) || e), err: String((e && e.message) || e) };
        emit();
        throw e;
      });
    });
  }

  /* Open the native book: the Rust core maps the .mbx index and the book file; JS keeps only the 8 MB .mbd dictionary. */
  function fileUrl(F, name) {
    return F.getUri({ path: relPath(name), directory: DIR }).then(function (u) { return u.uri; });
  }
  /* The Rust core holds the book, its index and the meaning-search vectors as memory maps. releaseSearch() closes them once
   * a question's passages are chosen (owner 2026-11-30: "only one run at a time": search, then shut down, then MaiK writes);
   * the next search reopens them (a few ms: the files stay in the OS file cache). */
  var _open = null, _vecOk = false;
  function openNative() {
    if (_open) return _open;
    var F = fs(), P = capP().Plugins.MaikBook, mbx = BOOK.native[0].name, vf = BOOK.native[2];
    _open = Promise.all([fileUrl(F, BOOK.name), fileUrl(F, mbx), vf ? fileUrl(F, vf.name) : null]).then(function (u) {
      return P.open({ book: u[0], mbx: u[1] }).then(function () {
        if (!u[2] || !P.openVec) { _vecOk = false; return; }
        // 2.1 (67) has no openVec: meaning search then stays on maik-book-vec.js
        return P.openVec({ path: u[2], dims: vf.vec.dims }).then(function () { _vecOk = true; }, function () { _vecOk = false; });
      });
    });
    _open.catch(function () { _open = null; });
    return _open;
  }
  function releaseSearch() {
    var c = capP(), P = c && c.Plugins && c.Plugins.MaikBook;
    if (!NATIVE || !P || !_open) return Promise.resolve();
    var was = _open; _open = null;
    return was.then(function () { return P.close(); }).catch(function () {});
  }
  function loadNative(RAG) {
    var F = fs(), c = capP(), P = c.Plugins.MaikBook, NB = (typeof window !== "undefined") && window.SMD_MAIK_BOOK_NATIVE;
    if (!NB) return Promise.reject(new Error("native book module missing"));
    var mbd = BOOK.native[1].name, vf = BOOK.native[2];
    return openNative().then(function () { return fileUrl(F, mbd); }).then(function (u) {
      return fetch(c.convertFileSrc(u)).then(function (r) { if (!r.ok) throw new Error("dictionary " + r.status); return r.arrayBuffer(); });
    }).then(function (ab) {
      function call(m, key, arg) {
        return openNative().then(function () {
          var o = {}; o[key] = JSON.stringify(arg);
          return P[m](o);
        }).then(function (r) { var j = JSON.parse(r.json); if (j.error) throw new Error(j.error); return j; });
      }
      var be = {
        search: function (req) { return call("search", "req", req).then(function (j) { return j.hits; }); },
        rows: function (ids) { return call("rows", "ids", ids).then(function (j) { return j.rows; }); },
        // null when this app build cannot search vectors natively (caller falls back to maik-book-vec.js)
        vec: function (qv, k) {
          return openNative().then(function () {
            if (!_vecOk) return null;
            return call("vecSearch", "req", { q: Array.prototype.slice.call(qv), k: k, scale: vf.vec.scale }).then(function (j) { return j.hits; });
          });
        }
      };
      return new NB.NativeBook(NB.parseDict(ab), be, RAG);
    });
  }


  var _book = null;
  var _loading = null;
  var _err = null;   // last load failure, shown on the pack card so a failed book is never silent (owner 2026-11-30)
  /* Read the whole book. The 155 MB guideline book through Filesystem.readFile crosses the native bridge as one string; reading
   * the file through the WebView's own file URL (the same convertFileSrc + fetch KardiQ X uses) avoids that copy. readFile stays
   * the fallback. encoding "utf8" is REQUIRED there: readFile defaults to base64 (found live 2026-09-03). */
  function readBookText(F) {
    var c = cap();
    var viaUrl = (c && c.convertFileSrc && F && F.getUri)
      ? F.getUri({ path: relPath(), directory: DIR }).then(function (u) {
          return fetch(c.convertFileSrc(u.uri)).then(function (r) { if (!r.ok) throw new Error("file " + r.status); return r.text(); });
        })
      : Promise.reject(new Error("no file url"));
    return viaUrl.then(function (t) { if (!t) throw new Error("empty"); return t; }).catch(function () {
      return F.readFile({ path: relPath(), directory: DIR, encoding: "utf8" }).then(function (r) { return r.data; });
    });
  }
  /** Load (downloading first if needed) and build the BM25 index ONCE per app session.
   *
   * History, all live on the owner's iPhone, 2026-09-03: the first version cached the Book
   * (42,176 per-chunk Maps) and got jetsam-killed after a few questions; the second rebuilt it
   * per question and STILL died - the jetsam report showed the WebView content process at
   * 2.16 GB, "per-process-limit", the Maps of the previous build not yet collected under the
   * new one. The fix is in maik-lite-rag.js (a compact inverted index); with that, building once
   * and keeping it is the smaller footprint, not the larger one, because nothing is churned.
   *
   * In-flight guard (audit T25, 2026-09-25): two concurrent first-question calls used to each
   * download/parse/build their own copy of the same 38 MB book - wasted work, and a doubled
   * build is exactly the kind of overlap that caused the jetsam kill above. _loading is shared so
   * a second call rides the first call's promise instead of starting over; a failed attempt clears
   * it so the NEXT call retries instead of being stuck replaying the same rejection forever.
   */
  /* Parse the JSONL book line by line (never split(): that held a second full copy, 310 MB for guide1),
   * yielding to the event loop every PARSE_SLICE rows. iPhone 2026-12-02: the 55,385-row cancer book parsed in
   * one synchronous loop froze typing after a restart and the first answer spent 74 s in "book". */
  var PARSE_SLICE = 2500;
  function parseRowsAsync(text) {
    var rows = [], a = 0;
    return new Promise(function (resolve) {
      function slice() {
        var n = 0;
        while (a < text.length && n < PARSE_SLICE) {
          var b = text.indexOf("\n", a); if (b < 0) b = text.length;
          if (b > a) { try { rows.push(JSON.parse(text.slice(a, b))); } catch (e) {} n++; }
          a = b + 1;
        }
        if (a >= text.length) resolve(rows); else setTimeout(slice, 0);
      }
      slice();
    });
  }
  function loadBook(RAG, onProgress) {
    var F = fs();
    if (_book) return Promise.resolve(_book);
    if (_loading) return _loading;
    setTimeout(emit, 0);   // listeners (the pack card's "Preparing the offline book") see loading() flip on
    _err = null;
    if (NATIVE && !_nativeFailed) {
      _loading = ensure(onProgress).then(function () { return loadNative(RAG); }).then(function (book) {
        _book = book; _loading = null; emit(); return _book;
      }, function (e) {
        _loading = null;
        var msg = String((e && e.message) || e);
        // Android only: the Rust search failed to open, so build the book in the WebView as Android did before (the book file
        // is already on the phone). A Rust library that cannot load on this phone stays off for later sessions too.
        if (androidApp()) {
          _nativeFailed = true; _open = null;
          if (/not available on this phone/.test(msg)) lset(NATIVE_OFF, "1");
          return loadJs(RAG, onProgress);
        }
        _err = msg.slice(0, 120); emit(); throw e;
      });
      return _loading;
    }
    _loading = loadJs(RAG, onProgress);
    return _loading;
  }
  var _nativeFailed = false;
  function loadJs(RAG, onProgress) {
    var F = fs();
    _loading = ensure(onProgress).then(function () {
      if (BOOK === BOOKS.guide1) lset(INFLIGHT, BOOK.name);
      return readBookText(F);
    }).then(function (text) {
      return parseRowsAsync(text).then(function (rows) { return { text: text, rows: rows }; });
    }).then(function (pr) {
      var text = pr.text, rows = pr.rows; pr = null;
      var r = { data: text };
      // The content check that replaced the on-device hash: every line parsed AND the exact row
      // count. Anything short means a truncated or corrupt file - wipe it and the markers so the
      // next ask re-downloads instead of searching a partial book forever.
      if (rows.length !== ROWS) {
        lset(MARK, "0"); lset(MARK_SHA, "");
        return F.deleteFile({ path: relPath(), directory: DIR }).catch(function () {}).then(function () {
          throw new Error("KB file corrupt (" + rows.length + " of " + ROWS + " rows), will re-download");
        });
      }
      // Off-main-thread index build when available (audit T25, 2026-09-25): the BM25 build
      // blocked the WebView main thread for ~3s on the real 42,176-row book. buildBookAsync
      // falls back to the synchronous new RAG.Book(rows) itself when a worker can't be used, so
      // this call site does not need to know which path actually ran.
      //
      // Persisted-index fast path (audit T25 follow-up, 2026-09-25): if a previous session
      // already built and saved the index for THIS EXACT SHA256, skip the build entirely - rows
      // still have to be parsed (cite() needs the text/pages regardless) but the ~3s tokenization
      // pass is gone. A corrupt/mismatched cache entry just falls through to a normal rebuild.
      // Gated behind FLAG_IDX_CACHE ("0" = neither read nor write ever happens - pure previous
      // behaviour); the write itself is deferred off this task and quota-checked (see
      // persistIndexDeferred).
      function buildFresh() {
        var src = r.data; r.data = null; text = null;   // nothing on this thread needs the raw text after parsing
        return RAG.buildBookAsync ? RAG.buildBookAsync(rows, src, persistIndexDeferred, { big: rows.length > 60000 }) : new RAG.Book(rows);
      }
      if (!idxCacheEnabled()) return buildFresh();
      return idbGetIndex().then(function (cachedIdx) {
        if (!cachedIdx) return buildFresh();
        try { return new RAG.Book(rows, cachedIdx); } catch (e) { return buildFresh(); }
      });
    }).then(function (book) {
      _book = book; _loading = null; lrem(INFLIGHT); emit();
      return _book;
    }, function (e) {
      lrem(INFLIGHT); _loading = null; _err = String((e && e.message) || e).slice(0, 120); emit();
      throw e;
    });
    return _loading;
  }
  /* Build the index in the background at app start or when an on-device pack is picked (owner 2026-11-30: no waiting on the
   * first question). Never downloads: a book that is not on the phone stays a Settings download. Never rejects. */
  function warm(RAG) {
    if (_book || _loading) return _loading || Promise.resolve(_book);
    if (!RAG || !installedCached()) return Promise.resolve(null);
    return loadBook(RAG).catch(function () { return null; });
  }
  function ready() { return !!_book; }
  function loading() { return !!_loading; }
  function lastError() { return _err; }
  /* Retry after a crash: clears the guard; the guideline book is tried again on the next app start. */
  function retryGuide() { lrem(CRASHED); }

  /* --- Separate sources (flag smd_maik_kb_sources, default OFF). Flag off: none of this runs. --- */
  var SRC_MOD = null;
  try { SRC_MOD = (typeof window !== "undefined" && window.SMD_MAIK_KB_SOURCES) || (typeof self !== "undefined" && self.SMD_MAIK_KB_SOURCES) || null; } catch (e) {}
  if (!SRC_MOD && typeof require === "function") { try { SRC_MOD = require("./maik-kb-sources.js"); } catch (e) {} }
  function sourcesOn() { return !!(SRC_MOD && SRC_MOD.sourcesOn()); }
  var _srcState = {}, _srcCancel = {}, _srcBooks = null, _srcLoading = null;
  function srcFiles(src) {
    return src.files.filter(function (f) { return !f.packId; }).map(function (f) {
      return { name: f.name, bytes: f.bytes, sha: f.sha, mark: "smd_maik_kb_src_installed:" + f.name, markSha: "smd_maik_kb_src_sha:" + f.name };
    });
  }
  function srcState(id) { return _srcState[id] || { downloading: false, frac: 0, err: null, installed: false }; }
  function emitSrc(id) { var s = srcState(id); _subs.slice().forEach(function (fn) { try { fn(s, id); } catch (e) {} }); }
  function installedSource(id) {
    var src = SRC_MOD && SRC_MOD.byId(id); if (!src || src.isPack) return Promise.resolve(false);
    if (!isNative() || !fs()) return Promise.resolve(false);
    var fl = srcFiles(src); if (!fl.length || fl.some(function (f) { return !f.bytes; })) return Promise.resolve(false);
    return Promise.all(fl.map(installedF)).then(function (r) { var ok = r.every(Boolean); _srcState[id] = { downloading: false, frac: ok ? 1 : 0, err: null, installed: ok }; return ok; });
  }
  function ensureSource(id, onProgress) {
    if (!sourcesOn()) return Promise.reject(new Error("separate sources are off"));
    var src = SRC_MOD.byId(id); if (!src) return Promise.reject(new Error("unknown source"));
    if (src.isPack) return Promise.reject(new Error("meaning pack is installed from the model list"));
    var F = fs(), fx = fetchImpl(); if (!isNative() || !F || !fx) return Promise.reject(new Error("on-device Knowledge Base needs the native app"));
    var fl = srcFiles(src);
    _srcCancel[id] = false;
    return Promise.all(fl.map(installedF)).then(function (oks) {
      if (oks.every(Boolean)) { _srcState[id] = { downloading: false, frac: 1, err: null, installed: true }; emitSrc(id); return { installed: true }; }
      var done = 0; fl.forEach(function (f, i) { if (oks[i]) done += f.bytes; });
      var total = fl.reduce(function (a, f) { return a + f.bytes; }, 0) || 1;
      _srcState[id] = { downloading: true, frac: done / total, err: null, installed: false }; emitSrc(id);
      return F.mkdir({ path: SUBDIR, directory: DIR, recursive: true }).catch(function () {}).then(function () {
        return fl.reduce(function (p, f, i) {
          if (oks[i]) return p;
          return p.then(function () {
            return downloadFile(F, fx, f, function (bytes) {
              _srcState[id] = { downloading: true, frac: Math.min(1, (done + bytes) / total), err: null, installed: false }; emitSrc(id); if (onProgress) onProgress(_srcState[id].frac);
            }, function () { return !!_srcCancel[id]; }).then(function () { done += f.bytes; });
          });
        }, Promise.resolve());
      }).then(function () { _srcState[id] = { downloading: false, frac: 1, err: null, installed: true }; emitSrc(id); return { installed: true }; })
      .catch(function (e) { _srcState[id] = { downloading: false, frac: (_srcState[id] || {}).frac || 0, err: String((e && e.message) || e), installed: false }; emitSrc(id); throw e; });
    });
  }
  function cancelSource(id) { _srcCancel[id] = true; _srcState[id] = { downloading: false, frac: (srcState(id).frac || 0), err: "cancelled", installed: false }; emitSrc(id); }
  function removeSource(id) {
    var src = SRC_MOD && SRC_MOD.byId(id); if (!src) return Promise.resolve(false);
    var F = fs(); if (!F) return Promise.resolve(false);
    _srcBooks = null;
    return Promise.all(srcFiles(src).map(function (f) {
      lset(f.mark, "0"); lset(f.markSha, "");
      return F.deleteFile({ path: relPath(f.name), directory: DIR }).catch(function () {});
    })).then(function () { _srcState[id] = { downloading: false, frac: 0, err: null, installed: false }; emitSrc(id); return true; });
  }
  function cleanupOldNested() {
    if (!sourcesOn()) return Promise.resolve([]);
    if (lget("smd_maik_kb_sources_cleaned") === "1") return Promise.resolve([]);
    var F = fs(); if (!F) return Promise.resolve([]);
    return F.readdir({ path: SUBDIR, directory: DIR }).then(function (r) { return (r && r.files) || []; }).catch(function () { return []; })
      .then(function (names) {
        var plan = SRC_MOD.cleanupPlan(names.map(function (x) { return String(x.name || x); }));
        return Promise.all(plan.map(function (n) { return F.deleteFile({ path: relPath(n), directory: DIR }).catch(function () {}); }))
          .then(function () { lset("smd_maik_kb_sources_cleaned", "1"); return plan; });
      });
  }
  function readSourceText(F, name) {
    var c = cap();
    var via = (c && c.convertFileSrc && F.getUri) ? F.getUri({ path: SUBDIR + "/" + name, directory: DIR }).then(function (u) { return fetch(c.convertFileSrc(u.uri)).then(function (r) { if (!r.ok) throw new Error("file " + r.status); return r.text(); }); }) : Promise.reject(new Error("no file url"));
    return via.catch(function () { return F.readFile({ path: SUBDIR + "/" + name, directory: DIR, encoding: "utf8" }).then(function (r) { return r.data; }); });
  }
  function loadSources(RAG) {
    if (!sourcesOn()) return loadBook(RAG);
    if (_srcBooks) return Promise.resolve(_srcBooks);
    if (_srcLoading) return _srcLoading;
    var F = fs();
    _srcLoading = cleanupOldNested().then(function () {
      var ids = SRC_MOD.tickedIds().filter(function (id) { return id !== "meaning"; });
      return Promise.all(ids.map(function (id) {
        return installedSource(id).then(function (ok) {
          if (!ok) return null;
          var src = SRC_MOD.byId(id), main = src.files[0];
          return readSourceText(F, main.name).then(function (text) { return parseRowsAsync(text); }).then(function (rows) {
            return RAG.buildBookAsync ? RAG.buildBookAsync(rows, text, null, {}) : new RAG.Book(rows);
          }).then(function (bk) { return bk ? { id: id, book: bk } : null; }).catch(function () { return null; });
        });
      }));
    }).then(function (list) {
      var books = {}; list.forEach(function (x) { if (x) books[x.id] = x.book; });
      /* One corpus, one set of BM25 statistics: without this each source's idf/average length is
         its own, the merged sort by raw score is not comparable across sources, and the separate
         sources search worse than the single book they came from (scripts/eval-maik-kb-sources.mjs). */
      if (SRC_MOD.unifyBookStats) SRC_MOD.unifyBookStats(Object.keys(books).map(function (id) { return books[id]; }));
      var merged = {
        multi: true, books: books, native: false,
        searchP: function (q, k) {
          k = k || 5; var ids2 = Object.keys(books);
          if (ids2.length === 1) { var only = books[ids2[0]]; return (only.searchP ? only.searchP(q, k) : Promise.resolve(only.search(q, k))).then(function (hits) { return hits.map(function (h) { return [h[0], ids2[0] + ":" + h[1]]; }); }); }
          return Promise.all(ids2.map(function (id) { var b = books[id]; return (b.searchP ? b.searchP(q, k) : Promise.resolve(b.search(q, k))).then(function (hits) { return { source: id, hits: hits }; }); }))
            .then(function (tagged) { return SRC_MOD.mergeHits(tagged, k); });
        },
        loadRows: function (refs) {
          var bySrc = {}; (refs || []).forEach(function (r) { var p = SRC_MOD.parseRowRef(r); (bySrc[p.source] = bySrc[p.source] || []).push(p.row); });
          return Promise.all(Object.keys(bySrc).map(function (id) { var b = books[id]; return b && b.loadRows ? b.loadRows(bySrc[id]) : Promise.resolve(); }));
        },
        cite: function (ref) { var p = SRC_MOD.parseRowRef(ref); var b = books[p.source]; if (!b) throw new Error("source not loaded"); return b.cite(p.row); },
        idfOf: function (w) { var ids3 = Object.keys(books); for (var i = 0; i < ids3.length; i++) { var v = books[ids3[i]].idfOf && books[ids3[i]].idfOf(w); if (v !== undefined) return v; } return undefined; },
        rowOk: function (ref) { var p = SRC_MOD.parseRowRef(ref); var b = books[p.source]; return !!(b && (b.rowOk ? b.rowOk(p.row) : true)); }
      };
      _srcBooks = merged; _srcLoading = null; return merged;
    }, function (e) { _srcLoading = null; throw e; });
    return _srcLoading;
  }

  return { installedCached: installedCached, installed: installed, ensure: ensure, state: state,
           subscribe: subscribe, loadBook: loadBook, releaseSearch: releaseSearch, warm: warm, ready: ready, loading: loading, lastError: lastError, BYTES: BYTES, TOTAL_BYTES: TOTAL_BYTES, NATIVE: NATIVE, GUIDE_NEEDS_UPDATE: GUIDE_NEEDS_UPDATE, SHA256: SHA256, ROWS: ROWS, NAME: NAME, URL: URL,
           GUIDE: BOOK === BOOKS.guide1, GUIDE_CRASHED: WANT_GUIDE && GUIDE_CRASHED, retryGuide: retryGuide, GUIDE_NAME: BOOKS.guide1.name, FLAG_GUIDE: FLAG_GUIDE,
           SOURCES_ON: sourcesOn(), sourcesOn: sourcesOn, ensureSource: ensureSource, removeSource: removeSource, cancelSource: cancelSource,
           installedSource: installedSource, sourceState: srcState, cleanupOldNested: cleanupOldNested, loadSources: loadSources, loadBookSources: loadSources };
});
