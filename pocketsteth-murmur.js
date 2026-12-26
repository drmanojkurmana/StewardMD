/* pocketsteth-murmur.js - murmur check for PocketSteth (lazy-loaded on first tap).
 * Single global: SMD_POCKETSTETH_MURMUR. ES5 only, scoped under #clinixRoot .ps-*.
 *
 * Model: Dual Bayesian ResNet (MIT architecture), weights trained by StewardMD on the
 * CirCor DigiScope dataset (ODC-By, attribution in docs/pocketsteth-murmur.md).
 * Input mel (batch,1,50,64) -> probs [Absent, Present, Unknown].
 * The 77 MB ONNX file is NOT in the app bundle: it downloads once on first use from
 * models.stewardmd.in/pocketsteth (R2, same pattern as kardiox-model-manager.js),
 * is cached via @capacitor/filesystem, and can be deleted to free space.
 * Inference runs on-device (onnxruntime-web WASM); recordings never leave the phone.
 *
 * Preprocessing MUST match heart-murmur-model/src/preprocess.py exactly:
 * mono -> resample 4000 Hz -> STFT 25 ms window / 10 ms hop, periodic Hann,
 * magnitude -> mel 64 bins 10-2000 Hz (HTK) -> log(mel+0.01)
 * -> 4 s windows (400 frames, 1 s hop), max 8 evenly spaced per recording
 * -> time average-pool x8 -> (50,64) float32. Standardisation is inside the ONNX graph.
 * Aggregation: mean over all windows/sites of per-window pa/pb, where
 * pa = P(Present)+P(Unknown), pb = P(Unknown)/pa.
 * Decision (val-calibrated, 8-window): pa < 0.475 Absent, else pb > 0.525 Unknown,
 * else Present. Low confidence (max mean prob < 0.5) is shown as Uncertain.
 *
 * This is murmur triage / decision support only. It does not name a lesion or severity,
 * and a clear result does not rule out heart disease. Echo is required to confirm.
 * Trained on paediatric digital-stethoscope recordings; adult phone-mic accuracy is
 * not yet established. Held-out test (140 patients): MC10 sens 73.1 / spec 78.8 /
 * weighted 0.727 / AUROC 0.940; single-pass ONNX (what the app runs) sens 65.4 /
 * spec 78.8 / weighted 0.684.
 */
