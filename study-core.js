/* Study ink geometry WebAssembly loader (window.STUDY_CORE). ES5, no deps.
   Loaded BEFORE study-ink.js by prep-loader.js. Loads /assets/study-core.wasm
   and exposes synchronous geometry functions once ready (STUDY_CORE.ok === true).
   If WebAssembly is missing, fails to load, or ?studycore=0 is set, STUDY_CORE.ok
   stays false and study-ink.js falls back to its pure JS implementations. */
(function (G) {
  "use strict";

  var WASM_URL = "/assets/study-core.wasm";
  var wasmX = null;
  var enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  var dec = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

  function isDisabled() {
    try {
      if (G.location && G.location.search) {
        var m = String(G.location.search).match(/[?&]studycore=([^&]+)/);
        if (m != null) return m[1] === "0" || m[1] === "off" || m[1] === "false";
      }
    } catch (e) {}
    return false;
  }

  function hasWasmSupport() {
    return !isDisabled() &&
      typeof WebAssembly !== "undefined" &&
      typeof WebAssembly.instantiate === "function" &&
      typeof BigInt === "function" &&
      typeof BigInt.asUintN === "function" &&
      enc !== null &&
      dec !== null;
  }

  function fetchBytes(url) {
    if (typeof fetch === "function") {
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error("wasm http " + r.status);
        return r.arrayBuffer();
      });
    }
    return Promise.reject(new Error("no fetch"));
  }

  function xhrBytes(url) {
    return new Promise(function (resolve, reject) {
      if (typeof XMLHttpRequest === "undefined") {
        reject(new Error("no xhr"));
        return;
      }
      try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.responseType = "arraybuffer";
        xhr.onload = function () {
          if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.response)) {
            resolve(xhr.response);
          } else {
            reject(new Error("xhr " + xhr.status));
          }
        };
        xhr.onerror = function () { reject(new Error("xhr error")); };
        xhr.send();
      } catch (e) {
        reject(e);
      }
    });
  }

  function loadBuffer(url) {
    return fetchBytes(url).catch(function () {
      return xhrBytes(url);
    });
  }

  function attachExports(res) {
    var inst = (res && res.instance) ? res.instance : res;
    var x = inst && inst.exports;
    if (!x || typeof x.sc_alloc !== "function" || typeof x.sc_free !== "function" || !x.memory) {
      return false;
    }
    wasmX = x;
    api.ok = true;
    return true;
  }

  function callWasm(fnName, payload) {
    if (!api.ok || !wasmX) throw new Error("STUDY_CORE is not ready");
    var fn = wasmX[fnName];
    if (typeof fn !== "function") throw new Error("Missing export: " + fnName);
    var bytes = enc.encode(JSON.stringify(payload));
    var inLen = bytes.length;
    var inPtr = wasmX.sc_alloc(inLen);
    var outPtr = 0;
    var outLen = 0;
    try {
      new Uint8Array(wasmX.memory.buffer, inPtr, inLen).set(bytes);
      var packed = fn(inPtr, inLen);
      outPtr = Number(BigInt.asUintN(32, packed >> BigInt(32)));
      outLen = Number(BigInt.asUintN(32, packed));
      var outBytes = new Uint8Array(wasmX.memory.buffer, outPtr, outLen).slice();
      var res = JSON.parse(dec.decode(outBytes));
      if (res && typeof res === "object" && !Array.isArray(res) && typeof res.error === "string") {
        throw new Error("study-core: " + res.error);
      }
      return res;
    } finally {
      try { wasmX.sc_free(inPtr, inLen); } catch (e1) {}
      if (outPtr) {
        try { wasmX.sc_free(outPtr, outLen); } catch (e2) {}
      }
    }
  }

  function widthFactor(pressure, sens) {
    return callWasm("sc_width_factor", { pressure: pressure == null ? null : pressure, sens: sens == null ? null : sens });
  }

  function effPressure(pressure, sens) {
    return callWasm("sc_eff_pressure", { pressure: pressure == null ? null : pressure, sens: sens == null ? null : sens });
  }

  function pointScale(style, ep, t, tip) {
    return callWasm("sc_point_scale", { style: style == null ? null : style, ep: ep, t: t, tip: tip == null ? null : tip });
  }

  function strokeWidths(pts, opts, W) {
    return callWasm("sc_stroke_widths", { pts: pts || [], opts: opts || {}, W: W });
  }

  function densify(pts, W, H, step) {
    if (!pts || pts.length < 2) return pts;
    return callWasm("sc_densify", { pts: pts, W: W, H: H, step: step == null ? null : step });
  }

  function outline(pts, opts, W, H) {
    if (!pts || !pts.length) return [];
    return callWasm("sc_outline", { pts: pts, opts: opts || {}, W: W, H: H });
  }

  function outlineMany(items, W, H) {
    if (!items || !items.length) return [];
    return callWasm("sc_outline_many", { items: items, W: W == null ? null : W, H: H == null ? null : H });
  }

  function recognizeShape(pts, W, H) {
    if (!pts || pts.length < 3) return null;
    return callWasm("sc_recognize_shape", { pts: pts, W: W, H: H });
  }

  function eraseHits(strokes, target, rad, W, H) {
    if (!strokes || !strokes.length) return [];
    var tgt = target;
    var r = rad;
    var w = W;
    var h = H;
    if (typeof target === "number" && typeof rad === "number") {
      tgt = [target, rad];
      r = W;
      w = H;
      h = arguments[5];
    }
    return callWasm("sc_erase_hits", { strokes: strokes, target: tgt, rad: r, W: w, H: h });
  }

  function initFromBytes(bytes) {
    if (!hasWasmSupport()) {
      api.ok = false;
      api.ready = Promise.resolve(false);
      return api.ready;
    }
    api.ready = WebAssembly.instantiate(bytes, {}).then(function (res) {
      return attachExports(res);
    }).catch(function () {
      api.ok = false;
      wasmX = null;
      return false;
    });
    return api.ready;
  }

  var readyPromise;
  if (!hasWasmSupport()) {
    readyPromise = Promise.resolve(false);
  } else if (G && G.document) {
    readyPromise = loadBuffer(WASM_URL).catch(function () {
      return loadBuffer("assets/study-core.wasm");
    }).then(function (buf) {
      return WebAssembly.instantiate(buf, {});
    }).then(function (res) {
      return attachExports(res);
    }).catch(function () {
      api.ok = false;
      wasmX = null;
      return false;
    });
  } else {
    readyPromise = Promise.resolve(false);
  }

  var api = {
    ready: readyPromise,
    ok: false,
    widthFactor: widthFactor,
    effPressure: effPressure,
    pointScale: pointScale,
    strokeWidths: strokeWidths,
    densify: densify,
    outline: outline,
    outlineMany: outlineMany,
    recognizeShape: recognizeShape,
    eraseHits: eraseHits,
    initFromBytes: initFromBytes
  };

  if (typeof module !== "undefined" && module.exports && !(G && G.document)) {
    module.exports = api;
  }
  G.STUDY_CORE = api;
})(typeof window !== "undefined" ? window : globalThis);
