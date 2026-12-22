/* dutypack-engine.js - Offline Duty Pack resumable downloader and strict cache readback verifier.
 * ES5 IIFE, dual export (window.SMD_DUTYPACK_ENGINE and module.exports for node:test).
 *
 * Uses:
 *   - dutypack-core.js (manifest builder, readiness calculator, failure reporter)
 *   - CacheStorage ("smd-dutypack-v1" + any sw.js cache via caches.match) with strict
 *     readback verification (arrayBuffer + byteLength > 0 + JSON/gzip/script readability)
 *   - IndexedDB ("prep-bank", store "files") for PrepNucleus due MCQ modules and flashcards
 *   - SMD_MAIK_MODELS for read-only on-device model status (never auto-downloads multi-GB models)
 */
(function (G) {
  "use strict";

  var CACHE_NAME = "smd-dutypack-v1";
  var STATE_KEY = "smd_dutypack_state_v1";
  var PREP_STORE_KEY = "smd_prep_v1";
  var PREP_IDB_NAME = "prep-bank";
  var PREP_IDB_STORE = "files";
  var PREP_PURGED_KEY = "smd_dutypack_prep_purged_v1";

  /* True for PrepNucleus asset URLs (/prep/... or /api/prep/...), relative or absolute. */
  function isPrepUrl(u) {
    if (typeof u !== "string") return false;
    var path = u.replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/]+/i, "");
    return /^\/(api\/)?prep\//.test(path);
  }
  var DEFAULT_CONCURRENCY = 3;
  var SMDE1_MAGIC = [0x53, 0x4d, 0x44, 0x45, 0x31];

  // iOS serves the app from capacitor://localhost and WebKit's Cache API only takes http(s)
  // request URLs, so every put was refused. Key app-relative paths on https://localhost there.
  function cacheKey(url, proto) {
    if (typeof url !== "string" || url.charAt(0) !== "/" || url.charAt(1) === "/") return url;
    if (proto === undefined) { try { proto = G.location && G.location.protocol; } catch (e) { proto = ""; } }
    if (!proto || proto === "http:" || proto === "https:") return url;
    return "https://localhost" + url;
  }

  function resolveCore(deps) {
    if (deps && deps.core) return deps.core;
    if (G && G.SMD_DUTYPACK_CORE) return G.SMD_DUTYPACK_CORE;
    if (typeof require === "function") {
      try { return require("./dutypack-core.js"); } catch (e) {}
    }
    return null;
  }

  function resolveFlags(deps) {
    if (deps && deps.flags) return deps.flags;
    if (G && G.SMD_DUTYPACK_FLAGS) return G.SMD_DUTYPACK_FLAGS;
    if (typeof require === "function") {
      try { return require("./dutypack-flags.js"); } catch (e) {}
    }
    return null;
  }

  function isSmde1(u8) {
    if (!u8 || u8.length < 5) return false;
    for (var i = 0; i < 5; i++) if (u8[i] !== SMDE1_MAGIC[i]) return false;
    return true;
  }

  function decodeUtf8(u8) {
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8", { fatal: false }).decode(u8);
    }
    var out = "";
    for (var i = 0; i < u8.length; i++) out += String.fromCharCode(u8[i]);
    return out;
  }

  function utf8ByteLength(str) {
    var s = String(str || "");
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).byteLength;
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }

  function extractBankPath(urlOrPath) {
    var s = String(urlOrPath || "");
    var m = s.match(/(?:\/api\/prep\/bank\/|^api\/prep\/bank\/)([^?#]+)/);
    if (m) return m[1];
    var m2 = s.match(/^https?:\/\/[^\/]+\/api\/prep\/bank\/([^?#]+)/);
    if (m2) return m2[1];
    return s.replace(/^\/+/, "");
  }

  function prepIdbKeysForItem(item, usedUrl) {
    if (!item) return [];
    if (item.kind === "prep-bank") {
      var p = extractBankPath(usedUrl || item.url);
      return p ? [p] : [];
    }
    if (item.kind === "prep-cards") {
      var keys = [];
      var u = usedUrl || item.url || "";
      if (u.indexOf("/api/prep/bank/") >= 0) {
        var bp = extractBankPath(u);
        if (bp) keys.push(bp);
      } else if (u.indexOf("/prep/cards/") >= 0 && item.moduleId) {
        keys.push("cards/v1/" + item.moduleId + ".json");
      }
      if (!usedUrl && item.moduleId) {
        var bankKey = "v1/cards/" + item.moduleId + ".json";
        var appKey = "cards/v1/" + item.moduleId + ".json";
        if (keys.indexOf(bankKey) < 0) keys.push(bankKey);
        if (keys.indexOf(appKey) < 0) keys.push(appKey);
      }
      return keys;
    }
    return [];
  }

  function gunzipBytes(u8, customGunzip) {
    if (typeof customGunzip === "function") {
      return Promise.resolve().then(function () { return customGunzip(u8); });
    }
    if (typeof DecompressionStream !== "undefined" && typeof Response !== "undefined" && typeof Blob !== "undefined") {
      try {
        var stream = new Response(new Blob([u8])).body.pipeThrough(new DecompressionStream("gzip"));
        return new Response(stream).text();
      } catch (e) {}
    }
    if (G && G.fflate && typeof G.fflate.gunzipSync === "function") {
      return Promise.resolve().then(function () {
        return decodeUtf8(G.fflate.gunzipSync(u8));
      });
    }
    return Promise.resolve(null);
  }

  function hasGunzipSupport(customGunzip) {
    if (typeof customGunzip === "function") return true;
    if (typeof DecompressionStream !== "undefined" && typeof Response !== "undefined" && typeof Blob !== "undefined") return true;
    if (G && G.fflate && typeof G.fflate.gunzipSync === "function") return true;
    return false;
  }

  function validateItemBytes(item, buf, customGunzip) {
    if (!buf) return Promise.resolve({ ok: false, bytes: 0, error: "Empty cached response" });
    var u8 = (buf instanceof Uint8Array) ? buf : new Uint8Array(buf);
    var len = u8.byteLength || 0;
    if (len <= 0) return Promise.resolve({ ok: false, bytes: 0, error: "Zero-byte cached response" });

    if (isSmde1(u8)) {
      if (len < 34) return Promise.resolve({ ok: false, bytes: 0, error: "Truncated encrypted asset" });
      return Promise.resolve({ ok: true, bytes: len });
    }

    var kind = (item && item.kind) || "binary";
    if (kind === "json") {
      try {
        JSON.parse(decodeUtf8(u8));
        return Promise.resolve({ ok: true, bytes: len });
      } catch (e) {
        return Promise.resolve({ ok: false, bytes: 0, error: "Invalid JSON in cache" });
      }
    }

    if (kind === "gz-json") {
      if (u8[0] === 0x1f && u8[1] === 0x8b) {
        if (len < 18) return Promise.resolve({ ok: false, bytes: 0, error: "Truncated gzip archive" });
        if (!hasGunzipSupport(customGunzip)) {
          return Promise.resolve({ ok: true, bytes: len });
        }
        return gunzipBytes(u8, customGunzip).then(function (txt) {
          if (txt == null) return { ok: true, bytes: len };
          JSON.parse(txt);
          return { ok: true, bytes: len };
        }).catch(function () {
          return { ok: false, bytes: 0, error: "Corrupt gzip JSON in cache" };
        });
      }
      try {
        JSON.parse(decodeUtf8(u8));
        return Promise.resolve({ ok: true, bytes: len });
      } catch (e2) {
        return Promise.resolve({ ok: false, bytes: 0, error: "Invalid JSON in cache" });
      }
    }

    if (kind === "script") {
      var head = decodeUtf8(u8.subarray(0, Math.min(len, 512))).trim();
      if (!head) return Promise.resolve({ ok: false, bytes: 0, error: "Empty script in cache" });
      if (/^<(?:!doctype|html)\b/i.test(head)) {
        return Promise.resolve({ ok: false, bytes: 0, error: "HTML fallback instead of script" });
      }
      return Promise.resolve({ ok: true, bytes: len });
    }

    return Promise.resolve({ ok: true, bytes: len });
  }

  function createEngine(deps) {
    deps = deps || {};
    var CORE = resolveCore(deps);
    var FLAGS = resolveFlags(deps);
    var cacheName = deps.cacheName || CACHE_NAME;
    var concurrency = (typeof deps.concurrency === "number" && deps.concurrency >= 1) ? deps.concurrency : DEFAULT_CONCURRENCY;
    var customGunzip = deps.gunzip || null;

    var listeners = [];
    var _running = false;
    var _runPromise = null;
    var _aborted = false;
    var _abortCtrl = null;
    var _snapshot = {
      running: false,
      paused: false,
      doneItems: 0,
      totalItems: 0,
      bytesCached: 0,
      bytesTotal: 0,
      currentPackId: null,
      currentLabel: "",
      manifest: null,
      readiness: null,
      failureReport: { ok: true, count: 0, summary: "No failed items.", items: [] },
      lastVerifiedAt: 0,
      lastRunAt: 0
    };

    function getStorage() {
      if (deps.localStorage !== undefined) return deps.localStorage;
      try { return G.localStorage || null; } catch (e) { return null; }
    }
    function getCaches() {
      if (deps.caches !== undefined) return deps.caches;
      try { return G.caches || null; } catch (e) { return null; }
    }
    function getFetch() {
      if (deps.fetch !== undefined) return deps.fetch;
      try {
        if (G && typeof G.CapacitorWebFetch === "function") return G.CapacitorWebFetch.bind(G);
        return G.fetch ? G.fetch.bind(G) : null;
      } catch (e) { return null; }
    }
    function getIndexedDB() {
      if (deps.indexedDB !== undefined) return deps.indexedDB;
      try { return G.indexedDB || null; } catch (e) { return null; }
    }
    function getPrepBankClient() {
      if (deps.prepBankClient !== undefined) return deps.prepBankClient;
      try { return (G && G.PREP_BANK_CLIENT) || null; } catch (e) { return null; }
    }
    function getMaikModels() {
      if (deps.maikModels !== undefined) return deps.maikModels;
      try { return (G && G.SMD_MAIK_MODELS) || null; } catch (e) { return null; }
    }
    function getApiBase() {
      if (deps.apiBase !== undefined) return deps.apiBase;
      try { return (G && G.SMD_API_BASE) || ""; } catch (e) { return ""; }
    }
    function getKbEncrypted() {
      if (deps.kbEncrypted !== undefined) return !!deps.kbEncrypted;
      try { return !!(G && G.SMD_KB_ENC === 1); } catch (e) { return false; }
    }
    function getResponseCtor() {
      if (deps.Response) return deps.Response;
      if (typeof Response !== "undefined") return Response;
      if (G && G.Response) return G.Response;
      return null;
    }

    function readJsonLS(key) {
      var s = getStorage();
      if (!s) return null;
      try {
        var raw = s.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    }
    function writeJsonLS(key, val) {
      var s = getStorage();
      if (!s) return false;
      try { s.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
    }

    function loadPersisted() {
      var d = readJsonLS(STATE_KEY);
      if (!d || typeof d !== "object") {
        return { lastVerifiedAt: 0, lastRunAt: 0, paused: false, itemErrors: {}, manifestErrors: {} };
      }
      var itemErrors = (d.itemErrors && typeof d.itemErrors === "object") ? d.itemErrors : {};
      var manifestErrors = (d.manifestErrors && typeof d.manifestErrors === "object") ? d.manifestErrors : {};
      // PrepNucleus left the pack (owner 2026-12-23): drop its old failed items so they never come back.
      for (var k in itemErrors) {
        if (Object.prototype.hasOwnProperty.call(itemErrors, k) && isPrepUrl(k)) delete itemErrors[k];
      }
      if (manifestErrors.prep) delete manifestErrors.prep;
      return {
        lastVerifiedAt: Number(d.lastVerifiedAt) || 0,
        lastRunAt: Number(d.lastRunAt) || 0,
        paused: !!d.paused,
        itemErrors: itemErrors,
        manifestErrors: manifestErrors
      };
    }

    // One-time clean-up: PrepNucleus files that older builds stored in the Duty Pack cache.
    // Only the Duty Pack's own cache is touched; PrepNucleus's own stores (IndexedDB "prep-bank",
    // sw.js caches) are left alone so PrepNucleus works exactly as before.
    var _prepPurgeP = null;
    function purgeLegacyPrep() {
      if (_prepPurgeP) return _prepPurgeP;
      var s = getStorage();
      try { if (s && s.getItem(PREP_PURGED_KEY) === "1") return (_prepPurgeP = Promise.resolve(0)); } catch (e) {}
      var cImpl = getCaches();
      if (!cImpl || typeof cImpl.open !== "function") return (_prepPurgeP = Promise.resolve(0));
      _prepPurgeP = Promise.resolve(cImpl.open(cacheName)).then(function (cache) {
        if (!cache || typeof cache.keys !== "function") return 0;
        return Promise.resolve(cache.keys()).then(function (reqs) {
          var dels = [];
          for (var i = 0; i < (reqs || []).length; i++) {
            var u = reqs[i] && (reqs[i].url || reqs[i]);
            if (typeof u === "string" && isPrepUrl(u)) {
              dels.push(Promise.resolve(cache["delete"](reqs[i])).catch(function () { return false; }));
            }
          }
          return Promise.all(dels).then(function () { return dels.length; });
        });
      }).then(function (n) {
        try { if (s) s.setItem(PREP_PURGED_KEY, "1"); } catch (e) {}
        return n;
      }).catch(function () { return 0; });
      return _prepPurgeP;
    }

    function savePersisted(persisted) {
      writeJsonLS(STATE_KEY, {
        lastVerifiedAt: persisted.lastVerifiedAt || 0,
        lastRunAt: persisted.lastRunAt || 0,
        paused: !!persisted.paused,
        itemErrors: persisted.itemErrors || {},
        manifestErrors: persisted.manifestErrors || {}
      });
    }

    function emit(snap) {
      for (var i = 0; i < listeners.length; i++) {
        try { listeners[i](snap); } catch (e) {}
      }
    }

    function subscribe(fn) {
      if (typeof fn !== "function") return function () {};
      listeners.push(fn);
      return function () {
        var idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    }

    function readMaikModelStatus(asyncCheck) {
      var M = getMaikModels();
      if (!M) return Promise.resolve({ installed: false });
      try {
        var activeId = (typeof M.activePack === "function") ? M.activePack() : null;
        var ids = (typeof M.packIds === "function") ? M.packIds() : [];
        var mlxOn = !!(typeof M.mlxEnabled === "function" && M.mlxEnabled());
        var checkIds = [];
        if (activeId) checkIds.push(activeId);
        for (var i = 0; i < ids.length; i++) if (checkIds.indexOf(ids[i]) < 0) checkIds.push(ids[i]);

        var pickSync = function () {
          for (var j = 0; j < checkIds.length; j++) {
            var id = checkIds[j];
            var inst = false;
            var bytes = 0;
            if (mlxOn && typeof M.mlxInstalledCached === "function" && M.mlxInstalledCached(id)) {
              inst = true;
              bytes = (typeof M.mlxBytes === "function") ? M.mlxBytes(id) : 0;
            } else if (typeof M.installedCached === "function" && M.installedCached(id)) {
              inst = true;
              bytes = (typeof M.totalBytes === "function") ? M.totalBytes(id) : 0;
            }
            if (inst) {
              var pk = (typeof M.pack === "function") ? M.pack(id) : null;
              return {
                installed: true,
                activePackId: id,
                activePackLabel: (pk && pk.label) || id,
                suitabilityLevel: (typeof M.suitability === "function") ? M.suitability(id) : null,
                bytes: bytes || (pk && pk.bytes) || 2490000000
              };
            }
          }
          var ap = activeId && typeof M.pack === "function" ? M.pack(activeId) : null;
          var apBytes = (activeId && typeof M.totalBytes === "function") ? M.totalBytes(activeId) : 2490000000;
          return {
            installed: false,
            activePackId: activeId,
            activePackLabel: (ap && ap.label) || activeId || null,
            suitabilityLevel: (activeId && typeof M.suitability === "function") ? M.suitability(activeId) : null,
            bytes: apBytes || 2490000000
          };
        };

        var syncRes = pickSync();
        if (!asyncCheck || syncRes.installed || typeof M.installed !== "function" || !checkIds.length) {
          return Promise.resolve(syncRes);
        }
        return Promise.resolve(M.installed(checkIds[0])).then(function (ok) {
          if (!ok) return syncRes;
          var pk = (typeof M.pack === "function") ? M.pack(checkIds[0]) : null;
          var b = (typeof M.totalBytes === "function") ? M.totalBytes(checkIds[0]) : 0;
          return {
            installed: true,
            activePackId: checkIds[0],
            activePackLabel: (pk && pk.label) || checkIds[0],
            suitabilityLevel: (typeof M.suitability === "function") ? M.suitability(checkIds[0]) : null,
            bytes: b || (pk && pk.bytes) || 2490000000
          };
        }).catch(function () { return syncRes; });
      } catch (e) {
        return Promise.resolve({ installed: false });
      }
    }

    // ---- IndexedDB ("prep-bank") helpers ----
    var _idbPromise = null;
    function openPrepIdb() {
      var idb = getIndexedDB();
      if (!idb || typeof idb.open !== "function") return Promise.resolve(null);
      if (_idbPromise) return _idbPromise;
      _idbPromise = new Promise(function (resolve) {
        try {
          var rq = idb.open(PREP_IDB_NAME, 1);
          rq.onupgradeneeded = function () {
            try {
              if (!rq.result.objectStoreNames || !rq.result.objectStoreNames.contains(PREP_IDB_STORE)) {
                rq.result.createObjectStore(PREP_IDB_STORE);
              }
            } catch (e) {}
          };
          rq.onsuccess = function () { resolve(rq.result); };
          rq.onerror = function () { _idbPromise = null; resolve(null); };
        } catch (e2) { _idbPromise = null; resolve(null); }
      });
      return _idbPromise;
    }

    function idbGet(key) {
      return openPrepIdb().then(function (db) {
        if (!db) return null;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(PREP_IDB_STORE, "readonly");
            var os = tx.objectStore(PREP_IDB_STORE);
            var rq = os.get(key);
            var val = null;
            rq.onsuccess = function () { val = rq.result !== undefined ? rq.result : null; };
            tx.oncomplete = function () { resolve(rq.result !== undefined ? rq.result : val); };
            tx.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      });
    }

    function idbPut(key, val) {
      return openPrepIdb().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(PREP_IDB_STORE, "readwrite");
            var os = tx.objectStore(PREP_IDB_STORE);
            os.put(val, key);
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
          } catch (e) { resolve(false); }
        });
      });
    }

    function validatePrepRecord(item, val) {
      if (!val || typeof val !== "object") return { ok: false, bytes: 0, error: "Missing or invalid Prep record" };
      if (item.kind === "prep-bank" && !Array.isArray(val.items)) {
        return { ok: false, bytes: 0, error: "Prep MCQ module missing items array" };
      }
      if (item.kind === "prep-cards" && !Array.isArray(val.cards)) {
        return { ok: false, bytes: 0, error: "Prep flashcard deck missing cards array" };
      }
      var serialized;
      try { serialized = JSON.stringify(val); } catch (e) { return { ok: false, bytes: 0, error: "Unserializable Prep record" }; }
      var bytes = utf8ByteLength(serialized);
      if (bytes <= 0) return { ok: false, bytes: 0, error: "Empty Prep record" };
      return { ok: true, bytes: bytes };
    }

    function readbackPrepItem(item, preferredKey) {
      var keys = preferredKey ? [preferredKey] : prepIdbKeysForItem(item, null);
      if (!keys.length) return Promise.resolve({ verified: false, bytes: 0 });
      var idx = 0;
      function next() {
        if (idx >= keys.length) return Promise.resolve({ verified: false, bytes: 0 });
        var k = keys[idx++];
        return idbGet(k).then(function (val) {
          if (val == null) return next();
          var v = validatePrepRecord(item, val);
          if (v.ok) return { verified: true, bytes: v.bytes, idbKey: k };
          return next();
        });
      }
      return next();
    }

    // ---- CacheStorage helpers ----
    function matchInCaches(cImpl, url) {
      if (!cImpl) return Promise.resolve(null);
      var hasKeyCheck = (typeof cImpl.keys === "function")
        ? Promise.resolve(cImpl.keys()).then(function (ks) { return Array.isArray(ks) && ks.indexOf(cacheName) >= 0; }).catch(function () { return false; })
        : Promise.resolve(true);

      return hasKeyCheck.then(function (hasOwn) {
        var openP = (hasOwn && typeof cImpl.open === "function")
          ? Promise.resolve(cImpl.open(cacheName)).then(function (c) {
              return c && typeof c.match === "function" ? c.match(cacheKey(url)) : null;
            }).catch(function () { return null; })
          : Promise.resolve(null);

        return openP.then(function (hit) {
          if (hit) return hit;
          if (typeof cImpl.match === "function") {
            return Promise.resolve(cImpl.match(cacheKey(url))).catch(function () { return null; });
          }
          return null;
        });
      });
    }

    function readbackCacheItem(item) {
      var cImpl = getCaches();
      if (!cImpl) return Promise.resolve({ verified: false, bytes: 0 });
      var urls = [item.url].concat(Array.isArray(item.altUrls) ? item.altUrls : []);
      var idx = 0;
      var lastErr = null;

      function next() {
        if (idx >= urls.length) {
          var out = { verified: false, bytes: 0 };
          if (lastErr) out.error = lastErr;
          return Promise.resolve(out);
        }
        var u = urls[idx++];
        return matchInCaches(cImpl, u).then(function (res) {
          if (!res) return next();
          if (typeof res.arrayBuffer !== "function") {
            lastErr = "Cached response unreadable";
            return next();
          }
          return Promise.resolve(res.arrayBuffer()).then(function (buf) {
            return validateItemBytes(item, buf, customGunzip).then(function (v) {
              if (v.ok) return { verified: true, bytes: v.bytes, matchedUrl: u };
              lastErr = v.error || "Invalid cached content";
              return next();
            });
          }).catch(function () {
            lastErr = "Cache readback failed";
            return next();
          });
        });
      }
      return next();
    }

    function readbackItem(item) {
      if (!item) return Promise.resolve({ verified: false, bytes: 0 });
      if (item.kind === "prep-bank" || item.kind === "prep-cards") {
        return readbackPrepItem(item, null);
      }
      return readbackCacheItem(item);
    }

    function readCachedJson(url) {
      var cImpl = getCaches();
      if (!cImpl) return Promise.resolve(null);
      return matchInCaches(cImpl, url).then(function (res) {
        if (!res || typeof res.arrayBuffer !== "function") return null;
        return Promise.resolve(res.arrayBuffer()).then(function (buf) {
          var u8 = new Uint8Array(buf);
          if (!u8.byteLength || isSmde1(u8)) return null;
          return JSON.parse(decodeUtf8(u8));
        }).catch(function () { return null; });
      });
    }

    // ---- Fetch + write + strict readback ----
    function putCacheResponse(url, buf, contentType) {
      var cImpl = getCaches();
      var Resp = getResponseCtor();
      if (!cImpl || typeof cImpl.open !== "function" || !Resp) {
        return Promise.resolve(false);
      }
      return Promise.resolve(cImpl.open(cacheName)).then(function (cache) {
        var headers = {};
        if (contentType) headers["Content-Type"] = contentType;
        var resp = new Resp(buf, { status: 200, headers: headers });
        return Promise.resolve(cache.put(cacheKey(url), resp)).then(function () { return true; });
      }).catch(function () { return false; });
    }

    function fetchCacheItem(item, signal) {
      var fFn = getFetch();
      if (!fFn) return Promise.resolve({ verified: false, bytes: 0, error: "Network fetch unavailable" });
      var urls = [item.url].concat(Array.isArray(item.altUrls) ? item.altUrls : []);
      var idx = 0;
      var lastErr = "Fetch failed";

      function tryNext() {
        if (_aborted) return Promise.resolve({ verified: false, bytes: 0, error: "Paused" });
        if (idx >= urls.length) return Promise.resolve({ verified: false, bytes: 0, error: lastErr });
        var u = urls[idx++];
        var fOpts = signal ? { signal: signal, cache: "no-cache" } : { cache: "no-cache" };
        return Promise.resolve().then(function () { return fFn(u, fOpts); }).then(function (res) {
          if (!res || !res.ok) {
            lastErr = "HTTP " + ((res && res.status) || "error");
            return tryNext();
          }
          return Promise.resolve(res.arrayBuffer()).then(function (buf) {
            return validateItemBytes(item, buf, customGunzip).then(function (v) {
              if (!v.ok) {
                lastErr = v.error || "Unreadable response";
                return tryNext();
              }
              var ct = (res.headers && typeof res.headers.get === "function") ? res.headers.get("content-type") : "";
              return putCacheResponse(u, buf, ct).then(function (stored) {
                if (!stored) {
                  lastErr = "Cache write failed";
                  return { verified: false, bytes: 0, error: lastErr };
                }
                return readbackCacheItem({ url: u, altUrls: [], kind: item.kind }).then(function (rb) {
                  if (rb.verified) return rb;
                  return { verified: false, bytes: 0, error: rb.error || "Cache readback failed" };
                });
              });
            });
          });
        }).catch(function (err) {
          lastErr = (err && err.name === "AbortError") ? "Paused" : ((err && err.message) || "Network error");
          if (_aborted) return { verified: false, bytes: 0, error: "Paused" };
          return tryNext();
        });
      }

      return tryNext();
    }

    function ensurePrepBankClient() {
      var existing = getPrepBankClient();
      if (existing && typeof existing.fetchBankJSON === "function") return Promise.resolve(existing);
      if (typeof document === "undefined" || !document.createElement || !document.head) return Promise.resolve(null);
      return new Promise(function (resolve) {
        var s = document.createElement("script");
        s.src = "/prep-bank-client.js?v=img3-sso1";
        s.async = true;
        s.onload = function () { resolve(getPrepBankClient()); };
        s.onerror = function () { resolve(null); };
        document.head.appendChild(s);
      });
    }

    function fetchPrepItem(item, signal) {
      var fFn = getFetch();
      var urls = [item.url].concat(Array.isArray(item.altUrls) ? item.altUrls : []);
      var apiBase = getApiBase();
      var idx = 0;
      var lastErr = "Fetch failed";

      function fetchOneUrl(u) {
        var isApi = u.indexOf("/api/prep/bank/") >= 0;
        var fullUrl = (isApi && u.charAt(0) === "/" && apiBase) ? (apiBase + u) : u;
        if (isApi) {
          return ensurePrepBankClient().then(function (client) {
            if (client && typeof client.fetchBankJSON === "function") {
              return client.fetchBankJSON(fullUrl);
            }
            if (!fFn) throw new Error("Network fetch unavailable");
            return fFn(fullUrl, signal ? { signal: signal, cache: "no-store" } : { cache: "no-store" }).then(function (r) {
              if (!r || !r.ok) throw new Error("HTTP " + ((r && r.status) || "error"));
              return r.json();
            });
          });
        }
        if (!fFn) return Promise.reject(new Error("Network fetch unavailable"));
        return fFn(fullUrl, signal ? { signal: signal, cache: "no-store" } : { cache: "no-store" }).then(function (r) {
          if (!r || !r.ok) throw new Error("HTTP " + ((r && r.status) || "error"));
          return r.json();
        });
      }

      function tryNext() {
        if (_aborted) return Promise.resolve({ verified: false, bytes: 0, error: "Paused" });
        if (idx >= urls.length) return Promise.resolve({ verified: false, bytes: 0, error: lastErr });
        var u = urls[idx++];
        var idbKeys = prepIdbKeysForItem(item, u);
        var idbKey = idbKeys[0];
        if (!idbKey) return Promise.resolve({ verified: false, bytes: 0, error: "Missing Prep store key" });

        return fetchOneUrl(u).then(function (jsonObj) {
          var v = validatePrepRecord(item, jsonObj);
          if (!v.ok) {
            lastErr = v.error;
            return tryNext();
          }
          return idbPut(idbKey, jsonObj).then(function (ok) {
            if (!ok) {
              lastErr = "IndexedDB write failed";
              return { verified: false, bytes: 0, error: lastErr };
            }
            return readbackPrepItem(item, idbKey).then(function (rb) {
              if (rb.verified) return rb;
              return { verified: false, bytes: 0, error: rb.error || "IndexedDB readback failed" };
            });
          });
        }).catch(function (err) {
          lastErr = (err && err.name === "AbortError") ? "Paused" : ((err && err.message) || "Fetch failed");
          if (_aborted) return { verified: false, bytes: 0, error: "Paused" };
          return tryNext();
        });
      }

      return tryNext();
    }

    function fetchAndVerifyItem(item, signal) {
      if (item.kind === "prep-bank" || item.kind === "prep-cards") {
        return fetchPrepItem(item, signal);
      }
      return fetchCacheItem(item, signal);
    }

    // ---- Dynamic manifest discovery ----
    function resolveDynamicManifests(fetchMissing, signal, persisted) {
      var opts = CORE ? CORE.DEFAULTS : {};
      var kbEnrichUrl = "/kb/dist/enrich/manifest.json?v=" + (opts.kbEnrichManifestVer || "gold411-dsh1-s1");
      var protoIndexUrl = "/kb/clinical-protocols/index.json?v=" + encodeURIComponent(opts.protocolsVer || "bd81955dcc91");
      var kbEnc = getKbEncrypted();
      var manifestErrors = {};

      function loadOrFetchJson(url, allow404Fallback) {
        return readCachedJson(url).then(function (cached) {
          if (cached) return { ok: true, data: cached };
          if (!fetchMissing) return { ok: false, data: null, missing: true };
          var item = { url: url, kind: "json" };
          var fFn = getFetch();
          if (!fFn) return { ok: false, data: null, error: "Network fetch unavailable" };
          var fOpts = signal ? { signal: signal, cache: "no-cache" } : { cache: "no-cache" };
          return Promise.resolve().then(function () { return fFn(url, fOpts); }).then(function (res) {
            if (!res) return { ok: false, data: null, error: "No response" };
            if (res.status === 404 && allow404Fallback) return { ok: false, data: null, notFound: true };
            if (!res.ok) return { ok: false, data: null, error: "HTTP " + res.status };
            return Promise.resolve(res.arrayBuffer()).then(function (buf) {
              return validateItemBytes(item, buf, customGunzip).then(function (v) {
                if (!v.ok) return { ok: false, data: null, error: v.error };
                var ct = (res.headers && typeof res.headers.get === "function") ? res.headers.get("content-type") : "";
                return putCacheResponse(url, buf, ct).then(function (stored) {
                  if (!stored) return { ok: false, data: null, error: "Cache write failed" };
                  return readCachedJson(url).then(function (rb) {
                    if (!rb) return { ok: false, data: null, error: "Cache readback failed" };
                    return { ok: true, data: rb };
                  });
                });
              });
            });
          }).catch(function (err) {
            if (_aborted || (err && err.name === "AbortError")) return { ok: false, data: null, aborted: true };
            return { ok: false, data: null, error: (err && err.message) || "Network error" };
          });
        });
      }

      var enrichP = kbEnc
        ? Promise.resolve({ ok: false, data: null })
        : loadOrFetchJson(kbEnrichUrl, true);
      var protoP = loadOrFetchJson(protoIndexUrl, false);

      return Promise.all([enrichP, protoP, readMaikModelStatus(true), purgeLegacyPrep()]).then(function (res) {
        var enr = res[0], proto = res[1], maikModel = res[2];
        if (!proto.ok && proto.error) {
          manifestErrors.protocols = proto.error;
        } else if (!proto.ok && !fetchMissing && persisted && persisted.manifestErrors && persisted.manifestErrors.protocols) {
          manifestErrors.protocols = persisted.manifestErrors.protocols;
        }
        var manifest = CORE.buildManifest({
          kbEncrypted: kbEnc,
          kbEnrichManifest: (enr.ok && enr.data && Array.isArray(enr.data.files)) ? enr.data : null,
          protocolIndex: (proto.ok && proto.data && Array.isArray(proto.data.protocols)) ? proto.data : null,
          maikModel: maikModel
        });
        return {
          manifest: manifest,
          maikModel: maikModel,
          manifestErrors: manifestErrors
        };
      });
    }

    function buildStatusSkeleton(manifest, maikModel, manifestErrors, persisted) {
      var statusByPackId = {};
      var oldErrs = (persisted && persisted.itemErrors) || {};
      var packs = (manifest && manifest.packs) || [];
      for (var i = 0; i < packs.length; i++) {
        var pk = packs[i];
        if (pk.autoFetch === false || pk.kind === "manual") {
          statusByPackId[pk.id] = {
            installed: !!(maikModel && maikModel.installed),
            bytes: (maikModel && maikModel.bytes) || pk.estimatedBytes || 0
          };
        } else {
          var st = { items: {} };
          if (manifestErrors && manifestErrors[pk.id]) st.manifestError = manifestErrors[pk.id];
          for (var j = 0; j < pk.items.length; j++) {
            var it = pk.items[j];
            if (oldErrs[it.url]) st.items[it.url] = { error: oldErrs[it.url] };
          }
          statusByPackId[pk.id] = st;
        }
      }
      return statusByPackId;
    }

    function updateSnapshotFromStatus(manifest, statusByPackId, opts) {
      opts = opts || {};
      var readiness = CORE.computeReadiness(manifest.packs, statusByPackId);
      var failureReport = CORE.formatFailureReport(readiness);
      _snapshot = {
        running: !!opts.running,
        paused: !!opts.paused,
        doneItems: readiness.verifiedItems,
        totalItems: readiness.totalCoreItems,
        bytesCached: readiness.bytesCached,
        bytesTotal: readiness.bytesTotal,
        currentPackId: opts.currentPackId || null,
        currentLabel: opts.currentLabel || "",
        manifest: manifest,
        readiness: readiness,
        failureReport: failureReport,
        lastVerifiedAt: opts.lastVerifiedAt || _snapshot.lastVerifiedAt || 0,
        lastRunAt: opts.lastRunAt || _snapshot.lastRunAt || 0
      };
      emit(_snapshot);
      if (typeof opts.onProgress === "function") {
        try { opts.onProgress(_snapshot); } catch (e) {}
      }
      return _snapshot;
    }

    function verifyAll(opts) {
      opts = opts || {};
      if (!CORE) return Promise.reject(new Error("dutypack-core missing"));
      var persisted = loadPersisted();
      return resolveDynamicManifests(false, null, persisted).then(function (ctx) {
        var statusByPackId = buildStatusSkeleton(ctx.manifest, ctx.maikModel, ctx.manifestErrors, persisted);
        var checks = [];
        var packs = ctx.manifest.packs;
        for (var i = 0; i < packs.length; i++) {
          (function (pk) {
            if (pk.autoFetch === false || pk.kind === "manual") return;
            for (var j = 0; j < pk.items.length; j++) {
              (function (it) {
                checks.push(readbackItem(it).then(function (rb) {
                  if (rb.verified) {
                    statusByPackId[pk.id].items[it.url] = { verified: true, bytes: rb.bytes };
                    delete persisted.itemErrors[it.url];
                  } else if (rb.error) {
                    statusByPackId[pk.id].items[it.url] = { error: rb.error };
                    persisted.itemErrors[it.url] = rb.error;
                  }
                }));
              })(pk.items[j]);
            }
          })(packs[i]);
        }
        return Promise.all(checks).then(function () {
          var now = Date.now();
          persisted.lastVerifiedAt = now;
          persisted.manifestErrors = ctx.manifestErrors;
          savePersisted(persisted);
          return updateSnapshotFromStatus(ctx.manifest, statusByPackId, {
            running: _running,
            paused: persisted.paused,
            lastVerifiedAt: now,
            lastRunAt: persisted.lastRunAt,
            onProgress: opts.onProgress
          });
        });
      });
    }

    function start(opts) {
      opts = opts || {};
      if (!CORE) return Promise.reject(new Error("dutypack-core missing"));
      if (_running && _runPromise) return _runPromise;

      _running = true;
      _aborted = false;
      _abortCtrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      var signal = _abortCtrl ? _abortCtrl.signal : null;
      var persisted = loadPersisted();
      persisted.paused = false;
      savePersisted(persisted);

      _runPromise = resolveDynamicManifests(true, signal, persisted).then(function (ctx) {
        var manifest = ctx.manifest;
        var statusByPackId = buildStatusSkeleton(manifest, ctx.maikModel, ctx.manifestErrors, persisted);
        // Clear stale item errors for items we are about to verify/download
        if (!opts.onlyPackId) persisted.itemErrors = {};

        var preChecks = [];
        var queue = [];
        var packs = manifest.packs;

        for (var i = 0; i < packs.length; i++) {
          (function (pk) {
            if (pk.autoFetch === false || pk.kind === "manual") return;
            for (var j = 0; j < pk.items.length; j++) {
              (function (it) {
                preChecks.push(readbackItem(it).then(function (rb) {
                  if (rb.verified) {
                    statusByPackId[pk.id].items[it.url] = { verified: true, bytes: rb.bytes };
                    delete persisted.itemErrors[it.url];
                  } else if (!opts.onlyPackId || opts.onlyPackId === pk.id) {
                    delete statusByPackId[pk.id].items[it.url];
                    queue.push({ pack: pk, item: it });
                  }
                }));
              })(pk.items[j]);
            }
          })(packs[i]);
        }

        return Promise.all(preChecks).then(function () {
          updateSnapshotFromStatus(manifest, statusByPackId, {
            running: true,
            paused: false,
            onProgress: opts.onProgress
          });

          if (!queue.length || _aborted) return;

          var qIdx = 0;
          var workers = [];
          var workerCount = Math.min(concurrency, queue.length);

          function runWorker() {
            if (_aborted || qIdx >= queue.length) return Promise.resolve();
            var entry = queue[qIdx++];
            var pk = entry.pack, it = entry.item;

            return fetchAndVerifyItem(it, signal).then(function (res) {
              if (res && res.verified) {
                statusByPackId[pk.id].items[it.url] = { verified: true, bytes: res.bytes };
                delete persisted.itemErrors[it.url];
              } else {
                var errMsg = (res && res.error) || "Verification failed";
                if (_aborted && errMsg === "Paused") {
                  delete statusByPackId[pk.id].items[it.url];
                } else {
                  statusByPackId[pk.id].items[it.url] = { error: errMsg };
                  persisted.itemErrors[it.url] = errMsg;
                }
              }
              updateSnapshotFromStatus(manifest, statusByPackId, {
                running: !_aborted,
                paused: _aborted,
                currentPackId: pk.id,
                currentLabel: it.label || it.url,
                onProgress: opts.onProgress
              });
              return runWorker();
            });
          }

          for (var w = 0; w < workerCount; w++) workers.push(runWorker());
          return Promise.all(workers);
        }).then(function () {
          var now = Date.now();
          _running = false;
          _abortCtrl = null;
          persisted.paused = _aborted;
          persisted.lastRunAt = now;
          persisted.lastVerifiedAt = now;
          persisted.manifestErrors = ctx.manifestErrors;
          savePersisted(persisted);
          return updateSnapshotFromStatus(manifest, statusByPackId, {
            running: false,
            paused: _aborted,
            lastVerifiedAt: now,
            lastRunAt: now,
            onProgress: opts.onProgress
          });
        });
      }).catch(function (err) {
        _running = false;
        _abortCtrl = null;
        throw err;
      });

      return _runPromise;
    }

    function pause() {
      _aborted = true;
      if (_abortCtrl && typeof _abortCtrl.abort === "function") {
        try { _abortCtrl.abort(); } catch (e) {}
      }
      var persisted = loadPersisted();
      persisted.paused = true;
      savePersisted(persisted);
      _snapshot.paused = true;
      _snapshot.running = false;
      emit(_snapshot);
      return _snapshot;
    }

    function clearCache(opts) {
      if (_running) pause();
      var cImpl = getCaches();
      var delP = (cImpl && typeof cImpl["delete"] === "function")
        ? Promise.resolve(cImpl["delete"](cacheName)).catch(function () { return false; })
        : Promise.resolve(false);
      return delP.then(function () {
        var s = getStorage();
        if (s && typeof s.removeItem === "function") {
          try { s.removeItem(STATE_KEY); } catch (e) {}
        }
        return verifyAll(opts);
      });
    }

    function enabled() {
      return !!(FLAGS && typeof FLAGS.on === "function" && FLAGS.on());
    }

    return {
      CACHE_NAME: cacheName,
      STATE_KEY: STATE_KEY,
      enabled: enabled,
      getSnapshot: function () { return _snapshot; },
      subscribe: subscribe,
      verifyAll: verifyAll,
      start: start,
      resume: start,
      retryFailed: start,
      pause: pause,
      clearCache: clearCache,
      readbackItem: readbackItem
    };
  }

  var defaultEngine = createEngine();
  var API = {
    CACHE_NAME: CACHE_NAME,
    STATE_KEY: STATE_KEY,
    createEngine: createEngine,
    enabled: defaultEngine.enabled,
    getSnapshot: defaultEngine.getSnapshot,
    subscribe: defaultEngine.subscribe,
    verifyAll: defaultEngine.verifyAll,
    start: defaultEngine.start,
    resume: defaultEngine.resume,
    retryFailed: defaultEngine.retryFailed,
    pause: defaultEngine.pause,
    clearCache: defaultEngine.clearCache,
    readbackItem: defaultEngine.readbackItem,
    _internals: {
      validateItemBytes: validateItemBytes,
      isSmde1: isSmde1,
      extractBankPath: extractBankPath,
      prepIdbKeysForItem: prepIdbKeysForItem,
      isPrepUrl: isPrepUrl,
      cacheKey: cacheKey
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (G) G.SMD_DUTYPACK_ENGINE = API;
})(typeof window !== "undefined" ? window : globalThis);