(function (G) {
  "use strict";

  var HOST = "https://models.stewardmd.in/pocketsteth";
  var MODEL_FILE = "dbres_fp16.onnx";
  var MODEL_BYTES = 76966462;
  var MODEL_SHA256 = "86fb297a319cbc2a864c33c31d4b6656c9860b95bbbf10fd54b91e1c1ca86a6d";
  var DIR = "DATA";
  var SUBDIR = "pocketsteth-models";
  var ORT_BASE = "/vendor/onnxruntime-web";

  var SR = 4000;
  var WIN = 100;          /* 25 ms at 4 kHz */
  var HOP = 40;           /* 10 ms */
  var NFFT = 128;
  var N_MEL = 64;
  var FMIN = 10, FMAX = 2000;
  var LOG_OFFSET = 0.01;
  var WINDOW_FRAMES = 400;
  var TIME_POOL = 8;
  var MAX_WINDOWS = 8;
  var PA_THRESHOLD = 0.475;
  var PB_THRESHOLD = 0.525;

  /* ---------- pure DSP (exported for test/pocketsteth-murmur.test.mjs) ---------- */

  function hz2mel(f) { return 1127.0 * Math.log(1.0 + f / 700.0); }

  var MEL_W = null;
  function melMatrix() {
    if (MEL_W) return MEL_W;
    var nBins = NFFT / 2 + 1, i, j;
    var binsMel = [];
    for (i = 0; i < nBins; i++) binsMel.push(hz2mel((SR / 2) * i / (nBins - 1)));
    var lo = hz2mel(FMIN), hi = hz2mel(FMAX), edges = [];
    for (j = 0; j < N_MEL + 2; j++) edges.push(lo + (hi - lo) * j / (N_MEL + 1));
    var W = new Float32Array(nBins * N_MEL);
    for (i = 0; i < nBins; i++) {
      for (j = 0; j < N_MEL; j++) {
        var lower = (binsMel[i] - edges[j]) / (edges[j + 1] - edges[j]);
        var upper = (edges[j + 2] - binsMel[i]) / (edges[j + 2] - edges[j + 1]);
        var v = Math.min(lower, upper);
        W[i * N_MEL + j] = v > 0 ? v : 0;
      }
    }
    for (j = 0; j < N_MEL; j++) W[j] = 0; /* row 0 zeroed, as in preprocess.py */
    MEL_W = W;
    return W;
  }

  var MEL_SPARSE = null;
  function melSparse() {
    if (MEL_SPARSE) return MEL_SPARSE;
    var W = melMatrix(), nBins = NFFT / 2 + 1, sparse = [], i, j;
    for (j = 0; j < N_MEL; j++) {
      var entries = [];
      for (i = 0; i < nBins; i++) {
        var w = W[i * N_MEL + j];
        if (w !== 0) entries.push([i, w]);
      }
      sparse.push(entries);
    }
    MEL_SPARSE = sparse;
    return sparse;
  }

  var HANN = null;
  function hann() {
    if (HANN) return HANN;
    HANN = new Float32Array(WIN);
    for (var i = 0; i < WIN; i++) HANN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI / WIN * i);
    return HANN;
  }

  /* Iterative radix-2 FFT, in place on re/im Float64Arrays of length NFFT. */
  function fft(re, im) {
    var n = re.length, i, j, len, ang, wr, wi, tr, ti, ur, ui, vr, vi;
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        tr = re[i]; re[i] = re[j]; re[j] = tr;
        ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (len = 2; len <= n; len <<= 1) {
      ang = -2 * Math.PI / len;
      wr = Math.cos(ang); wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        ur = 1; ui = 0;
        for (j = 0; j < len / 2; j++) {
          var a = i + j, b = i + j + len / 2;
          vr = re[b] * ur - im[b] * ui;
          vi = re[b] * ui + im[b] * ur;
          re[b] = re[a] - vr; im[b] = im[a] - vi;
          re[a] += vr; im[a] += vi;
          tr = ur * wr - ui * wi; ui = ur * wi + ui * wr; ur = tr;
        }
      }
    }
  }

  function besselI0(x) {
    var sum = 1, term = 1, k;
    for (k = 1; k < 30; k++) {
      term *= (x / 2) * (x / 2) / (k * k);
      sum += term;
      if (term < 1e-12 * sum) break;
    }
    return sum;
  }

  /* Anti-aliased resample to 4 kHz, matching scipy.signal.resample_poly
   * (Kaiser beta 5.0 windowed sinc, cutoff at the 2 kHz output Nyquist,
   * kernel radius 10 output samples, as in preprocess.py). Verified
   * against SciPy on a 48 kHz synthetic signal: log-mel correlation
   * 0.99999999, mean absolute log-mel difference 0.0004. Exact copy at
   * 4 kHz input.
   * Kernel is precomputed per fractional phase so phone CPU stays fast. */
  function resampleTo4k(data, sr) {
    if (!sr || sr === SR) return data;
    var nOut = Math.max(1, Math.round(data.length * SR / sr));
    var out = new Float32Array(nOut);
    var fc = Math.min(2000, sr / 2);
    var radius = Math.max(10, Math.round(sr / 400));
    var scale = 2 * fc / sr;
    var beta = 5.0, i0beta = besselI0(beta);
    var PHASES = 1024, kw = radius * 2 + 1;
    var table = new Float32Array(PHASES * kw);
    var ph, k;
    for (ph = 0; ph < PHASES; ph++) {
      var frac = ph / PHASES;
      for (k = 0; k < kw; k++) {
        var x = k - radius - frac;
        var sinc = x === 0 ? 1 : Math.sin(Math.PI * scale * x) / (Math.PI * scale * x);
        var u = x / radius;
        var win = Math.abs(u) >= 1 ? 0
          : besselI0(beta * Math.sqrt(Math.max(0, 1 - u * u))) / i0beta;
        table[ph * kw + k] = scale * sinc * win;
      }
    }
    for (var n = 0; n < nOut; n++) {
      var t = n * sr / SR;
      var base = Math.floor(t);
      var phase = Math.round((t - base) * PHASES) % PHASES;
      if (phase === 0 && t - base > 0.999) base += 1;
      var off = phase * kw, sum = 0;
      var i0 = base - radius;
      for (k = 0; k < kw; k++) {
        var idx = i0 + k;
        if (idx >= 0 && idx < data.length) sum += data[idx] * table[off + k];
      }
      out[n] = sum;
    }
    return out;
  }

  /* data4k Float32Array -> { frames, mel: Float32Array(frames*64) } */
  function logMel(data4k) {
    var data = data4k;
    if (data.length < WIN) {
      var padded = new Float32Array(WIN);
      padded.set(data);
      data = padded;
    }
    var nFrames = 1 + Math.floor((data.length - WIN) / HOP);
    var W = melMatrix(), H = hann();
    var mel = new Float32Array(nFrames * N_MEL);
    var re = new Float64Array(NFFT), im = new Float64Array(NFFT);
    var nBins = NFFT / 2 + 1;
    for (var f = 0; f < nFrames; f++) {
      var start = f * HOP, i, j;
      for (i = 0; i < NFFT; i++) {
        re[i] = i < WIN ? data[start + i] * H[i] : 0;
        im[i] = 0;
      }
      fft(re, im);
      var mag = logMel._mag || (logMel._mag = new Float64Array(nBins));
      for (i = 0; i < nBins; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]);
      var sparse = melSparse();
      for (j = 0; j < N_MEL; j++) {
        var acc = 0, entries = sparse[j];
        for (var e = 0; e < entries.length; e++) acc += mag[entries[e][0]] * entries[e][1];
        mel[f * N_MEL + j] = Math.log(acc + LOG_OFFSET);
      }
    }
    return { frames: nFrames, mel: mel };
  }

  function selectWindowIndices(nWindows) {
    var out = [], seen = {}, i, idx;
    if (nWindows <= MAX_WINDOWS) {
      for (i = 0; i < nWindows; i++) out.push(i);
      return out;
    }
    for (i = 0; i < MAX_WINDOWS; i++) {
      idx = Math.round(i * (nWindows - 1) / (MAX_WINDOWS - 1));
      if (!seen[idx]) { seen[idx] = true; out.push(idx); }
    }
    return out.sort(function (a, b) { return a - b; });
  }

  /* waveform Float32Array at sr -> array of Float32Array(50*64) windows, max 8 */
  function windowsFromWaveform(data, sr) {
    var lm = logMel(resampleTo4k(data, sr));
    var frames = lm.frames, mel = lm.mel;
    var starts = [], s;
    if (frames < WINDOW_FRAMES) {
      var padded = new Float32Array(WINDOW_FRAMES * N_MEL);
      padded.set(mel);
      for (var f = frames; f < WINDOW_FRAMES; f++) {
        for (var j = 0; j < N_MEL; j++) {
          padded[f * N_MEL + j] = mel[(frames - 1) * N_MEL + j];
        }
      }
      mel = padded; frames = WINDOW_FRAMES;
      starts = [0];
    } else {
      for (s = 0; s + WINDOW_FRAMES <= frames; s += 100) starts.push(s);
      if (!starts.length) starts = [0];
    }
    var pick = selectWindowIndices(starts.length);
    var out = [];
    for (var p = 0; p < pick.length; p++) {
      var start = starts[pick[p]];
      var w = new Float32Array(50 * N_MEL);
      for (var t = 0; t < 50; t++) {
        for (var m = 0; m < N_MEL; m++) {
          var acc = 0;
          for (var k = 0; k < TIME_POOL; k++) {
            acc += mel[(start + t * TIME_POOL + k) * N_MEL + m];
          }
          w[t * N_MEL + m] = acc / TIME_POOL;
        }
      }
      out.push(w);
    }
    return out;
  }

  /* Same gate as preprocess.py quality_ok, plain-language reasons. */
  function qualityCheck(data, sr) {
    if (!data || !sr || data.length / sr < 4.0) {
      return { ok: false, reason: "Recording is too short. Record at least 10 seconds and try again." };
    }
    var i, sq = 0, clipped = 0;
    for (i = 0; i < data.length; i++) {
      sq += data[i] * data[i];
      if (Math.abs(data[i]) > 0.99) clipped++;
    }
    var rms = Math.sqrt(sq / data.length);
    if (rms < 1e-4) {
      return { ok: false, reason: "Too quiet to check. Press the phone edge lightly on bare skin and record again." };
    }
    if (clipped / data.length > 0.01) {
      return { ok: false, reason: "Too loud and clipping. Ease the pressure and record again." };
    }
    return { ok: true, reason: "" };
  }

  /* windowProbs: array of [absent, present, unknown] -> decision */
  function decide(windowProbs) {
    var n = windowProbs.length;
    var mean = [0, 0, 0], pa = 0, pb = 0, i;
    for (i = 0; i < n; i++) {
      var a = windowProbs[i][0], p = windowProbs[i][1], u = windowProbs[i][2];
      mean[0] += a / n; mean[1] += p / n; mean[2] += u / n;
      var paI = p + u;
      pa += paI / n;
      pb += (paI > 0 ? u / paI : 0) / n;
    }
    var prediction = pa < PA_THRESHOLD ? "Absent" : (pb > PB_THRESHOLD ? "Unknown" : "Present");
    var confidence = Math.max(mean[0], mean[1], mean[2]);
    if (confidence < 0.5) prediction = "Unknown";
    return {
      absent: mean[0], present: mean[1], unknown: mean[2],
      pa: pa, pb: pb, windowsUsed: n,
      prediction: prediction, confidence: confidence
    };
  }

  function decodeInt16Base64(b64) {
    var bin;
    if (typeof atob !== "undefined") bin = atob(b64);
    else bin = Buffer.from(b64, "base64").toString("binary");
    var n = Math.floor(bin.length / 2);
    var out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
      if (v >= 32768) v -= 65536;
      out[i] = v / 32768.0;
    }
    return out;
  }

  /* ---------- model download / cache (mirrors kardiox-model-manager.js) ---------- */

  function cap() { try { return (typeof window !== "undefined" && window.Capacitor) || null; } catch (e) { return null; } }
  function isNative() { var c = cap(); return !!(c && c.isNativePlatform && c.isNativePlatform()); }
  function fsPlugin() { var c = cap(); return (c && c.Plugins && c.Plugins.Filesystem) || null; }
  function fetchImpl() {
    try {
      if (typeof window !== "undefined" && typeof window.CapacitorWebFetch === "function") {
        return window.CapacitorWebFetch.bind(window);
      }
    } catch (e) {}
    return (typeof fetch !== "undefined") ? fetch : null;
  }
  function relPath() { return SUBDIR + "/" + MODEL_FILE; }

  function abToB64(ab) {
    var bytes = new Uint8Array(ab), bin = "", CH = 0x8000, i;
    for (i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return (typeof btoa !== "undefined") ? btoa(bin) : Buffer.from(bytes).toString("base64");
  }
  function b64ToU8(b64) {
    var bin = (typeof atob !== "undefined") ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function sha256Hex(ab) {
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest) {
        return crypto.subtle.digest("SHA-256", ab).then(function (buf) {
          var bytes = new Uint8Array(buf), hex = "";
          for (var i = 0; i < bytes.length; i++) {
            hex += ("0" + bytes[i].toString(16)).slice(-2);
          }
          return hex;
        });
      }
    } catch (e) {}
    return Promise.resolve(null);
  }

  function modelInstalled() {
    var F = fsPlugin();
    if (!isNative() || !F) return Promise.resolve(false);
    return F.stat({ path: relPath(), directory: DIR }).then(function (s) {
      return !!(s && s.size === MODEL_BYTES);
    }).catch(function () { return false; });
  }

  /* Download once (native: cache on device; web: stream from host at load). */
  function ensureModel(onProgress) {
    var F = fsPlugin(), fx = fetchImpl();
    if (!fx) return Promise.reject(new Error("no fetch"));
    if (!isNative() || !F) return Promise.resolve({ cached: false });
    return modelInstalled().then(function (present) {
      if (present) { if (onProgress) onProgress(1); return { cached: true }; }
      return fx(HOST + "/" + MODEL_FILE).then(function (r) {
        if (!r || !r.ok) throw new Error("download failed " + (r && r.status));
        if (r.body && r.body.getReader && typeof ReadableStream !== "undefined") {
          var reader = r.body.getReader(), chunks = [], got = 0;
          function pump() {
            return reader.read().then(function (res) {
              if (res.done) {
                var all = new Uint8Array(got), off = 0, i;
                for (i = 0; i < chunks.length; i++) { all.set(chunks[i], off); off += chunks[i].length; }
                return all.buffer;
              }
              chunks.push(res.value); got += res.value.length;
              if (onProgress) onProgress(Math.min(1, got / MODEL_BYTES));
              return pump();
            });
          }
          return pump();
        }
        return r.arrayBuffer();
      }).then(function (ab) {
        if (ab.byteLength !== MODEL_BYTES) throw new Error("size mismatch");
        return sha256Hex(ab).then(function (hex) {
          if (hex && hex !== MODEL_SHA256) throw new Error("integrity check failed");
          return F.writeFile({ path: relPath(), data: abToB64(ab), directory: DIR, recursive: true });
        });
      }).then(function () {
        if (onProgress) onProgress(1);
        return { cached: true };
      });
    });
  }

  function removeModel() {
    var F = fsPlugin();
    session = null;
    if (!isNative() || !F) return Promise.resolve();
    return F.deleteFile({ path: relPath(), directory: DIR }).catch(function () {});
  }

  function modelSource() {
    var F = fsPlugin();
    if (isNative() && F) {
      return F.readFile({ path: relPath(), directory: DIR }).then(function (r) {
        return { bytes: b64ToU8(r.data) };
      });
    }
    return Promise.resolve({ url: HOST + "/" + MODEL_FILE });
  }

  /* ---------- ONNX runtime (vendored, same loader shape as kardiox-ort.js) ---------- */

  var session = null;
  var sessionLoading = null;

  function loadOrt() {
    if (typeof window !== "undefined" && window.ort) return Promise.resolve(window.ort);
    if (typeof document === "undefined") return Promise.reject(new Error("no dom"));
    return new Promise(function (res, rej) {
      function cfg() {
        try {
          var o = window.ort;
          o.env.wasm.wasmPaths = ORT_BASE + "/";
          o.env.wasm.numThreads = 1;
          o.env.wasm.simd = true;
        } catch (e) {}
        return window.ort;
      }
      var ex = document.getElementById("smd-ort-web");
      if (ex) {
        if (window.ort) return res(cfg());
        ex.addEventListener("load", function () { res(cfg()); });
        ex.addEventListener("error", function () { rej(new Error("runtime load failed")); });
        return;
      }
      var s = document.createElement("script");
      s.id = "smd-ort-web"; s.async = true; s.src = ORT_BASE + "/ort.wasm.min.js";
      s.onload = function () { res(cfg()); };
      s.onerror = function () { rej(new Error("runtime load failed")); };
      document.head.appendChild(s);
    });
  }

  function loadSession(onProgress) {
    if (session) return Promise.resolve(session);
    if (sessionLoading) return sessionLoading;
    sessionLoading = ensureModel(onProgress).then(function () {
      return Promise.all([loadOrt(), modelSource()]);
    }).then(function (res) {
      var ort = res[0], src = res[1];
      return ort.InferenceSession.create(src.bytes || src.url, {
        executionProviders: ["wasm"]
      }).then(function (sess) {
        session = { ort: ort, sess: sess };
        return session;
      });
    }).then(function (s) {
      sessionLoading = null;
      return s;
    }, function (err) {
      sessionLoading = null;
      throw err;
    });
    return sessionLoading;
  }

  function runWindows(windows, onProgress) {
    return loadSession(onProgress).then(function (s) {
      var batch = new Float32Array(windows.length * 50 * N_MEL);
      for (var i = 0; i < windows.length; i++) batch.set(windows[i], i * 50 * N_MEL);
      var input = new s.ort.Tensor("float32", batch, [windows.length, 1, 50, N_MEL]);
      return s.sess.run({ mel: input }).then(function (out) {
        var probs = out.probs.data;
        var rows = [];
        for (var j = 0; j < windows.length; j++) {
          rows.push([probs[j * 3], probs[j * 3 + 1], probs[j * 3 + 2]]);
        }
        return rows;
      });
    });
  }

  /* recordings: [{id, site, siteName}] - plugin.getSamples({id}) per recording.
   * Resolves { overall, perSite: [{site, siteName, result|error}] }.
   * Rejects only when the model itself cannot load/run; per-recording problems
   * (too short, quiet, clipping, missing samples) come back as plain errors. */
  function analyse(recordings, plugin, onProgress) {
    if (!plugin || !plugin.getSamples) {
      return Promise.reject(new Error("plugin too old"));
    }
    var perSite = [];
    var jobs = recordings.map(function (rec) {
      return plugin.getSamples({ id: rec.id }).then(function (res) {
        var data = decodeInt16Base64(res.data || "");
        var sr = Number(res.sampleRate) || 48000;
        var q = qualityCheck(data, sr);
        if (!q.ok) {
          perSite.push({ site: rec.site, siteName: rec.siteName, error: q.reason });
          return null;
        }
        return { rec: rec, windows: windowsFromWaveform(data, sr) };
      }, function () {
        perSite.push({
          site: rec.site, siteName: rec.siteName,
          error: "Could not read this recording. Record it again and try once more."
        });
        return null;
      });
    });
    return Promise.all(jobs).then(function (prepared) {
      var usable = prepared.filter(function (x) { return !!x; });
      if (!usable.length) return { overall: null, perSite: perSite };
      var allWindows = [], spans = [];
      usable.forEach(function (u) {
        spans.push({ rec: u.rec, start: allWindows.length, count: u.windows.length });
        u.windows.forEach(function (w) { allWindows.push(w); });
      });
      return runWindows(allWindows, onProgress).then(function (rows) {
        spans.forEach(function (sp) {
          perSite.push({
            site: sp.rec.site, siteName: sp.rec.siteName,
            result: decide(rows.slice(sp.start, sp.start + sp.count))
          });
        });
        var order = { aortic: 0, pulmonary: 1, tricuspid: 2, mitral: 3 };
        perSite.sort(function (a, b) {
          return (order[a.site] == null ? 9 : order[a.site]) -
                 (order[b.site] == null ? 9 : order[b.site]);
        });
        return { overall: decide(rows), perSite: perSite };
      });
    });
  }

  /* ---------- UI card (rendered inside PocketSteth review) ---------- */

  var ui = { status: "idle", progress: 0, result: null, error: "", key: "" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function resultLine(result) {
    if (!result) return "";
    if (result.prediction === "Present") return "Murmur heard by the model";
    if (result.prediction === "Absent") return "No murmur detected";
    return "Uncertain. Record again in a quiet room";
  }

  function confidenceWord(result) {
    var c = result ? result.confidence : 0;
    if (c >= 0.8) return "High confidence";
    if (c >= 0.65) return "Moderate confidence";
    return "Low confidence";
  }

  /* rec: review recording; sessionCount: recordings available in this sitting */
  function cardHtml(rec, sessionCount) {
    var key = rec ? rec.id : "";
    var h = '<section class="ps-card ps-murmur" aria-label="Murmur check">' +
      '<h2 class="ps-sec-h">Murmur check</h2>';
    if (ui.status === "downloading") {
      h += '<p class="ps-meta">Downloading the murmur model, one time only. ' +
        Math.round(ui.progress * 100) + '% of 77 MB.</p>' +
        '<div class="ps-murmur-bar" role="progressbar" aria-valuenow="' +
        Math.round(ui.progress * 100) + '"><span style="width:' +
        Math.round(ui.progress * 100) + '%"></span></div>';
    } else if (ui.status === "analysing") {
      h += '<p class="ps-meta">Checking the recording on this phone.</p>';
    } else if (ui.status === "error") {
      h += '<p class="ps-meta">' + esc(ui.error) + '</p>' +
        '<div class="ps-btn-row" style="margin-top:10px">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-murmur-one">Try again</button></div>';
    } else if (ui.status === "done" && ui.result && ui.key === key) {
      var r = ui.result;
      if (r.overall) {
        h += '<p class="ps-murmur-result">' + esc(resultLine(r.overall)) + '</p>' +
          '<p class="ps-meta">' + esc(confidenceWord(r.overall)) +
          ' · checked on this phone, nothing was uploaded.</p>';
      } else {
        h += '<p class="ps-murmur-result">Could not check this recording</p>';
      }
      if (r.perSite && r.perSite.length) {
        h += '<dl class="ps-list ps-dl ps-murmur-sites">';
        r.perSite.forEach(function (s) {
          h += '<div><dt>' + esc(s.siteName || s.site) + '</dt><dd>' +
            esc(s.error ? s.error : resultLine(s.result)) + '</dd></div>';
        });
        h += '</dl>';
      }
      h += '<div class="ps-btn-row" style="margin-top:10px">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-murmur-one">Check again</button>' +
        (sessionCount > 1
          ? '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-murmur-all">Check all sites</button>'
          : '') +
        '</div>';
    } else {
      h += '<p class="ps-meta">Check this recording for a murmur on this phone. ' +
        'First use downloads the model once (77 MB). Recordings stay on the phone.</p>' +
        '<div class="ps-btn-row" style="margin-top:10px">' +
        '<button type="button" class="ps-btn ps-btn--sm ps-btn--primary" data-act="ps-murmur-one">Check for murmur</button>' +
        (sessionCount > 1
          ? '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-murmur-all">Check all sites</button>'
          : '') +
        '</div>';
    }
    h += '<p class="ps-hint" style="margin-top:10px"><b>For learning and practice only, not for patient care.</b> This is not a diagnosis. ' +
      'This check was tested on recordings from children made with a digital stethoscope, not with a phone. In that test it missed about 1 in 3 murmurs. ' +
      'It does not name a valve lesion or severity, and a clear result does not rule out ' +
      'heart disease. Confirm with echocardiography.</p></section>';
    return h;
  }

  /* recordings: [{id, site, siteName}]; rerender: callback to repaint the card */
  function startAnalyse(recordings, plugin, key, rerender) {
    ui = { status: "downloading", progress: 0, result: null, error: "", key: key };
    if (rerender) rerender();
    var sawProgress = false;
    return analyse(recordings, plugin, function (p) {
      sawProgress = true;
      ui.progress = p;
      if (p >= 1) ui.status = "analysing";
      if (rerender) rerender();
    }).then(function (result) {
      ui = { status: "done", progress: 1, result: result, error: "", key: key };
      if (rerender) rerender();
      return result;
    }, function (err) {
      var msg = "The murmur model could not start. Check your connection and try again.";
      if (err && /plugin too old/.test(String(err.message || err))) {
        msg = "This needs the newest version of the app.";
      }
      ui = { status: "error", progress: 0, result: null, error: msg, key: key };
      if (rerender) rerender();
      return null;
    });
  }

  var API = {
    cardHtml: cardHtml,
    startAnalyse: startAnalyse,
    analyse: analyse,
    modelInstalled: modelInstalled,
    removeModel: removeModel,
    _pure: {
      resampleTo4k: resampleTo4k,
      logMel: logMel,
      windowsFromWaveform: windowsFromWaveform,
      selectWindowIndices: selectWindowIndices,
      qualityCheck: qualityCheck,
      decide: decide,
      decodeInt16Base64: decodeInt16Base64,
      resultLine: resultLine,
      confidenceWord: confidenceWord,
      PA_THRESHOLD: PA_THRESHOLD,
      PB_THRESHOLD: PB_THRESHOLD,
      MODEL_BYTES: MODEL_BYTES,
      MODEL_SHA256: MODEL_SHA256,
      HOST: HOST,
      MODEL_FILE: MODEL_FILE
    }
  };

  G.SMD_POCKETSTETH_MURMUR = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
