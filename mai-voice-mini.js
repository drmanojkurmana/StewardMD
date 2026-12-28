/* mai-voice-mini.js - window.SMD_MAI_VOICE_MINI
 * On-device 5-language streaming ASR (StewardVoice v5 FastConformer RNNT INT8).
 * Runs in the Capacitor WebView via vendored onnxruntime-web (single-threaded WASM SIMD).
 * Weights are downloaded once from Cloudflare R2, verified by byte size + SHA-256, and cached.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SMD_MAI_VOICE_MINI = api;
})(typeof window !== "undefined" ? window : null, function (W) {
  "use strict";

  var ORT_BASE = "/vendor/onnxruntime-web";
  var IDLE_RELEASE_MS = 60000;
  var SR = 16000;
  var N_FFT = 512;
  var WIN_LEN = 400;
  var HOP = 160;
  var PREEMPH = 0.97;
  var N_MELS = 80;
  var N_BINS = 257;
  var LOG_GUARD = Math.pow(2, -24);
  var LOG_SIL = Math.log(LOG_GUARD);
  var WIN_FRAMES = 121;
  var CHUNK_SHIFT = 112;
  var TAIL_PAD_SAMPLES = 24000;
  var FLUSH_PAD_SAMPLES = 19200;
  var MAX_SYM_PER_FRAME = 10;
  var BLANK_ID = 4096;
  var CACHE_LAYERS = 17;
  var CACHE_CH_LEN = 70;
  var D_MODEL = 512;
  var CACHE_TIME_LEN = 8;
  var PRED_HIDDEN = 640;

  var PACK = {
    id: "mai-voice-mini",
    baseUrl: "https://models.stewardmd.in/voice/mai-voice-mini-v1",
    cacheName: "smd-mai-voice-mini-v1",
    idbName: "smd_mai_voice_mini_cache_v1",
    idbStore: "files",
    totalBytes: 140786561,
    mb: 134,
    licence: {
      declared: "Apache-2.0 (NVIDIA NeMo FastConformer base; CC BY 4.0 / CC BY-SA 4.0 datasets)",
      verified: true
    },
    files: {
      encoder: { name: "encoder.int8.onnx", bytes: 131415811, sha256: "6de0f6600a8bf87c29510980ea59db09b9fd3255fa0556ff20b9ba18d192cc8e" },
      decoder: { name: "decoder.int8.onnx", bytes: 5921946, sha256: "561d102aabc4521917d03de81e69e143ef1a3cad313f83b8fe10bf8473c04c84" },
      joiner: { name: "joiner.int8.onnx", bytes: 3386556, sha256: "4e19e1b062b1f08fdc1d2dc1373adf8d0108f0e1534bb41465f84089c7276b11" },
      tokens: { name: "tokens.txt", bytes: 62248, sha256: "f94cc0595957a693ac763cb21a1b798b5b10de2b9d61181acd3fc63799008c59" }
    }
  };
  var FILE_KEYS = ["encoder", "decoder", "joiner", "tokens"];

  function isHex64(s) { return typeof s === "string" && /^[0-9a-f]{64}$/.test(s); }
  function verified(pack) {
    if (!pack || !pack.licence || pack.licence.verified !== true || !pack.files) return false;
    for (var i = 0; i < FILE_KEYS.length; i++) {
      var f = pack.files[FILE_KEYS[i]];
      if (!f || !f.name || !isHex64(f.sha256) || !(f.bytes > 0)) return false;
    }
    return true;
  }
  function fileUrl(pack, f) { return String(pack.baseUrl || "").replace(/\/+$/, "") + "/" + f.name; }
  function makeErr(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function toBigInt(n) { return typeof BigInt === "function" ? BigInt(n) : n; }
  function makeInt64(val) { return new BigInt64Array([toBigInt(val)]); }

  // Precompute radix-2 FFT tables, periodic Hann(400), and Slaney mel filterbank.
  var BITREV = new Uint16Array(N_FFT);
  var COS = new Float64Array(N_FFT >> 1);
  var SIN = new Float64Array(N_FFT >> 1);
  (function initFft() {
    var i, x, r, b, a;
    for (i = 0; i < N_FFT; i++) {
      x = i; r = 0;
      for (b = 0; b < 9; b++) { r = (r << 1) | (x & 1); x >>= 1; }
      BITREV[i] = r;
    }
    for (i = 0; i < (N_FFT >> 1); i++) {
      a = -2 * Math.PI * i / N_FFT;
      COS[i] = Math.cos(a); SIN[i] = Math.sin(a);
    }
  })();

  function fft512(re, im) {
    var i, j, t, len, half, step, idx, wr, wi, uR, uI, vR, vI;
    for (i = 0; i < N_FFT; i++) {
      j = BITREV[i];
      if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (len = 2; len <= N_FFT; len <<= 1) {
      half = len >> 1; step = N_FFT / len;
      for (i = 0; i < N_FFT; i += len) {
        for (j = 0; j < half; j++) {
          idx = j * step; wr = COS[idx]; wi = SIN[idx];
          uR = re[i + j]; uI = im[i + j];
          vR = re[i + j + half] * wr - im[i + j + half] * wi;
          vI = re[i + j + half] * wi + im[i + j + half] * wr;
          re[i + j] = uR + vR; im[i + j] = uI + vI;
          re[i + j + half] = uR - vR; im[i + j + half] = uI - vI;
        }
      }
    }
  }

  // Periodic Hann matches PyTorch torch.hann_window(400, periodic=True) used by NeMo.
  var HANN400 = new Float32Array(WIN_LEN);
  (function initHann() {
    for (var i = 0; i < WIN_LEN; i++) HANN400[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN_LEN);
  })();

  function makeMelFilterbank(sr, nFft, nMels, fMin, fMax) {
    var nBins = (nFft >> 1) + 1;
    var fSp = 200.0 / 3.0;
    var minLogHz = 1000.0;
    var minLogMel = minLogHz / fSp;
    var logStep = Math.log(6.4) / 27.0;
    function hzToMel(f) { return f < minLogHz ? f / fSp : minLogMel + Math.log(f / minLogHz) / logStep; }
    function melToHz(m) { return m < minLogMel ? m * fSp : minLogHz * Math.exp(logStep * (m - minLogMel)); }
    var melMin = hzToMel(fMin), melMax = hzToMel(fMax);
    var fPts = new Float64Array(nMels + 2);
    var i, m, k;
    for (i = 0; i < nMels + 2; i++) fPts[i] = melToHz(melMin + (melMax - melMin) * i / (nMels + 1));
    var fftFreqs = new Float64Array(nBins);
    for (k = 0; k < nBins; k++) fftFreqs[k] = (sr / 2.0) * k / (nBins - 1);
    var fb = new Float32Array(nMels * nBins);
    for (m = 0; m < nMels; m++) {
      var fL = fPts[m], fC = fPts[m + 1], fR = fPts[m + 2];
      var enorm = 2.0 / (fR - fL);
      for (k = 0; k < nBins; k++) {
        var f = fftFreqs[k];
        var w = Math.max(0, Math.min((f - fL) / (fC - fL), (fR - f) / (fR - fC)));
        fb[m * nBins + k] = w * enorm;
      }
    }
    return fb;
  }
  var MEL_FB = makeMelFilterbank(SR, N_FFT, N_MELS, 0, SR / 2);

  function extractNemoMel(pcm) {
    var n = pcm ? pcm.length : 0;
    var pre = new Float32Array(n);
    var i, t, k, m, idx, sum, off;
    if (n > 0) pre[0] = pcm[0];
    for (i = 1; i < n; i++) pre[i] = pcm[i] - PREEMPH * pcm[i - 1];
    var nFrames = Math.floor(n / HOP) + 1;
    var mel = new Float32Array(N_MELS * nFrames);
    var re = new Float64Array(N_FFT);
    var im = new Float64Array(N_FFT);
    var pow = new Float32Array(N_BINS);
    for (t = 0; t < nFrames; t++) {
      re.fill(0); im.fill(0);
      var base = t * HOP - 256;
      for (k = 0; k < WIN_LEN; k++) {
        idx = base + 56 + k;
        if (idx >= 0 && idx < n) re[56 + k] = pre[idx] * HANN400[k];
      }
      fft512(re, im);
      for (k = 0; k < N_BINS; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
      for (m = 0; m < N_MELS; m++) {
        sum = 0; off = m * N_BINS;
        for (k = 0; k < N_BINS; k++) sum += MEL_FB[off + k] * pow[k];
        mel[m * nFrames + t] = Math.log(sum + LOG_GUARD);
      }
    }
    return { mel: mel, nFrames: nFrames };
  }

  function resampleTo16k(input, inRate) {
    if (!input || !input.length) return new Float32Array(0);
    if (!inRate || inRate === SR) return input instanceof Float32Array ? input : new Float32Array(input);
    var ratio = inRate / SR;
    var outLen = Math.max(1, Math.round(input.length / ratio));
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var pos = i * ratio;
      var lo = Math.floor(pos);
      var hi = Math.min(input.length - 1, lo + 1);
      var frac = pos - lo;
      out[i] = input[lo] * (1 - frac) + input[hi] * frac;
    }
    return out;
  }

  function parseTokensTxt(txt) {
    var vocab = [];
    var lines = String(txt || "").split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || !line.trim()) continue;
      var sp = line.lastIndexOf(" ");
      if (sp < 0) continue;
      var id = parseInt(line.slice(sp + 1), 10);
      if (!isNaN(id)) vocab[id] = line.slice(0, sp);
    }
    return vocab;
  }

  function decodeTokens(ids, vocab) {
    var s = "";
    for (var i = 0; i < ids.length; i++) {
      var p = vocab[ids[i]];
      if (p && p !== "<blk>") s += p;
    }
    return s.replace(/\u2581/g, " ").trim();
  }

  // SHA-256 verification and cache storage (Cache API with IndexedDB fallback).
  function realFetch() { return (W && (W.CapacitorWebFetch || W.fetch)) ? (W.CapacitorWebFetch || W.fetch).bind(W) : (typeof fetch !== "undefined" ? fetch : null); }
  function realCaches(opts) { return opts && opts.caches !== undefined ? opts.caches : (W && W.caches ? W.caches : (typeof caches !== "undefined" ? caches : null)); }
  function realIdb(opts) { return opts && opts.indexedDB !== undefined ? opts.indexedDB : (W && W.indexedDB ? W.indexedDB : (typeof indexedDB !== "undefined" ? indexedDB : null)); }
  function realSubtle(opts) { return opts && opts.subtle !== undefined ? opts.subtle : (W && W.crypto && W.crypto.subtle ? W.crypto.subtle : (typeof crypto !== "undefined" && crypto.subtle ? crypto.subtle : null)); }

  // FIPS 180-4 pure-JS fallback used only when WebCrypto SubtleCrypto is unavailable.
  var SHA256_K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);
  function sha256Pure(bytes) {
    var src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var len = src.length;
    var bitLen = len * 8;
    var padLen = ((len + 9 + 63) & ~63);
    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Uint32Array(64);
    var blk = new Uint8Array(64);
    for (var off = 0; off < padLen; off += 64) {
      var i;
      if (off + 64 <= len) {
        for (i = 0; i < 16; i++) {
          var p = off + i * 4;
          w[i] = ((src[p] << 24) | (src[p + 1] << 16) | (src[p + 2] << 8) | src[p + 3]) >>> 0;
        }
      } else {
        blk.fill(0);
        if (off < len) blk.set(src.subarray(off, len), 0);
        if (off <= len && len - off < 64) blk[len - off] = 0x80;
        if (off + 64 === padLen) {
          var hi = Math.floor(bitLen / 0x100000000);
          var lo = bitLen >>> 0;
          blk[56] = (hi >>> 24) & 255; blk[57] = (hi >>> 16) & 255; blk[58] = (hi >>> 8) & 255; blk[59] = hi & 255;
          blk[60] = (lo >>> 24) & 255; blk[61] = (lo >>> 16) & 255; blk[62] = (lo >>> 8) & 255; blk[63] = lo & 255;
        }
        for (i = 0; i < 16; i++) {
          var q = i * 4;
          w[i] = ((blk[q] << 24) | (blk[q + 1] << 16) | (blk[q + 2] << 8) | blk[q + 3]) >>> 0;
        }
      }
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) >>> 0;
        var s1 = (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
        var ch = ((e & f) ^ ((~e) & g)) >>> 0;
        var t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        var S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    var hs = [h0, h1, h2, h3, h4, h5, h6, h7], hex = "";
    for (var j = 0; j < 8; j++) hex += ("00000000" + hs[j].toString(16)).slice(-8);
    return hex;
  }

  function sha256Hex(bytes, opts) {
    var subtle = realSubtle(opts);
    if (!subtle) {
      return Promise.resolve().then(function () { return sha256Pure(bytes); });
    }
    return Promise.resolve(subtle.digest("SHA-256", bytes)).then(function (h) {
      var a = new Uint8Array(h), s = "";
      for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? "0" : "") + a[i].toString(16);
      return s;
    }, function () { return sha256Pure(bytes); });
  }

  function idbOpen(idbImpl, pack) {
    return new Promise(function (res, rej) {
      try {
        var req = idbImpl.open(pack.idbName, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(pack.idbStore)) db.createObjectStore(pack.idbStore);
        };
        req.onsuccess = function () { res(req.result); };
        req.onerror = function () { rej(req.error || makeErr("idb-open")); };
      } catch (e) { rej(e); }
    });
  }
  function idbHas(idbImpl, pack, url) {
    return idbOpen(idbImpl, pack).then(function (db) {
      return new Promise(function (res) {
        try {
          var tx = db.transaction(pack.idbStore, "readonly");
          var req = tx.objectStore(pack.idbStore).getKey ? tx.objectStore(pack.idbStore).getKey(url) : tx.objectStore(pack.idbStore).get(url);
          req.onsuccess = function () { res(req.result !== undefined && req.result !== null); };
          req.onerror = function () { res(false); };
        } catch (e) { res(false); }
      });
    }, function () { return false; });
  }
  function idbGet(idbImpl, pack, url) {
    return idbOpen(idbImpl, pack).then(function (db) {
      return new Promise(function (res) {
        try {
          var tx = db.transaction(pack.idbStore, "readonly");
          var req = tx.objectStore(pack.idbStore).get(url);
          req.onsuccess = function () { res(req.result || null); };
          req.onerror = function () { res(null); };
        } catch (e) { res(null); }
      });
    }, function () { return null; });
  }
  function idbPut(idbImpl, pack, url, bytes) {
    return idbOpen(idbImpl, pack).then(function (db) {
      return new Promise(function (res, rej) {
        try {
          var tx = db.transaction(pack.idbStore, "readwrite");
          tx.objectStore(pack.idbStore).put(bytes, url);
          tx.oncomplete = function () { res(); };
          tx.onerror = function () { rej(tx.error || makeErr("idb-put")); };
        } catch (e) { rej(e); }
      });
    });
  }

  function cacheHas(url, pack, opts) {
    var cachesImpl = realCaches(opts), idbImpl = realIdb(opts);
    function checkIdb() { return (idbImpl && idbImpl.open) ? idbHas(idbImpl, pack, url) : Promise.resolve(false); }
    if (cachesImpl && cachesImpl.open) {
      return Promise.resolve(cachesImpl.open(pack.cacheName)).then(function (c) {
        return c.match(url).then(function (r) { return r ? true : checkIdb(); }, checkIdb);
      }, checkIdb);
    }
    return checkIdb();
  }
  function cacheGet(url, pack, opts) {
    var cachesImpl = realCaches(opts), idbImpl = realIdb(opts);
    function checkIdb() { return (idbImpl && idbImpl.open) ? idbGet(idbImpl, pack, url) : Promise.resolve(null); }
    if (cachesImpl && cachesImpl.open) {
      return Promise.resolve(cachesImpl.open(pack.cacheName)).then(function (c) {
        return c.match(url).then(function (r) { return r ? r.arrayBuffer() : checkIdb(); }, checkIdb);
      }, checkIdb);
    }
    return checkIdb();
  }
  function cachePut(url, bytes, pack, opts) {
    var cachesImpl = realCaches(opts), idbImpl = realIdb(opts);
    function putIdb() {
      if (!(idbImpl && idbImpl.open)) return Promise.reject(makeErr("storage-full", "not enough device storage to save model"));
      return idbPut(idbImpl, pack, url, bytes).catch(function () {
        throw makeErr("storage-full", "not enough device storage to save model");
      });
    }
    if (cachesImpl && cachesImpl.open) {
      return Promise.resolve(cachesImpl.open(pack.cacheName)).then(function (c) {
        var hdrs = { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.byteLength) };
        return c.put(url, new Response(bytes, { headers: hdrs }));
      }).catch(putIdb);
    }
    return putIdb();
  }

  function fetchStreamOnce(fetchImpl, url, onBytes) {
    return Promise.resolve(fetchImpl(url)).then(function (res) {
      if (!res || !res.ok) throw makeErr("model-unavailable", "HTTP " + (res ? res.status : "error") + " for " + url);
      if (!res.body || !res.body.getReader) {
        return Promise.resolve(res.arrayBuffer()).then(function (ab) {
          if (onBytes) onBytes(ab.byteLength);
          return ab;
        });
      }
      var reader = res.body.getReader(), chunks = [], total = 0;
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            var out = new Uint8Array(total), off = 0;
            for (var i = 0; i < chunks.length; i++) {
              out.set(chunks[i], off);
              off += chunks[i].length;
              chunks[i] = null;
            }
            chunks.length = 0;
            return out.buffer;
          }
          chunks.push(r.value); total += r.value.length;
          if (onBytes) onBytes(r.value.length);
          return pump();
        });
      }
      return pump();
    });
  }

  function fetchStream(fetchImpl, url, onBytes) {
    var added = 0;
    function tick(n) { added += n; if (onBytes) onBytes(n); }
    return fetchStreamOnce(fetchImpl, url, tick).catch(function (err) {
      if (err && /HTTP 4\d\d/.test(String(err.message || ""))) throw err;
      if (added && onBytes) onBytes(-added);
      added = 0;
      return new Promise(function (res) { setTimeout(res, 1000); }).then(function () {
        return fetchStreamOnce(fetchImpl, url, tick);
      });
    });
  }

  function verifyBytes(f, bytes, opts) {
    if (!bytes || (f.bytes && bytes.byteLength !== f.bytes)) {
      return Promise.reject(makeErr("size-mismatch", "size mismatch for " + f.name));
    }
    return sha256Hex(bytes, opts).then(function (got) {
      if (got !== f.sha256) throw makeErr("sha256-mismatch", "sha256 mismatch for " + f.name);
      return bytes;
    });
  }

  function isInstalled(opts) {
    opts = opts || {};
    var pack = opts.pack || PACK;
    if (!verified(pack)) return Promise.resolve(false);
    var checks = [];
    for (var i = 0; i < FILE_KEYS.length; i++) checks.push(cacheHas(fileUrl(pack, pack.files[FILE_KEYS[i]]), pack, opts));
    return Promise.all(checks).then(function (rs) {
      for (var j = 0; j < rs.length; j++) if (!rs[j]) return false;
      return true;
    }, function () { return false; });
  }

  var _dlPromise = null;
  var _dlSubs = [];
  function download(opts) {
    opts = opts || {};
    var pack = opts.pack || PACK;
    if (!verified(pack)) return Promise.reject(makeErr("pack-unverified", "Mai-Voice Mini pack is not verified"));
    var isDefault = !opts.pack && !opts.fetch && opts.caches === undefined && opts.indexedDB === undefined;
    if (isDefault && _dlPromise) {
      if (typeof opts.onProgress === "function") _dlSubs.push(opts.onProgress);
      return _dlPromise;
    }
    var subs = typeof opts.onProgress === "function" ? [opts.onProgress] : [];
    var fetchImpl = opts.fetch || realFetch();
    var totalTarget = pack.totalBytes || 0;
    if (!totalTarget) for (var k = 0; k < FILE_KEYS.length; k++) totalTarget += pack.files[FILE_KEYS[k]].bytes || 0;
    var received = 0;
    function emit() {
      var p = totalTarget > 0 ? Math.min(1, received / totalTarget) : 0;
      var list = isDefault ? _dlSubs : subs;
      for (var s = 0; s < list.length; s++) { try { list[s](p); } catch (e) {} }
    }
    var chain = Promise.resolve();
    for (var i = 0; i < FILE_KEYS.length; i++) {
      (function (f) {
        chain = chain.then(function () {
          var url = fileUrl(pack, f);
          return cacheHas(url, pack, opts).then(function (have) {
            if (have) { received += f.bytes || 0; emit(); return; }
            if (!fetchImpl) throw makeErr("model-unavailable", "fetch unavailable");
            return fetchStream(fetchImpl, url, function (n) { received += n; emit(); })
              .then(function (ab) { return verifyBytes(f, ab, opts); })
              .then(function (ab) { return cachePut(url, ab, pack, opts); });
          });
        });
      })(pack.files[FILE_KEYS[i]]);
    }
    var done = chain.then(function () {
      received = totalTarget; emit();
      if (isDefault) { _dlPromise = null; _dlSubs = []; }
      return true;
    }, function (err) {
      if (isDefault) { _dlPromise = null; _dlSubs = []; }
      throw err;
    });
    if (isDefault) { _dlSubs = subs; _dlPromise = done; }
    return done;
  }

  function loadFileBytes(pack, f, opts) {
    if (!verified(pack)) return Promise.reject(makeErr("pack-unverified", "Mai-Voice Mini pack is not verified"));
    if (opts && opts.loadBytes) {
      return Promise.resolve(opts.loadBytes(pack, f)).then(function (ab) {
        if (opts.skipVerify) return ab;
        return verifyBytes(f, ab, opts);
      });
    }
    var url = fileUrl(pack, f);
    return cacheGet(url, pack, opts).then(function (cached) {
      if (cached) return verifyBytes(f, cached, opts);
      var fetchImpl = (opts && opts.fetch) || realFetch();
      if (!fetchImpl) throw makeErr("model-unavailable", "model not cached and fetch unavailable");
      return fetchStream(fetchImpl, url, opts && opts.onChunkBytes)
        .then(function (ab) { return verifyBytes(f, ab, opts); })
        .then(function (ab) { return cachePut(url, ab, pack, opts).then(function () { return ab; }, function () { return ab; }); });
    });
  }

  // ORT Web loader and single-queue inference session management.
  var _ortLoad = null;
  function loadOrtWeb(base) {
    if (W && W.ort) { configureOrt(W.ort, base); return Promise.resolve(W.ort); }
    var T = W && W.SMD_THOREX_ORT;
    if (T && T.loadOrtWeb) return T.loadOrtWeb(base || ORT_BASE).then(function (o) { configureOrt(o, base); return o; });
    if (_ortLoad) return _ortLoad;
    if (!W || typeof document === "undefined") return Promise.reject(makeErr("ort-unavailable", "onnxruntime-web unavailable"));
    _ortLoad = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = (base || ORT_BASE) + "/ort.wasm.min.js";
      s.async = true;
      s.onload = function () {
        if (!W.ort) { _ortLoad = null; rej(makeErr("ort-unavailable", "ort global missing")); return; }
        configureOrt(W.ort, base);
        res(W.ort);
      };
      s.onerror = function () { _ortLoad = null; rej(makeErr("ort-unavailable", "failed to load onnxruntime-web")); };
      (document.head || document.documentElement).appendChild(s);
    });
    return _ortLoad;
  }
  function configureOrt(ort, base) {
    if (ort && ort.env && ort.env.wasm) {
      ort.env.wasm.wasmPaths = (base || ORT_BASE).replace(/\/+$/, "") + "/";
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
    }
  }

  var _loaded = null;
  var _idleTimer = null;
  var _runChain = Promise.resolve();
  // WASM ORT sessions must not execute run() concurrently.
  function enqueue(fn) {
    var next = _runChain.then(fn, fn);
    _runChain = next.then(function () {}, function () {});
    return next;
  }

  function touchIdle() {
    if (!W || !W.setTimeout) return;
    if (_idleTimer) W.clearTimeout(_idleTimer);
    _idleTimer = W.setTimeout(release, IDLE_RELEASE_MS);
  }
  function release() {
    if (_idleTimer && W && W.clearTimeout) { W.clearTimeout(_idleTimer); _idleTimer = null; }
    var p = _loaded; _loaded = null;
    if (!p) return Promise.resolve();
    return p.then(function (m) {
      try { if (m.enc && m.enc.release) m.enc.release(); } catch (e) {}
      try { if (m.dec && m.dec.release) m.dec.release(); } catch (e) {}
      try { if (m.joi && m.joi.release) m.joi.release(); } catch (e) {}
    }, function () {});
  }

  function remove(opts) {
    opts = opts || {};
    var pack = opts.pack || PACK;
    var cachesImpl = realCaches(opts), idbImpl = realIdb(opts);
    return release().then(function () {
      var jobs = [];
      if (cachesImpl && cachesImpl.delete) {
        jobs.push(Promise.resolve(cachesImpl.delete(pack.cacheName)).then(function (r) { return !!r; }, function () { return false; }));
      }
      if (idbImpl && idbImpl.deleteDatabase) {
        jobs.push(new Promise(function (res) {
          try {
            var req = idbImpl.deleteDatabase(pack.idbName);
            req.onsuccess = function () { res(true); };
            req.onerror = function () { res(false); };
            req.onblocked = function () { res(true); };
          } catch (e) { res(false); }
        }));
      }
      return Promise.all(jobs).then(function (rs) {
        for (var i = 0; i < rs.length; i++) if (rs[i]) return true;
        return false;
      }, function () { return false; });
    });
  }

  function textFromBytes(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
    var a = new Uint8Array(bytes), s = "";
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return s;
  }

  function ensureSessions(opts) {
    opts = opts || {};
    var custom = !!(opts.pack || opts.ort || opts.loadBytes || opts.fetch);
    if (!custom && _loaded) { touchIdle(); return _loaded; }
    var pack = opts.pack || PACK;
    if (!verified(pack)) return Promise.reject(makeErr("pack-unverified", "Mai-Voice Mini pack is not verified"));
    var ortP = opts.ort ? Promise.resolve(opts.ort) : loadOrtWeb(opts.ortBase || ORT_BASE);
    var loadedP = Promise.all([
      ortP,
      loadFileBytes(pack, pack.files.encoder, opts),
      loadFileBytes(pack, pack.files.decoder, opts),
      loadFileBytes(pack, pack.files.joiner, opts),
      loadFileBytes(pack, pack.files.tokens, opts)
    ]).then(function (r) {
      var ort = r[0];
      var vocab = parseTokensTxt(textFromBytes(r[4]));
      var sessOpts = { executionProviders: ["wasm"] };
      return Promise.all([
        ort.InferenceSession.create(new Uint8Array(r[1]), sessOpts),
        ort.InferenceSession.create(new Uint8Array(r[2]), sessOpts),
        ort.InferenceSession.create(new Uint8Array(r[3]), sessOpts)
      ]).then(function (ss) {
        return { ort: ort, enc: ss[0], dec: ss[1], joi: ss[2], vocab: vocab };
      });
    });
    if (!custom) {
      _loaded = loadedP;
      loadedP.catch(function () { if (_loaded === loadedP) _loaded = null; });
      touchIdle();
    }
    return loadedP;
  }

  // Streaming RNNT state and chunk decoder.
  function createDecoderState(m) {
    var ort = m.ort;
    return {
      m: m,
      cacheCh: new ort.Tensor("float32", new Float32Array(CACHE_LAYERS * CACHE_CH_LEN * D_MODEL), [1, CACHE_LAYERS, CACHE_CH_LEN, D_MODEL]),
      cacheTm: new ort.Tensor("float32", new Float32Array(CACHE_LAYERS * D_MODEL * CACHE_TIME_LEN), [1, CACHE_LAYERS, D_MODEL, CACHE_TIME_LEN]),
      cacheLen: new ort.Tensor("int64", makeInt64(0), [1]),
      h: new ort.Tensor("float32", new Float32Array(PRED_HIDDEN), [1, 1, PRED_HIDDEN]),
      c: new ort.Tensor("float32", new Float32Array(PRED_HIDDEN), [1, 1, PRED_HIDDEN]),
      g: null,
      hyps: [],
      lastText: ""
    };
  }

  function initDecoderStep(st) {
    var ort = st.m.ort;
    return st.m.dec.run({
      targets: new ort.Tensor("int32", new Int32Array([BLANK_ID]), [1, 1]),
      target_length: new ort.Tensor("int32", new Int32Array([1]), [1]),
      "states.1": st.h,
      "onnx::LSTM_3": st.c
    }).then(function (decOut) {
      st.g = decOut.outputs; st.h = decOut.states; st.c = decOut["74"];
      return st;
    });
  }

  function runChunk(st, chunkData, validLen) {
    var ort = st.m.ort;
    return st.m.enc.run({
      audio_signal: new ort.Tensor("float32", chunkData, [1, N_MELS, WIN_FRAMES]),
      length: new ort.Tensor("int64", makeInt64(validLen), [1]),
      cache_last_channel: st.cacheCh,
      cache_last_time: st.cacheTm,
      cache_last_channel_len: st.cacheLen
    }).then(function (encRes) {
      st.cacheCh = encRes.cache_last_channel_next;
      st.cacheTm = encRes.cache_last_time_next;
      st.cacheLen = encRes.cache_last_channel_next_len;
      var encD = encRes.outputs.data;
      var tOut = Number(encRes.encoded_lengths.data[0]);
      var tDim = encRes.outputs.dims[2];
      var steps = Math.min(tOut, tDim);
      var fBuf = new Float32Array(D_MODEL);
      var chain = Promise.resolve();
      for (var t = 0; t < steps; t++) {
        (function (ti) {
          chain = chain.then(function () {
            for (var d = 0; d < D_MODEL; d++) fBuf[d] = encD[d * tDim + ti];
            var fTensor = new ort.Tensor("float32", fBuf, [1, D_MODEL, 1]);
            function emitSym(sym) {
              if (sym >= MAX_SYM_PER_FRAME) return Promise.resolve();
              return st.m.joi.run({ encoder_outputs: fTensor, decoder_outputs: st.g }).then(function (jRes) {
                var logits = jRes.outputs.data;
                var best = 0, bestV = logits[0];
                for (var v = 1; v < logits.length; v++) if (logits[v] > bestV) { bestV = logits[v]; best = v; }
                if (best === BLANK_ID) return;
                st.hyps.push(best);
                return st.m.dec.run({
                  targets: new ort.Tensor("int32", new Int32Array([best]), [1, 1]),
                  target_length: new ort.Tensor("int32", new Int32Array([1]), [1]),
                  "states.1": st.h,
                  "onnx::LSTM_3": st.c
                }).then(function (dRes) {
                  st.g = dRes.outputs; st.h = dRes.states; st.c = dRes["74"];
                  return emitSym(sym + 1);
                });
              });
            }
            return emitSym(0);
          });
        })(t);
      }
      return chain.then(function () { return decodeTokens(st.hyps, st.m.vocab); });
    });
  }

  function decodeMelIntoState(st, mel, nFrames, onPartial) {
    var chain = Promise.resolve(st.g ? st : initDecoderStep(st));
    for (var pos = 0; pos < nFrames; pos += CHUNK_SHIFT) {
      (function (p) {
        chain = chain.then(function () {
          // Fill padded frames with LOG_SIL; 0.0 reads as a loud burst in log-mel space.
          var chunk = new Float32Array(N_MELS * WIN_FRAMES);
          chunk.fill(LOG_SIL);
          var valid = Math.min(WIN_FRAMES, nFrames - p);
          for (var m = 0; m < N_MELS; m++) {
            var srcRow = m * nFrames, dstRow = m * WIN_FRAMES;
            for (var j = 0; j < valid; j++) chunk[dstRow + j] = mel[srcRow + p + j];
          }
          return runChunk(st, chunk, valid).then(function (txt) {
            if (onPartial && txt && txt !== st.lastText) {
              st.lastText = txt;
              try { onPartial(txt); } catch (e) {}
            }
            return txt;
          });
        });
      })(pos);
    }
    return chain.then(function () { return decodeTokens(st.hyps, st.m.vocab); });
  }

  function transcribePCM(pcm, opts) {
    opts = opts || {};
    var custom = !!(opts.pack || opts.ort || opts.loadBytes || opts.fetch);
    var src = pcm instanceof Float32Array ? pcm : new Float32Array(pcm || []);
    var padded = new Float32Array(src.length + TAIL_PAD_SAMPLES);
    padded.set(src, 0);
    return enqueue(function () {
      return ensureSessions(opts).then(function (m) {
        var st = createDecoderState(m);
        var feat = extractNemoMel(padded);
        return decodeMelIntoState(st, feat.mel, feat.nFrames, opts.onPartial).then(function (txt) {
          if (!custom) touchIdle();
          return txt;
        });
      });
    });
  }

  function startStream(opts) {
    opts = opts || {};
    var onState = typeof opts.onState === "function" ? opts.onState : function () {};
    var onPartial = typeof opts.onPartial === "function" ? opts.onPartial : function () {};
    var onFlush = typeof opts.onFlush === "function" ? opts.onFlush : function () {};
    var onFinal = typeof opts.onFinal === "function" ? opts.onFinal : function () {};
    var onError = typeof opts.onError === "function" ? opts.onError : function () {};
    var silenceMs = Number(opts.silenceEndpointMs) || 0;

    var closed = false, micStream = null, ctx = null, srcNode = null, procNode = null, gainNode = null;
    var model = null, st = null, initPromise = null;
    var pending = new Float32Array(0);
    var segOffset = 0, lastSample = 0, haveFirstSample = false;
    var melFrames = [];
    var nextChunkIdx = 0;
    var sawSpeech = false, quietMs = 0;
    var re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), pow = new Float32Array(N_BINS);

    function appendPcm(block16k) {
      var merged = new Float32Array(pending.length + block16k.length);
      merged.set(pending, 0);
      merged.set(block16k, pending.length);
      pending = merged;
    }

    function pushMelFrame(centerIdx) {
      re.fill(0); im.fill(0);
      var base = centerIdx - 256;
      for (var k = 0; k < WIN_LEN; k++) {
        var idx = base + 56 + k - segOffset;
        var s = 0;
        if (idx >= 0 && idx < pending.length) s = pending[idx];
        var prev = 0;
        if (idx - 1 >= 0 && idx - 1 < pending.length) prev = pending[idx - 1];
        else if (idx === 0 && haveFirstSample) prev = lastSample;
        re[56 + k] = (s - PREEMPH * prev) * HANN400[k];
      }
      fft512(re, im);
      for (k = 0; k < N_BINS; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
      var frame = new Float32Array(N_MELS);
      for (var m = 0; m < N_MELS; m++) {
        var sum = 0, off = m * N_BINS;
        for (k = 0; k < N_BINS; k++) sum += MEL_FB[off + k] * pow[k];
        frame[m] = Math.log(sum + LOG_GUARD);
      }
      melFrames.push(frame);
    }

    function drainAvailableFrames(finalPad) {
      if (finalPad > 0) appendPcm(new Float32Array(finalPad));
      var totalSamples = segOffset + pending.length;
      // Leave 256 right-context samples until final flush so STFT matches offline framing.
      var maxCenter = finalPad > 0 ? Math.floor((totalSamples - 1) / HOP) * HOP : totalSamples - 256;
      var curIdx = melFrames.length * HOP;
      while (curIdx <= maxCenter && totalSamples > 0) {
        pushMelFrame(curIdx);
        curIdx += HOP;
      }
      var keepFrom = Math.max(segOffset, curIdx - 258);
      if (keepFrom > segOffset && keepFrom - segOffset <= pending.length) {
        var drop = keepFrom - segOffset;
        lastSample = pending[drop - 1];
        haveFirstSample = true;
        pending = pending.slice(drop);
        segOffset = keepFrom;
      }
    }

    function queueReadyChunks(forceLast) {
      if (!st || !model) return;
      while (nextChunkIdx + WIN_FRAMES <= melFrames.length || (forceLast && nextChunkIdx < melFrames.length)) {
        (function (startIdx) {
          var valid = Math.min(WIN_FRAMES, melFrames.length - startIdx);
          var chunk = new Float32Array(N_MELS * WIN_FRAMES);
          chunk.fill(LOG_SIL);
          for (var j = 0; j < valid; j++) {
            var fr = melFrames[startIdx + j];
            for (var m = 0; m < N_MELS; m++) chunk[m * WIN_FRAMES + j] = fr[m];
          }
          enqueue(function () {
            if (!st) return "";
            return (st.g ? Promise.resolve(st) : initDecoderStep(st)).then(function () {
              return runChunk(st, chunk, valid).then(function (txt) {
                if (txt && txt !== st.lastText) {
                  st.lastText = txt;
                  try { onPartial(txt); } catch (e) {}
                }
                return txt;
              });
            });
          });
        })(nextChunkIdx);
        nextChunkIdx += CHUNK_SHIFT;
        if (forceLast && nextChunkIdx >= melFrames.length) break;
      }
    }

    function teardownMic() {
      try { if (procNode) { procNode.onaudioprocess = null; procNode.disconnect(); } } catch (e) {}
      try { if (srcNode) srcNode.disconnect(); } catch (e) {}
      try { if (gainNode) gainNode.disconnect(); } catch (e) {}
      try { if (micStream) micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { if (ctx && ctx.close) ctx.close(); } catch (e) {}
      procNode = null; srcNode = null; gainNode = null; micStream = null; ctx = null;
    }

    function resetSegment() {
      pending = new Float32Array(0);
      segOffset = 0; lastSample = 0; haveFirstSample = false;
      melFrames = []; nextChunkIdx = 0; sawSpeech = false; quietMs = 0;
      if (model) st = createDecoderState(model);
    }

    function onAudio(ev) {
      if (closed) return;
      var raw = ev.inputBuffer.getChannelData(0);
      var pcm16 = resampleTo16k(raw, ctx ? ctx.sampleRate : SR);
      if (silenceMs > 0) {
        var sq = 0;
        for (var i = 0; i < pcm16.length; i++) sq += pcm16[i] * pcm16[i];
        var rms = Math.sqrt(sq / Math.max(1, pcm16.length));
        if (rms > 0.012) { sawSpeech = true; quietMs = 0; }
        else if (sawSpeech && rms < 0.008) {
          quietMs += (pcm16.length / SR) * 1000;
          if (quietMs >= silenceMs) { stop(); return; }
        }
      }
      appendPcm(pcm16);
      drainAvailableFrames(0);
      queueReadyChunks(false);
    }

    function flush() {
      if (closed || !model || !st) return Promise.resolve("");
      drainAvailableFrames(FLUSH_PAD_SAMPLES);
      queueReadyChunks(true);
      return enqueue(function () {
        var txt = st ? decodeTokens(st.hyps, model.vocab) : "";
        resetSegment();
        if (txt) { try { onFlush(txt); } catch (e) {} }
        touchIdle();
        return txt;
      });
    }

    function stop() {
      if (closed) return Promise.resolve("");
      closed = true;
      teardownMic();
      onState("transcribing");
      return Promise.resolve(initPromise).then(function () {
        if (!model || !st) { onFinal(""); return ""; }
        drainAvailableFrames(TAIL_PAD_SAMPLES);
        queueReadyChunks(true);
        return enqueue(function () {
          var txt = st ? decodeTokens(st.hyps, model.vocab) : "";
          touchIdle();
          try { onFinal(txt); } catch (e) {}
          return txt;
        });
      }, function () {
        try { onFinal(""); } catch (e) {}
        return "";
      });
    }

    onState("preparing");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      closed = true;
      onError("mic-unavailable");
      return { engine: "Mai-Voice Mini (on-device)", mode: "stream", stop: stop, flush: flush };
    }
    initPromise = isInstalled(opts).then(function (have) {
      if (!have) onState("downloading");
      return ensureSessions(opts);
    }).then(function (m) {
      if (closed) return null;
      model = m;
      st = createDecoderState(m);
      return navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    }).then(function (stream) {
      if (!stream || closed) { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      micStream = stream;
      var AC = W.AudioContext || W.webkitAudioContext;
      ctx = new AC();
      srcNode = ctx.createMediaStreamSource(stream);
      procNode = ctx.createScriptProcessor(4096, 1, 1);
      gainNode = ctx.createGain();
      gainNode.gain.value = 0;
      procNode.onaudioprocess = onAudio;
      srcNode.connect(procNode);
      procNode.connect(gainNode);
      gainNode.connect(ctx.destination);
      onState("listening");
    }).catch(function (err) {
      if (closed) return;
      closed = true;
      teardownMic();
      var code = (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) ? "mic-denied"
        : (err && err.code) ? err.code : "model-unavailable";
      onError(code);
    });

    return {
      engine: "Mai-Voice Mini (on-device)",
      mode: "stream",
      stop: stop,
      flush: flush,
      flushLive: flush
    };
  }

  return {
    PACK: PACK,
    verified: verified,
    isInstalled: isInstalled,
    download: download,
    remove: remove,
    release: release,
    transcribePCM: transcribePCM,
    startStream: startStream,
    _internal: {
      extractNemoMel: extractNemoMel,
      resampleTo16k: resampleTo16k,
      decodeTokens: decodeTokens,
      parseTokensTxt: parseTokensTxt,
      makeMelFilterbank: makeMelFilterbank,
      LOG_SIL: LOG_SIL,
      WIN_FRAMES: WIN_FRAMES,
      CHUNK_SHIFT: CHUNK_SHIFT
    }
  };
});
