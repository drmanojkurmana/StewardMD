/* StewardMD — native (Capacitor) bridge.
 * ---------------------------------------------------------------------------
 * The app is bundled LOCALLY inside the iOS/Android apps, so its origin is
 * https://localhost (Capacitor). Relative "/api/*" calls would resolve to that
 * local origin, which has no backend. Here we rewrite them to the live
 * Cloudflare Functions host. CapacitorHttp (enabled in capacitor.config.json)
 * then proxies the request through native HTTP, bypassing browser CORS.
 *
 * On the WEB build (stewardmd.in) this file is a NO-OP — `native` is false, so
 * fetch is left untouched and same-origin "/api/*" works as before. Safe to load
 * everywhere from the single shared index.html.
 *
 * Loads before app.js. No dependencies.
 */
(function () {
  "use strict";
  var API_ORIGIN = "https://stewardmd.in";
  var C = window.Capacitor;
  var native = !!(C && (typeof C.isNativePlatform === "function"
    ? C.isNativePlatform()
    : (C.platform && C.platform !== "web")));

  // Expose for any code that wants to build absolute URLs explicitly.
  window.SMD_API_BASE = native ? API_ORIGIN : "";
  window.SMD_IS_NATIVE = native;
  // Apple Watch UI gate: true only on iOS native, where the WatchBridge plugin exists. Never Android/web.
  window.SMD_HAS_WATCH = native && (C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform)) === "ios";
  if (!native) return;                       // web: leave everything alone

  // Native device STT (Fast Dictation) runs on BOTH platforms via @capacitor-community/speech-
  // recognition (iOS SFSpeechRecognizer / Android SpeechRecognizer). iOS WKWebView has no Web
  // Speech API; the Android System WebView ALSO ships no Web Speech engine (only full Chrome does),
  // so this native plugin is the only on-device option on Android too — do NOT gate it to iOS.
  // (transcribe() below already handles both flavours: iOS resolves start() with the final
  // matches; Android streams via `partialResults` and ends via `listeningState:"stopped"`.)
  var isIOS = (C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform)) === "ios";

  // ── On-device Whisper (Clinical Dictation) models. The bytes are the official ggml quantised
  // Whisper weights (Hugging Face ggerganov/whisper.cpp, MIT); StewardMD RE-HOSTS them on its own
  // origin (never a runtime hotlink). The SHA-256 is PINNED here and verified NATIVELY before first
  // use (mismatch → model-corrupted → re-download). Audio is NEVER uploaded — only this model file
  // is fetched, once. Default is base multilingual q5_1 (~57 MB); tiny q5_1 (~31 MB) for low-end. ──
  var WHISPER_MODEL_HOST = "https://models.stewardmd.in/whisper";   // verified live (2026-08): serves ggml-<model>.bin with HTTP range support (base-q5_1 = 59,707,625 B, SHA-pinned below)
  var WHISPER_MODELS = {
    // Default: small English-only q5_1 (~181 MB) — best accuracy for accented (Indian) English +
    // medical terms among the on-device options; English-only because Clinical Dictation is English-locked.
    "small.en-q5_1": { label: "Whisper Small · English only", onlyLanguage: "en", file: "ggml-small.en-q5_1.bin", sha256: "bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30", bytes: 190098681 },
    // base-q5_1 RETIRED 2026-08-14 (owner: "remove base") — hallucinated on hard audio; small-q8_0 replaces it everywhere.
    "tiny-q5_1": { label: "Whisper Tiny", file: "ggml-tiny-q5_1.bin", sha256: "818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7", bytes: 32152673 },
    // ── Steward Voice tiers (MULTILINGUAL). Gated behind smd_voice_tiers (voice.js). Each file must be
    //    published by scripts/host-whisper-models.sh + a native rebuild BEFORE the flag is flipped ON. ──
    // BASE + PRO(non-Telugu): multilingual Whisper Small INT8 (q8_0, ~252 MB) — English/Hindi/Telugu/code-switch.
    "small-q8_0": { label: "Whisper Small", file: "ggml-small-q8_0.bin", sha256: "49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f", bytes: 264464607 },
    // ULTIMATE(non-Telugu): Large-v3-Turbo Q5_0 (~547 MB) — best on-device English/Hindi (measured en 6.2% WER).
    "large-v3-turbo-q5_0": { label: "Whisper Large V3 Turbo", file: "ggml-large-v3-turbo-q5_0.bin", sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2", bytes: 574041195 },
    // English only, trained on Indian medical speech (vault/modules/MaiK Scribe.md). windowPad: trained for the short window.
    // standIn: used while this file is not on the phone yet. noHint: learned the words of the general medical hint, which
    // then only costs time on every block (measured: same accuracy, about 10% faster without it).
    "small-med2-q8_0": { label: "Whisper Small · Medical English", onlyLanguage: "en", file: "ggml-small-med2-q8_0.bin", sha256: "acd2651f370be395d275c8f1d45679fb9b132761b0b858e9bfad4f6df8d041a2", bytes: 264464624, windowPad: 160, noHint: true },
    "large-v3-turbo-med2-q5_0": { label: "Whisper Turbo · Medical English", onlyLanguage: "en", file: "ggml-large-v3-turbo-med2-q5_0.bin", sha256: "7428b139d5d3437da4acd8851f9ceffb9292ca6fcf4a7d8337ca3eab446b18a5", bytes: 574041195, windowPad: 160, standIn: "large-v3-turbo-q5_0" },
    // PRO + ULTIMATE Telugu route: vasista22 Telugu-small → ggml → INT8 (q8_0). Benchmark-best Telugu
    // (te WER 14.7%). NOT an off-the-shelf HF file — built by scripts/convert-telugu-whisper-ggml.sh;
    // sha256/bytes stay PENDING (feature flag-gated OFF) until that conversion + upload is done.
    "telugu-small-q8_0": { label: "Whisper Small · Telugu", onlyLanguage: "te", file: "ggml-telugu-small-long-q8_0.bin", sha256: "92a6c8c77f30d3a56a3fa7fcd106d5a73863e151b0d3000ebef060fd06c2b55f", bytes: 265840880,
      // Trained further, with the text limit raised (scripts/raise-whisper-text-limit.py): the first file stopped
      // writing after 220 pieces, about 8 s of Telugu. A phone still holding that file is offered an update.
      oldBytes: 264464607 },
    // Hindi with English medical words, trained on both (vault/modules/MaiK Scribe.md). voice.js flag smd_voice_hi_model.
    "hindi-small-q8_0": { label: "Whisper Small · Hindi", onlyLanguage: "hi", file: "ggml-hindi-small-mix1-q8_0.bin", sha256: "90aed9ac03560bfe3d7b24efb76f46ecd2b291499f88b114709055de2eb639df", bytes: 265840880, windowPad: 160, standIn: "large-v3-turbo-q5_0" },
    // One model for English, Hindi, Telugu and mixed talk (vault/modules/MaiK Scribe.md). voice.js flag smd_voice_one.
    "one-small-q8_0": { label: "Whisper Small · All languages", file: "ggml-one-small-1-q8_0.bin", sha256: "b543f3d0155908e05a14775a271578db543b12bca4a67ab0ff633c755d1602ca", bytes: 264522468, windowPad: 48, noHint: true },
    // Kannada and Tamil, health speech (vault/modules/MaiK Scribe.md). voice.js flag smd_voice_kn_ta, off until the files are published.
    "kannada-small-q8_0": { label: "Whisper Small · Kannada", onlyLanguage: "kn", file: "ggml-kannada-small-med1-q8_0.bin", sha256: "c31724ca901b951a167ff19e8082eb4c6c03b8e8274ea321086c6ae760e937b9", bytes: 265840880, windowPad: 160 },
    "tamil-small-q8_0": { label: "Whisper Small · Tamil", onlyLanguage: "ta", file: "ggml-tamil-small-med1-q8_0.bin", sha256: "e226faf3913cdf76e02f1502f66d31e2c3a3f4dc53b865375a7b74a5fd1f92ad", bytes: 265840880, windowPad: 160 }
  };
  function whisperOutdated(key, r) { var m = WHISPER_MODELS[key]; return !!(m && m.oldBytes && r && r.installed && r.bytes === m.oldBytes); }

  // ---- Native helpers (native-only; stay UNDEFINED on web because this file
  // early-returns above). Callers gate on window.SMD_IS_NATIVE / window.SMD_NATIVE
  // so the web build is byte-for-byte unchanged. ----
  function plugins() { return (window.Capacitor && window.Capacitor.Plugins) || null; }

  // Pure: fold one recognizer partial into the running transcript (see SEGMENT STITCHING in transcribe()).
  // A partial is a NEW segment when it is much shorter than the live one (under 60% of its length) and
  // either starts with a different word or follows a pause of 1.2 s or more. A revision of the same
  // segment ("F5 Centre" -> "A5 centimetre RCC") keeps or grows its length, so it replaces in place.
  // A partial that already starts with the committed text means the recognizer sent the whole session.
  function stitchSegments(st, p, now) {
    var committed = st.committed || "", seg = st.seg || "";
    p = String(p == null ? "" : p).trim();
    function norm(x) { return String(x).toLowerCase().replace(/[^a-z0-9\u0900-\u0d7f ]+/g, "").replace(/\s+/g, " ").trim(); }
    function first(x) { return norm(x).split(" ")[0] || ""; }
    if (p) {
      if (committed && norm(p).indexOf(norm(committed)) === 0) { committed = ""; seg = p; }
      else if (seg && p.length < seg.length * 0.6 && (first(p) !== first(seg) || (st.lastAt && now - st.lastAt >= 1200))) {
        committed = committed ? committed + " " + seg : seg; seg = p;
      } else seg = p;
    }
    return { committed: committed, seg: seg, lastAt: p ? now : st.lastAt, text: committed ? committed + (seg ? " " + seg : "") : seg };
  }
  window.SMD_stitchSegments = stitchSegments;   // exposed for tests

  // Dump every same-origin stylesheet rule so an exported page looks like the app.
  function collectCss() {
    var css = "";
    try { if (window.SMD_FASTUP_CSS) SMD_FASTUP_CSS.restoreAll(); } catch (e) {}   // FASTUP 1.4: parked rules back first
    try {
      for (var i = 0; i < document.styleSheets.length; i++) {
        var s = document.styleSheets[i];
        try { var r = s.cssRules; for (var j = 0; j < r.length; j++) css += r[j].cssText + "\n"; } catch (e) {}
      }
    } catch (e) {}
    return css;
  }
  // Wrap an HTML fragment into a standalone, print/PDF-friendly light-theme document.
  function buildHtmlDoc(fragment, title) {
    var t = String(title || "StewardMD: Clinical decision");
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + t.replace(/[&<>]/g, function (c) { return c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"; }) + '</title>' +
      '<style>' + collectCss() +
      // force a clean printable light page regardless of the app's dark theme
      ':root{color-scheme:light}html,body{background:#fff!important;color:#111!important}' +
      'body{margin:0;padding:20px;max-width:820px;margin-left:auto;margin-right:auto;font:15px/1.6 -apple-system,system-ui,sans-serif}' +
      '#smdCaseShare,.cs-row,.smd-caseprint-hide{display:none!important}' +
      '@page{margin:12mm}' +
      '</style></head><body>' + String(fragment == null ? "" : fragment) + '</body></html>';
  }

  // Client-side HTML->PDF (jsPDF + html2canvas) — the reliable path when the native VisionOcr plugin is
  // absent (Android has no VisionOcr; it is iOS-only). Mirrors the proven prescription.js exportRx pipeline:
  // render the doc offscreen at A4 width, rasterize, paginate into a PDF, then share (native) or download (web).
  // Client-side HTML->PDF (jsPDF + html2canvas) — the reliable path when the native VisionOcr plugin is
  // absent (Android has no VisionOcr; it is iOS-only). Mirrors the proven prescription.js exportRx pipeline:
  // render the doc offscreen at A4 width, rasterize, paginate into a PDF, then share (native) or download (web).
  function ensurePdfEngine() {
    var H = window.html2canvas, JS = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (H && JS) return Promise.resolve({ H: H, JS: JS });
    var lazy = window.smdLazy || function (src) {
      return new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    };
    var p1 = window.html2canvas ? Promise.resolve() : lazy("/vendor-html2canvas.js?v=1");
    return p1.then(function () {
      var p2 = ((window.jspdf && window.jspdf.jsPDF) || window.jsPDF) ? Promise.resolve() : lazy("/vendor-jspdf.js?v=1");
      return p2.then(function () {
        var H2 = window.html2canvas, JS2 = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
        if (!H2 || !JS2) throw new Error("pdf-engine-unavailable");
        return { H: H2, JS: JS2 };
      });
    });
  }

  // FASTUP 3.4: the Rust PDF maker first (smd-pdf-html.js lays the document out, smd-pdf.js writes the PDF).
  // Resolves the PDF bytes, or null when it is off or cannot make this document (the caller then uses the phone's
  // print engine, then html2canvas). Switch: localStorage smd_rust_pdf_make = "0".
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  function rustReady() {
    try { if (localStorage.getItem("smd_rust_pdf_make") === "0") return null; } catch (e) {}
    if (typeof WebAssembly === "undefined") return null;
    var p1 = window.SMD_PDFMAKE ? Promise.resolve() : loadScript("/smd-pdf.js?v=sp2");
    var p2 = window.SMD_PDF_HTML ? Promise.resolve() : loadScript("/smd-pdf-html.js?v=sph4");
    return Promise.all([p1, p2]);
  }
  function rustPdfFromHtml(html, title) {
    return rustPdf(function () { return window.SMD_PDF_HTML.toDoc(html, { title: title }); });
  }
  // a node laid out in the app (the prescription); stamp: a node drawn at the foot of every page
  function rustPdfFromNode(node, stamp, title) {
    return rustPdf(function () { return window.SMD_PDF_HTML.fromNode(node, { stamp: stamp, title: title }); });
  }
  function rustPdf(convert) {
    var ready = rustReady();
    if (!ready) return Promise.resolve(null);
    return ready.then(convert).then(function (r) {
      if (!r || !r.ok) { window.SMD_RUST_PDF_LAST = { ok: false, error: r && r.error }; return null; }
      return window.SMD_PDFMAKE.make(r.doc).then(function (m) {
        window.SMD_RUST_PDF_LAST = { ok: !!(m && m.ok), error: m && m.error };
        return m && m.ok ? m.bytes : null;
      });
    }).then(null, function (e) { window.SMD_RUST_PDF_LAST = { ok: false, error: String(e && e.message || e) }; return null; });
  }
  function b64(bytes) {
    var s = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  window.SMD_RUST_PDF_FROM_HTML = rustPdfFromHtml;
  window.SMD_RUST_PDF_FROM_NODE = rustPdfFromNode;
  // a ready document for the maker (codeblue-sheet.js builds its own)
  window.SMD_RUST_PDF_FROM_DOC = function (doc) { return rustPdf(function () { return { ok: true, doc: doc }; }); };
  window.SMD_PDF_B64 = b64;

  function pdfFromHtmlJs(html, name, title) {
    return ensurePdfEngine().then(function (engines) {
      var H = engines.H, JS = engines.JS;
      var s = String(html == null ? "" : html);
      var style = (s.match(/<style[\s\S]*?<\/style>/gi) || [""]).join("\n");
      var bodyInner = (s.match(/<body[^>]*>([\s\S]*?)<\/body>/i) || [null, s])[1];
      var host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-9999px;top:0;width:794px;background:#fff;z-index:-1;color:#14202b";
      host.innerHTML = style + '<div class="smd-pdf-container" style="padding:16px 20px;box-sizing:border-box;width:794px;background:#fff">' + bodyInner + "</div>";
      document.body.appendChild(host);

      var pdfFmt = (window.SMD_PDF_HTML && window.SMD_PDF_HTML._pageFormat) ? window.SMD_PDF_HTML._pageFormat(s) : "a4";
      var pdf = new JS({ unit: "pt", format: pdfFmt });
      var pw = pdf.internal.pageSize.getWidth();
      var ph = pdf.internal.pageSize.getHeight();
      var pageCount = 0;

      function addCanvasSlice(canvas, hostElem) {
        var imgW = pw;
        var imgH = canvas.height * (pw / canvas.width);
        if (imgH <= ph) {
          if (pageCount > 0) pdf.addPage();
          pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, imgW, imgH);
          pageCount++;
          return;
        }
        var hostRect = hostElem.getBoundingClientRect();
        var scale = canvas.width / Math.max(1, hostElem.offsetWidth);
        var pagePx = ph / (pw / Math.max(1, hostElem.offsetWidth));
        var totalHeightPx = hostElem.offsetHeight;

        var breakElems = hostElem.querySelectorAll("tr, .ps-card, .ps-block, .ps-signatures, .ps-foot, section, p, h1, h2, h3, h4, .ps-tox-card, .ps-oral-card, li, .ps-regimenbanner");
        var safeTops = [];
        for (var b = 0; b < breakElems.length; b++) {
          var r = breakElems[b].getBoundingClientRect();
          var top = r.top - hostRect.top;
          if (top > 10 && top < totalHeightPx - 10) safeTops.push(top);
        }
        safeTops.sort(function (a, b) { return a - b; });

        var currentY = 0;
        while (currentY < totalHeightPx - 1) {
          var targetY = currentY + pagePx;
          var splitY = totalHeightPx;
          if (targetY < totalHeightPx) {
            var bestSafe = -1;
            for (var si = 0; si < safeTops.length; si++) {
              var sTop = safeTops[si];
              if (sTop <= targetY && sTop > currentY + (pagePx * 0.4)) {
                bestSafe = sTop;
              }
            }
            splitY = (bestSafe > 0) ? bestSafe : targetY;
          }

          var sliceHeightCss = splitY - currentY;
          var sliceHeightCanvas = Math.round(sliceHeightCss * scale);
          if (sliceHeightCanvas <= 0) break;

          var sliceCanvas = document.createElement("canvas");
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeightCanvas;
          var sCtx = sliceCanvas.getContext("2d");
          sCtx.fillStyle = "#ffffff";
          sCtx.fillRect(0, 0, sliceCanvas.width, sliceHeightCanvas);
          sCtx.drawImage(
            canvas,
            0, Math.round(currentY * scale), canvas.width, sliceHeightCanvas,
            0, 0, canvas.width, sliceHeightCanvas
          );

          if (pageCount > 0) pdf.addPage();
          var slicePtH = sliceHeightCanvas * (pw / canvas.width);
          pdf.addImage(sliceCanvas.toDataURL("image/png"), "PNG", 0, 0, pw, slicePtH);
          pageCount++;
          currentY = splitY;
        }
      }

      var pageNodes = host.querySelectorAll(".ps-page, .page");
      var renderPromise;

      if (pageNodes && pageNodes.length > 0) {
        var pChain = Promise.resolve();
        for (var pi = 0; pi < pageNodes.length; pi++) {
          (function (pageElem) {
            pChain = pChain.then(function () {
              return H(pageElem, { scale: 3, backgroundColor: "#ffffff", useCORS: true }).then(function (pageCanvas) {
                addCanvasSlice(pageCanvas, pageElem);
              });
            });
          })(pageNodes[pi]);
        }
        renderPromise = pChain;
      } else {
        var container = host.querySelector(".smd-pdf-container") || host;
        renderPromise = H(container, { scale: 3, backgroundColor: "#ffffff", useCORS: true }).then(function (canvas) {
          addCanvasSlice(canvas, container);
        });
      }

      return renderPromise.then(function () {
        try { host.remove(); } catch (e) {}
        var uri = pdf.output("datauristring");
        var P = plugins();
        if (window.SMD_IS_NATIVE && P && P.Filesystem && P.Filesystem.writeFile && P.Share && P.Share.share) {
          var b64 = (uri.split(",")[1] || "");
          return P.Filesystem.writeFile({ path: name + ".pdf", data: b64, directory: "CACHE" }).then(function (res) {
            try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {}
            return P.Share.share({ title: title || "StewardMD", url: res.uri, files: [res.uri], dialogTitle: "Save PDF / Print / Share" });
          });
        } else {
          try {
            var a = document.createElement("a");
            a.href = uri;
            a.download = name + ".pdf";
            document.body.appendChild(a);
            a.click();
            a.remove();
          } catch (e) {
            throw e;
          }
        }
      }).catch(function (e) {
        try { host.remove(); } catch (x) {}
        throw e;
      });
    });
  }
  window.SMD_PDF = { fromHtml: pdfFromHtmlJs, ensurePdfEngine: ensurePdfEngine };   // reusable everywhere (MaiK, onco, reports)

  // Natural pixel size of a data URL, via a throwaway <img> (needed to normalize ML Kit's pixel boxes to [0,1]).
  function ocrImageSize(dataUrl) {
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () { res({ w: img.naturalWidth, h: img.naturalHeight }); };
      img.onerror = function () { res(null); };
      img.src = dataUrl;
    });
  }
  // ML Kit's processImage wants a file path, not base64/data URL. Write to CACHE, return the file:// URI's path.
  var ocrTmpN = 0;
  function writeTempImage(dataUrl) {
    var P = plugins();
    var b64 = String(dataUrl || "").replace(/^data:[^;]+;base64,/, "");
    var name = "smd-ocr-" + Date.now() + "-" + (ocrTmpN++) + ".jpg";
    return P.Filesystem.writeFile({ path: name, data: b64, directory: "CACHE" })
      .then(function (r) { return r.uri; });
  }
  function removeTempImage(uri) {
    var P = plugins();
    try { P.Filesystem.deleteFile({ path: uri }); } catch (e) {}
  }

  window.SMD_NATIVE = {
    // Model table (file, sha256, bytes), read-only use: the first-run resource prompt shows sizes.
    WHISPER_MODELS: WHISPER_MODELS,
    // Write a data: URL to a device-local temp file and return its path, for native calls (the
    // on-device vision model, ML Kit OCR) that read the image file themselves rather than take
    // base64/data-URL bytes over the JS bridge. Caller must removeTempImage() when done.
    writeTempImage: writeTempImage,
    removeTempImage: removeTempImage,
    // Route to the iOS share sheet (offers Save to Files / Print / Markup / Mail).
    share: function (opts) {
      var P = plugins();
      if (P && P.Share && P.Share.share) { try { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} return P.Share.share(opts || {}); } catch (e) {} }
      return Promise.reject(new Error("share-unavailable"));
    },
    // There is NO print plugin on iOS — share the case as text so the share sheet
    // can Save as PDF / Print / Markup. (Plain text; rich HTML export not available.)
    exportPdf: function (text, title) {
      return this.share({ title: title || "StewardMD", text: String(text == null ? "" : text), dialogTitle: title || "Save or share" });
    },
    // Export an HTML fragment as a fully-styled, self-contained page FILE and open the
    // iOS share sheet ON THE FILE — which offers "Print" (→ pinch → Save as PDF),
    // "Save to Files", Books, Markup, Mail. This gives the whole expanded decision as a
    // real document (not plain text). Uses @capacitor/filesystem + @capacitor/share
    // (both first-party). Falls back to a stripped-text share if either is missing.
    saveHtmlFile: function (fragmentHtml, title, filename) {
      var self = this;
      var P = plugins();
      var frag = String(fragmentHtml == null ? "" : fragmentHtml);
      if (!(P && P.Filesystem && P.Filesystem.writeFile && P.Filesystem.getUri && P.Share && P.Share.share)) {
        return self.share({ title: title || "StewardMD", text: frag.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), dialogTitle: title || "Save or share" });
      }
      var name = (filename || "StewardMD-clinical-decision").replace(/[^\w.-]+/g, "-") + ".html";
      var doc = buildHtmlDoc(frag, title);
      return P.Filesystem.writeFile({ path: name, data: doc, directory: "CACHE", encoding: "utf8" })
        .then(function () { return P.Filesystem.getUri({ path: name, directory: "CACHE" }); })
        .then(function (r) { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} return P.Share.share({ title: title || "StewardMD", files: [r.uri], dialogTitle: "Save as PDF / Print / Share" }); });
    },
    // Render a FULL HTML document to a real PDF natively (VisionOcr.htmlToPdf → WKWebView →
    // UIPrintPageRenderer) and Share the .pdf. Rejects if the plugin/Share is missing so callers can
    // fall back to sharing the HTML. `html` must be a complete <!doctype html> document.
    sharePdfFromHtml: function (html, filename, title) {
      var P = plugins();
      var V = P && P.VisionOcr;
      var name = (filename || "StewardMD-report").replace(/[^\w.-]+/g, "-");
      // iOS: native VisionOcr -> WKWebView PDF. If the plugin is absent (Android) or fails, fall back to the
      // client-side jsPDF renderer so a real PDF is produced everywhere (was rejecting -> callers shared HTML).
      function nativeOrJs() {
        if (V && V.htmlToPdf && P.Share && P.Share.share) return viaNative();
        return pdfFromHtmlJs(html, name, title);
      }
      if (P && P.Filesystem && P.Filesystem.writeFile && P.Filesystem.getUri && P.Share && P.Share.share) {
        return rustPdfFromHtml(html, title).then(function (bytes) {
          if (!bytes) return nativeOrJs();
          var file = name.replace(/\.pdf$/i, "") + ".pdf";
          return P.Filesystem.writeFile({ path: file, data: b64(bytes), directory: "CACHE" })
            .then(function () { return P.Filesystem.getUri({ path: file, directory: "CACHE" }); })
            .then(function (r) { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} return P.Share.share({ title: title || "StewardMD report", files: [r.uri], dialogTitle: "Save PDF / Print / Share" }); },
              function () { return nativeOrJs(); });
        });
      }
      return nativeOrJs();
      function viaNative() {
        return V.htmlToPdf({ html: String(html == null ? "" : html), filename: name }).then(function (res) {
          var uri = res && (res.uri || res.path);
          if (!uri) throw new Error("no-pdf");
          try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {}
          return P.Share.share({ title: title || "StewardMD report", files: [uri], dialogTitle: "Save PDF / Print / Share" });
        }).catch(function () { return pdfFromHtmlJs(html, name, title); });
      }
    },
    // OS accessibility text scale — iOS Dynamic Type / Android configuration.fontScale — as a multiplier
    // (1 = system default, ~1.35 at the largest standard size, up to ~3.1 at the Larger-Accessibility-Sizes
    // top). Resolves to a Promise<number|null>; null when no native reader is present so the caller keeps
    // its in-app default. Native side maps UIApplication.preferredContentSizeCategory (iOS) /
    // resources.configuration.fontScale (Android) and exposes it as TextZoom.getPreferred() -> {value}.
    osTextScale: function () {
      var P = plugins();
      try {
        if (P && P.TextZoom && P.TextZoom.getPreferred) return P.TextZoom.getPreferred().then(function (r) { return r ? (r.value != null ? r.value : (r.scale != null ? r.scale : null)) : null; }, function () { return null; });
        if (P && P.VisionOcr && P.VisionOcr.textScale) return P.VisionOcr.textScale().then(function (r) { return r ? (r.scale != null ? r.scale : (r.value != null ? r.value : null)) : null; }, function () { return null; });
      } catch (e) {}
      return Promise.resolve(null);
    },
    // Native camera / photo picker → resolves to a data: URL string (rejects on cancel/error).
    // opts.camera → CAMERA; opts.prompt → PROMPT action sheet; else PHOTOS.
    pickImage: function (opts) {
      opts = opts || {};
      var P = plugins();
      if (!(P && P.Camera && P.Camera.getPhoto)) return Promise.reject(new Error("camera-unavailable"));
      var src = opts.camera ? "CAMERA" : (opts.prompt ? "PROMPT" : "PHOTOS");
      return P.Camera.getPhoto({ source: src, resultType: "dataUrl", quality: opts.quality || 80 }).then(function (img) {
        if (img && img.dataUrl) return img.dataUrl;
        if (img && img.base64String) return "data:image/jpeg;base64," + img.base64String;
        throw new Error("no-image");
      });
    },
    // Native document/file picker (PDF OR image) for "Upload PDF/file". @capacitor/camera
    // is images-only, so this uses @capawesome/capacitor-file-picker. Returns a Blob with
    // .type set so the existing handleImportFile() PDF(pdf.js)/image pipeline consumes it.
    pickFile: function (opts) {
      var P = plugins();
      var FP = P && P.FilePicker;
      if (!(FP && FP.pickFiles)) return Promise.reject(new Error("filepicker-unavailable"));
      var types = (opts && opts.types) || ["application/pdf", "image/*"];
      return FP.pickFiles({ types: types, readData: true, limit: 1 }).then(function (res) {
        var f = res && res.files && res.files[0];
        if (!f || !f.data) throw new Error("no-file");
        var mime = f.mimeType || (/\.pdf$/i.test(f.name || "") ? "application/pdf" : "application/octet-stream");
        var bin = atob(f.data), n = bin.length, bytes = new Uint8Array(n);
        for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
        var blob = new Blob([bytes], { type: mime });
        try { blob.name = f.name || "upload"; } catch (e) {}
        return blob;
      });
    },
    // On-device OCR via ML Kit text recognition. The IMAGE NEVER LEAVES THE DEVICE —
    // only recognized text is returned to JS. Resolves { text, lines:[string] }.
    // On-device vital-tile detector (Core ML, iOS). Resolves { available, detections:[{cls,conf,x,y,w,h}] }
    // (normalized top-left). available=false on builds without the model or on Android: callers fall back.
    detectVitals: function (dataUrl) {
      var P = plugins(), TR = P && P.VisionOcr;
      if (!(TR && TR.detectVitals)) return Promise.resolve({ available: false, detections: [] });
      var b64 = String(dataUrl || "").replace(/^data:[^;]+;base64,/, "");
      return TR.detectVitals({ base64Image: b64 }).then(function (r) {
        return { available: !!(r && r.available), detections: (r && Array.isArray(r.detections)) ? r.detections : [] };
      }, function () { return { available: false, detections: [] }; });
    },
    // On-device digit reader (CRNN-CTC; Core ML on iOS, TFLite on Android - same model, converted from the
    // same PyTorch checkpoint, verified for exact parity): reads the digits inside each box independently
    // of the OCR engine that found the box. Resolves { available, reads:[{x,y,w,h,text,conf}] };
    // available=false only on a build with neither native model.
    readDigits: function (dataUrl, boxes) {
      var P = plugins(), TR = P && P.VisionOcr;
      if (!(TR && TR.readDigits) || !(boxes && boxes.length)) return Promise.resolve({ available: false, reads: [] });
      var b64 = String(dataUrl || "").replace(/^data:[^;]+;base64,/, "");
      return TR.readDigits({ base64Image: b64, boxes: boxes }).then(function (r) {
        return { available: !!(r && r.available), reads: (r && Array.isArray(r.reads)) ? r.reads : [] };
      }, function () { return { available: false, reads: [] }; });
    },
    // ResearchMD phase 05: a whole scanned-PDF OCR job run by the native plugin (iOS Vision with a
    // continued-processing background task on iOS 26+, Android ML Kit in a WorkManager foreground worker),
    // so it keeps going while the app is put away. Pages land on disk one by one; nothing leaves the device.
    // Every wrapper is safe when the plugin (or the method, on an older build) is absent: available() is
    // false and the calls reject with "native-job-unavailable".
    pdfJob: {
      available: function () {
        var P = plugins(), TR = P && P.VisionOcr;
        return !!(TR && TR.startPdfJob && TR.getPdfJob && TR.readPdfJobPage);
      },
      // Write the PDF bytes (ArrayBuffer or Uint8Array) to a CACHE file in chunks, so a big PDF never needs
      // one giant base64 string. Resolves the file URI the plugin reads. Caller removes it with removeTempPdf.
      writeTempPdf: function (bytes) {
        var P = plugins();
        if (!(P && P.Filesystem && P.Filesystem.writeFile)) return Promise.reject(new Error("native-job-unavailable"));
        var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
        var name = "smd-rmdod-" + Date.now() + "-" + (ocrTmpN++) + ".pdf";
        var CH = 3 * 256 * 1024; // multiple of 3, so each chunk's base64 joins cleanly
        function b64(from, to) {
          var bin = "", i, end = Math.min(to, u8.length), step = 0x8000;
          for (i = from; i < end; i += step) bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + step, end)));
          return btoa(bin);
        }
        var first = P.Filesystem.writeFile({ path: name, data: b64(0, CH), directory: "CACHE" });
        var chain = first, off;
        for (off = CH; off < u8.length; off += CH) {
          (function (o) {
            chain = chain.then(function () { return P.Filesystem.appendFile({ path: name, data: b64(o, o + CH), directory: "CACHE" }); });
          })(off);
        }
        return chain.then(function () { return first; }).then(function (r) { return r.uri; });
      },
      removeTempPdf: function (uri) { removeTempImage(uri); },
      start: function (opts) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.startPdfJob)) return Promise.reject(new Error("native-job-unavailable"));
        return TR.startPdfJob(opts || {});
      },
      get: function (jobKey) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.getPdfJob)) return Promise.reject(new Error("native-job-unavailable"));
        return TR.getPdfJob({ jobKey: jobKey });
      },
      readPage: function (jobKey, n) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.readPdfJobPage)) return Promise.reject(new Error("native-job-unavailable"));
        return TR.readPdfJobPage({ jobKey: jobKey, n: n });
      },
      cancel: function (jobKey) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.cancelPdfJob)) return Promise.resolve();
        return TR.cancelPdfJob({ jobKey: jobKey });
      },
      clear: function (jobKey) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.clearPdfJob)) return Promise.resolve();
        return TR.clearPdfJob({ jobKey: jobKey });
      },
      // Progress events: fn({ jobKey, done, total }). Resolves a handle with remove(), or null when absent.
      onProgress: function (fn) {
        var TR = plugins() && plugins().VisionOcr;
        if (!(TR && TR.addListener)) return Promise.resolve(null);
        try { return Promise.resolve(TR.addListener("pdfJobProgress", fn)); } catch (e) { return Promise.resolve(null); }
      }
    },
    ocr: function (dataUrl, opts) {
      var P = plugins();
      var TR = P && P.VisionOcr;   // local Apple Vision plugin (@stewardmd/capacitor-vision-ocr), iOS only
      if (TR && TR.detectText) {
        var b64 = String(dataUrl || "").replace(/^data:[^;]+;base64,/, "");
        if (!b64) return Promise.reject(new Error("no-image"));
        // opts.languageCorrection (default true): off for numeric screens, where Vision's word
        // model rewrites digits. Older plugin builds ignore the extra keys.
        var req = { base64Image: b64, languageCorrection: !(opts && opts.languageCorrection === false) };
        if (opts && opts.minTextHeight > 0) req.minTextHeight = opts.minTextHeight;
        return TR.detectText(req).then(function (res) {
          var lines = [];
          try { (res.blocks || []).forEach(function (bl) { (bl.lines || []).forEach(function (ln) { if (ln && ln.text) lines.push(String(ln.text)); }); }); } catch (e) {}
          if (!lines.length && res && res.lines && res.lines.length) lines = res.lines.map(String);
          if (!lines.length && res && res.text) lines = String(res.text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
          // boxes: normalized [0,1] top-left {text,x,y,w,h} per text line (for on-device PHI redaction).
          var boxes = (res && Array.isArray(res.boxes)) ? res.boxes : [];
          return { text: (res && res.text) || lines.join("\n"), lines: lines, boxes: boxes };
        });
      }
      // Android: @capacitor-mlkit/text-recognition (Google ML Kit, off-the-shelf, on-device, free).
      // No confidence per line (ML Kit v2 does not expose one) and no languageCorrection knob to disable —
      // it does not rewrite digits the way Vision's word model can, so this is not a gap for numeric screens.
      var MLK = P && P.TextRecognition;
      if (!(MLK && MLK.processImage)) return Promise.reject(new Error("ocr-unavailable"));
      return ocrImageSize(dataUrl).then(function (sz) {
        return writeTempImage(dataUrl).then(function (path) {
          return MLK.processImage({ path: path }).then(function (res) {
            var lines = [], boxes = [];
            var W = (sz && sz.w) || 0, H = (sz && sz.h) || 0;
            (res.blocks || []).forEach(function (bl) {
              (bl.lines || []).forEach(function (ln) {
                if (!ln || !ln.text) return;
                lines.push(String(ln.text));
                var r = ln.boundingBox;
                if (r && W > 0 && H > 0) boxes.push({ text: ln.text, x: r.left / W, y: r.top / H, w: (r.right - r.left) / W, h: (r.bottom - r.top) / H });
              });
            });
            return { text: (res && res.text) || lines.join("\n"), lines: lines, boxes: boxes };
          }).finally(function () { removeTempImage(path); });
        });
      });
    },
    // MaiK Scribe — native device speech-to-text (@capacitor-community/speech-recognition:
    // iOS SFSpeechRecognizer / Android SpeechRecognizer). Streams interim results via opts.onPartial;
    // opts.onFinal on stop. CAUTION: by default both OS recognizers MAY send audio to Apple/Google.
    // opts.onDevice ("prefer" | "require", Edge A1.2, flag smd_speech_ondevice in voice.js, default ON) asks the
    // plugin for the on-device recognizer; the mode that really ran arrives in opts.onMode
    // ({onDevice, how, reason}) and in SMD_NATIVE.lastSpeechMode. "require" never uses the cloud: an
    // unavailable on-device model ends in opts.onError("on-device-unavailable").
    // Throws SYNCHRONOUSLY if the plugin is absent so SMD_VOICE falls back to Web Speech / AI STT.
    transcribe: function (opts) {
      opts = opts || {};
      var P = plugins();
      var SP = P && P.SpeechRecognition;
      // Use the native plugin wherever it's present (iOS + Android). Throw synchronously when it's
      // absent so SMD_VOICE can fall back to Web Speech / AI STT.
      if (!(SP && SP.start)) throw new Error("speech-unavailable");
      var self = this, last = "", done = false;
      // SEGMENT STITCHING (owner video 2026-11-28: "I speak the second sentence and it removes the first").
      // Newer iOS SFSpeechRecognizer starts a fresh transcript after a pause: the next partialResults
      // carries ONLY the new sentence, so writing it straight through wiped everything said before.
      // `committed` keeps the finished segments; `seg` is the live one the recognizer is still revising.
      var committed = "", seg = "", lastAt = 0;
      function stitch(p) { var r = stitchSegments({ committed: committed, seg: seg, lastAt: lastAt }, p, Date.now()); committed = r.committed; seg = r.seg; lastAt = r.lastAt; return r.text; }
      // Session token: every transcribe() bumps it. Callbacks/timers left over from a PRIOR
      // session (the 450ms "stopped" finish, the 800ms stop fallback) check `current()` and
      // no-op — otherwise a stale timer fires mid-way through the NEXT session and tears it
      // down (button dies after ~1s, native listeners orphaned). Repro: speak → stop → speak
      // again quickly. See git history for the singleton-state bug this guards against.
      var token = (self._token = (self._token || 0) + 1);
      function current() { return self._token === token; }
      // Kill any leftover subs/timers from a previous session right now.
      clearTimeout(self._finTimer);
      self._removeSpeechSub();
      function finish(txt) {
        if (done || !current()) return; done = true;
        clearTimeout(self._finTimer); self._finish = null;
        self._removeSpeechSub();
        try { if (SP.stop) SP.stop(); } catch (e) {}   // ensure native stops (no orphan mic / restart loop)
        if (opts.onFinal) opts.onFinal(String(txt != null ? txt : last));
      }
      self._finish = finish;
      // IMPORTANT (Android): SpeechRecognizer auto-endpoints — text streams via the
      // `partialResults` listener and the session ends via `listeningState:"stopped"`.
      // start() resolves IMMEDIATELY with nothing, so it must NOT be treated as the final
      // (doing so tore the listener down before any result arrived). iOS resolves start()
      // with the final matches, handled in the .then below.
      (SP.requestPermissions ? SP.requestPermissions() : Promise.resolve()).then(function () {
        if (!current()) return;   // superseded before we got going
        if (SP.addListener) {
          self._speechSub = SP.addListener("partialResults", function (data) {
            if (!current()) return;
            var m = data && data.matches && data.matches[0];
            if (m != null) { last = stitch(m); if (opts.onPartial) opts.onPartial(last); }
            // Ranked alternatives, when the caller wants them (opts.onMatches): the native side already
            // sends up to maxResults matches; onPartial above keeps the first for existing callers.
            // Each alternative covers only the live segment, so the finished ones are put in front.
            if (opts.onMatches && data && data.matches && data.matches.length) { try { opts.onMatches(data.matches.map(function (x) { return committed ? committed + " " + String(x).trim() : String(x); })); } catch (e) {} }
          });
          self._modeSub = SP.addListener("recognitionMode", function (data) {
            if (!current()) return;
            self.lastSpeechMode = { onDevice: !!(data && data.onDevice), how: (data && data.how) || "", reason: (data && data.reason) || "" };
            if (opts.onMode) { try { opts.onMode(self.lastSpeechMode); } catch (e) {} }
          });
          self._stateSub = SP.addListener("listeningState", function (data) {
            if (!current()) return;
            var s = data && data.status;
            // "require" and the on-device model lacks this language: never fall back to the cloud.
            if (s === "stopped" && data && data.error === "ON_DEVICE_LANGUAGE_UNAVAILABLE" && !last) {
              clearTimeout(self._finTimer); self._finish = null; self._removeSpeechSub(); done = true;
              try { if (SP.stop) SP.stop(); } catch (e) {}
              if (opts.onError) opts.onError("on-device-unavailable");
              return;
            }
            if (s === "stopped") {
              // Give the trailing final `partialResults` (emitted just after "stopped") a
              // moment to update `last`, then finalize.
              clearTimeout(self._finTimer);
              self._finTimer = setTimeout(function () { finish(last); }, 450);
            }
          });
        }
        var startOpts = { language: opts.language || navigator.language || "en-US", partialResults: opts.partialResults !== false, popup: false, maxResults: opts.maxResults || 5 };
        if (opts.onDevice === "prefer" || opts.onDevice === "require") startOpts.onDevice = opts.onDevice;
        self.lastSpeechMode = null;
        return SP.start(startOpts);
      }).then(function (res) {
        if (!current()) return;
        var m = res && res.matches && res.matches[0];
        if (m != null) { last = stitch(m); finish(last); }   // iOS: start() carried the final result
        // Android: res is empty — keep listening; finalize via listeningState / stop().
      }).catch(function (e) {
        if (!current()) return;
        var msg = String((e && e.message) || e || "");
        if (e && e.code === "ON_DEVICE_UNAVAILABLE") msg = "on-device-unavailable";
        if (last) { finish(last); return; }   // "no match" after real speech isn't a hard error
        clearTimeout(self._finTimer); self._finish = null;
        self._removeSpeechSub();
        if (opts.onError) opts.onError(msg);
      });
      return function () { self.stopTranscribe(); };
    },
    stopTranscribe: function () {
      var P = plugins(); var SP = P && P.SpeechRecognition;
      try { if (SP && SP.stop) SP.stop(); } catch (e) {}
      // stop() triggers listeningState:"stopped" → finish() runs there. Fallback in case no
      // state event arrives: finalize with whatever we have, else just clean up. Capture the
      // session token so a NEW session started before this fires isn't torn down.
      var self = this;
      var token = self._token;
      clearTimeout(this._finTimer);
      this._finTimer = setTimeout(function () {
        if (self._token !== token) return;   // a newer session owns SMD_NATIVE now — leave it alone
        if (self._finish) self._finish(); else self._removeSpeechSub();
      }, 800);
    },
    _token: 0,
    _speechSub: null,
    _stateSub: null,
    _modeSub: null,
    lastSpeechMode: null,
    // Edge A1.2: can THIS phone recognise speech without sending audio off the device?
    // Resolves { available, onDevice, onDeviceHow }; { onDevice:false } when the plugin is absent.
    speechOnDevice: function (language) {
      var P = plugins(); var SP = P && P.SpeechRecognition;
      if (!(SP && SP.available)) return Promise.resolve({ available: false, onDevice: false });
      return Promise.resolve(SP.available({ language: language || navigator.language || "en-US" })).then(function (r) {
        // onDeviceLanguage (Android 13+): "installed" | "downloading" | "downloadable" | "no" | "unknown" for THIS language.
        return { available: !!(r && r.available), onDevice: !!(r && r.onDevice), onDeviceHow: (r && r.onDeviceHow) || "", onDeviceLanguage: (r && r.onDeviceLanguage) || "" };
      }, function () { return { available: false, onDevice: false }; });
    },
    _finTimer: null,
    _finish: null,
    _removeSpeechSub: function () {
      var rm = function (s) { try { if (!s) return; if (typeof s.remove === "function") s.remove(); else if (typeof s.then === "function") s.then(function (h) { try { if (h && h.remove) h.remove(); } catch (e) {} }); } catch (e) {} };
      rm(this._speechSub); rm(this._stateSub); rm(this._modeSub);
      this._speechSub = null; this._stateSub = null; this._modeSub = null;
    },

    // MaiK Scribe — CLINICAL DICTATION via the on-device Whisper plugin (@stewardmd/capacitor-whisper).
    // A SEPARATE engine from transcribe() (SFSpeech): audio never leaves the device, and it NEVER
    // falls back to any cloud transcription. Throws SYNCHRONOUSLY when the plugin is absent (web, or
    // Android — not built yet) so SMD_VOICE can offer Fast Dictation instead. Stop-to-transcribe:
    // startTranscribe → (speak) → stopWhisper() runs inference natively → onFinal.
    // opts: { language?, model?, initialPrompt?, silenceEndpointMs?, onPartial?, onFinal?, onError?, onStateChange?, onDownloadProgress? }
    // silenceEndpointMs > 0 asks the native engine to auto-stop that long after speech ends (MaiK Ask).
    transcribeWhisper: function (opts) {
      opts = opts || {};
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && W.startTranscribe)) throw new Error("whisper-unavailable");
      var self = this;
      var modelKey = opts.model || "small-q8_0";
      var m = WHISPER_MODELS[modelKey]; if (!m) throw new Error("whisper-unknown-model");
      // Session token: a new session supersedes stale event handlers/callbacks from a prior one.
      var token = (self._wToken = (self._wToken || 0) + 1);
      function current() { return self._wToken === token; }
      self._removeWhisperSubs();
      var done = false;
      function fail(code) { if (done || !current()) return; done = true; self._removeWhisperSubs(); try { if (W.cancel) W.cancel(); } catch (e) {} if (opts.onError) opts.onError(code || "transcription-failure"); }
      // The whole event goes along as a second argument, so a build that reports speech times can pass them on.
      function finalText(txt, d) { if (done || !current()) return; done = true; self._removeWhisperSubs(); if (opts.onFinal) opts.onFinal(String(txt != null ? txt : ""), d || {}); }

      self._wSubs = [];
      function on(ev, fn) { try { self._wSubs.push(W.addListener(ev, function (d) { if (current()) fn(d || {}); })); } catch (e) {} }
      on("whisperState", function (d) { if (opts.onStateChange) opts.onStateChange(d.state); });
      on("whisperPartial", function (d) { if (opts.onPartial && d.text != null) opts.onPartial(String(d.text)); });
      on("whisperFinal", function (d) { finalText(d.text, d); });
      // CONTINUOUS CAPTURE (opt-in): a segment transcribed mid-recording by flushWhisper(). The mic
      // is still open and more segments follow, so this must NOT set `done` the way finalText does.
      on("whisperFlush", function (d) { if (opts.onFlush && d.text != null) opts.onFlush(String(d.text), d); });
      on("whisperError", function (d) { fail(d.code || "transcription-failure"); });
      on("whisperDownloadProgress", function (d) { if (opts.onDownloadProgress) opts.onDownloadProgress(Number(d.progress) || 0); });

      var lang = opts.language || "en";   // default English (Indian-English handled by initial_prompt + model); not the device locale
      function begin() {
        if (!current()) return;
        try { console.info("[SV-native] startTranscribe model=" + modelKey + " lang=" + lang); } catch (e) {}
        var sargs = { model: modelKey, language: lang, initialPrompt: m.noHint && opts.generalHint ? "" : opts.initialPrompt || "",
            silenceEndpointMs: Number(opts.silenceEndpointMs) || 0 };
        // Opt-in extras (Endoscopy Clinical Reporting). Sent only when asked for, so every other
        // caller's startTranscribe call is byte-for-byte what it was. Older binaries ignore them.
        if (opts.timing) sargs.timing = true;
        if (opts.allowBluetooth) sargs.allowBluetooth = true;
        if (opts.inputUID) sargs.inputUID = String(opts.inputUID);
        // Only a model TRAINED for it (WHISPER_MODELS[..].windowPad): listen just past the speech, not a full 30 s.
        if (m.windowPad > 0) sargs.windowPad = m.windowPad;
        W.startTranscribe(sargs)
          .catch(function (e) { try { console.info("[SV-native] startTranscribe FAIL " + ((e && e.code) || e)); } catch (e2) {} fail((e && e.code) || "recording-failure"); });
      }
      // Ensure the model is installed (download only if missing), then start recording.
      try { console.info("[SV-native] transcribeWhisper model=" + modelKey + " lang=" + lang); } catch (e) {}
      function startDownload() {
        if (!current()) return;
        // No pinned sha256 = the file is not hosted yet (see WHISPER_MODELS). Fail closed rather than
        // fetch bytes nothing can verify.
        if (!m.sha256) { fail("model-unpublished"); return; }
        if (opts.onStateChange) opts.onStateChange("downloading");
        try { console.info("[SV-native] downloading " + modelKey + " <- " + WHISPER_MODEL_HOST + "/" + m.file); } catch (e) {}
        W.downloadModel({ model: modelKey, url: WHISPER_MODEL_HOST + "/" + m.file, sha256: m.sha256 })
          .then(function () { try { console.info("[SV-native] download done " + modelKey); } catch (e) {} begin(); })
          .catch(function (e) { try { console.info("[SV-native] download FAIL " + modelKey + " " + ((e && e.code) || e)); } catch (e2) {} fail((e && e.code) || "model-download-failed"); });
      }
      W.isModelInstalled({ model: modelKey }).then(function (r) {
        if (!current()) return;
        try { console.info("[SV-native] installed=" + !!(r && r.installed) + " model=" + modelKey); } catch (e) {}
        if (r && r.installed) { begin(); return; }
        // Requested model isn't on the device. Rather than block dictation on a fresh ~264MB download
        // (which fails on a weak connection), fall back to an ALREADY-INSTALLED multilingual model:
        // small-q8_0 handles Telugu/Hindi/English + code-switch (the Telugu specialist is only MORE
        // accurate, not required). Only download when no usable model is installed at all.
        var FB = "small-q8_0";
        if (!opts.requireModel && modelKey !== FB && WHISPER_MODELS[FB]) {
          (m.standIn ? W.isModelInstalled({ model: m.standIn }) : Promise.resolve(null)).then(function (sr) {
            if (sr && sr.installed) { FB = m.standIn; return sr; }
            return W.isModelInstalled({ model: FB });
          }).then(function (fr) {
            if (!current()) return;
            if (fr && fr.installed) {
              try { console.info("[SV-native] " + modelKey + " missing -> using installed " + FB); } catch (e) {}
              modelKey = FB; m = WHISPER_MODELS[FB];
              // The caller pinned a language only because of the model it asked for (the Telugu specialist
              // under Auto): on the multilingual fallback, decode the language it really meant.
              if (opts.fallbackLanguage) lang = opts.fallbackLanguage;
              begin();
            } else { startDownload(); }
          }).catch(function () { startDownload(); });
          return;
        }
        startDownload();
      }).catch(function (e) { try { console.info("[SV-native] isModelInstalled FAIL " + ((e && e.code) || e)); } catch (e2) {} fail((e && e.code) || "transcription-failure"); });

      return function () { self.stopWhisper(); };
    },
    // Stop recording and transcribe (final arrives via the whisperFinal event → onFinal).
    stopWhisper: function () { var P = plugins(); var W = P && P.Whisper; try { if (W && W.stopTranscribe) W.stopTranscribe(); } catch (e) {} },
    // CONTINUOUS CAPTURE: transcribe what has been captured so far WITHOUT stopping the mic, so no
    // audio is lost at a chunk seam (the JS stop/re-arm loop drops a few hundred ms per boundary).
    // The segment arrives via the whisperFlush event → onFlush; whisperFinal still fires once, on
    // stopWhisper(). Present only in plugin builds that ship flushTranscribe — see whisperCanFlush().
    flushWhisper: function () { var P = plugins(); var W = P && P.Whisper; try { if (W && W.flushTranscribe) W.flushTranscribe(); } catch (e) {} },
    // Same event, but the phone decides: it hands over the sound up to the last good pause, or nothing yet. Safe to call every second.
    flushWhisperAtPause: function (limits) { var P = plugins(); var W = P && P.Whisper; try { if (W && W.flushAtPause) W.flushAtPause(limits || {}); } catch (e) {} },
    whisperCanFlushAtPause: function () { var P = plugins(); var W = P && P.Whisper; return !!(W && typeof W.flushAtPause === "function"); },
    // Does THIS build's native plugin support flush-without-stopping? False on every older binary,
    // which is why the continuous-capture path stays inert until the app is rebuilt.
    // The uptime clock that timed whisperFinal / whisperFlush events use (ms). Rejects on binaries
    // without clockNow, which is every build before the endoscopy reporting native change.
    whisperClock: function () {
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && typeof W.clockNow === "function")) return Promise.reject(new Error("clock-unavailable"));
      return W.clockNow();
    },
    // Microphones the system offers now: [{ uid, name, type, current }]. [] where the build cannot list them.
    whisperInputs: function () {
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && typeof W.audioInputs === "function")) return Promise.resolve([]);
      return W.audioInputs().then(function (r) { return (r && r.inputs) || []; }).catch(function () { return []; });
    },
    whisperCanFlush: function () { var P = plugins(); var W = P && P.Whisper; return !!(W && typeof W.flushTranscribe === "function"); },
    // Abort with no transcription (release native resources).
    // Bumps the session token too: a session still checking/loading its model must not start the mic later.
    cancelWhisper: function () { this._wToken = (this._wToken || 0) + 1; var P = plugins(); var W = P && P.Whisper; try { if (W && W.cancel) W.cancel(); } catch (e) {} this._removeWhisperSubs(); },
    // Is a Clinical model on the device? Checks the given model, or ALL known models (no arg) so the
    // "Remove model" UI reflects any downloaded weights. → { installed, bytes }.
    whisperModelInstalled: function (model) {
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && W.isModelInstalled)) return Promise.resolve({ installed: false, bytes: 0 });
      var keys = model ? [model] : Object.keys(WHISPER_MODELS);
      return Promise.all(keys.map(function (k) { return W.isModelInstalled({ model: k }).catch(function () { return { installed: false, bytes: 0 }; }); }))
        .then(function (rs) { var any = false, bytes = 0, update = false; rs.forEach(function (r, i) { if (r && r.installed) { any = true; bytes += (r.bytes || 0); if (whisperOutdated(keys[i], r)) update = true; } }); return { installed: any, bytes: bytes, update: update }; });
    },
    // Delete the given Clinical model, or ALL known models (no arg) to fully free the storage.
    // Re-downloads automatically on next Clinical use.
    deleteWhisperModel: function (model) {
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && W.deleteModel)) return Promise.reject(new Error("whisper-unavailable"));
      var keys = model ? [model] : Object.keys(WHISPER_MODELS);
      return Promise.all(keys.map(function (k) { return W.deleteModel({ model: k }).catch(function () {}); }));
    },
    // Pre-download a Clinical model ON DEMAND (Settings dashboard), independent of dictation. Lets the
    // user fetch a tier's weights over Wi-Fi before first use. opts:{onProgress?(0..1)} → Promise.
    downloadWhisperModel: function (model, opts) {
      opts = opts || {};
      var P = plugins(); var W = P && P.Whisper;
      if (!(W && W.downloadModel)) return Promise.reject(new Error("whisper-unavailable"));
      var m = WHISPER_MODELS[model]; if (!m) return Promise.reject(new Error("whisper-unknown-model"));
      // Fails closed: a model whose file is not hosted yet has no pinned sha256, and an unverifiable
      // download must never be attempted (the native side would reject it anyway).
      if (!m.sha256) return Promise.reject(new Error("whisper-model-unpublished"));
      var sub = null;
      if (opts.onProgress) { try { sub = W.addListener("whisperDownloadProgress", function (d) { opts.onProgress(Number(d && d.progress) || 0); }); } catch (e) {} }
      function cleanup() { try { if (sub) { if (sub.remove) sub.remove(); else if (sub.then) sub.then(function (h) { try { h && h.remove && h.remove(); } catch (e) {} }); } } catch (e) {} }
      return W.isModelInstalled({ model: model }).then(function (r) {
        var old = whisperOutdated(model, r);
        if (r && r.installed && !old) { cleanup(); return { installed: true, bytes: r.bytes || 0 }; }
        // The plugin keeps any file it already has, so an outdated one must go first. Never while offline.
        if (old && navigator.onLine === false) throw { code: "model-download-failed" };
        return (old ? W.deleteModel({ model: model }) : Promise.resolve())
          .then(function () { return W.downloadModel({ model: model, url: WHISPER_MODEL_HOST + "/" + m.file, sha256: m.sha256 }); })
          .then(function () { cleanup(); return { installed: true }; });
      }).catch(function (e) { cleanup(); throw new Error((e && e.code) || "model-download-failed"); });
    },
    _wToken: 0,
    _wSubs: null,
    /** True while a Whisper session is live (its listeners are attached until final/error). Edge reads it
     * to stand aside during a decode (Edge-Master-Plan A0.5). */
    whisperBusy: function () { return !!(this._wSubs && this._wSubs.length); },
    _removeWhisperSubs: function () {
      var subs = this._wSubs || []; this._wSubs = [];
      subs.forEach(function (s) { try { if (!s) return; if (typeof s.remove === "function") s.remove(); else if (typeof s.then === "function") s.then(function (h) { try { if (h && h.remove) h.remove(); } catch (e) {} }); } catch (e) {} });
    },

    // ---- Screen orientation. The app is portrait-locked everywhere (native default is
    // set in MainActivity/AppDelegate); the antibiogram grid unlocks rotation so it can be
    // read in landscape, then re-locks on close. Uses the native AppOrientation plugin when
    // present, with a best-effort Web Screen Orientation fallback for plain browsers. ----
    // An iPad is used both ways up and every screen has a sideways layout, so it is never locked.
    _ipad: function () {
      try { return document.documentElement.classList.contains("smd-tablet") && !/Android/i.test(navigator.userAgent || ""); } catch (e) { return false; }
    },
    lockPortrait: function () {
      if (this._ipad()) { this.unlockRotation(); return; }
      var P = plugins();
      try { if (P && P.AppOrientation && P.AppOrientation.lockPortrait) { P.AppOrientation.lockPortrait(); return; } } catch (e) {}
      try { if (screen.orientation && screen.orientation.lock) { var r = screen.orientation.lock("portrait"); if (r && r.catch) r.catch(function () {}); } } catch (e) {}
    },
    unlockRotation: function () {
      var P = plugins();
      try { if (P && P.AppOrientation && P.AppOrientation.unlock) { P.AppOrientation.unlock(); return; } } catch (e) {}
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    }
  };

  // Portrait by default across the app, iPad excepted (belt-and-suspenders for web; native platforms also
  // default to portrait at the Activity/AppDelegate level).
  try { window.SMD_NATIVE.lockPortrait(); } catch (e) {}

  // ---- Native nav hardening: when a syndrome is opened from the Knowledge-Library
  // list (SB.openSyn) and the user then closes the stewardship console, return STRAIGHT
  // to the home shell — never strand them on a lurking Clinical Reasoning overlay.
  // Only the LIST-opened path is forced home; the reasoning→stewardship path is left
  // untouched so "Select diagnosis → back" still returns to the differential. ----
  (function hardenSyndromeNav() {
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      try {
        if (window.SB && typeof SB.openSyn === "function" && !SB.__smdListWrap) {
          SB.__smdListWrap = true;
          var _os = SB.openSyn.bind(SB);
          SB.openSyn = function () { try { window.__smdAspFromList = true; } catch (e) {} return _os.apply(SB, arguments); };
        }
        if (window.ASP && typeof ASP.close === "function" && !ASP.__smdCloseWrap) {
          ASP.__smdCloseWrap = true;
          var _ac = ASP.close.bind(ASP);
          ASP.close = function () {
            var r; try { r = _ac.apply(ASP, arguments); } catch (e) {}
            if (window.__smdAspFromList) {
              window.__smdAspFromList = false;
              try { var dx = document.querySelector(".dx-overlay.on"); if (dx && window.DX && DX.close) DX.close(); } catch (e) {}
              try { if (window.SMD_setUI) SMD_setUI(true); } catch (e) {}
            }
            return r;
          };
        }
      } catch (e) {}
      if (window.SB && SB.__smdListWrap && window.ASP && ASP.__smdCloseWrap) clearInterval(iv);
      if (tries > 80) clearInterval(iv);
    }, 200);
  })();

  // ---- Keyboard guard (native-only safety net): WKWebView pops the iOS keyboard
  // whenever code calls .focus() on a text field with no user intent (e.g. a search
  // box focused right after a screen opens). Blur any text input/textarea that gains
  // focus WITHOUT a real touch on that same field within ~350ms; genuine taps pass
  // through untouched. Covers focus() calls anywhere, including inside minified app.js. ----
  (function () {
    var lastTouchEl = null, lastTouchAt = 0;
    function mark(e) { lastTouchEl = e.target; lastTouchAt = Date.now(); }
    document.addEventListener("touchstart", mark, true);
    document.addEventListener("pointerdown", mark, true);
    document.addEventListener("mousedown", mark, true);
    function isText(el) {
      if (!el || !el.tagName) return false;
      if (el.tagName === "TEXTAREA") return true;
      if (el.tagName !== "INPUT") return false;
      var t = (el.getAttribute("type") || "text").toLowerCase();
      return t === "text" || t === "search" || t === "email" || t === "tel" || t === "url" || t === "number" || t === "password" || t === "";
    }
    document.addEventListener("focusin", function (e) {
      var el = e.target;
      if (!isText(el)) return;
      var recent = (Date.now() - lastTouchAt) < 350;
      var onEl = lastTouchEl && (lastTouchEl === el
        || (el.contains && el.contains(lastTouchEl))
        || (lastTouchEl.contains && lastTouchEl.contains(el)));
      if (recent && onEl) return;          // genuine tap on this field → allow keyboard
      try { el.blur(); } catch (x) {}      // programmatic focus → suppress the keyboard
    }, true);
  })();

  // Splash: launchAutoHide is false (see capacitor.config.json). The native launch layer is an
  // unbranded white bridge; the animated web splash is the first visible StewardMD logo. App scripts
  // are `defer`, so the WebView does not paint the app's own boot splash until they
  // all execute — hiding the native splash before that shows a BLACK unpainted WebView.
  // The KB (~4.8MB) is now lazy-loaded AFTER first paint (see index.html), so the app's
  // own white branded loading splash (#smdBootSplash — logo + wordmark + progress + MaiK)
  // paints quickly. We hand off to it by hiding the native splash as soon as that white
  // splash has painted (DOMContentLoaded + double rAF), so the user sees the branded white
  // splash — not a lingering navy native splash. Backgrounds are white (capacitor.config)
  // so any sub-frame gap is white, not black/navy. 'load' + a timeout are backstops so the
  // native splash can never get stuck even if the app scripts throw.
  var _splashHidden = false;
  function hideNativeSplash() {
    if (_splashHidden) return;
    _splashHidden = true;
    // index.html's boot script already handed over at first paint (splash shown, haptics queued, native splash
    // hidden). Hide again as a no-op backstop, but do not restart the clock or the haptics.
    if (window.__smdNativeHandoff) { try { var P0 = window.Capacitor && window.Capacitor.Plugins; if (P0 && P0.SplashScreen) P0.SplashScreen.hide(); } catch (e) { /* no-op */ } return; }
    // The animated web splash becomes visible NOW: its motion and three-second total start here.
    try { window.__smdSplashShownAt = Date.now(); } catch (e) { /* no-op */ }
    try { var S = document.getElementById("smdBootSplash"); if (S) S.classList.add("sbs-visible"); } catch (e) { /* no-op */ }
    // The logo intro's haptics (owner 2026-12-01: "StewardMD startup logo matching the content, strong, premium"):
    // a tick as each of the three strokes starts (index.html sbsLogoTrace delays 0 / .468 / .936 s), a heavy thud as
    // the mark fills (sbsLogoFill ends at 1.19 s) and a success as the trace completes (1.56 s). Not on the fast
    // path (sbs-fast: no logo motion). haptics.js loads deferred, so each beat looks it up when it fires.
    try {
      var SB = document.getElementById("smdBootSplash");
      if (SB && !SB.classList.contains("sbs-fast") && !SB.classList.contains("sbs-held")) [[0, "light"], [468, "light"], [936, "medium"], [1190, "heavy"], [1260, "heavy"], [1560, "success"]].forEach(function (b) {
        setTimeout(function () { try { var H = window.SMD_HAPTICS; if (H && H[b[1]] && !document.hidden) H[b[1]](); } catch (e) { /* no-op */ } }, b[0]);
      });
    } catch (e) { /* no-op */ }
    try {
      var P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.SplashScreen) P.SplashScreen.hide();
      if (P && P.SmdDevice && P.SmdDevice.launchLogo) { var rl = P.SmdDevice.launchLogo({ up: false }); if (rl && rl.catch) rl.catch(function () {}); }
    } catch (e) { /* no-op */ }
  }
  // Hand off from the native splash as soon as #smdBootSplash has painted (double rAF from index.html)
  // or on DOMContentLoaded/load. This avoids sitting behind the native splash for 4s while hundreds of
  // deferred scripts and images finish downloading.
  if (window.__smdBootPainted) {
    hideNativeSplash();
  } else {
    window.addEventListener("smd-boot-painted", hideNativeSplash, { once: true });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        requestAnimationFrame(function () { requestAnimationFrame(hideNativeSplash); });
      }, { once: true });
    } else {
      requestAnimationFrame(function () { requestAnimationFrame(hideNativeSplash); });
    }
    window.addEventListener("load", hideNativeSplash, { once: true });
    setTimeout(hideNativeSplash, 1200);
  }

  function absolutize(u) {
    // Only rewrite root-relative API paths; leave everything else (assets, absolute URLs) as-is.
    return (typeof u === "string" && u.charAt(0) === "/" && u.lastIndexOf("/api/", 0) === 0)
      ? API_ORIGIN + u : u;
  }

  // ---- Native /api transport. CapacitorHttp's fetch AUTO-patch proved unreliable here
  // (patch-ordering vs. our wrapper) — relative "/api/*" calls leaked out as browser
  // CROSS-ORIGIN requests to stewardmd.in and died on the CORS preflight (the server
  // sends no CORS headers) → "Server not reachable" for GHIS login, MaiK AI/web-research,
  // and ICU vision. Fix: for /api/* on native, call the CapacitorHttp plugin EXPLICITLY
  // (a real native request, no CORS) and adapt the result into a fetch Response. Works
  // regardless of the `enabled` flag or patch order. Everything else passes through. ----
  function capHttp() {
    return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp) || window.CapacitorHttp || null;
  }
  /* CapacitorHttp returns a binary body (responseType arraybuffer|blob) as base64. */
  function base64ToBytes(b64) {
    var bin = atob(String(b64 || "")), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToBase64(u8) {
    var s = "";
    for (var i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(s);
  }
  function headersToObj(h) {
    var o = {};
    try {
      if (!h) return o;
      if (typeof h.forEach === "function" && !Array.isArray(h)) h.forEach(function (v, k) { o[k] = v; });
      else if (Array.isArray(h)) h.forEach(function (p) { o[p[0]] = p[1]; });
      else for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k)) o[k] = h[k];
    } catch (e) {}
    return o;
  }
  /* The error class worth retrying: the device lost DNS or the route, not "the server said no".
   * Matched on the message because CapacitorHttp surfaces the Java exception text verbatim. */
  function isNetworkLost(e) {
    var m = String((e && (e.message || e.errorMessage)) || e || "");
    return /Unable to resolve host|No address associated with hostname|UnknownHostException|Failed to connect|Network is unreachable|ECONNRESET|Software caused connection abort|Failed to fetch/i.test(m);
  }
  function netLostError() {
    var e = new Error("The app lost its network connection. Close and reopen StewardMD, then try again.");
    e.code = "network_lost";
    return e;
  }

  function nativeApiFetch(url, init) {
    var Http = capHttp();
    if (!Http || !Http.request) return null;          // signal caller to fall back
    init = init || {};
    var headers = headersToObj(init.headers);
    // Native-app marker for the site access gate. This is LOAD-BEARING, not inert: functions/api/ai,
    // functions/api/fundx and functions/api/kardiox all check it against env.APP_GATE_KEY, and that
    // secret has been provisioned in prod since 2026-08-16 — so an empty-Origin native call that
    // omits this header is now REJECTED. Keep it in sync with the Cloudflare secret; changing one
    // without the other locks the native app out of /api/*. It ships INSIDE the app bundle only.
    // It is an app-POSSESSION signal, not per-user auth: it is extractable from the IPA/APK, so it
    // bounds casual abuse only — per-user quota and the _usage.js breaker are the real controls.
    headers["X-SMD-App"] = "smdapp_ddc578ad04b399a332e53e04706433d96803e91c2d373b7d";
    var ct = ""; for (var k in headers) if (k.toLowerCase() === "content-type") ct = String(headers[k]);
    var data = init.body;
    // CapacitorHttp wants string or JSON object on iOS; hand JSON bodies as objects so it encodes them.
    if (typeof data === "string" && /json/i.test(ct)) { try { data = JSON.parse(data); } catch (e) {} }
    /* Binary responses (a PDF, an image): ask CapacitorHttp for arraybuffer/blob so the bytes come
     * back base64. The default "text" would UTF-8 decode a PDF and corrupt it. */
    var rtype = String(init.responseType || "");
    var binary = (rtype === "arraybuffer" || rtype === "blob");
    var reqOpts = {
      url: url, method: (init.method || "GET").toUpperCase(),
      headers: headers, data: data, connectTimeout: 30000,
      readTimeout: (function () {
        var rt = (init.readTimeout > 0 ? init.readTimeout : 0) || (init.timeout > 0 ? init.timeout : 0);
        return rt > 0 ? Math.min(rt, 180000) : 30000;
      }())
    };
    if (binary) reqOpts.responseType = rtype;
    /* NETWORK RECOVERY AFTER SLEEP.
     *
     * Measured on a Pixel 9, 2026-08-26: after the phone slept, EVERY CapacitorHttp request failed
     * with `Unable to resolve host "stewardmd.in": No address associated with hostname` while the OS
     * itself pinged the same host in 67ms. It stayed broken until the app was force-restarted, and
     * came back the next time the device slept. Nothing told the user - a surgeon tapped "write to
     * the hospital record", the note was signed, and the send died silently on DNS.
     *
     * The native client (OkHttp) is holding a resolver/connection pool bound to a network that went
     * away. So on that specific error class: retry once on a fresh native request, then fall back to
     * the WebView's own stack, which has a separate resolver. If both fail, reject with something a
     * clinician can act on rather than "Failed to fetch".
     *
     * Only the FAILURE path pays for any of this; a healthy request is unchanged. */
    return Http.request(reqOpts).catch(function (err) {
      if (!isNetworkLost(err)) throw err;
      return new Promise(function (r) { setTimeout(r, 600); }).then(function () {
        return Http.request(reqOpts).catch(function (err2) {
          if (!isNetworkLost(err2)) throw err2;
          var web = (typeof window.CapacitorWebFetch === "function") ? window.CapacitorWebFetch : null;
          if (!web) throw netLostError();
          // Shape the web response like a CapacitorHttp one so the mapper below is untouched.
          return web(url, { method: reqOpts.method, headers: headers, body: init.body })
            .then(function (wr) {
              var wh = {}; try { wr.headers.forEach(function (v, k) { wh[k] = v; }); } catch (e) {}
              if (binary) {
                return wr.arrayBuffer().then(function (ab) {
                  return { status: wr.status, data: bytesToBase64(new Uint8Array(ab)), headers: wh };
                });
              }
              return wr.text().then(function (t) { return { status: wr.status, data: t, headers: wh }; });
            })
            .catch(function () { throw netLostError(); });
        });
      });
    }).then(function (res) {
      var body = res && res.data;
      var rh = headersToObj(res && res.headers), hasCT = false, ctVal = "";
      for (var kk in rh) if (kk.toLowerCase() === "content-type") { hasCT = true; ctVal = String(rh[kk] || "").toLowerCase(); }
      if (!hasCT) rh["Content-Type"] = (res && typeof res.data === "object") ? "application/json" : "text/plain";
      /* base64 -> bytes, so the caller's res.arrayBuffer()/res.blob() is the file itself. A text-ish
       * body (an HTML/plain error page, which is not base64 and would decode to junk) stays text. */
      if (binary && typeof body === "string" && !/json|text\/|html|xml/.test(ctVal)) {
        try { return new Response(base64ToBytes(body), { status: (res && res.status) || 0, headers: rh }); } catch (e) {}
      }
      if (body != null && typeof body !== "string") { try { body = JSON.stringify(body); } catch (e) { body = String(body); } }
      return new Response(body == null ? "" : body, { status: (res && res.status) || 0, headers: rh });
    });
  }
  if (typeof window.fetch === "function") {
    // The DEFAULT fetch stays CapacitorHttp-patched (native) — so ALL cross-origin app traffic
    // (push POSTs to https://stewardmd.in/api/*, models.stewardmd.in, …) keeps its auto-patched
    // no-CORS behavior. Two carve-outs layer over it:
    //   (1) /api/* (relative, or the absolute drug/index worker api.stewardmd.in) → the CapacitorHttp
    //       PLUGIN explicitly (a real native request, no CORS); relative paths are absolutized.
    //   (2) firestore.googleapis.com on ANDROID → the PRISTINE native fetch. CapacitorHttp auto-patches
    //       window.fetch, and on the Android WebView that patched fetch breaks Firestore's WebChannel
    //       transport — every read fails `unavailable` (verified live via CDP) → ICU group mode never
    //       loads its shared units. CapacitorHttp stashes the original browser fetch as
    //       window.CapacitorWebFetch; Firestore reaches the server natively over it (like the web PWA).
    //       MUST be in place before Firestore starts (it captures its transport at start); native-bridge
    //       runs at boot, ahead of the first read. Scoped to Firestore ONLY so nothing else regresses
    //       (a broad "native fetch for all non-/api" broke push to stewardmd.in/api — CORS-blocked).
    // iOS/web are unchanged throughout (WKWebView tolerates the patch).
    var patchedFetch = window.fetch.bind(window);
    var _plat = ""; try { _plat = (window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || ""; } catch (e) {}
    var _nativeFetch = (typeof window.CapacitorWebFetch === "function") ? window.CapacitorWebFetch.bind(window) : patchedFetch;
    window.fetch = function (input, init) {
      try {
        var url = (typeof input === "string") ? input : (input && typeof input === "object" ? input.url : null);
        if (typeof url === "string") {
          var abs = null;
          if (url.charAt(0) === "/" && url.lastIndexOf("/api/", 0) === 0) abs = API_ORIGIN + url;
          else if (url.lastIndexOf("https://api.stewardmd.in", 0) === 0 || url.lastIndexOf("http://api.stewardmd.in", 0) === 0) abs = url;
          if (abs) {
            var merged = init || (input && typeof input === "object" ? { method: input.method, headers: input.headers } : {});
            var r = nativeApiFetch(abs, merged);
            if (r) return r;                              // native request in flight
            return patchedFetch(abs, init);               // fallback: at least absolutized
          }
          // Firestore transport (Android AND iOS): bypass the broken CapacitorHttp patch via the
          // pristine native fetch. On iOS too — verified live via Safari Web Inspector on a fresh
          // sign-in: the patched fetch routes Firestore's Listen channel through
          // capacitor://localhost/_capacitor_http_interceptor_ and it FAILS "due to access control
          // checks", so Firestore retry-storms (endless 15-30s channel requests), saturating the
          // native HTTP bridge and STARVING the /api/ai calls (MaiK/scan) and ICU — the "took too
          // long" hang for freshly-signed-in accounts (warm accounts are cached so they escape it).
          if ((_plat === "android" || _plat === "ios") && url.lastIndexOf("https://firestore.googleapis.com", 0) === 0) return _nativeFetch(input, init);
        }
      } catch (e) { /* fall through */ }
      return patchedFetch(input, init);
    };
  }

  // XMLHttpRequest — the XHR TWIN of the Firestore fetch bug fixed above (#547). Firestore's realtime
  // "Listen" channel uses XHR (WebChannel long-poll, TYPE=xmlhttp — the app sets
  // experimentalForceLongPolling on native, the most firewall-tolerant transport). CapacitorHttp patches
  // XHR too, and its patched XHR MANGLES that long-poll → HTTP 400 → "WebChannelConnection RPC 'Listen'
  // stream transport errored" → endless retry storm → the ICU group board is stuck "Connecting to your
  // shared units…" and never loads (verified live via Safari Web Inspector on iOS: repeated 400s on
  // firestore.googleapis.com/…/Listen/channel?…&TYPE=xmlhttp). The app itself makes NO direct XHR calls
  // (all /api traffic goes through the fetch path above), so Firestore is the ONLY XHR consumer — route
  // XHR through a PRISTINE, un-CapacitorHttp-patched XMLHttpRequest taken from a detached iframe
  // (CapacitorHttp only patches the TOP window's XHR), so Firestore reaches firestore.googleapis.com
  // natively over CORS exactly like the web PWA (which works). Native only; web/PWA keep the platform XHR.
  (function () {
    var _platX = ""; try { _platX = (window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || ""; } catch (e) {}
    var Base = window.XMLHttpRequest;
    if (_platX === "android" || _platX === "ios") {
      try {
        var _xf = document.createElement("iframe");
        _xf.setAttribute("aria-hidden", "true");
        _xf.style.cssText = "display:none!important;width:0;height:0;border:0;position:absolute;left:-9999px";
        (document.body || document.documentElement).appendChild(_xf);   // MUST stay attached — contentWindow (and its XHR) dies if removed
        var P = _xf.contentWindow && _xf.contentWindow.XMLHttpRequest;
        if (P && P.prototype && P.prototype.open) Base = P;             // pristine class, unpatched by CapacitorHttp
      } catch (e) { /* fall back to the platform XHR */ }
    }
    if (Base && Base.prototype && Base.prototype.open) {
      var baseOpen = Base.prototype.open;
      Base.prototype.open = function (method, url) {
        try { if (typeof url === "string") arguments[1] = absolutize(url); } catch (e) {}
        return baseOpen.apply(this, arguments);
      };
      if (Base !== window.XMLHttpRequest) window.XMLHttpRequest = Base;  // Firestore reads window.XMLHttpRequest when it opens each channel
    }
  })();

  // ── Universal Links (iOS) / App Links (Android) → invite join ──────────────────────────────
  // A universal link that opens the app delivers the URL NATIVELY via the @capacitor/app plugin —
  // the WebView still loads its own start URL, so the ?icujoin= never lands in location. Forward any
  // invite URL (cold-launch getLaunchUrl + warm appUrlOpen) into the web join flow. Requires the
  // "Associated Domains" capability (applinks:stewardmd.in) on the app + the hosted AASA/assetlinks.
  (function () {
    var P = plugins(); if (!P || !P.App) return;
    function feed(u) {
      if (!u || String(u).indexOf("icujoin=") < 0 && String(u).indexOf("/i/") < 0) return;
      var tries = 0;
      (function go() {
        if (window.ICU && ICU.handleJoinUrl) { try { ICU.handleJoinUrl(u); } catch (e) {} return; }
        if (tries++ < 40) setTimeout(go, 250);   // wait for icu.js to load on a cold launch
      })();
    }
    // Widget taps + Control Center controls deep-link via stewardmd://<route>. Route to the matching
    // in-app screen (retries while home.js/icu.js finish loading on a cold launch). codeblue opens the
    // native Command Center directly (same as the Code Blue push tap).
    function routeDeepLink(u) {
      var s = String(u || ""); if (s.indexOf("stewardmd://") !== 0) return;
      var route = s.replace("stewardmd://", "").replace(/[/?#].*$/, "").toLowerCase();
      // stewardmd://prep/Q-8K3-M7T-X26: a shared PrepNucleus question or lesson ID (prep-ids.js checks it).
      var idm = /^stewardmd:\/\/prep\/([A-Za-z0-9-]{10,24})(?:[/?#]|$)/.exec(s), ropts = idm ? { id: idm[1] } : undefined;
      // stewardmd://kardia/<kind>/<id>: a stable Kardia link (kardia-links.js owns the
      // scheme; kardia.js openDeep lands on that exact item). Additive: prep parsing above is untouched.
      var km = /^stewardmd:\/\/kardia\/([A-Za-z]+)\/([A-Za-z0-9_.\-]{1,64})(?:[/?#].*)?$/.exec(s);
      if (km && !ropts) ropts = { deep: { kind: km[1].toLowerCase(), id: km[2] } };
      var cm = /^stewardmd:\/\/calculators\/([A-Za-z0-9_.\-]{1,64})(?:[/?#].*)?$/.exec(s);
      if (cm && !ropts) ropts = { id: cm[1] };
      var tries = 0;
      (function go() {
        if (route === "codeblue") {
          var P2 = plugins(); var cbp = P2 && P2.WatchBridge;
          if (cbp && cbp.openCodeBlue) { try { cbp.openCodeBlue(window.SMD_WATCH_CHART ? window.SMD_WATCH_CHART() : {}).catch(function () {}); } catch (e) {} return; }
        }
        if (window.SMD_openRoute) { try { window.SMD_openRoute(route, ropts); } catch (e) {} return; }
        if (tries++ < 40) setTimeout(go, 250);
      })();
    }
    // Patient scan deep links: https://stewardmd.in/opd?uid=... or ?scan=... or ?stewardid=...
    function routePatientScan(u) {
      if (!u) return;
      var str = String(u);
      var m = /[?&](uid|scan|stewardid|mrn|patientid)=([^&#]*)/i.exec(str);
      if (!m) return;
      var id = "";
      try { id = decodeURIComponent(m[2]).trim(); } catch (e) { id = String(m[2] || "").trim(); }
      if (!id) return;
      var tries = 0;
      (function go() {
        if (window.SMD_handleScanUid) { try { window.SMD_handleScanUid(id); } catch (e) {} return; }
        if (window.onNfcUhid) { try { window.onNfcUhid(id); } catch (e) {} return; }
        if (window.handleScannedUid) { try { window.handleScannedUid(id); } catch (e) {} return; }
        if (tries++ < 40) setTimeout(go, 250);
      })();
    }
    // Colleague invite: https://stewardmd.in/add/SMD-XXXXXX (or stewardmd://add/SMD-XXXXXX) opens
    // Colleagues on "Add this colleague?" (kits-share.js). Only the doctor's own ID is in the link.
    function routeColleagueAdd(u) {
      var m = /^(?:https:\/\/(?:www\.)?stewardmd\.in\/|stewardmd:\/\/)add\/((?:SMD-)?[A-Za-z0-9]{6})(?:[/?#]|$)/i.exec(String(u || ""));
      if (!m) return;
      var tries = 0;
      (function go() {
        if (window.SMD_SHARE && SMD_SHARE.openAdd) { try { SMD_SHARE.openAdd(m[1]); } catch (e) {} return; }
        if (tries++ < 40) setTimeout(go, 250);
      })();
    }
    try { P.App.getLaunchUrl().then(function (r) { if (r && r.url) { feed(r.url); routeDeepLink(r.url); routePatientScan(r.url); routeColleagueAdd(r.url); } }).catch(function () {}); } catch (e) {}
    try { P.App.addListener("appUrlOpen", function (d) { if (d && d.url) { feed(d.url); routeDeepLink(d.url); routePatientScan(d.url); routeColleagueAdd(d.url); } }); } catch (e) {}
    /* RE-WARM THE NATIVE RESOLVER ON RESUME.
     *
     * The sleep/wake DNS failure above is recoverable, but only after something has already failed -
     * and the thing that fails is whatever the clinician just tapped. Firing one cheap request when
     * the app comes back to the foreground moves that first failure off the critical path: by the
     * time they tap "write to the hospital record", OkHttp has already been made to re-resolve.
     *
     * Deliberately fire-and-forget and unauthenticated: it exists to make the stack reconnect, not
     * to fetch anything. Its response, success or failure, is ignored. */
    try {
      P.App.addListener("appStateChange", function (st) {
        if (!st || !st.isActive) return;
        try {
          var H = capHttp();
          if (H && H.request) {
            H.request({ url: API_ORIGIN + "/api/ghis/warm", method: "GET",
                        connectTimeout: 8000, readTimeout: 8000 })
             .catch(function () {});   // a 404 warms the resolver exactly as well as a 200
          }
        } catch (e) {}
      });
    } catch (e) {}
  })();
})();
