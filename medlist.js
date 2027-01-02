/* StewardMD — Medication list builder. Exposes window.MEDLIST.
   Deterministic parsing only (no AI). Keeps original text until the clinician
   confirms an uncertain drug mapping. */
(function () {
  "use strict";
  var FORM_PREFIX = { t: "tablet", tab: "tablet", tabs: "tablet", cap: "capsule", caps: "capsule",
    inj: "injection", syp: "syrup", syr: "syrup", susp: "suspension", drop: "drops", oint: "ointment",
    neb: "nebulisation", inh: "inhaler" };
  // Full formulation words that hospital feeds (e.g. GHIS) append/prepend — stripped
  // from the drug name wherever they appear so "PARACETAMOL-650MG TABLET" resolves to
  // "paracetamol". (inh/neb are also routes and handled there first.)
  var FORM_WORD = { tablet: "tablet", tablets: "tablet", tab: "tablet", tabs: "tablet",
    capsule: "capsule", capsules: "capsule", cap: "capsule", caps: "capsule",
    injection: "injection", injections: "injection", inj: "injection", vial: "injection",
    vials: "injection", ampoule: "injection", ampule: "injection", amp: "injection", infusion: "injection",
    syrup: "syrup", syp: "syrup", syr: "syrup", suspension: "suspension", susp: "suspension",
    solution: "solution", soln: "solution", elixir: "syrup", drop: "drops", drops: "drops",
    ointment: "ointment", oint: "ointment", cream: "cream", gel: "gel", lotion: "lotion",
    nebulisation: "nebulisation", nebuliser: "nebulisation", respule: "nebulisation",
    inhaler: "inhaler", rotacap: "inhaler", rotacaps: "inhaler", mdi: "inhaler",
    sachet: "sachet", powder: "powder", granules: "powder", suppository: "suppository", pessary: "pessary" };
  var ROUTES = { iv: "IV", po: "PO", oral: "PO", im: "IM", sc: "SC", sl: "SL", pr: "PR",
    inh: "INH", neb: "NEB", top: "TOP", topical: "TOP", ng: "NG" };
  var FREQ = { od: "OD", bd: "BD", bid: "BD", tds: "TDS", tid: "TDS", qid: "QID", qds: "QID",
    hs: "HS", sos: "SOS", stat: "STAT", "q6h": "Q6H", "q8h": "Q8H", "q12h": "Q12H", qd: "OD",
    morning: "OD", night: "HS", "once daily": "OD", "twice daily": "BD" };
  var UNIT_RE = /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?|%)(?![a-z])/i;
  var BARE_NUM_RE = /\b(\d+(?:\.\d+)?)\b/;

  /* The brand->generic map lives in brand-generics.js now, and these eight seeds were merged into
   * it. There used to be two maps - these, and a 199-entry one inlined in app.js search - which is
   * how "Amoxiclav" stayed unknown to the classifier while the other map knew its siblings. Two
   * copies drift, and the copy that drifts is the one that misclassifies a drug.
   *
   * Same lookup shape as before, returning the "a + b" string this file has always used, so
   * brandCandidates() below is unchanged. */
  function brandSeed(n) {
    try {
      var B = (typeof window !== "undefined" && window.SMD_BRANDS) ||
              (typeof require === "function" ? require("./brand-generics.js") : null);
      var g = (B && B.generics) ? B.generics(n) : [];
      return g.length ? g.join(" + ") : "";
    } catch (e) { return ""; }
  }
  function brandCandidates(name) {
    if (!name) return [];
    var n = name.toLowerCase().trim(), out = [];
    // BRAND_SEED is checked/listed before formulary hits intentionally — seed precedence
    // is deliberate (fast, hand-curated matches take priority), not a bug.
    var seeded = brandSeed(n);
    if (seeded) out.push({ brand: name, generic: seeded });
    // formulary aliases (window.MEDDRUGS: {generic, brands:[...]})
    try {
      // MEDDRUGS is a facade object ({match, findByName, ..., _list}), not an array —
      // the actual drug array lives at MEDDRUGS._list.
      ((window.MEDDRUGS && window.MEDDRUGS._list) || []).forEach(function (d) {
        if ((d.brands || []).some(function (b) { return b.toLowerCase() === n; }))
          out.push({ brand: name, generic: d.generic.toLowerCase() });
      });
    } catch (_) {}
    // interaction pipeline brand/synonym map (INTERACTION_RULES.brands: brand -> generic),
    // e.g. viagra->sildenafil, gtn/ntg->nitroglycerin, adalat->nifedipine.
    try {
      var br = window.INTERACTION_RULES && window.INTERACTION_RULES.brands;
      if (br && Object.prototype.hasOwnProperty.call(br, n)) out.push({ brand: name, generic: String(br[n]).toLowerCase() });
    } catch (_) {}
    // dedupe by generic
    var seen = {}; return out.filter(function (c) { if (seen[c.generic]) return false; seen[c.generic] = 1; return true; });
  }
  function isKnownGeneric(n) {
    n = (n || "").toLowerCase();
    // Known = the non-antibiotic formulary (MEDDRUGS._list) UNION every generic the
    // interaction engine understands (INTERACTION_RULES.drugClasses). The union matters:
    // antibiotics such as levofloxacin live only in the ruleset, so without this they'd
    // stay unresolved and be silently skipped by the interaction checker.
    try { if (((window.MEDDRUGS && window.MEDDRUGS._list) || []).some(function (d) { return d.generic.toLowerCase() === n; })) return true; } catch (_) {}
    try { var dc = window.INTERACTION_RULES && window.INTERACTION_RULES.drugClasses;
      if (dc && Object.prototype.hasOwnProperty.call(dc, n)) return true; } catch (_) {}
    // Full generic vocabulary emitted by the interaction pipeline (INTERACTION_RULES.generics)
    // — includes drugs auto-classified from RxClass (e.g. sildenafil, nitrates, dihydropyridines)
    // not present in the dose formularies. Without this they'd stay unresolved and be skipped.
    try { var gl = window.INTERACTION_RULES && window.INTERACTION_RULES.generics;
      if (gl && gl.indexOf && gl.indexOf(n) !== -1) return true; } catch (_) {}
    // Antibiotic stewardship formulary (amoxicillin, ceftriaxone, meropenem, …) lives in
    // ASP_DRUGS, keyed by generic — include it so ward antibiotics are recognised too.
    try { if (window.ASP_DRUGS && Object.prototype.hasOwnProperty.call(window.ASP_DRUGS, n)) return true; } catch (_) {}
    return false;
  }
  // The known-GENERIC vocabulary (brands excluded so a fuzzy hit is always a real generic), built
  // once from every source isKnownGeneric() consults. Feeds the OCR/handwriting fuzzy fallback.
  var _genericVocab = null;
  function knownGenericVocab() {
    if (_genericVocab) return _genericVocab;
    var set = {};
    try { ((window.MEDDRUGS && window.MEDDRUGS._list) || []).forEach(function (d) { if (d.generic) set[String(d.generic).toLowerCase()] = 1; }); } catch (_) {}
    try { var gl = window.INTERACTION_RULES && window.INTERACTION_RULES.generics; if (gl && gl.forEach) gl.forEach(function (g) { if (g) set[String(g).toLowerCase()] = 1; }); } catch (_) {}
    try { var dc = window.INTERACTION_RULES && window.INTERACTION_RULES.drugClasses; if (dc) Object.keys(dc).forEach(function (k) { set[k.toLowerCase()] = 1; }); } catch (_) {}
    try { if (window.ASP_DRUGS) Object.keys(window.ASP_DRUGS).forEach(function (k) { set[k.toLowerCase()] = 1; }); } catch (_) {}
    _genericVocab = Object.keys(set);
    return _genericVocab;
  }
  function resolveGeneric(out) {
    var n = out.name;
    if (!n) { out.confidence = "low"; return out; }
    if (isKnownGeneric(n)) { out.generic = n.toLowerCase(); out.confidence = "high"; return out; }
    var cands = brandCandidates(n);
    if (cands.length === 1) {
      // Combination products must require clinician confirmation, not auto-map.
      if (cands[0].generic.indexOf(" + ") !== -1) {
        out.generic = null; out.confidence = "medium"; out.candidates = cands; return out;
      }
      out.generic = cands[0].generic; out.confidence = "high"; out.candidates = cands; return out;
    }
    if (cands.length > 1) { out.generic = null; out.confidence = "medium"; out.candidates = cands; return out; }
    // Exact + brand both failed → conservative FUZZY match against known generics for OCR/handwriting
    // near-misses ("atorvastain" -> atorvastatin, "clarithomycin" -> clarithromycin). MEDIUM confidence
    // + flagged fuzzy so the review screen shows it for clinician confirmation — never auto-committed.
    try {
      if (window.DrugFuzzy && window.DrugFuzzy.bestGenericMatch) {
        var fz = window.DrugFuzzy.bestGenericMatch(n, knownGenericVocab());
        if (fz && fz.generic) {
          out.generic = null;
          out.confidence = "medium"; out.fuzzy = true;
          out.candidates = [{ generic: String(fz.generic).toLowerCase(), fuzzy: true }];
          return out;
        }
      }
    } catch (_) {}
    // unknown: keep raw, low confidence, no silent mapping
    out.generic = null; out.confidence = "low"; out.candidates = [];
    return out;
  }

  function tokens(s) { return s.toLowerCase().replace(/[.,]/g, " ").split(/\s+/).filter(Boolean); }

  function parseEntry(text) {
    var raw = (text || "").trim();
    var out = { raw: raw, name: null, generic: null, strength: null, unit: null, form: null,
      route: null, freq: null, freqText: null, confidence: "low", candidates: [] };
    if (!raw) return out;
    // Un-glue hospital-feed formats: "PARACETAMOL-650MG" / "AMOXICILLIN-500" -> separate
    // the name from its strength (leave name-name hyphens like "co-trimoxazole" intact).
    var norm = raw.replace(/([a-z])-(?=\d)/gi, "$1 ");
    var toks = tokens(norm), rest = [];
    // form prefix (first token)
    if (toks.length && FORM_PREFIX[toks[0]]) { out.form = FORM_PREFIX[toks[0]]; toks = toks.slice(1); }
    // strength (with unit if present; falls back to a bare number, e.g. "metformin 500 bd")
    var m = norm.match(UNIT_RE);
    if (m) { out.strength = parseFloat(m[1]); out.unit = m[2].toLowerCase().replace(/s$/, ""); }
    else { var bm = norm.match(BARE_NUM_RE); if (bm) out.strength = parseFloat(bm[1]); }
    // route + freq + form words + strip numerics/units; remaining tokens = drug name
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i];
      if (ROUTES[tk]) { out.route = ROUTES[tk]; continue; }
      if (FREQ[tk]) { out.freq = FREQ[tk]; out.freqText = tk; continue; }
      if (FORM_WORD[tk]) { out.form = out.form || FORM_WORD[tk]; continue; }
      if (/^\d/.test(tk) || /^(mg|mcg|g|ml|iu|units?|%)$/.test(tk)) continue;
      rest.push(tk);
    }
    out.name = rest.join(" ").trim() || null;
    // form from injection route default
    if (!out.form && out.route === "IV") out.form = "injection";
    resolveGeneric(out);
    return out;
  }

  function parsePasted(text) {
    return (text || "").split(/\r?\n/)
      .map(function (l) { return l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim(); })
      .filter(Boolean)
      .map(parseEntry);
  }

  // --- Medication list state (add/remove/undo/clear), session-scoped. ---
  var _list = [], _lastRemoved = null, _seq = 1;
  function _persist() { try { sessionStorage.setItem("smd_medlist", JSON.stringify(_list)); } catch (_) {} }
  function _load() { try { _list = JSON.parse(sessionStorage.getItem("smd_medlist") || "[]") || []; } catch (_) { _list = []; } }
  function add(entry, source) {
    var id = "m" + (_seq++) + "_" + Date.now();
    var med = Object.assign({ id: id, brand: null, indication: null, startDate: null, source: source || "manual" }, entry);
    _list.push(med); _persist(); return id;
  }
  function remove(id) { var i = _list.findIndex(function (m) { return m.id === id; }); if (i >= 0) { _lastRemoved = { med: _list[i], i: i }; _list.splice(i, 1); _persist(); } }
  function undoRemove() { if (_lastRemoved) { _list.splice(_lastRemoved.i, 0, _lastRemoved.med); _lastRemoved = null; _persist(); } }
  function clearAll() { _list = []; _lastRemoved = null; _persist(); }
  function getList() { return _list.slice(); }
  // Reduce ONE active-ingredient token to its bare name so product/composition
  // strings from the Drug Index (e.g. "Sildenafil (50mg)", "Sildenafil 20 mg tablet")
  // collapse to the same clinical ingredient ("sildenafil"). Strips parenthetical
  // groups, strength+unit tokens, and standalone formulation words. Salt forms
  // (e.g. "sildenafil citrate") are intentionally left intact.
  function normIngredient(token) {
    var s = String(token || "").toLowerCase();
    s = s.replace(/\([^)]*\)/g, " ");                                                      // "(50mg)", "(30 mg)"
    s = s.replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|kg|ml|l|iu|units?|meq|mmol|%)\b/g, " "); // "50mg", "20 mg", "5 %"
    var words = s.split(/[^a-z0-9'.-]+/).filter(function (w) { return w && !FORM_WORD[w]; });
    return words.join(" ").replace(/\s+/g, " ").trim();
  }
  function getIngredients(genericStr) {
    if (!genericStr || typeof genericStr !== "string") return [];
    return genericStr.split(/\s*\+\s*|\s+\/\s+/).map(normIngredient).filter(Boolean);   // same split as interactions.js
  }
  // Canonical clinical generic for storage/display: the normalised active
  // ingredient(s), joined in composition order. Returns null when nothing survives
  // (so the caller can fall back to the raw label rather than store an empty string).
  function cleanGeneric(genericStr) {
    var ings = getIngredients(genericStr);
    return ings.length ? ings.join(" + ") : null;
  }
  function getClinicalKey(genericStr) {
    var ingredients = getIngredients(genericStr);
    if (ingredients.length === 0) return "";
    return ingredients.slice().sort().join("|");
  }
  function getClinicalList(list) {
    var grouped = {};
    var orderedKeys = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var key = m.generic ? getClinicalKey(m.generic) : m.id;
      if (!grouped[key]) {
        grouped[key] = {
          clinicalKey: key,
          generic: m.generic || null,
          name: m.name || null,
          raw: m.raw || null,
          source: m.source || "manual",
          confidence: m.confidence || null,
          products: []
        };
        orderedKeys.push(key);
      }
      grouped[key].products.push(m);
    }
    return orderedKeys.map(function (k) { return grouped[k]; });
  }
  _load();

  // --- Drug Index search (worker API) ---
  function brandSearch(q) {
    if (!window.MEDAPI || !window.MEDAPI.searchBrands) return Promise.reject(new Error("Catalogue unavailable"));
    return window.MEDAPI.searchBrands(q, 25).then(function (j) {
      if (!j || j.unavailable) throw new Error("Catalogue unavailable");
      return (j.results || []).map(function (r) {
        return { brand: r.brand, generic: cleanGeneric(r.composition), form: r.form };
      });
    });
  }

  /* ================= PRESCRIPTION / CASE-SHEET SCAN (photo / PDF) ============
   * Pipeline (MIRRORS icu.js report-import): file/camera image or PDF →
   * CLIENT-SIDE compress/resize to a JPEG under a byte cap (never send a raw
   * multi-MB file; canvas re-encode also strips EXIF) → scanExtract() POSTs the
   * compressed image to /api/ai/vision {kind:"medication_list"} → candidate rows
   * → clinician REVIEW (editable, confidence-flagged, include/exclude) → confirm
   * → add to MEDLIST with source "scan". OCR is CANDIDATE extraction only; the
   * clinician confirms each row. Nothing is auto-added; the raw image is dropped
   * once the review closes. The live vision call is PROD-ONLY (tests stub it). */
  var MAX_UPLOAD_BYTES = 1.6 * 1024 * 1024;   // target ≤ ~1.6 MB to the OCR

  // Compress an image File/blob/data-URL to a JPEG data-URL under the byte cap.
  // Canvas re-encode also strips EXIF/metadata. Iterates quality (then downscales)
  // to fit, so a raw multi-MB photo is never what reaches the vision endpoint.
  // FASTUP 3.6: off the main thread (img-worker.js via SMD_IMG.fast; same steps and byte loop); this thread's code
  // below runs when the worker path is off or fails.
  function _compressImage(fileOrDataUrl, cb) {
    var IM = window.SMD_IMG;
    if (IM && IM.fastOn && IM.fastOn()) {
      IM.fast(fileOrDataUrl, { maxEdge: 900, quality: 0.6, white: true, smooth: "medium", maxBytes: MAX_UPLOAD_BYTES, fit: "legacy" })
        .then(function (r) { cb(r.dataUrl, { w: r.w, h: r.h, kb: r.kb }); }, function () { _compressImageMain(fileOrDataUrl, cb); });
      return;
    }
    _compressImageMain(fileOrDataUrl, cb);
  }
  function _compressImageMain(fileOrDataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      // Downscale hard: OCR of prescriptions/reports stays reliable at ~1024px long edge
      // (verified against the live vision model down to ~860px), and a smaller image means
      // far fewer vision tiles -> fewer AI tokens. Dense reports can still use hi-quality.
      var maxEdge = 900, w = img.width, h = img.height;
      var scale = Math.min(1, maxEdge / Math.max(w, h));
      var cw = Math.round(w * scale), ch = Math.round(h * scale);
      var cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
      var ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(img, 0, 0, cw, ch);
      var q = 0.6, out = cv.toDataURL("image/jpeg", q), guard = 0;
      function bytes(u) { return Math.ceil((u.length - (u.indexOf(",") + 1)) * 3 / 4); }
      while (bytes(out) > MAX_UPLOAD_BYTES && guard++ < 6) {
        q -= 0.12; if (q < 0.4) { cw = Math.round(cw * 0.85); ch = Math.round(ch * 0.85); cv.width = cw; cv.height = ch; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(img, 0, 0, cw, ch); q = 0.6; }
        out = cv.toDataURL("image/jpeg", Math.max(0.35, q));
      }
      cb(out, { w: cw, h: ch, kb: Math.round(bytes(out) / 1024) });
    };
    img.onerror = function () { cb(null); };
    img.src = (typeof fileOrDataUrl === "string") ? fileOrDataUrl : URL.createObjectURL(fileOrDataUrl);
  }

  // Lazy-load pdf.js only when a PDF is scanned; render capped pages to compressed
  // images. The whole PDF is NEVER sent — only rendered page images.
  // BUG #12: local bundled copy first (offline / native), CDN only as fallback.
  var _pdfjs = null;
  var PDFJS_LOCAL = "/vendor/pdfjs/pdf.min.js", PDFJS_LOCAL_W = "/vendor/pdfjs/pdf.worker.min.js";
  var PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFJS_CDN_W = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  function loadPdfJs() {
    if (_pdfjs) return Promise.resolve(_pdfjs);
    if (window.pdfjsLib) { _pdfjs = window.pdfjsLib; try { _pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_LOCAL_W; } catch (e) {} return Promise.resolve(_pdfjs); }
    return new Promise(function (res, rej) {
      function load(src, worker, next) {
        var s = document.createElement("script");
        s.src = src;
        s.onload = function () { try { _pdfjs = window.pdfjsLib; _pdfjs.GlobalWorkerOptions.workerSrc = worker; res(_pdfjs); } catch (e) { if (next) next(); else rej(e); } };
        s.onerror = function () { if (next) next(); else rej(new Error("pdf-load")); };
        document.head.appendChild(s);
      }
      load(PDFJS_LOCAL, PDFJS_LOCAL_W, function () { load(PDFJS_CDN, PDFJS_CDN_W, null); });
    });
  }
  function renderPdfPageToImage(pdf, pageNum, cb) {
    pdf.getPage(pageNum).then(function (page) {
      var vp = page.getViewport({ scale: 2 });
      var cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
      page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise.then(function () {
        _compressImage(cv.toDataURL("image/jpeg", 0.85), function (out) { cb(out); });
      });
    }).catch(function () { cb(null); });
  }

  // scanExtract(imageDataUrl): POST the COMPRESSED image to the vision OCR with
  // kind:"medication_list" → normalised candidate rows. Only structured VALUES
  // flow onward; the raw image never persists. Called via window.MEDLIST at call
  // time so tests can stub it. The live vision call is PROD-ONLY.
  function scanExtract(imageDataUrl) {
    function fromFields(src) {
      src = (src && typeof src === "object") ? src : {};
      var meds = Array.isArray(src.medications) ? src.medications : (Array.isArray(src) ? src : []);
      return meds.map(normalizeScanRow).filter(Boolean);
    }
    // Cloud OCR on the IMAGE itself — the fallback whenever on-device OCR isn't available (Android has
    // no Apple Vision bridge) or the on-device read fails/returns nothing. Server /vision reads the
    // image with a strong multimodal model. (Image is processed for this analysis, not stored — per
    // the camera usage description.) This is what makes Scan-Meds work on Android at all.
    function cloudFromImage() {
      if (!(window.SMD_AI && window.SMD_AI.vision)) return Promise.reject(new Error("ai-unavailable"));
      /* CONSENT BEFORE THE UPLOAD. This path sends the RAW PHOTO of a medication list - which
       * routinely carries a patient name, an MRN or a ward sticker - to the cloud, and it ran
       * silently as an automatic fallback whenever on-device OCR was unavailable (all of Android)
       * or simply failed. The clinician was never asked and never offered the private alternative,
       * even though image-engine.js already owns exactly that dialog for ICU Snapshot.
       * Reusing that gate rather than growing a second consent story here. */
      return cloudVisionCall();
    }
    function cloudVisionCall() {
      try { window.__SMD_SCAN_DIAG = { stage: "cloud-image", source: "cloud" }; } catch (e) {}
      return window.SMD_AI.vision(imageDataUrl, "medication_list").then(function (r) {
        if (!r || r.error) {
          var ve = new Error((r && r.error) || "vision-failed"); ve.code = (r && r.error) || "vision-failed";
          if (r && r.message && (r.error === "LOCAL_CAPABILITY_REQUIRED" || r.error === "kb-only")) ve.userMessage = r.message;   // the engine refused for a named reason
          throw ve;
        }
        return fromFields((r.fields && typeof r.fields === "object") ? r.fields : r);
      });
    }
    // On-device-first (privacy: image stays on device) ONLY when a real native OCR bridge exists —
    // that is iOS Apple Vision. Android / anything without it goes straight to cloud image OCR.
    var hasOnDevice = !!(window.SMD_AI && window.SMD_AI.readImage && window.SMD_NATIVE && window.SMD_NATIVE.ocr);

    /* ASK WHICH ENGINE, using the SAME chooser ICU Snapshot uses.
     *
     * Scan-Meds never called it, so the clinician was never offered the choice here - and worse, the
     * chain below silently fell through to a cloud upload of the RAW PHOTO (name, MRN, ward sticker)
     * whenever on-device OCR was missing, empty or threw. On Android, which has no Apple Vision
     * bridge, that silent upload was the only path.
     *
     * allowLocal:false on purpose: the on-device vision model answers in PROSE, and this surface
     * needs drug ROWS. Offering it here would promise something it cannot deliver, and a misread
     * drug name in a medication list is not a cosmetic failure.
     */
    /* The private path, end to end. Every branch that used to fall through to cloudFromImage() now
     * fails instead: once the clinician has chosen "stays on this device", an empty or failed read
     * is a reason to tell them, not a licence to upload the photo anyway. */
    function onDeviceRead() {
      return window.SMD_AI.readImage(imageDataUrl, "medication_list").then(function (r) {
        if (!r || r.error) throw new Error((r && r.error) || "ocr-failed");
        if (r.mode === "fields") {
          var rows = fromFields((r.fields && typeof r.fields === "object") ? r.fields : r);
          if (rows.length) return rows;
        } else {
          var lines = (r.lines || []).map(function (ln) { return normalizeScanRow({ detected_text: ln }); }).filter(Boolean);
          if (lines.length) return lines;
        }
        var empty = new Error("ocr-empty"); empty.code = "ocr-empty"; throw empty;
      });
    }

    var IE = window.SMD_IMAGE_ENGINE;
    var picked = (IE && IE.chooseEngine)
      ? IE.chooseEngine("medication_list", { allowLocal: false })
      // Engine module absent (older bundle): keep the previous behaviour rather than block a scan.
      : Promise.resolve({ engine: hasOnDevice ? "device" : "ai", remember: false });

    return picked.then(function (choice) {
      if (!choice) { var c = new Error("cancelled"); c.code = "cancelled"; throw c; }
      if (choice.remember && IE && IE.setPref) IE.setPref(choice.engine);
      if (choice.engine === "ai") return cloudFromImage();
      // PRIVATE MEANS PRIVATE. If they chose on-device, a failed read must NOT quietly become an
      // upload - that is the exact behaviour this replaced. Fail and let them retry or re-choose.
      if (!hasOnDevice) { var u = new Error("ocr-unavailable"); u.code = "ocr-unavailable"; throw u; }
      return onDeviceRead();
    });
  }


  // Normalise a raw OCR med row into a candidate the review screen understands.
  // Runs the detected text through parseEntry/resolveGeneric to map + get
  // candidates. NEVER trusts an OCR-supplied generic that isn't a known generic.
  function normalizeScanRow(m) {
    m = m || {};
    var text = String(m.detected_text || m.text || "").trim();
    if (!text && !m.drug) return null;
    var parsed = parseEntry(text || String(m.drug || ""));
    // OCR may fill strength/route/frequency separately — prefer parsed, else OCR text.
    if (parsed.strength == null && m.strength) { var pm = parseEntry(String(m.strength)); if (pm.strength != null) { parsed.strength = pm.strength; parsed.unit = parsed.unit || pm.unit; } }
    if (!parsed.route && m.route) { var rt = String(m.route).toLowerCase(); if (ROUTES[rt]) parsed.route = ROUTES[rt]; }
    if (!parsed.freq && m.frequency) { var fr = String(m.frequency).toLowerCase(); if (FREQ[fr]) { parsed.freq = FREQ[fr]; parsed.freqText = fr; } }
    // Confidence: honour OCR's low/medium/high but never upgrade an unmapped row to high.
    var conf = String(m.confidence || "").toLowerCase();
    if (conf !== "high" && conf !== "medium" && conf !== "low") conf = parsed.confidence || "low";
    // AI-assisted mapping: when the deterministic parse didn't resolve a generic, adopt the
    // model's standardised generic (brand->generic, Latin->INN, OCR-typo corrected). Prefer a
    // formulary/brand match; otherwise accept the model's generic at MEDIUM (the clinician
    // still reviews and confirms every row before anything is added). Combinations stay for
    // explicit review.
    if (!parsed.generic) {
      var aiG = String(m.drug || m.generic || "").toLowerCase().trim().replace(/\s+/g, " ");
      var isCombo = aiG.indexOf(" + ") !== -1 || aiG.indexOf("+") !== -1;
      if (aiG && !isCombo && /^[a-z][a-z0-9'.\- ]+$/.test(aiG)) {
        if (isKnownGeneric(aiG)) { parsed.generic = aiG; parsed.name = parsed.name || aiG; }
        else {
          var bc = brandCandidates(aiG);
          if (bc.length === 1 && bc[0].generic.indexOf(" + ") === -1) { parsed.generic = bc[0].generic; parsed.name = parsed.name || aiG; }
          // AI-only mapping (drug not in local formulary): always adopt the model's generic so
          // nothing it identified shows as "Not mapped". Cap at MEDIUM; if the row's OCR was
          // low-confidence (garbled dose/freq) keep it low so it still flags for dose review.
          else { parsed.generic = aiG; parsed.name = parsed.name || aiG; parsed.aiMapped = true; if (conf === "high") conf = "medium"; }
        }
      }
    }
    // A deterministic/formulary map on a low-confidence OCR line is safe to un-flag; an AI-only
    // low-confidence map keeps the review flag (the drug name still shows, dose needs checking).
    if (parsed.generic && !parsed.aiMapped && conf === "low") conf = "medium";
    if (!parsed.generic && conf === "high") conf = "medium";  // no silent high on an unmapped drug
    parsed.confidence = conf;
    parsed.detected_text = text;
    return parsed;
  }

  // explainInteraction(finding): OPTIONAL MaiK "explain this interaction" layer.
  // Turns an ALREADY-detected deterministic finding into a plain-language
  // explanation for the clinician. The deterministic engine remains the single
  // source of truth: this returns DISPLAY-ONLY text and CANNOT change severity,
  // add/remove findings, or alter counts.
  //
  // De-identification: we send ONLY the finding's drug names + mechanism/effect +
  // severity LABEL — never any patient data. The payload is a compact string the
  // existing /api/ai/explain endpoint already understands (via window.SMD_AI.explain),
  // so no raw JSON, ids, provider or model names transit or return to the DOM.
  // Called via window.MEDLIST.explainInteraction at click time so tests can stub it.
  function explainInteraction(finding) {
    if (!(window.SMD_AI && window.SMD_AI.explain)) return Promise.reject(new Error("ai-unavailable"));
    finding = finding || {};
    var sevBucket = SEVERITY_BUCKET_CLASS[finding.severity] || "monitor";
    var sevLabel = SEVERITY_LABEL[sevBucket] || "Caution";
    var drugs = (finding.drugs || []).join(" + ");
    var mech = [finding.mechanism, finding.effect].filter(Boolean).join(" ");
    // De-identified finding only — NO patient context of any kind.
    var summary = "A drug-interaction check flagged this deterministic finding. "
      + "Explain in plain language, for a clinician, why it matters and what to watch for. "
      + "Do NOT change or dispute the severity. "
      + "Drugs: " + (drugs || "medicines") + ". "
      + "Severity: " + sevLabel + ". "
      + (mech ? "Mechanism/effect: " + mech + "." : "");
    try { if (window.SMD_AI.setFlag) window.SMD_AI.setFlag(true); } catch (e) {}
    return window.SMD_AI.explain(summary).then(function (r) {
      if (!r || r.error || typeof r.text !== "string" || !r.text.trim()) {
        throw new Error((r && r.error) || "explain-failed");
      }
      return r.text.trim();
    });
  }

  // --- UI: mount(containerEl) renders the medication-list-builder screen. ---
  var _root = null;             // mounted container element
  var _openAdd = null;          // which add-option panel is open: null|'index'|'manual'|'paste'
  var _undoTimer = null;        // pending inline-undo timer id
  var _undoingId = null;        // id currently showing an inline Undo row
  var _manualState = { value: "", parsed: null };
  var _indexState = { value: "", results: [], reqSeq: 0 };
  var _pasteState = { value: "", rows: [] }; // rows: [{entry, include}]
  var _scanState = { rows: [] };             // rows: [{entry, include, editText}] — candidate scan review
  var _view = "list";                        // "list" | "results" | "scan"
  var _editingId = null, _checking = false, _checkSeq = 0;
  var _results = null;                        // last checkInteractions() result
  var _hideMinor = true;                      // results filter: hide minor findings by default
  var _ctx = {};                              // patient context, in-memory only (never persisted)

  function el(tag, opts) {
    var e = document.createElement(tag);
    opts = opts || {};
    if (opts.cls) e.className = opts.cls;
    if (opts.text != null) e.textContent = opts.text;
    if (opts.html != null) e.innerHTML = opts.html;
    if (opts.attrs) for (var k in opts.attrs) e.setAttribute(k, opts.attrs[k]);
    if (opts.disabled) e.disabled = true;
    if (opts.type) e.type = opts.type;
    if (opts.placeholder) e.placeholder = opts.placeholder;
    return e;
  }

  // Shared line-icon accessor (window.ICONS catalog); guarded for load order, empty fallback.
  function mlIco(name, cls) {
    if (window.ICONS && ICONS.get) return ICONS.get(name, cls || "ml-ico");
    var paths = { search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
      trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 15h10l1-15"/>',
      plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
      chev: '<path d="m9 6 6 6-6 6"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
      snapshot: '<rect x="3" y="7" width="18" height="14" rx="2"/><circle cx="12" cy="14" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>',
      ward: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/><path d="M2 21h20"/><path d="M12 7v6M9 10h6"/>',
      warn: '<path d="M12 3 2 21h20Z"/><path d="M12 10v5M12 18h.01"/>' };
    var d = paths[name]; if (!d) return "";
    return '<svg class="' + (cls || "ml-ico") + '" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  // Premium icon set for this screen: the app's own SVG catalogue (home.js
  // ICONS) — self-contained, crisp offline/native (an icon font degrades to
  // ligature text there). Glyphs chosen to read instantly: list = paste a
  // list, snapshot = scan a document, ward = patient chart, pills = one
  // medicine. Treatment (size/stroke/duotone) lives in best-smdui.css.

  function fieldLine(med) {
    var parts = [];
    if (med.form) parts.push(med.form);
    if (med.route) parts.push(med.route);
    if (med.strength != null) parts.push(String(med.strength) + (med.unit ? " " + med.unit : ""));
    if (med.freq) parts.push(med.freq);
    return parts.join(" · ");
  }

  function clearUndoTimer() { if (_undoTimer) { clearTimeout(_undoTimer); _undoTimer = null; } }

  /* ---- small helpers for the rebuilt workspace ---- */
  function cap(s){ s=String(s||""); return s.charAt(0).toUpperCase()+s.slice(1); }
  function ptInitials(name){ name=String(name||"").trim(); if(!name) return "PT";
    return name.split(/\s+/).map(function(p){return p.charAt(0).toUpperCase();}).join("").slice(0,3) || "PT"; }
  function escHtml(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
  // Escape then wrap the first case-insensitive match of q in <mark>. Data is our own
  // curated formulary, but we escape anyway so nothing can inject markup.
  function highlight(text, q){
    text=String(text||""); var e=escHtml(text);
    q=String(q||"").trim(); if(!q) return e;
    var i=text.toLowerCase().indexOf(q.toLowerCase());
    if(i<0) return e;
    return escHtml(text.slice(0,i))+"<mark>"+escHtml(text.slice(i,i+q.length))+"</mark>"+escHtml(text.slice(i+q.length));
  }
  function hasGeneric(g){ g=(g||"").toLowerCase().trim(); if(!g) return false;
    return getList().some(function(m){ return (m.generic||"").toLowerCase()===g; }); }
  function toast(msg){ if(!_root) return; var t=el("div",{cls:"ml-toast",text:msg}); _root.appendChild(t);
    setTimeout(function(){ if(t.parentNode) t.parentNode.removeChild(t); }, 2600); }
  function getRecents(){ try{ return JSON.parse(sessionStorage.getItem("smd_ml_recents")||"[]")||[]; }catch(_){ return []; } }
  function pushRecent(gen){ gen=String(gen||"").trim(); if(!gen) return;
    try{ var r=getRecents().filter(function(x){return x.toLowerCase()!==gen.toLowerCase();}); r.unshift(gen);
      sessionStorage.setItem("smd_ml_recents", JSON.stringify(r.slice(0,8))); }catch(_){} }
  var COMMON_MEDS = ["Pantoprazole","Metformin","Atorvastatin","Aspirin","Amlodipine",
    "Furosemide","Metoprolol","Clopidogrel","Ondansetron","Enoxaparin"];
  // Build a search-row object for a known generic (via the on-device formulary).
  function genToRow(gen){
    var d=(window.MEDDRUGS&&window.MEDDRUGS.findByName)?window.MEDDRUGS.findByName(gen):null;
    if(d){ var rows=(window.MEDDRUGS.searchIndex?window.MEDDRUGS.searchIndex(d.generic.toLowerCase()):[]);
      for(var i=0;i<rows.length;i++) if(rows[i].generic===d.generic) return rows[i];
      return { generic:d.generic, cls:d.cls, brands:(d.brands||[]).slice(0,4), form:"" }; }
    return { generic:gen, cls:"", brands:[], form:"" };
  }
  function checkAndPromptDuplicate(entry) {
    var g = (entry.generic || "").toLowerCase().trim();
    if (!g) return { action: "add" };
    var list = getList();

    // 1. Check for exact duplicate: same clinical ingredient + same strength/unit + same route + same form
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var mg = (m.generic || "").toLowerCase().trim();
      if (mg === g && m.strength === entry.strength && m.unit === entry.unit && m.route === entry.route && m.form === entry.form) {
        var drugLabel = cap(entry.brand || entry.name || entry.generic);
        var update = window.confirm(drugLabel + " is already in the medication list. Update dose instead?");
        if (update) {
          return { action: "update", id: m.id, entry: entry };
        } else {
          return { action: "cancel" };
        }
      }
    }

    // 2. Check for different strength/dose: same clinical ingredient, but different strength or route/form
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var mg = (m.generic || "").toLowerCase().trim();
      if (mg === g) {
        var drugLabel = cap(entry.brand || entry.name || entry.generic);
        var update = window.confirm(drugLabel + " is already in the list at a different dose. Update the existing dose? (Select Cancel to allow a separate dose entry)");
        if (update) {
          return { action: "update", id: m.id, entry: entry };
        } else {
          return { action: "add" };
        }
      }
    }

    return { action: "add" };
  }

  function updateMed(id, newEntry) {
    var i = _list.findIndex(function (m) { return m.id === id; });
    if (i >= 0) {
      _list[i] = Object.assign({}, _list[i], newEntry, { id: _list[i].id });
      _persist();
    }
  }

  // Central add path for interactive single-add: prevents exact-generic duplicates
  // (a warning, per spec) and records a recent. Bulk imports (paste/scan/ward) use add() directly.
  function uiAdd(entry, source){
    var res = checkAndPromptDuplicate(entry);
    if (res.action === "cancel") {
      return false;
    }
    if (res.action === "update") {
      updateMed(res.id, entry);
      if (entry.generic) pushRecent(entry.generic);
      return true;
    }
    // res.action === "add"
    add(entry, source);
    if (entry.generic) pushRecent(entry.generic);
    return true;
  }

  function fieldSummary(med){ return fieldLine(med); }

  function renderProductCard(med, isSub) {
    // compact ROW (not a large card): title · dose/route/freq · source badge · edit/remove
    var row = el("div", { cls: isSub ? "ml-sub-row" : "ml-row", attrs: { "data-ml-card": med.id } });

    if (_undoingId === med.id) {
      row.className = isSub ? "ml-sub-row-removed" : "ml-card-removed";
      var urow = el("div", { cls: "ml-undo-row" });
      urow.appendChild(el("span", { text: (med.generic || med.raw || "Medicine") + " removed" }));
      var undoBtn = el("button", { cls: "ml-undo-btn", text: "Undo", attrs: { "data-ml-undo": med.id, type: "button" } });
      undoBtn.addEventListener("click", function () { clearUndoTimer(); _undoingId = null; undoRemove(); render(); });
      urow.appendChild(undoBtn);
      row.appendChild(urow);
      return row;
    }

    var main = el("div", { cls: "ml-row-main" });
    if (!isSub) {
      var title = el("div", { cls: "ml-row-title" + (med.generic ? "" : " ml-row-unmapped"),
        text: med.generic ? cap(med.generic) : (med.raw || "Needs review") });
      main.appendChild(title);
    }
    var line = fieldSummary(med);
    if (isSub) {
      var subTitle = el("div", { cls: "ml-sub-row-title", text: line || "Unspecified dose" });
      main.appendChild(subTitle);
    } else {
      if (line) main.appendChild(el("div", { cls: "ml-row-line", text: line }));
    }
    var badges = el("div", { cls: "ml-row-badges" });
    var src = med.source || "manual";
    var srcLabel = { index: "Drug Index", ghis: "Ward Sync", wardsync: "Ward Sync", connect: "Connect EMR", scan: "Scan", paste: "Manual", manual: "Manual" }[src] || cap(src);
    badges.appendChild(el("span", { cls: "ml-source-badge ml-source-" + src, text: srcLabel }));
    if (med.source === "scan" && med.confidence) badges.appendChild(el("span", { cls: "ml-conf-badge ml-conf-" + med.confidence, text: med.confidence }));
    if (!med.generic) badges.appendChild(el("span", { cls: "ml-conf-badge ml-conf-low", text: "unmapped" }));
    main.appendChild(badges);
    row.appendChild(main);

    var acts = el("div", { cls: "ml-row-acts" });
    var editBtn = el("button", { cls: "ml-icon-btn", html: mlIco("edit"), attrs: { "data-ml-edit": med.id, "aria-label": "Edit", title: "Edit", type: "button" } });
    editBtn.addEventListener("click", function () {
      clearUndoTimer(); _undoingId = null;
      _manualState.value = med.raw || med.generic || "";
      _manualState.parsed = parseEntry(_manualState.value);
      _editingId = med.id; _openAdd = "manual"; render();
    });
    var removeBtn = el("button", { cls: "ml-icon-btn ml-remove-btn", html: mlIco("trash"), attrs: { "data-ml-remove": med.id, "aria-label": "Remove", title: "Remove", type: "button" } });
    removeBtn.addEventListener("click", function () {
      remove(med.id); _undoingId = med.id; render();
      clearUndoTimer();
      _undoTimer = setTimeout(function () { if (_undoingId === med.id) _undoingId = null; _undoTimer = null; render(); }, 5000);
    });
    acts.appendChild(editBtn); acts.appendChild(removeBtn);
    row.appendChild(acts);
    return row;
  }

  function renderClinicalMedCard(clinicalMed) {
    if (clinicalMed.products.length === 1) {
      return renderProductCard(clinicalMed.products[0], false);
    }

    var card = el("div", { cls: "ml-row ml-row-grouped" });

    // Group header
    var header = el("div", { cls: "ml-row-group-header" });
    header.appendChild(el("div", { cls: "ml-row-title", text: clinicalMed.generic ? cap(clinicalMed.generic) : "Needs review" }));
    card.appendChild(header);

    // Group body / sub-rows
    var sublist = el("div", { cls: "ml-row-group-sublist" });
    for (var i = 0; i < clinicalMed.products.length; i++) {
      var prod = clinicalMed.products[i];
      sublist.appendChild(renderProductCard(prod, true));
    }
    card.appendChild(sublist);
    return card;
  }

  function renderMedCard(med) {
    return renderProductCard(med, false);
  }

  function renderCandidateChips(container, candidates, onPick) {
    var wrap = el("div", { cls: "ml-dym" });
    wrap.appendChild(el("div", { cls: "ml-dym-label", text: "Did you mean?" }));
    var chips = el("div", { cls: "ml-dym-chips" });
    candidates.forEach(function (c) {
      var chip = el("button", { cls: "ml-chip", text: cap(c.generic), attrs: { type: "button" } });
      chip.addEventListener("click", function () { onPick(c); });
      chips.appendChild(chip);
    });
    wrap.appendChild(chips);
    container.appendChild(wrap);
  }

  // Empty-state action grid: Search Drug Index / Type · Paste / Scan / Ward Sync.
  // No raw input is shown until an action is tapped.
  function renderActionGrid(container, compact) {
    var grid = el("div", { cls: "ml-action-grid" + (compact ? " ml-action-grid-compact" : "") });
    function row(cls, ic, t, d, attrs, onClick) {
      var c = el("button", { cls: "ml-action-card " + cls, attrs: Object.assign({ type: "button" }, attrs || {}) });
      c.appendChild(el("span", { cls: "ml-action-ic", html: ic }));
      var tx = el("span", { cls: "ml-action-tx" });
      tx.appendChild(el("span", { cls: "ml-action-t", text: t }));
      tx.appendChild(el("span", { cls: "ml-action-d", text: d }));
      c.appendChild(tx);
      c.appendChild(el("span", { cls: "ml-action-chev", html: mlIco("chev") }));
      c.addEventListener("click", onClick);
      grid.appendChild(c);
      return c;
    }
    // Hero: search is the primary way in, styled as the field it opens.
    var hero = el("button", { cls: "ml-search-hero", attrs: { type: "button", "data-ml-open": "index",
      "aria-label": "Search Drug Index by generic or brand name" } });
    hero.appendChild(el("span", { cls: "ml-search-hero-ic", html: mlIco("search") }));
    hero.appendChild(el("span", { cls: "ml-search-hero-t", text: "Search generic or brand name" }));
    hero.addEventListener("click", function () { _openAdd = "index"; render(); });
    container.appendChild(hero);
    row("", mlIco("list"), "Type / Paste list", "e.g. metformin 500 mg BD",
      { "data-ml-open": "paste" }, function () { _openAdd = "paste"; render(); });
    // Scan = on-device-first AI Vision (native ML Kit OCR) — hide on web.
    if (window.SMD_IS_NATIVE) row("", mlIco("snapshot"), "Scan prescription", "Prescription, OPD ticket or case sheet",
      { "data-ml-scan": "1" }, function () { startScan(); });
    // ONE Ward Sync entry: patient-select / chart-import action.
    var ward = wardReadyState();
    row("", mlIco("ward"),
      ward.ready ? "Ward Sync: " + ptInitials(ward.pt.name) : "Ward Sync",
      ward.ready ? "Fetch medication history" : "Select patient, import chart",
      { "data-ml-wardsync-card": "1", "data-ml-wardsync": "1",
        "aria-label": ward.ready ? "Ward Sync: fetch medication history" : "Ward Sync: select patient and import chart" },
      function () { wardPrimaryAction(); });
    row("ml-type-one", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>', "Type one medicine", "Add a single medicine by name",
      { "data-ml-open": "manual" }, function () { _openAdd = "manual"; render(); });
    container.appendChild(grid);
  }

  function wardReadyState() {
    var ready = false, pt = null;
    try { ready = !!(window.GHISMEDS && window.GHISMEDS.canFetch && window.GHISMEDS.canFetch()); } catch (e) {}
    try { pt = window.GHISMEDS && window.GHISMEDS.getSelectedPatient && window.GHISMEDS.getSelectedPatient(); } catch (e) {}
    return { ready: ready && !!pt, pt: pt };
  }
  function wardPrimaryAction() {
    var w = wardReadyState();
    if (w.ready) {
      if (window.GHISMEDS && window.GHISMEDS.fetchAndReview) {
        window.GHISMEDS.fetchAndReview(_root).then(function (r) { if (r && !r.ok) toast(r.message || "Could not fetch medication history."); });
      }
    } else {
      try { if (window.openGHIS) { window.openGHIS(); return; } } catch (e) {}
      toast("Open Ward Sync from the menu to pick a patient.");
    }
  }

  /* ---- bottom-sheet primitive (rendered inside _root so it sits over the workspace) ---- */
  function buildSheet(opts) {
    opts = opts || {};
    var scrim = el("div", { cls: "ml-scrim" });
    var sheet = el("div", { cls: "ml-sheet" });
    var wrap = el("div", { cls: "ml-sheet-wrap" });
    wrap.appendChild(el("div", { cls: "ml-sheet-grip" }));
    var head = el("div", { cls: "ml-sheet-head" });
    var titles = el("div");
    titles.appendChild(el("div", { cls: "ml-sheet-title", text: opts.title || "" }));
    if (opts.sub) titles.appendChild(el("div", { cls: "ml-sheet-sub", text: opts.sub }));
    head.appendChild(titles);
    var closeBtn = el("button", { cls: "ml-sheet-close", html: mlIco("close"), attrs: { "aria-label": "Close", type: "button" } });
    head.appendChild(closeBtn);
    wrap.appendChild(head);
    var body = el("div", { cls: "ml-sheet-body" });
    wrap.appendChild(body);
    var foot = el("div", { cls: "ml-sheet-foot" });
    sheet.appendChild(wrap);
    function close() { _editingId = null; _openAdd = null; _indexState = { value: "", results: [], reqSeq: _indexState.reqSeq }; render(); }
    closeBtn.addEventListener("click", close);
    scrim.addEventListener("click", close);
    return { scrim: scrim, sheet: sheet, wrap: wrap, head: head, body: body, foot: foot, close: close };
  }
  function mountSheet(s) { if (!_root) return; _root.appendChild(s.scrim); _root.appendChild(s.sheet); }

  // Append the open add-sheet (index / manual / paste) to _root.
  function mountOpenSheet() {
    if (_openAdd === "index") mountSheet(buildIndexSheet());
    else if (_openAdd === "manual") mountSheet(buildManualSheet());
    else if (_openAdd === "paste") mountSheet(buildPasteSheet());
  }

  function resultRow(r, q) {
    var row = el("div", { cls: "ml-index-result" });
    var info = el("button", { cls: "ml-index-info", attrs: { type: "button" } });
    var gen = el("div", { cls: "ml-index-generic" }); gen.innerHTML = highlight(cap(r.generic), q); info.appendChild(gen);
    var meta = [r.cls, r.form].filter(function (x) { return x && x !== "—"; }).join(" · ");
    if (r.suggested) info.appendChild(el("div", { cls: "ml-index-meta", text: "Spelling suggestion · confirm before adding" }));
    if (meta) info.appendChild(el("div", { cls: "ml-index-meta", text: meta }));
    if (r.brands && r.brands.length) {
      var b = el("div", { cls: "ml-index-brands" });
      b.innerHTML = "Brands: " + r.brands.slice(0, 4).map(function (x) { return highlight(cap(x), q); }).join(", ");
      info.appendChild(b);
    }
    info.addEventListener("click", function () { openDoseSheet(r); });
    row.appendChild(info);
    var addBtn = el("button", { cls: "ml-index-add", html: mlIco("plus") + (r.suggested ? " Confirm" : " Add"), attrs: { type: "button", "data-ml-index-result": "1" } });
    addBtn.addEventListener("click", function () { addFromResult(r); });
    row.appendChild(addBtn);
    return row;
  }
  function addFromResult(r) {
    var parsed = parseEntry(r.generic || r.brand || "");
    // Drug-Index compositions carry the strength inline ("Sildenafil (50mg)"). Store
    // the NORMALISED active ingredient as the clinical generic so product variants of
    // the same drug group + screen as one medicine (strength stays on the product row).
    if (r.generic) { parsed.generic = cleanGeneric(r.generic) || String(r.generic).toLowerCase(); parsed.confidence = "high"; }
    if (r.brand) parsed.brand = r.brand;
    if (uiAdd(parsed, "index")) {
      var msg = "Added " + cap(r.generic || r.brand || "medicine");
      // SMD-07: inside the index sheet the note shows by the search bar (the bottom toast sits under
      // the keyboard) and the search clears for the next medicine.
      if (_onIndexAdded && _onIndexAdded(msg)) return;
      toast(msg);
    }
  }
  var _onIndexAdded = null;
  // Merge worker brand hits into the local list, deduped by resolved generic.
  function mergeWorker(local, workerRows) {
    var out = local.slice();
    var seen = {}; out.forEach(function (r) { seen[(r.generic || "").toLowerCase()] = 1; });
    (workerRows || []).forEach(function (w) {
      var gen = (w.generic || "").toLowerCase();
      if (!gen || seen[gen]) return;
      seen[gen] = 1;
      out.push({ generic: gen, cls: "", brands: w.brand ? [w.brand] : [], form: w.form || "" });
    });
    return out;
  }

  function buildIndexSheet() {
    var s = buildSheet({ title: "Search Drug Index", sub: "Search the drug database by generic or brand" });
    s.sheet.classList.add("ml-sheet-tall");                 // tall surface: scrollable typeahead
    // Fixed search bar (stays put); the suggestion list below it scrolls.
    var bar = el("div", { cls: "ml-searchbar" });
    var input = el("input", { cls: "ml-search-input", type: "text",
      placeholder: "Search generic, brand, or class…", attrs: { "data-ml-index-input": "1", autocomplete: "off", autocapitalize: "none", spellcheck: "false" } });
    input.value = _indexState.value || "";
    var clr = el("button", { cls: "ml-search-clear", html: "&#x2715;", attrs: { type: "button", "aria-label": "Clear search", "data-ml-index-clear": "1" } });
    var added = el("div", { cls: "ml-added", attrs: { role: "status", "aria-live": "polite", "data-ml-index-added": "1" } });
    var field = el("div", { cls: "ml-search-field" });
    field.appendChild(input); field.appendChild(clr);
    bar.appendChild(field); bar.appendChild(added);
    function syncClear() { clr.hidden = !input.value; }
    clr.addEventListener("click", function () { input.value = ""; run(); try { input.focus(); } catch (_) {} });
    var addedTimer = null;
    _onIndexAdded = function (msg) {
      if (!input.isConnected) return false;
      added.textContent = msg; added.classList.add("on");
      clearTimeout(addedTimer); addedTimer = setTimeout(function () { added.classList.remove("on"); }, 1800);
      input.value = ""; run();
      try { input.focus(); } catch (_) {}                   // keep the keyboard up for the next one
      return true;
    };
    s.wrap.insertBefore(bar, s.body);
    var out = el("div"); s.body.appendChild(out);

    function drawState(node, kind) {
      var box = el("div", { cls: "ml-state" + (kind === "offline" ? " ml-state-offline" : "") });
      if (kind === "loading") { box.innerHTML = '<span class="ml-spin" aria-hidden="true"></span>'; box.appendChild(el("span", { text: " Searching…" })); }
      else if (kind === "offline") { box.appendChild(el("span", { text: "Search unavailable: showing offline clinical index." })); box.appendChild(el("span", { cls: "ml-state-sub", text: "Type the medicine name manually if it isn't listed." })); }
      else { box.appendChild(el("span", { text: "No medicines found." })); box.appendChild(el("span", { cls: "ml-state-sub", text: "Check spelling, or add it via Type / Paste." })); }
      node.appendChild(box);
    }
    function drawRows(rows, q, offline) {
      out.textContent = "";
      if (!q) {
        var rec = getRecents();
        if (rec.length) { out.appendChild(el("div", { cls: "ml-search-label", text: "Recent" }));
          var rw = el("div", { cls: "ml-index-results" }); rec.forEach(function (g) { rw.appendChild(resultRow(genToRow(g), "")); }); out.appendChild(rw); }
        out.appendChild(el("div", { cls: "ml-search-label", text: "Common medicines" }));
        var cw = el("div", { cls: "ml-index-results" }); COMMON_MEDS.forEach(function (g) { cw.appendChild(resultRow(genToRow(g), "")); }); out.appendChild(cw);
        return;
      }
      if (!rows.length) {
        drawState(out, offline ? "offline" : "empty");
        // typo suggestion via the parser's candidate resolver
        var cand = parseEntry(q).candidates || [];
        if (cand.length) renderCandidateChips(out, cand.slice(0, 4), function (c) { addFromResult({ generic: c.generic, brands: [] }); });
        return;
      }
      var wrap = el("div", { cls: "ml-index-results" });
      rows.forEach(function (r) { wrap.appendChild(resultRow(r, q)); });
      out.appendChild(wrap);
      if (offline) { var note = el("div", { cls: "ml-state ml-state-offline" }); note.appendChild(el("span", { cls: "ml-state-sub", text: "Online brand search unavailable: showing on-device matches." })); out.appendChild(note); }
    }
    var searchTimer = null;
    function run() {
      clearTimeout(searchTimer);
      var seq = ++_indexState.reqSeq;
      var q = input.value.trim();
      _indexState.value = input.value;
      syncClear();
      if (!q) { drawRows([], ""); return; }
      var catalog = window.SMD_DDI_CATALOG;
      var local = catalog ? catalog.local(q) : ((window.MEDDRUGS && window.MEDDRUGS.searchIndex) ? window.MEDDRUGS.searchIndex(q) : []);
      drawRows(local, q, false);
      if (q.length < 2) return;
      var searching = el("div", { cls: "ml-state-sub", text: "Searching drug database…", attrs: { role: "status" } }); out.appendChild(searching);
      searchTimer = setTimeout(function () {
        var p = catalog ? catalog.search(q) : brandSearch(q).then(function (rows) { return { rows: mergeWorker(local, rows) }; });
        p.then(function (res) {
          if (seq !== _indexState.reqSeq || !input.isConnected) return;
          drawRows(res.rows, q, res.unavailable);
        }).catch(function () {
          if (seq === _indexState.reqSeq && input.isConnected) drawRows(local, q, true);
        });
      }, 220);

    }
    input.addEventListener("input", run);
    run();
    setTimeout(function () { try { input.focus(); } catch (_) {} }, 60);
    return s;
  }

  // Compact dose sheet — refine formulation/strength/route/frequency before adding.
  // No field is required (spec): tapping Add uses whatever is set.
  var ROUTE_OPTS = ["PO", "IV", "IM", "SC", "SL", "Neb", "PR", "Topical"];
  var FREQ_OPTS = ["OD", "BD", "TDS", "QID", "HS", "STAT", "PRN"];
  function openDoseSheet(r) {
    if (!_root) return;
    var seed = parseEntry(r.generic || r.brand || "");
    // Normalise the composition to its bare active ingredient (see addFromResult).
    if (r.generic) { seed.generic = cleanGeneric(r.generic) || String(r.generic).toLowerCase(); seed.confidence = "high"; }
    if (r.brand) seed.brand = r.brand;
    var draft = { strength: seed.strength || "", unit: seed.unit || "mg", route: seed.route || "", freq: seed.freq || "", indication: "" };
    var s = buildSheet({ title: cap(r.generic || r.brand || "Medicine"), sub: [r.cls, (r.brands || []).slice(0, 3).map(cap).join(", ")].filter(Boolean).join(" · ") });
    var grid = el("div", { cls: "ml-dose-grid" });
    function field(label, node, full) { var f = el("div", { cls: "ml-field" + (full ? " ml-field-full" : "") }); f.appendChild(el("div", { cls: "ml-field-label", text: label })); f.appendChild(node); return f; }
    var strengthInp = el("input", { cls: "ml-input", type: "text", placeholder: "e.g. 40", attrs: { inputmode: "decimal" } });
    strengthInp.value = draft.strength; strengthInp.addEventListener("input", function () { draft.strength = strengthInp.value; });
    grid.appendChild(field("Strength", strengthInp));
    var unitInp = el("input", { cls: "ml-input", type: "text", placeholder: "mg / g / mL" });
    unitInp.value = draft.unit; unitInp.addEventListener("input", function () { draft.unit = unitInp.value; });
    grid.appendChild(field("Unit", unitInp));
    var routeRow = el("div", { cls: "ml-chip-row" });
    ROUTE_OPTS.forEach(function (rt) { var c = el("button", { cls: "ml-chip" + (draft.route === rt ? " on" : ""), text: rt, attrs: { type: "button" } });
      c.addEventListener("click", function () { draft.route = draft.route === rt ? "" : rt; routeRow.querySelectorAll(".ml-chip").forEach(function (x) { x.classList.toggle("on", (window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.same) ? SMD_EMOJI_ICONS.same(x.textContent, draft.route) : x.textContent === draft.route); }); }); routeRow.appendChild(c); });
    grid.appendChild(field("Route", routeRow, true));
    var freqRow = el("div", { cls: "ml-chip-row" });
    FREQ_OPTS.forEach(function (fq) { var c = el("button", { cls: "ml-chip" + (draft.freq === fq ? " on" : ""), text: fq, attrs: { type: "button" } });
      c.addEventListener("click", function () { draft.freq = draft.freq === fq ? "" : fq; freqRow.querySelectorAll(".ml-chip").forEach(function (x) { x.classList.toggle("on", (window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.same) ? SMD_EMOJI_ICONS.same(x.textContent, draft.freq) : x.textContent === draft.freq); }); }); freqRow.appendChild(c); });
    grid.appendChild(field("Frequency", freqRow, true));
    var indInp = el("input", { cls: "ml-input", type: "text", placeholder: "Optional, why it's prescribed" });
    indInp.addEventListener("input", function () { draft.indication = indInp.value; });
    grid.appendChild(field("Indication (optional)", indInp, true));
    s.body.appendChild(grid);
    var addBtn = el("button", { cls: "ml-check-btn", text: "Add medicine", attrs: { type: "button" } });
    addBtn.addEventListener("click", function () {
      var entry = Object.assign({}, seed);
      if (draft.strength !== "") { var n = parseFloat(draft.strength); if (!isNaN(n)) { entry.strength = n; entry.unit = draft.unit || entry.unit; } }
      if (draft.route) entry.route = draft.route;
      if (draft.freq) entry.freq = draft.freq;
      if (draft.indication) entry.indication = draft.indication;
      if (uiAdd(entry, "index")) { var am = "Added " + cap(r.generic || r.brand || "medicine"); s.scrim.remove(); s.sheet.remove(); if (!(_onIndexAdded && _onIndexAdded(am))) toast(am); }
    });
    s.foot.appendChild(el("button", { cls: "ml-sheet-cancel", text: "Cancel", attrs: { type: "button" } })).addEventListener("click", function () { s.scrim.remove(); s.sheet.remove(); });
    s.foot.appendChild(addBtn);
    s.wrap.appendChild(s.foot);
    // dose sheet layers over the search sheet; closing it just removes it (keeps search open)
    s.close = function () { s.scrim.remove(); s.sheet.remove(); };
    s.scrim.addEventListener("click", s.close);
    mountSheet(s);
  }

  function buildManualSheet() {
    var s = buildSheet({ title: "Type a medicine", sub: "One medicine: we parse dose, route and frequency" });
    var input = el("input", { cls: "ml-input", type: "text", placeholder: "e.g. metformin 500 mg BD",
      attrs: { "data-ml-manual-input": "1", autocomplete: "off" } });
    input.value = _manualState.value || "";
    s.body.appendChild(input);
    var preview = el("div"); s.body.appendChild(preview);
    function saveManual(parsed) {
      if (_editingId) { updateMed(_editingId, parsed); _editingId = null; return true; }
      return uiAdd(parsed, "manual");
    }
    function drawPreview() {
      preview.textContent = "";
      var parsed = _manualState.parsed;
      if (!parsed) return;
      var pv = el("div", { cls: "ml-paste-item" });
      pv.appendChild(el("span", { text: parsed.generic ? cap(parsed.generic) : (parsed.raw || "…") }));
      var line = fieldSummary(parsed); if (line) { var sub = el("span", { cls: "ml-paste-item-sub", text: line }); pv.appendChild(sub); }
      preview.appendChild(pv);
      if (!parsed.generic && parsed.candidates && parsed.candidates.length) {
        renderCandidateChips(preview, parsed.candidates, function (c) {
          var p = Object.assign({}, parsed, { generic: cleanGeneric(c.generic), confidence: "high", fuzzy: false });
          if (saveManual(p)) s.close();
        });
      }
    }
    var manualSeq = 0, manualTimer;
    input.addEventListener("input", function () {
      clearTimeout(manualTimer); var seq = ++manualSeq;
      _manualState.value = input.value; _manualState.parsed = input.value.trim() ? parseEntry(input.value) : null; drawPreview();
      var parsed = _manualState.parsed;
      if (!parsed || parsed.generic || !parsed.name || !window.SMD_DDI_CATALOG) return;
      manualTimer = setTimeout(function () {
        window.SMD_DDI_CATALOG.search(parsed.name).then(function (res) {
          if (seq !== manualSeq || !input.isConnected) return;
          parsed.candidates = res.rows.slice(0, 5).map(function (r) { return { generic: r.generic }; }); drawPreview();
        });
      }, 220);
    });
    drawPreview();
    var addBtn = el("button", { cls: "ml-check-btn", text: "Add medicine", attrs: { "data-ml-manual-add": "1", type: "button" } });
    addBtn.addEventListener("click", function () {
      var v = _manualState.value.trim(); if (!v) return;
      if (saveManual(parseEntry(v))) { _manualState = { value: "", parsed: null }; s.close(); }
    });
    s.foot.appendChild(el("button", { cls: "ml-sheet-cancel", text: "Cancel", attrs: { type: "button" } })).addEventListener("click", s.close);
    s.foot.appendChild(addBtn);
    s.wrap.appendChild(s.foot);
    setTimeout(function () { try { input.focus(); } catch (_) {} }, 60);
    return s;
  }

  function buildPasteSheet() {
    var s = buildSheet({ title: "Add medicines", sub: "Paste or type one medicine per line" });
    var ta = el("textarea", { cls: "ml-textarea", attrs: { "data-ml-paste-input": "1", spellcheck: "false" },
      placeholder: "metformin 500 mg BD\ntelmisartan 40 mg OD\ninj ceftriaxone 1 g IV BD" });
    ta.value = _pasteState.value || "";
    s.body.appendChild(ta);
    var reviewWrap = el("div"); s.body.appendChild(reviewWrap);
    var reader = el("button", { cls: "ml-mini-btn", text: "Find drug names with OpenMed", attrs: { type: "button" } });
    var readerNote = el("div", { cls: "ml-aside-note", text: "Reads pasted text on this device. First use downloads a 134 MB model. Review every suggested medicine." });
    s.body.insertBefore(reader, reviewWrap); s.body.insertBefore(readerNote, reviewWrap);
    reader.addEventListener("click", function () {
      var original = ta.value;
      if (!original.trim() || reader.disabled) return;
      if (!window.SMD_DDI_CATALOG) { readerNote.textContent = "Drug reader unavailable. Enter one medicine per line."; return; }
      reader.disabled = true; reader.textContent = "Reading on this device…";
      readerNote.textContent = "Preparing OpenMed and reading drug names. The first download may take a minute. Your text stays on this device.";
      window.SMD_DDI_CATALOG.extract(original).then(function (mentions) {
        if (!ta.isConnected || ta.value !== original) return;
        if (!mentions.length) { readerNote.textContent = "No drug names detected. Enter one medicine per line or use search."; return; }
        _pasteState.rows = mentions.map(function (mention) {
          var entry = parseEntry(mention.text); entry.raw = mention.text;
          return { entry: entry, include: false };
        });
        readerNote.textContent = "Review and select the detected drug names below. Doses and timing are not extracted.";
        drawReview();
      }).catch(function (e) { if (ta.isConnected) readerNote.textContent = e.message === "timeout" ? "Reader timed out. You can retry or enter one medicine per line." : e.message; })
        .then(function () { reader.disabled = false; reader.textContent = "Find drug names with OpenMed"; });
    });
    function drawReview() {
      reviewWrap.textContent = "";
      if (!_pasteState.rows.length) return;
      reviewWrap.appendChild(el("div", { cls: "ml-search-label", text: _pasteState.rows.length + " detected" }));
      var list = el("div", { cls: "ml-paste-list" });
      _pasteState.rows.forEach(function (row, idx) {
        var item = el("label", { cls: "ml-paste-item", attrs: { "data-ml-paste-item": String(idx) } });
        var cb = el("input", { type: "checkbox" }); cb.checked = row.include;
        cb.addEventListener("change", function () { row.include = cb.checked; });
        item.appendChild(cb);
        var txt = el("div");
        txt.appendChild(el("span", { text: row.entry.generic ? cap(row.entry.generic) : (row.entry.raw || "Unnamed") }));
        var line = fieldSummary(row.entry); if (line) txt.appendChild(el("div", { cls: "ml-paste-item-sub", text: line }));
        if (!row.entry.generic) txt.appendChild(el("div", { cls: "ml-paste-item-sub", text: "needs review" }));
        item.appendChild(txt);
        list.appendChild(item);
        if (!row.entry.generic && row.entry.candidates && row.entry.candidates.length) {
          renderCandidateChips(list, row.entry.candidates, function (c) {
            row.entry.generic = cleanGeneric(c.generic); row.entry.confidence = "high"; row.entry.fuzzy = false; drawReview();
          });
        }
      });
      reviewWrap.appendChild(list);
    }
    ta.addEventListener("input", function () {
      _pasteState.value = ta.value;
      var parsedList = _pasteState.value.trim() ? parsePasted(_pasteState.value) : [];
      _pasteState.rows = parsedList.map(function (entry) { return { entry: entry, include: true }; });
      drawReview();
    });
    drawReview();
    var addBtn = el("button", { cls: "ml-check-btn", text: "Add medicines", attrs: { "data-ml-paste-add": "1", type: "button" } });
    addBtn.addEventListener("click", function () {
      var added = 0;
      _pasteState.rows.forEach(function (row) { if (row.include) { add(row.entry, "paste"); if (row.entry.generic) pushRecent(row.entry.generic); added++; } });
      _pasteState = { value: "", rows: [] };
      s.close();
      if (added) toast("Added " + added + " medicine" + (added > 1 ? "s" : ""));
    });
    s.foot.appendChild(el("button", { cls: "ml-sheet-cancel", text: "Cancel", attrs: { type: "button" } })).addEventListener("click", s.close);
    s.foot.appendChild(addBtn);
    s.wrap.appendChild(s.foot);
    setTimeout(function () { try { ta.focus(); } catch (_) {} }, 60);
    return s;
  }

  // --- Scan pipeline: file/camera/PDF → compress → scanExtract → review -----
  function scanProgress(msg, err) {
    if (!_root) return;
    var ov = _root.querySelector(".ml-scan-ov");
    if (!ov) { ov = el("div", { cls: "ml-scan-ov" }); _root.appendChild(ov); }
    ov.textContent = "";
    var box = el("div", { cls: "ml-scan-box" });
    if (err) {
      box.appendChild(el("div", { cls: "ml-scan-err", text: msg }));
      var close = el("button", { cls: "ml-panel-add-btn", text: "Close" });
      close.addEventListener("click", function () { ov.remove(); });
      box.appendChild(close);
    } else {
      box.appendChild(el("div", { cls: "ml-scan-spin", attrs: { "aria-hidden": "true" } }));
      box.appendChild(el("div", { text: msg }));
    }
    ov.appendChild(box);
  }
  function scanProgressDone() { if (_root) { var ov = _root.querySelector(".ml-scan-ov"); if (ov) ov.remove(); } }

  // Open the OS file/camera picker (image or PDF). Camera capture on mobile.
  function startScan() {
    // Native: <input type=file>.click() opens no picker in WKWebView — use the Camera
    // plugin (Camera/Photos action sheet) and feed the dataUrl into the SAME OCR path.
    // NOTE: Camera returns IMAGES only — PDF scan stays web-only.
    if (window.SMD_IS_NATIVE && window.SMD_NATIVE) {
      window.SMD_NATIVE.pickImage({ prompt: true }).then(function (dataUrl) {
        scanProgress("Compressing image…");
        _compressImage(dataUrl, function (d) {
          if (!d) return scanProgress("Could not read this image.", true);
          runScanOcr(d);
        });
      }).catch(function () {});
      return;
    }
    var inp = document.createElement("input"); inp.type = "file";
    inp.accept = "image/*,application/pdf";
    inp.setAttribute("capture", "environment");   // rear camera on mobile; ignored on desktop
    inp.style.display = "none";
    document.body.appendChild(inp);
    inp.addEventListener("change", function () { var f = inp.files && inp.files[0]; if (f) handleScanFile(f); inp.remove(); });
    inp.click();
  }
  function handleScanFile(file) {
    if (file.type === "application/pdf") {
      scanProgress("Reading PDF…");
      loadPdfJs().then(function (pdfjs) {
        var fr = new FileReader();
        fr.onload = function () {
          pdfjs.getDocument({ data: new Uint8Array(fr.result) }).promise.then(function (pdf) {
            var pages = Math.min(pdf.numPages, 3);   // cap pages sent to OCR
            scanProgress("Rendering " + pages + " of " + pdf.numPages + " page(s)…");
            renderPdfPageToImage(pdf, 1, function (img) {
              if (!img) return scanProgress("Could not read this PDF. Try a photo instead.", true);
              runScanOcr(img);
            });
          }).catch(function () { scanProgress("Could not open this PDF.", true); });
        };
        fr.readAsArrayBuffer(file);
      }).catch(function () { scanProgress("PDF support unavailable offline: try a photo.", true); });
      return;
    }
    // image: compress client-side BEFORE any AI call (raw file never sent)
    scanProgress("Compressing image…");
    _compressImage(file, function (dataUrl) {
      if (!dataUrl) return scanProgress("Could not read this image.", true);
      runScanOcr(dataUrl);
    });
  }
  function runScanOcr(dataUrl) {
    scanProgress("Reading medicines from image…");
    // Call via window.MEDLIST so tests can stub scanExtract.
    var fn = (window.MEDLIST && window.MEDLIST.scanExtract) || scanExtract;
    // Absolute backstop: on native, a stalled on-device OCR / vision call can otherwise leave
    // this spinner up forever (seen on some iPhones where Apple Vision OCR never returned).
    // The native plugin now self-times-out too, but race here as well so the UI ALWAYS recovers
    // with a clear next step even if the bridge never settles. (CapacitorHttp ignores
    // AbortController, so a plain setTimeout race is the reliable guard — see reasoning.js.)
    var settled = false;
    var _t0 = Date.now();
    // SPEED: a signed-in session's Firestore/Firebase traffic saturates the native bridge and STARVES
    // this cloud OCR call (confirmed on-device: with Firestore paused a stuck 45s scan finished in
    // 8.4s; guest is fast because it has no Firestore). Pause Firestore until this scan settles, then
    // resume (+50s safety timer so it is never left offline). The OCR + /api/ai/vision call don't use
    // Firestore, so the result is unaffected — only the thread-starving sync is removed.
    var _fsResumed = false;
    function _fsResume() { if (_fsResumed) return; _fsResumed = true; try { if (window.SMD_DB && SMD_DB.enableNetwork) SMD_DB.enableNetwork(); } catch (e) {} }
    var _fsPause = Promise.resolve();
    try { if (window.SMD_DB && SMD_DB.disableNetwork) { _fsPause = Promise.resolve(SMD_DB.disableNetwork()).catch(function () {}); setTimeout(_fsResume, 50000); } } catch (e) {}
    // Diagnostics: append a compact trace (elapsed + last scan stage) to any error/timeout so a
    // device that struggles can be pinpointed even without a tethered Mac. window.__SMD_SCAN_DIAG
    // is set by SMD_AI.readImage; also mirrored to the console with the [SMD-SCAN] prefix.
    function diagLine() {
      var d = window.__SMD_SCAN_DIAG;
      var secs = ((Date.now() - _t0) / 1000).toFixed(1);
      var extra = d ? (" · " + (d.stage || "?") + (d.lines != null ? " · " + d.lines + " lines" : "") + (d.ocrMs != null ? " · ocr " + d.ocrMs + "ms" : "")) : "";
      return " (" + secs + "s" + extra + ")";
    }
    function done(msg, err) { scanProgressDone(); scanProgress(msg + diagLine(), err); try { console.info("[SMD-SCAN] result", msg, window.__SMD_SCAN_DIAG || {}); } catch (e) {} }
    var timer = setTimeout(function () {
      if (settled) return; settled = true; _fsResume();
      done("Reading the image timed out. Try a clearer, well-lit photo, or enter medicines manually.", true);
    }, 45000);
    _fsPause.then(function () { return fn(dataUrl); }).then(function (rows) {
      if (settled) return; settled = true; clearTimeout(timer); _fsResume();
      scanProgressDone();
      if (!rows || !rows.length) { done("No medicines could be read confidently. Please enter them manually.", true); return; }
      _openScanReview(rows, dataUrl);
    }).catch(function (err) {
      if (settled) return; settled = true; clearTimeout(timer); _fsResume();
      done((err && err.userMessage) ? err.userMessage + " Enter medicines manually, or use Private Device OCR." : "Could not read the image. Enter medicines manually.", true);
    });
  }
  // Clinician REVIEW — nothing is added until "Add selected". rows are candidate
  // parse results (or raw OCR rows, which are normalised here).
  function _openScanReview(rows, dataUrl) {
    scanProgressDone();
    var norm = (rows || []).map(function (r) {
      // A parseEntry() result carries a `raw` string + `candidates` array. A raw OCR
      // row does not — normalise it (maps generic, sets confidence, never silently maps).
      var entry = (r && typeof r.raw === "string" && Array.isArray(r.candidates)) ? r : normalizeScanRow(r);
      if (!entry) return null;
      return { entry: entry, include: true, editText: entry.detected_text || entry.raw || "" };
    }).filter(Boolean);
    _scanState = { rows: norm };
    _view = "scan";
    dataUrl = null;   // drop the raw image reference immediately after extraction
    render();
  }

  function renderScan() {
    _root.textContent = "";
    _root.classList.add("ml-root");

    var header = el("div", { cls: "ml-header" });
    header.appendChild(el("h2", { cls: "ml-title", text: "Review scanned medicines" }));
    header.appendChild(el("p", { cls: "ml-subtitle", text: "Verify each row against the original. Nothing is added until you confirm." }));
    header.appendChild(el("div", { cls: "ml-advisory",
      text: "Extracted for review only: confirm every medicine, strength, route, and frequency. Illegible or unmapped rows need manual review." }));
    _root.appendChild(header);

    var body = el("div", { cls: "ml-body" });
    var listWrap = el("div", { cls: "ml-scan-rows" });

    _scanState.rows.forEach(function (row, idx) {
      var entry = row.entry;
      var flagged = !entry.generic || entry.confidence === "low";
      var card = el("div", { cls: "ml-scan-row" + (flagged ? " ml-scan-flagged" : ""),
        attrs: Object.assign({ "data-ml-scan-row": String(idx) }, flagged ? { "data-ml-flagged": "1" } : {}) });

      var top = el("div", { cls: "ml-scan-top" });
      var cb = el("input", { type: "checkbox" });
      cb.checked = row.include;
      cb.addEventListener("change", function () { row.include = cb.checked; });
      top.appendChild(cb);

      var titleWrap = el("div", { cls: "ml-scan-titlewrap" });
      titleWrap.appendChild(el("div", { cls: "ml-scan-mapped", text: entry.generic || "Not mapped" }));
      // detected_text preserved verbatim (textContent — never innerHTML)
      titleWrap.appendChild(el("div", { cls: "ml-scan-detected", text: entry.detected_text || entry.raw || "" }));
      top.appendChild(titleWrap);

      var confBadge = el("span", { cls: "ml-conf-badge ml-conf-" + (entry.confidence || "low"), text: (entry.confidence || "low") });
      top.appendChild(confBadge);
      card.appendChild(top);

      var line = fieldLine(entry);
      if (line) card.appendChild(el("div", { cls: "ml-scan-line", text: line }));

      // editable field — clinician can correct the detected text before adding
      var edit = el("input", { cls: "ml-input ml-scan-edit", type: "text",
        attrs: { "data-ml-scan-edit": String(idx), placeholder: "Correct or complete this medicine…" } });
      edit.value = row.editText;
      edit.addEventListener("input", function () {
        row.editText = edit.value;
        row.entry = normalizeScanRow({ detected_text: edit.value, confidence: entry.confidence });
        // re-render only this card's mapped label + flag lazily on next full render
      });
      card.appendChild(edit);

      if (flagged) {
        var flag = el("div", { cls: "ml-scan-flag", html: mlIco("warn") + " Review manually, not confidently mapped" });
        card.appendChild(flag);
        if (entry.candidates && entry.candidates.length) {
          renderCandidateChips(card, entry.candidates, function (c) {
            row.entry = Object.assign({}, row.entry, { generic: c.generic, confidence: "high" });
            render();
          });
        }
      }
      listWrap.appendChild(card);
    });

    body.appendChild(listWrap);
    _root.appendChild(body);

    var footer = el("div", { cls: "ml-footer ml-scan-footer" });
    var cancel = el("button", { cls: "mlr-filter-btn", text: "Cancel", attrs: { "data-ml-scan-cancel": "1" } });
    cancel.addEventListener("click", function () { _scanState = { rows: [] }; _view = "list"; render(); });
    var addBtn = el("button", { cls: "ml-check-btn", text: "Add selected", attrs: { "data-ml-scan-add": "1" } });
    addBtn.addEventListener("click", function () {
      _scanState.rows.forEach(function (row) {
        if (!row.include) return;
        // Re-normalise from the (possibly edited) text so a corrected row maps fresh;
        // an unconfirmed row stays unmapped (generic:null) — never silently mapped.
        var entry = row.entry;
        add(Object.assign({}, entry, { confidence: entry.confidence }), "scan");
      });
      _scanState = { rows: [] };
      _view = "list";
      render();
    });
    footer.appendChild(cancel);
    footer.appendChild(addBtn);
    _root.appendChild(footer);
  }

  // Transient hint shown when the Ward-Sync fetch is unavailable / errored.
  function wardHint(msg) {
    if (!_root) return;
    var existing = _root.querySelector(".ml-ward-hint");
    if (existing) { existing.textContent = msg; return; }
    var body = _root.querySelector(".ml-body") || _root;
    body.appendChild(el("div", { cls: "ml-ward-hint", text: msg }));
  }

  function hasResolvedGeneric() {
    return getList().some(function (m) { return m.generic && typeof m.generic === "string" && m.generic.trim(); });
  }

  var REVIEW_DIMENSIONS = ["Drug–drug interactions", "Duplicate therapy", "Bleeding risk",
    "QT prolongation", "Renal risk", "Hyperkalaemia", "CNS depression"];

  function renderReviewAside(container) {
    var card = el("div", { cls: "ml-aside-card" });
    card.appendChild(el("div", { cls: "ml-aside-title", text: "Interaction check reviews" }));
    var list = el("div", { cls: "ml-review-list" });
    REVIEW_DIMENSIONS.forEach(function (d) { list.appendChild(el("div", { cls: "ml-review-chip", text: d })); });
    card.appendChild(list);
    card.appendChild(el("div", { cls: "ml-aside-note",
      text: "Add patient context so kidney, QTc, electrolyte, pregnancy, age and comorbidity rules can fire. Kept in memory only, never saved." }));
    var form = el("div", { cls: "ml-ctx-form" });
    function ctxField(label, key, type, placeholder) {
      var wrap = el("label", { cls: "ml-ctx-field" });
      wrap.appendChild(el("span", { cls: "ml-ctx-label", text: label }));
      var input;
      if (type === "pregnancy" || type === "hepatic" || type === "yesno") {
        input = el("select", { cls: "ml-ctx-input", attrs: { "aria-label": label } });
        var opts = type === "hepatic" ? [["", "Not answered"], ["none", "None"], ["mild", "Mild / moderate"], ["severe", "Severe"]]
                                        : [["", "Not answered"], ["no", "No"], ["yes", "Yes"]];
        opts.forEach(function (o) { var op = el("option", { text: o[1], attrs: { value: o[0] } }); input.appendChild(op); });
        input.value = _ctx[key] || "";
      } else {
        var range = { age: [0, 120], egfr: [0, 200], potassium: [1, 10], magnesium: [0.1, 5], calcium: [0.5, 5], heartRate: [20, 250], qtcMs: [250, 800] }[key] || [0, 9999];
        input = el("input", { cls: "ml-ctx-input", attrs: { type: "number", inputmode: "decimal", min: range[0], max: range[1], step: "any", placeholder: placeholder || "", "aria-label": label } });
        input.value = _ctx[key] != null ? _ctx[key] : "";
      }
      function saveCtx() {
        if (input.value === "") { delete _ctx[key]; return; }
        if (input.type === "number") {
          var n = Number(input.value);
          if (!isFinite(n) || n < Number(input.min) || n > Number(input.max)) { delete _ctx[key]; return; }
        }
        _ctx[key] = input.value;
      }
      input.addEventListener("change", saveCtx);
      input.addEventListener("input", saveCtx);
      wrap.appendChild(input); form.appendChild(wrap);
    }
    ctxField("Age (years)", "age", "number", "e.g. 68");
    ctxField("eGFR / CrCl", "egfr", "number", "e.g. 45");
    ctxField("Potassium (mmol/L)", "potassium", "number", "e.g. 4.6");
    ctxField("QTc (ms)", "qtcMs", "number", "e.g. 460");
    ctxField("Magnesium (mmol/L)", "magnesium", "number", "e.g. 0.8");
    ctxField("Calcium (mmol/L)", "calcium", "number", "e.g. 2.3");
    ctxField("Heart rate (bpm)", "heartRate", "number", "e.g. 72");
    ctxField("Pregnant?", "pregnancy", "pregnancy");
    ctxField("Breastfeeding?", "breastfeeding", "yesno");
    ctxField("Liver impairment", "hepatic", "hepatic");
    ctxField("Heart failure?", "heart_failure", "yesno");
    ctxField("Asthma / COPD?", "asthma_copd", "yesno");
    ctxField("Alcohol use?", "alcohol_use", "yesno");
    ctxField("Recently stopped smoking?", "smoking_cessation", "yesno");
    ctxField("G6PD deficiency?", "g6pd_deficiency", "yesno");
    card.appendChild(form);
    container.appendChild(card);
  }

  function render() {
    if (!_root) return;
    if (_view === "results") { renderResults(); return; }
    if (_view === "scan") { renderScan(); return; }
    _root.textContent = "";
    _root.classList.add("ml-root");

    var list = getList();
    var showUndoRow = _undoingId && _lastRemoved && _lastRemoved.med && _lastRemoved.med.id === _undoingId;
    
    // Group selected medications into clinical medications
    var clinicalList = getClinicalList(list);
    var resolved = clinicalList.filter(function (m) { return m.generic && String(m.generic).trim(); }).length;
    var present = clinicalList.filter(function (m) {
      return (m.generic && String(m.generic).trim()) || (m.name && String(m.name).trim()) || (m.raw && String(m.raw).trim());
    }).length;

    var work = el("div", { cls: "ml-work" + (present > 0 ? " ml-work-populated" : " ml-work-empty") });
    var main = el("div", { cls: "ml-main" });
    var aside = el("div", { cls: "ml-aside" });

    // ---- left / first: add medicines (form first) ----
    var head = el("div", { cls: "ml-empty-head" });
    head.appendChild(el("div", { cls: "ml-eyebrow", text: "Medication list" }));
    head.appendChild(el("div", { cls: "ml-empty-title",
      text: present > 0 ? "Add another medicine" : "What is the patient taking?" }));
    head.appendChild(el("div", { cls: "ml-empty-sub",
      text: present > 0 ? "Search, paste, scan or import to build the list."
                        : "Add at least two medicines to screen for interactions." }));
    main.appendChild(head);
    renderActionGrid(main, present > 0);

    // ---- right / second: the list itself, designed even when empty ----
    var panel = el("section", { cls: "ml-list-panel", attrs: { "aria-label": "Your medication list" } });
    var lh = el("div", { cls: "ml-list-head" });
    lh.appendChild(el("div", { cls: "ml-list-count", text: "Your list" }));
    lh.appendChild(el("div", { cls: "ml-list-badge",
      text: present + (present === 1 ? " medicine" : " medicines") }));
    panel.appendChild(lh);
    // Real progress toward the 2-medicine minimum, never a fake number.
    var prog = el("div", { cls: "ml-progress", attrs: { "aria-hidden": "true" } });
    var fill = el("div", { cls: "ml-progress-fill" });
    fill.style.width = Math.min(100, present * 50) + "%";
    prog.appendChild(fill);
    panel.appendChild(prog);
    panel.appendChild(el("div", { cls: "ml-progress-label",
      text: present >= 2 ? "Ready to check" : present + " of 2 minimum added" }));

    if (!list.length && !showUndoRow) {
      var empty = el("div", { cls: "ml-list-empty" });
      empty.appendChild(el("div", { cls: "ml-list-empty-t", text: "No medicines yet" }));
      empty.appendChild(el("div", { cls: "ml-list-empty-d",
        text: "Medicines you add appear here so you can review the list before checking." }));
      panel.appendChild(empty);
    } else {
      var actions = el("div", { cls: "ml-list-actions" });
      var addMore = el("button", { cls: "ml-mini-btn ml-mini-btn-primary", html: mlIco("plus") + " Add medicine", attrs: { type: "button", "data-ml-add-more": "1" } });
      addMore.addEventListener("click", function () { _openAdd = "index"; render(); });
      var clearBtn = el("button", { cls: "ml-mini-btn", text: "Clear all", attrs: { type: "button" } });
      clearBtn.addEventListener("click", function () { clearAll(); _openAdd = null; render(); });
      var saveBtn = el("button", { cls: "ml-mini-btn", text: "Save draft", attrs: { type: "button" } });
      saveBtn.addEventListener("click", function () { try { localStorage.setItem("smd_medlist_draft", JSON.stringify(getList())); } catch (_) {} toast("Draft saved"); });
      actions.appendChild(addMore); actions.appendChild(clearBtn); actions.appendChild(saveBtn);
      panel.appendChild(actions);
      var rows = el("div", { cls: "ml-rows", attrs: { id: "ml-cards" } });
      if (showUndoRow) rows.appendChild(renderMedCard(_lastRemoved.med));
      clinicalList.forEach(function (clinicalMed) { rows.appendChild(renderClinicalMedCard(clinicalMed)); });
      panel.appendChild(rows);
    }
    aside.appendChild(panel);
    renderReviewAside(aside);

    work.appendChild(main); work.appendChild(aside);
    if (_checking) work.setAttribute("inert", "");
    _root.appendChild(work);

    // ---- sticky CTA (always visible, count-aware) ----
    var footer = el("div", { cls: "ml-footer" });
    var inner = el("div", { cls: "ml-footer-inner" });
    var canCheck = present >= 2;
    var checkBtn = el("button", { cls: "ml-check-btn",
      text: present > 0 ? ("Check " + present + " medicine" + (present !== 1 ? "s" : "")) : "Check interactions",
      attrs: { id: "ml-check", type: "button" } });
    if (!canCheck || _checking) checkBtn.disabled = true;
    if (_checking) { checkBtn.textContent = "Checking medicines…"; checkBtn.setAttribute("aria-busy", "true"); }
    checkBtn.addEventListener("click", function () { if (!checkBtn.disabled) runCheck(); });
    inner.appendChild(checkBtn);
    if (!canCheck) inner.appendChild(el("div", { cls: "ml-footer-hint", text: "Add at least 2 medicines to check interactions." }));
    footer.appendChild(inner);
    _root.appendChild(footer);

    mountOpenSheet();
  }

  // Last-chance brand resolution: for any medicine we could NOT map to a generic
  // locally (typed or pasted brand not in the seed/formulary/pipeline maps), ask
  // the drug-catalogue API to map brand -> composition. Auto-adopt ONLY when the
  // API is unambiguous (one distinct single-ingredient composition); anything
  // ambiguous is left unresolved and surfaced in the coverage warning.
  function apiResolveBrand(name) {
    if (!name) return Promise.resolve(null);
    // Call the public brandSearch (same fn) at call-time so tests can stub it.
    var fn = (window.MEDLIST && typeof window.MEDLIST.brandSearch === "function") ? window.MEDLIST.brandSearch : brandSearch;
    var p; try { p = fn(name); } catch (e) { p = Promise.resolve([]); }
    return Promise.resolve(p).then(function (cands) {
      var comps = {};
      (cands || []).forEach(function (c) {
        if (String(c.brand || "").toLowerCase().trim() !== String(name).toLowerCase().trim()) return;
        var g = cleanGeneric(c.generic);
        if (g) comps[g] = (comps[g] || 0) + 1;
      });
      var keys = Object.keys(comps);
      if (keys.length === 1 && keys[0].indexOf("+") === -1) return keys[0];
      return null;
    }).catch(function () { return null; });
  }
  function resolveUnresolvedViaApi(seq) {
    var pending = getList().filter(function (m) {
      return (!m.generic || !String(m.generic).trim()) && (m.name || m.raw);
    });
    if (!pending.length) return Promise.resolve(0);
    return Promise.all(pending.map(function (m) {
      return apiResolveBrand(m.name || m.raw).then(function (g) {
        if (g && (seq == null || (seq === _checkSeq && _checking)) && _list.indexOf(m) !== -1) { m.generic = g; m.confidence = "high"; m.apiResolved = true; return 1; }
        return 0;
      });
    })).then(function (rs) { _persist(); return rs.reduce(function (a, b) { return a + b; }, 0); });
  }

  function runCheck() {
    if (_checking) return;
    if (!window.INTERACTIONS || !window.INTERACTION_RULES || !window.INTERACTION_RULES.rules || !window.INTERACTION_RULES.rules.length) {
      toast("Interaction data unavailable. Reopen the app and retry."); return;
    }
    // Offline-first: the local engine answers immediately. Brand-API resolution
    // runs in the background and only ever ADDS checked medicines; a network
    // failure can never block or fail the check.
    var seq = ++_checkSeq;
    _results = window.INTERACTIONS.checkInteractions(getList(), _ctx);
    _view = "results"; _hideMinor = true;
    try { if (_results && (_results.critical.length || _results.major.length) && window.SMD_HAPTICS) window.SMD_HAPTICS.warning(); } catch (e) {}
    render();
    var timer;
    var deadline = new Promise(function (resolve) { timer = setTimeout(function () { resolve(0); }, 4000); });
    Promise.race([resolveUnresolvedViaApi(seq), deadline]).then(function (resolved) {
      clearTimeout(timer);
      if (resolved > 0 && _view === "results") {
        _results = window.INTERACTIONS.checkInteractions(getList(), _ctx);
        render();
        toast("Brand lookup finished: results updated");
      }
    }).catch(function () { clearTimeout(timer); });
  }

  function recheckAfterEdit() {
    if (getList().length >= 2) runCheck();
    else { _view = "list"; render(); toast("Fewer than 2 medicines left. Add more to re-check."); }
  }

  function removeGenericAndRecheck(generic) {
    generic = (generic || "").toLowerCase();
    getList().forEach(function (m) { if ((m.generic || "").toLowerCase() === generic) remove(m.id); });
    toast("Removed " + cap(generic));
    recheckAfterEdit();
  }

  // --- Results screen -------------------------------------------------------
  var SEVERITY_LABEL = {
    critical: "Critical",
    major: "Major",
    moderate: "Moderate",
    minor: "Minor",
    monitor: "Monitor"
  };
  function findingCard(finding) {
    // Severity lives in section headings and the details, without per-card pills.
    var bucket = SEVERITY_BUCKET_CLASS[finding.severity] || "monitor";
    var card = el("div", { cls: "mlr-card mlr-card-" + bucket, attrs: { role: "article", "aria-label": (SEVERITY_LABEL[bucket] || "Caution") + " interaction: " + (finding.drugs || []).join(" and ") } });

    var head = el("div", { cls: "mlr-card-head" });
    head.appendChild(el("div", { cls: "mlr-card-pair", text: (finding.drugs || []).join(" + ") || "Medicine" }));
    var sevLabel = SEVERITY_LABEL[bucket] || "Caution";
    card.appendChild(head);

    // one-line consequence, then the action line
    var consequence = finding.effect || finding.mechanism || "";
    if (consequence) card.appendChild(el("div", { cls: "mlr-consequence", text: consequence }));
    if (finding.action) card.appendChild(detailRow("Action", finding.action));

    // "Why?" expand — mechanism / monitoring / source disclosure + optional MaiK explain.
    var why = el("div", { cls: "mlr-why" });
    var whyBtn = el("button", { cls: "mlr-explain-btn", text: "Clinical details", attrs: { type: "button", "aria-expanded": "false" } });
    var whyBody = el("div", { attrs: { hidden: "hidden" } });
    whyBody.appendChild(detailRow("Severity", sevLabel));
    if (finding.mechanism && finding.mechanism !== consequence) whyBody.appendChild(detailRow("Mechanism", finding.mechanism));
    if (finding.monitoring) whyBody.appendChild(detailRow("Monitoring", finding.monitoring));
    if (finding.source) whyBody.appendChild(detailRow("Reference", finding.source));
    if (finding.evidence) whyBody.appendChild(detailRow("Evidence", finding.evidence));
    (finding.sourceUrls || (finding.sourceUrl ? [finding.sourceUrl] : [])).forEach(function (url, index) {
      if (/^https:\/\//.test(url)) whyBody.appendChild(el("a", { text: "Read prescribing information" + (index ? " (" + (index + 1) + ")" : ""), attrs: { href: url, target: "_blank", rel: "noopener noreferrer", style: "display:block;margin-top:8px" } }));
    });

    // Optional MaiK "explain this interaction" — DISPLAY-ONLY; can never change the
    // severity/marker above, add/remove findings, or alter the summary counts.
    var explainWrap = el("div", { cls: "mlr-explain-wrap" });
    var explainBtn = el("button", { cls: "mlr-explain-btn", text: "Explain in plain language",
      attrs: { type: "button", "aria-label": "Explain this interaction" } });
    var explainOut = el("div", { cls: "mlr-explain-out", attrs: { hidden: "hidden" } });
    explainBtn.addEventListener("click", function () {
      if (explainBtn.disabled) return;
      explainBtn.disabled = true;
      explainBtn.textContent = "Loading explanation…";
      var p;
      try { p = window.MEDLIST.explainInteraction(finding); }
      catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(function (text) {
        renderExplanation(explainOut, String(text || ""));
        explainBtn.textContent = "Explanation shown";
      }).catch(function () {
        renderExplanation(explainOut, "Couldn't load explanation: the interaction result stands.", true);
        explainBtn.disabled = false;
        explainBtn.textContent = "Explain in plain language";
      });
    });
    explainWrap.appendChild(explainBtn); explainWrap.appendChild(explainOut);
    whyBody.appendChild(explainWrap);

    whyBtn.addEventListener("click", function () {
      var closed = whyBody.hasAttribute("hidden");
      if (closed) { whyBody.removeAttribute("hidden"); whyBtn.setAttribute("aria-expanded", "true"); whyBtn.textContent = "Hide details"; }
      else { whyBody.setAttribute("hidden", "hidden"); whyBtn.setAttribute("aria-expanded", "false"); whyBtn.textContent = "Clinical details"; }
    });
    why.appendChild(whyBody);

    // "What now?" — the concrete next step: remove (or plan to replace) an implicated
    // drug, then re-check. Turns the finding into a decision, not just a warning.
    var whatBtn = el("button", { cls: "mlr-whatnow-btn", text: "Review options", attrs: { type: "button", "aria-expanded": "false" } });
    var whatBody = el("div", { cls: "mlr-whatnow", attrs: { hidden: "hidden" } });
    whatBody.appendChild(el("div", { cls: "mlr-whatnow-lead",
      text: finding.action || "Review whether all these medicines are needed; stop or replace the least essential, or apply the monitoring above." }));
    var inList = (finding.drugs || []).filter(function (g) { return hasGeneric(g); });
    if (inList.length) {
      whatBody.appendChild(el("div", { cls: "mlr-whatnow-label", text: "Try a change in this checklist:" }));
      var acts = el("div", { cls: "mlr-whatnow-actions" });
      inList.forEach(function (g) {
        var b = el("button", { cls: "mlr-remove-drug", text: "Exclude " + cap(g), attrs: { type: "button" } });
        b.addEventListener("click", function () { removeGenericAndRecheck(g); });
        acts.appendChild(b);
      });
      whatBody.appendChild(acts);
    }
    whatBody.appendChild(el("div", { cls: "mlr-whatnow-note",
      text: "Changes here affect only this checklist, not the prescription. Confirm any treatment change against the clinical record and local protocol." }));
    whatBtn.addEventListener("click", function () {
      var closed = whatBody.hasAttribute("hidden");
      if (closed) { whatBody.removeAttribute("hidden"); whatBtn.setAttribute("aria-expanded", "true"); }
      else { whatBody.setAttribute("hidden", "hidden"); whatBtn.setAttribute("aria-expanded", "false"); }
    });

    var controls = el("div", { cls: "mlr-controls" });
    controls.appendChild(whatBtn); controls.appendChild(whyBtn);
    card.appendChild(controls);
    card.appendChild(whatBody);
    card.appendChild(why);
    return card;
  }

  // Render the AI explanation as a clearly-labelled, display-only secondary block.
  // Text is set via textContent only (never innerHTML) so nothing from the AI can
  // inject markup, and no raw JSON/ids/provider strings leak into the DOM.
  function renderExplanation(container, text, isError) {
    container.textContent = "";
    container.removeAttribute("hidden");
    container.classList.toggle("mlr-explain-err", !!isError);
    if (!isError) {
      container.appendChild(el("div", { cls: "mlr-explain-label", text: "Explanation" }));
      container.appendChild(el("div", { cls: "mlr-explain-note",
        text: "AI explanation of this rule: the interaction finding above is unchanged." }));
    }
    container.appendChild(el("div", { cls: "mlr-explain-body", text: text }));
  }

  var SEVERITY_BUCKET_CLASS = {
    contraindicated: "critical",
    major: "major",
    moderate: "moderate",
    minor: "minor",
    monitor: "monitor"
  };

  function detailRow(label, value) {
    var row = el("div", { cls: "mlr-detail" });
    row.appendChild(el("span", { cls: "mlr-detail-label", text: label }));
    row.appendChild(el("span", { cls: "mlr-detail-val", text: value }));
    return row;
  }

  function resultsSection(container, title, findings) {
    if (!findings || !findings.length) return;
    var sec = el("div", { cls: "mlr-section" });
    var h = el("div", { cls: "mlr-section-h" });
    h.appendChild(el("span", { cls: "mlr-section-title", text: title }));
    h.appendChild(el("span", { cls: "mlr-section-count", text: String(findings.length) }));
    sec.appendChild(h);
    findings.forEach(function (f) { sec.appendChild(findingCard(f)); });
    container.appendChild(sec);
  }

  function summaryChip(container, cls, label, count) {
    var c = el("div", { cls: "mlr-chip mlr-chip-" + cls + (count ? "" : " mlr-chip-zero") });
    c.appendChild(el("span", { cls: "mlr-chip-num", text: String(count) }));
    c.appendChild(el("span", { text: label }));
    container.appendChild(c);
  }
  function notDuplicate(f) { return !/duplicate/.test(f.ruleType || ""); }

  function renderResults() {
    _root.textContent = "";
    _root.classList.add("ml-root");
    var res = _results || { critical: [], major: [], moderate: [], minor: [], monitor: [], duplicates: [], combinations: [], reviewedCount: 0 };
    var cov = res.coverage || { submittedCount: res.reviewedCount, reviewedCount: res.reviewedCount, classifiedCount: res.reviewedCount, unclassified: [], unchecked: [], datasetVersion: "" };

    var work = el("div", { cls: "ml-work" });
    work.style.gridTemplateColumns = "minmax(0,1fr)";    // results are single-column; minmax so a long drug name wraps instead of widening the track
    var main = el("div", { cls: "ml-main" });

    // ---- strong summary panel: title + reviewed count + severity count chips ----
    var panel = el("div", { cls: "mlr-summary-panel" });
    panel.appendChild(el("div", { cls: "mlr-summary-title", text: "Review before prescribing" }));
    var checkedN = cov.reviewedCount, submittedN = cov.submittedCount || res.reviewedCount;
    panel.appendChild(el("div", { cls: "mlr-summary-sub",
      text: "Limited rule screen: " + submittedN + " medicine" + (submittedN !== 1 ? "s" : "") + " submitted" }));
    var minorCount = res.minor.filter(notDuplicate).length + res.monitor.filter(notDuplicate).length;
    var chips = el("div", { cls: "mlr-chips" });
    summaryChip(chips, "critical", "Critical", res.critical.length);
    summaryChip(chips, "major", "Major", res.major.length);
    summaryChip(chips, "monitor", "Moderate", res.moderate.filter(notDuplicate).length);
    summaryChip(chips, "duplicate", "Minor / monitor", minorCount);
    panel.appendChild(chips);
    var assessed = (cov.contextAssessed || {});
    var assessedNames = [["age","age"],["egfr","kidney function"],["potassium","potassium"],["magnesium","magnesium"],["calcium","calcium"],["heartRate","heart rate"],["qtc","QTc"],["pregnancy","pregnancy"],["hepatic","liver"],["heartFailure","heart failure"],["alcoholUse","alcohol"],["breastfeeding","breastfeeding"],["asthmaCopd","asthma/COPD"],["smokingCessation","smoking cessation"]]
      .filter(function (p) { return assessed[p[0]]; }).map(function (p) { return p[1]; });
    var missingNames = [["age","age"],["egfr","kidney function"],["potassium","potassium"],["magnesium","magnesium"],["qtc","QTc"],["pregnancy","pregnancy"],["hepatic","liver"]]
      .filter(function (p) { return !assessed[p[0]]; }).map(function (p) { return p[1]; });
    panel.appendChild(el("div", { cls: "ml-aside-note",
      text: (window.SMD_DRUGS_SAFETY ? SMD_DRUGS_SAFETY.coverageText(SMD_DRUGS_SAFETY.coverage(window.INTERACTION_RULES)) + " " : "") +
        (assessedNames.length ? "Patient context assessed: " + assessedNames.join(", ") + ". " : "No patient context entered. ") +
        (missingNames.length ? "Not assessed: " + missingNames.join(", ") + " - add these on the medication list screen, they can change the answer." : "All context fields assessed.") }));
    if (cov.datasetVersion) panel.appendChild(el("div", { cls: "mlr-dataset-note",
      text: "Interaction dataset " + cov.datasetVersion }));
    main.appendChild(panel);

    // ---- coverage warning: any medicine NOT screened must be shown, never hidden ----
    var unchecked = (cov.unchecked || []), unclassified = (cov.unclassified || []), noRuleCoverage = (cov.noRuleCoverage || []);
    if (unchecked.length || unclassified.length || noRuleCoverage.length) {
      var warn = el("div", { cls: "mlr-coverage-warn" });
      warn.appendChild(el("div", { cls: "mlr-coverage-warn-title", html: mlIco("warn") + " Not fully checked" }));
      if (unchecked.length) warn.appendChild(el("div", { cls: "mlr-coverage-warn-line",
        text: "Not recognised, NOT checked for any interaction: " + unchecked.join(", ") + ". Verify the name/spelling or check these manually." }));
      if (unclassified.length) warn.appendChild(el("div", { cls: "mlr-coverage-warn-line",
        text: "Limited class coverage for: " + unclassified.map(cap).join(", ") + "." }));
      if (noRuleCoverage.length) warn.appendChild(el("div", { cls: "mlr-coverage-warn-line",
        text: "No active interaction-rule coverage for: " + noRuleCoverage.map(cap).join(", ") + ". Drug-name recognition does not establish safety." }));
      main.appendChild(warn);
    }

    // ---- controls ----
    var filters = el("div", { cls: "mlr-filters" });
    var backBtn = el("button", { cls: "mlr-filter-btn mlr-back-btn", text: "‹ Back to medicines", attrs: { id: "mlr-back", type: "button" } });
    backBtn.addEventListener("click", function () { _view = "list"; render(); });
    var toggle = el("button", { cls: "mlr-filter-btn", attrs: { id: "mlr-toggle-minor", type: "button" },
      text: _hideMinor ? ("Show minor (" + (res.minor.filter(notDuplicate).length + res.monitor.filter(notDuplicate).length) + ")") : "Hide minor" });
    toggle.addEventListener("click", function () { _hideMinor = !_hideMinor; render(); });
    filters.appendChild(backBtn); filters.appendChild(toggle);
    main.appendChild(filters);

    // ---- grouped sections (duplicates shown once, in their own section) ----
    var minorFindings = _hideMinor ? [] : res.minor.filter(notDuplicate).concat(res.monitor.filter(notDuplicate));
    var monitoring = res.moderate.filter(notDuplicate);
    resultsSection(main, "Critical: act now", res.critical);
    resultsSection(main, "Major: review before prescribing", res.major);
    resultsSection(main, "Moderate: review and monitor", monitoring);
    resultsSection(main, "Minor / monitor", minorFindings);
    resultsSection(main, "Duplicate therapy", (res.duplicates || []).slice());

    var anyShown = res.critical.length || res.major.length || monitoring.length || minorFindings.length || (res.duplicates || []).length;
    if (!anyShown && (res.minor.length || res.monitor.length)) main.appendChild(el("div", { cls: "mlr-none", text: (res.minor.length + res.monitor.length) + " minor/monitor finding(s) hidden. Use Show minor to review them." }));
    if (!anyShown && !res.minor.length) {
      // NEVER show a reassuring "all clear" — absence of a rule is not proof of safety,
      // and it must read differently when some medicines could not be screened.
      var incomplete = unchecked.length || unclassified.length || noRuleCoverage.length;
      var none = el("div", { cls: "mlr-none" + (incomplete ? " mlr-none-partial" : "") });
      none.appendChild(el("div", { cls: "mlr-none-head",
        text: incomplete
          ? "Safety not established: some medicines could not be checked"
          : "Safety not established: no matching rule" }));
      none.appendChild(el("div", { cls: "mlr-none-sub",
        text: "This is a screen against an open, non-exhaustive dataset: it does NOT confirm the combination is safe. Absence of a finding is not clearance. Verify important decisions against the drug label, a pharmacist, or local protocol." }));
      main.appendChild(none);
    }

    work.appendChild(main);
    _root.appendChild(work);

    // ---- sticky footer: return to the list ----
    var footer = el("div", { cls: "ml-footer" });
    var inner = el("div", { cls: "ml-footer-inner" });
    var back = el("button", { cls: "ml-check-btn", text: "Back to medication list", attrs: { type: "button" } });
    back.addEventListener("click", function () { _view = "list"; render(); });
    inner.appendChild(back); footer.appendChild(inner);
    _root.appendChild(footer);
  }

  function injectStyles() {
    if (document.getElementById("ml-styles")) return;
    var css = [
".ml-root{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;font-family:var(--sans,system-ui);color:var(--ink,#14202b)}",
/* ---- shell header (markup in drugs.js) ---- */
".ddi-overlay{background:var(--paper,#f6f7f5)}",
".ddi-head{position:sticky;top:0;z-index:6;display:flex;align-items:center;gap:12px;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:var(--panel,#fff);border-bottom:1px solid var(--line,#d7dee3)}",
".ddi-back{flex:0 0 auto;width:38px;height:38px;border-radius:11px;border:1px solid var(--line,#d7dee3);background:var(--panel,#fff);color:var(--teal,#0e6e63);font:700 22px/1 var(--sans);cursor:pointer;display:flex;align-items:center;justify-content:center}",
".ddi-back:active{transform:scale(.94)}",
".ddi-head-titles{flex:1;min-width:0}",
".ddi-head-title{font:800 17px var(--sans);color:var(--ink,#14202b);letter-spacing:-.01em}",
".ddi-head-sub{font:600 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:1px}",
".ddi-patient{flex:0 0 auto;max-width:42%;font:700 12px var(--sans);color:var(--slate,#2d4356);background:var(--paper,#f6f7f5);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:6px 11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".ddi-patient-on{color:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);background:var(--teal-soft,#e3f1ee)}",
"@media(max-width:560px){.ddi-head-title{font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ddi-patient{max-width:40%;font-size:11px;padding:5px 9px}}",
".ddi-advisory{padding:7px 16px;font:600 11.5px var(--sans);color:var(--slate,#2d4356);background:var(--paper,#f6f7f5);border-bottom:1px solid var(--line,#d7dee3)}",
".ddi-body{flex:1;min-height:0}",
/* ---- workspace layout ---- */
".ml-work{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;max-width:1240px;margin:0 auto;width:100%;box-sizing:border-box;padding:14px 16px 18px;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-content:start}",
"@media(min-width:900px){.ml-work{grid-template-columns:minmax(0,63fr) minmax(0,37fr);gap:20px;padding:18px 22px 0}}",
".ml-main{min-width:0}.ml-aside{min-width:0}",
"@media(max-width:899px){.ml-aside{order:2}}",
/* ---- empty state ---- */
".ml-empty-head{margin:2px 0 12px}",
".ml-empty-title{font:800 18px var(--sans);color:var(--ink,#14202b)}",
".ml-empty-sub{font:500 13px var(--sans);color:var(--slate,#2d4356);margin-top:3px;line-height:1.45}",
".ml-action-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-auto-rows:1fr;gap:12px}.ml-type-one{width:100%;min-height:48px;margin-top:12px;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:999px;font-size:13px}",
".ml-action-card{display:flex;flex-direction:column;gap:4px;align-items:flex-start;text-align:left;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:14px;padding:14px;cursor:pointer;transition:border-color .12s,box-shadow .12s;min-height:88px}",
".ml-action-card:hover{border-color:var(--teal,#0e6e63);box-shadow:0 2px 10px rgba(14,110,99,.08)}",
".ml-action-card:active{transform:scale(.99)}",
".ml-action-ic{font-size:22px;line-height:1;display:flex;align-items:center;justify-content:center}",
".ml-ico{width:16px;height:16px;vertical-align:-3px;display:inline-block;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
".ml-action-ic svg{width:26px;height:26px;color:var(--teal,#0a9396)}",
".ml-ward-ic svg{width:24px;height:24px;color:var(--teal,#0a9396)}",
".ml-icon-btn svg{width:17px;height:17px}",
".ml-sheet-close svg{width:16px;height:16px}",
".ml-scan-flag svg,.mlr-coverage-warn-title svg{width:14px;height:14px;vertical-align:-2px;margin-right:4px}",
".ml-action-t{font:700 14px var(--sans);color:var(--ink,#14202b)}",
".ml-action-d{font:500 11.5px var(--sans);color:var(--slate-soft,#5a7184);line-height:1.35}",
".ml-action-primary{border-color:var(--teal,#0e6e63);background:var(--teal-soft,#e3f1ee)}",
".ml-action-card-disabled{opacity:1}",
/* ward sync active card */
".ml-ward-card{margin-top:10px;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:14px;padding:14px;display:flex;align-items:center;gap:12px}",
".ml-ward-ic{font-size:22px}",
".ml-ward-body{flex:1;min-width:0}",
".ml-ward-t{font:700 14px var(--sans);color:var(--ink,#14202b)}",
".ml-ward-d{font:500 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:2px}",
".ml-ward-btn{flex:0 0 auto;background:var(--teal,#0e6e63);color:#fff;border:none;border-radius:10px;padding:9px 14px;font:700 12.5px var(--sans);cursor:pointer;min-height:40px}",
".ml-ward-btn:active{transform:scale(.97)}",
".ml-ward-hint{margin-top:8px;font:600 11.5px var(--sans);color:var(--amber,#92620a)}",
/* ---- med list ---- */
".ml-list-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:2px 0 10px}",
".ml-list-count{font:800 16px var(--sans);color:var(--ink,#14202b)}",
".ml-list-updated{font:500 11.5px var(--sans);color:var(--slate-soft,#5a7184)}",
".ml-list-actions{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 12px}",
".ml-mini-btn{background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:9px;padding:7px 11px;font:600 12px var(--sans);color:var(--slate,#2d4356);cursor:pointer;min-height:36px}",
".ml-mini-btn:hover{border-color:var(--teal,#0e6e63);color:var(--teal,#0e6e63)}",
".ml-mini-btn-primary{color:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);background:var(--teal-soft,#e3f1ee)}",
".ml-rows{display:flex;flex-direction:column;gap:8px}",
".ml-row{display:flex;align-items:center;gap:10px;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:11px;padding:10px 12px}",
".ml-row-main{flex:1;min-width:0}",
".ml-row-title{font:700 14.5px var(--sans);color:var(--ink,#14202b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".ml-row-unmapped{color:var(--amber,#92620a)}",
".ml-row-line{font:500 12px var(--mono,monospace);color:var(--slate,#2d4356);margin-top:2px}",
".ml-row-badges{display:flex;align-items:center;gap:6px;margin-top:5px}",
".ml-source-badge{font:700 9.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;border-radius:6px;padding:2px 7px;border:1px solid var(--line,#d7dee3);color:var(--slate,#2d4356);background:var(--paper,#f6f7f5)}",
".ml-source-index{color:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63);background:var(--teal-soft,#e3f1ee)}",
".ml-source-ghis,.ml-source-wardsync{color:#3457b2;border-color:#b9c8ee;background:#eef2fc}",
".ml-source-scan{color:var(--amber,#92620a);border-color:#f0d49b;background:#fdf2de}",
".ml-conf-badge{font:700 9.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;border-radius:6px;padding:2px 7px;border:1px solid #f0d49b;background:#fdf2de;color:var(--amber,#92620a)}",
".ml-conf-badge.ml-conf-high{background:var(--green-bg,#e7f5ec);border-color:var(--green-line,#aedcc1);color:var(--green,#1c7a4a)}",
".ml-conf-badge.ml-conf-low{background:var(--red-bg,#fbe7e9);border-color:var(--red-line,#efa9b1);color:var(--red,#ab1c2c)}",
".ml-row-acts{display:flex;gap:4px;flex:0 0 auto}",
".ml-icon-btn{min-width:40px;min-height:40px;display:flex;align-items:center;justify-content:center;background:transparent;border:1px solid var(--line,#d7dee3);border-radius:9px;font-size:15px;cursor:pointer;color:var(--slate,#2d4356)}",
".ml-icon-btn:hover{border-color:var(--teal,#0e6e63)}",
".ml-remove-btn{color:var(--red,#ab1c2c)}.ml-remove-btn:hover{border-color:var(--red-line,#efa9b1)}",
".ml-card-removed{display:flex}",
".ml-undo-row{display:flex;justify-content:space-between;align-items:center;width:100%;font:600 13px var(--sans);color:var(--slate,#2d4356);background:var(--panel,#fff);border:1px dashed var(--line,#d7dee3);border-radius:11px;padding:11px 13px}",
".ml-undo-btn{background:transparent;border:none;color:var(--teal,#0e6e63);font:800 13px var(--sans);cursor:pointer}",
".ml-row-grouped{display:flex;flex-direction:column;align-items:stretch;gap:0;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:11px;padding:0}",
".ml-row-group-header{padding:10px 12px 6px;border-bottom:1px dashed var(--line,#d7dee3);background:var(--paper,#f6f7f5);border-top-left-radius:10px;border-top-right-radius:10px}",
".ml-row-group-sublist{display:flex;flex-direction:column;gap:0}",
".ml-sub-row{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--line-soft,#ebf0f3)}",
".ml-sub-row:last-child{border-bottom:none;border-bottom-left-radius:10px;border-bottom-right-radius:10px}",
".ml-sub-row-title{font:500 13px var(--mono,monospace);color:var(--ink,#14202b);flex:1;min-width:0}",
".ml-sub-row-removed{display:flex;padding:8px 12px;background:var(--panel,#fff)}",
/* ---- right aside (summary / pre-run) ---- */
".ml-aside-card{background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:14px;padding:14px 15px}",
".ml-aside-title{font:800 12px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate,#2d4356);margin-bottom:9px}",
".ml-ctx-form{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px} .ml-ctx-field{display:flex;flex-direction:column;gap:5px} .ml-ctx-label{font:650 12px var(--sans);color:var(--slate,#2d4356)} .ml-ctx-input{min-height:48px;border:1px solid var(--line,#d7dee3);border-radius:12px;padding:10px 12px;font:500 16px var(--sans);background:var(--panel,#fff);color:var(--ink,#14202b);box-sizing:border-box;width:100%} .mlr-filter-btn,.ml-mini-btn{min-height:48px} @media(min-width:1024px){.ml-work{max-width:1240px}} .ml-review-list{display:flex;flex-wrap:wrap;gap:6px}",
".ml-review-chip{font:600 11.5px var(--sans);color:var(--slate,#2d4356);background:var(--paper,#f6f7f5);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:5px 10px}",
".ml-aside-note{font:500 11.5px var(--sans);color:var(--slate-soft,#5a7184);margin-top:10px;line-height:1.45}",
/* ---- sticky footer CTA ---- */
".ml-footer{flex:0 0 auto;z-index:6;padding:12px 16px calc(14px + env(safe-area-inset-bottom));background:var(--panel,#fff);border-top:1px solid var(--line,#d7dee3);box-shadow:0 -4px 16px rgba(8,18,26,.06)}",
".ml-footer-inner{max-width:1240px;margin:0 auto}",
".ml-check-btn{width:100%;min-height:52px;background:var(--teal,#0e6e63);color:#fff;border:none;border-radius:13px;padding:14px;font:800 15px var(--sans);cursor:pointer;box-sizing:border-box;letter-spacing:.01em}",
".ml-check-btn:active{transform:scale(.995)}",
".ml-check-btn:disabled{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);cursor:not-allowed;box-shadow:inset 0 0 0 1px var(--teal,#0e6e63)}",
".ml-footer-hint{text-align:center;font:600 11.5px var(--sans);color:var(--slate-soft,#5a7184);margin-top:7px}",
/* ---- bottom sheets ---- */
".ml-scrim{position:fixed;inset:0;z-index:40;background:rgba(8,18,26,.42);opacity:0;animation:mlfade .18s ease forwards}",
"@keyframes mlfade{to{opacity:1}}",
".ml-sheet{position:fixed;left:0;right:0;bottom:0;z-index:41;background:var(--panel,#fff);border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.22);max-height:90vh;display:flex;flex-direction:column;transform:translateY(100%);animation:mlup .26s cubic-bezier(.2,.7,.2,1) forwards}",
"@keyframes mlup{to{transform:none}}",
"@media(min-width:900px){.ml-sheet{left:50%;right:auto;bottom:auto;top:8vh;transform:translate(-50%,20px);width:min(560px,92vw);border-radius:18px;max-height:84vh;animation:mlpop .2s ease forwards}@keyframes mlpop{to{transform:translate(-50%,0)}}}",
".ml-sheet-wrap{display:flex;flex-direction:column;min-height:0;flex:1}",
".ml-sheet-grip{width:38px;height:4px;border-radius:2px;background:var(--line,#d7dee3);margin:8px auto 2px}",
"@media(min-width:900px){.ml-sheet-grip{display:none}}",
".ml-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px 8px}",
".ml-sheet-title{font:800 16px var(--sans);color:var(--ink,#14202b)}",
".ml-sheet-sub{font:500 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:1px}",
".ml-sheet-close{width:34px;height:34px;border-radius:9px;border:1px solid var(--line,#d7dee3);background:var(--panel,#fff);font-size:16px;color:var(--slate,#2d4356);cursor:pointer;flex:0 0 auto}",
".ml-sheet-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:6px 16px 14px;min-height:0}",
// tall search surface so suggestions read as a full, scrollable typeahead list
".ml-sheet-tall{height:88vh;max-height:88vh;height:88dvh;max-height:88dvh}",
"@media(min-width:900px){.ml-sheet-tall{height:78vh;max-height:78vh}}",
// fixed search bar (input stays put while the suggestion list below it scrolls)
".ml-searchbar{flex:0 0 auto;padding:2px 16px 12px;border-bottom:1px solid var(--line,#d7dee3)}",
".ml-search-field{position:relative}.ml-search-field .ml-search-input{padding-right:44px}",
".ml-search-clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:50%;background:rgba(120,130,140,.16);color:var(--ink,#14202b);font:700 13px var(--sans);display:flex;align-items:center;justify-content:center;cursor:pointer}.ml-search-clear[hidden]{display:none}",
".ml-added{height:0;overflow:hidden;opacity:0;font:700 12.5px var(--sans);color:#0f766e;transition:opacity .2s,height .2s,margin .2s}.ml-added.on{height:18px;margin-top:8px;opacity:1}",
".ml-search-hint{font:600 11px var(--sans);color:var(--slate-soft,#5a7184);margin:9px 2px 2px}",
".ml-sheet-foot{padding:12px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line,#d7dee3);display:flex;gap:10px}",
".ml-sheet-foot .ml-check-btn{min-height:48px;font-size:14px}",
".ml-sheet-cancel{flex:0 0 auto;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:13px;padding:0 18px;font:700 14px var(--sans);color:var(--slate,#2d4356);cursor:pointer}",
/* search sheet */
".ml-search-input,.ml-input,.ml-textarea{width:100%;box-sizing:border-box;border:1.5px solid var(--line,#d7dee3);border-radius:11px;padding:12px 13px;font:500 14.5px var(--sans);color:var(--ink,#14202b);background:var(--panel,#fff)}",
".ml-search-input:focus,.ml-input:focus,.ml-textarea:focus{outline:none;border-color:var(--teal,#0e6e63)}",
".ml-textarea{min-height:120px;resize:vertical;font-family:var(--mono,monospace);font-size:13px;line-height:1.6}",
".ml-search-label{font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#5a7184);margin:14px 2px 7px}",
".ml-index-results{display:flex;flex-direction:column;gap:7px}",
".ml-index-result{display:flex;align-items:center;gap:10px;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:11px;padding:9px 11px;text-align:left;width:100%;cursor:pointer}",
".ml-index-result:hover{border-color:var(--teal,#0e6e63)}",
".ml-index-info{flex:1;min-width:0;background:transparent;border:none;text-align:left;cursor:pointer;padding:0;font:inherit}",
".ml-index-generic{font:700 14px var(--sans);color:var(--ink,#14202b)}",
".ml-index-generic mark{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:3px;padding:0 1px}",
".ml-index-meta{font:500 11.5px var(--sans);color:var(--slate-soft,#5a7184);margin-top:2px}",
".ml-index-brands{font:500 11.5px var(--sans);color:var(--slate,#2d4356);margin-top:1px}",
".ml-index-brands mark{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:3px;padding:0 1px}",
".ml-index-add{flex:0 0 auto;background:var(--teal,#0e6e63);color:#fff;border:none;border-radius:9px;padding:8px 12px;font:800 12.5px var(--sans);cursor:pointer;min-height:38px}",
".ml-index-add:active{transform:scale(.96)}",
".ml-state{padding:22px 12px;text-align:center;font:600 13px var(--sans);color:var(--slate,#2d4356)}",
".ml-state-sub{display:block;font:500 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:5px}",
".ml-state-offline{color:var(--amber,#92620a)}",
".ml-spin{display:inline-block;width:14px;height:14px;box-sizing:border-box;border:2px solid var(--line,#d7dee3);border-top-color:var(--teal,#0e6e63);border-radius:50%;vertical-align:-2px;animation:mlspin 1s linear infinite}@keyframes mlspin{to{transform:rotate(360deg)}}",
/* dose sheet */
".ml-dose-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-top:6px}",
".ml-field{display:flex;flex-direction:column;gap:5px;min-width:0}",
".ml-field-full{grid-column:1/-1}",
".ml-field-label{font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#5a7184);overflow-wrap:anywhere}",
".ml-chip-row{display:flex;flex-wrap:wrap;gap:6px}",
".ml-chip{background:var(--paper,#f6f7f5);color:var(--slate,#2d4356);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:7px 12px;font:600 12.5px var(--sans);cursor:pointer;min-height:34px}",
".ml-chip.on{background:var(--teal,#0e6e63);color:#fff;border-color:var(--teal,#0e6e63)}",
/* did-you-mean / paste */
".ml-dym{margin-top:12px}.ml-dym-label{font:700 11.5px var(--sans);color:var(--slate,#2d4356);margin-bottom:6px}",
".ml-dym-chips{display:flex;flex-wrap:wrap;gap:7px}",
".ml-paste-ex{font:500 12px var(--mono,monospace);color:var(--slate-soft,#5a7184);background:var(--paper,#f6f7f5);border:1px dashed var(--line,#d7dee3);border-radius:9px;padding:9px 11px;margin-top:9px;line-height:1.6;white-space:pre-wrap}",
".ml-paste-list{display:flex;flex-direction:column;gap:7px;margin-top:12px}",
".ml-paste-item{display:flex;align-items:center;gap:10px;background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:10px;padding:9px 11px;font:600 13px var(--sans);color:var(--ink,#14202b)}",
".ml-paste-item input{width:18px;height:18px;flex:0 0 auto}",
".ml-paste-item-sub{font:500 11.5px var(--mono,monospace);color:var(--slate-soft,#5a7184);margin-top:1px}",
/* toast */
".ml-toast{position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:60;background:var(--ink,#14202b);color:#fff;font:700 12.5px var(--sans);padding:10px 16px;border-radius:11px;box-shadow:0 8px 24px rgba(0,0,0,.25);opacity:0;animation:mltoast 2.6s ease forwards}",
"@keyframes mltoast{8%{opacity:.97}84%{opacity:.97}100%{opacity:0}}",
/* ---- results screen ---- */
".mlr-summary-panel{background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:16px;padding:15px 16px;margin-bottom:14px}",
".mlr-summary-title{font:800 16px var(--sans);color:var(--ink,#14202b)}",
".mlr-summary-sub{font:600 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:2px}",
".mlr-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}",
".mlr-chip{display:inline-flex;align-items:baseline;gap:6px;border-radius:10px;padding:7px 11px;font:700 12px var(--sans);border:1px solid}",
".mlr-chip-num{font:800 15px var(--sans)}",
".mlr-chip-critical{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c);border-color:var(--red-line,#efa9b1)}",
".mlr-chip-major{background:var(--orange-bg,#fdebe1);color:var(--orange,#b5460f);border-color:var(--orange-line,#f3b88e)}",
".mlr-chip-monitor{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-color:#a6d9d8}",
".mlr-chip-duplicate{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a);border-color:var(--yellow-line,#f0d49b)}",
".mlr-chip-zero{opacity:.5}",
".mlr-filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}",
".mlr-filter-btn{background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:8px 15px;font:700 12.5px var(--sans);cursor:pointer;color:var(--slate,#2d4356);min-height:42px}",
".mlr-back-btn{color:var(--teal,#0e6e63);border-color:var(--teal,#0e6e63)}",
".mlr-section{margin-bottom:16px}",
".mlr-section-h{display:flex;align-items:center;gap:8px;margin-bottom:9px}",
".mlr-section-title{font:800 12px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate,#2d4356)}",
".mlr-section-count{font:800 11px var(--sans);background:var(--paper,#f6f7f5);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:1px 8px;color:var(--slate,#2d4356)}",
".mlr-card{border:1px solid var(--line,#d7dee3);border-radius:12px;padding:12px 14px;background:var(--panel,#fff);margin-bottom:9px}",
".mlr-card-critical{box-shadow:0 3px 22px rgba(190,44,66,.16),inset 0 0 22px rgba(190,44,66,.035)}.mlr-card-major{box-shadow:0 3px 22px rgba(196,105,43,.14),inset 0 0 22px rgba(196,105,43,.035)}",
".mlr-card-moderate{box-shadow:0 3px 20px rgba(179,137,47,.13)}.mlr-card-monitor{box-shadow:0 3px 20px rgba(14,110,99,.12)}.mlr-card-minor{box-shadow:0 3px 16px rgba(90,113,132,.09)}",
".mlr-card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:7px}",
".mlr-card-pair{font:800 14.5px var(--sans);color:var(--ink,#14202b)}",
".mlr-sev{display:inline-flex;align-items:center;gap:5px;border-radius:8px;padding:3px 9px;font:800 10.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;white-space:nowrap}",
".mlr-sev-critical{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c);border:1px solid var(--red-line,#efa9b1)}",
".mlr-sev-major{background:var(--orange-bg,#fdebe1);color:var(--orange,#b5460f);border:1px solid var(--orange-line,#f3b88e)}",
".mlr-sev-moderate{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a);border:1px solid var(--yellow-line,#f0d49b)}",
".mlr-sev-monitor{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border:1px solid #a6d9d8}",
".mlr-sev-minor{background:var(--paper,#f6f7f5);color:var(--slate,#2d4356);border:1px solid var(--line,#d7dee3)}",
".mlr-consequence{font:600 13px var(--sans);color:var(--ink,#14202b);line-height:1.45}",
".mlr-detail{display:flex;flex-direction:column;gap:1px;margin-top:7px}",
".mlr-detail-label{font:800 10px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#5a7184)}",
".mlr-detail-val{font:500 12.5px var(--sans);color:var(--ink,#14202b);line-height:1.45}",
/* Neutral (NOT green): 'no finding' is a screen result, not a safety clearance. */
".mlr-none{padding:18px 14px;text-align:left;border:1px solid var(--line,#d7e0ea);border-radius:12px;background:var(--panel-2,#f4f7fb)}",
".mlr-none-partial{border-color:var(--amber-line,#e6cf9a);background:var(--amber-bg,#fdf6e7)}",
".mlr-none-head{font:800 14px var(--sans);color:var(--ink,#1f2d3d)}",
".mlr-none-sub{font:500 12px var(--sans);color:var(--slate-soft,#5a7184);margin-top:6px;line-height:1.5}",
".mlr-dataset-note{font:600 10.5px var(--sans);color:var(--slate-soft,#5a7184);margin-top:8px;opacity:.85}",
".mlr-coverage-warn{margin-top:12px;padding:12px 14px;border:1px solid var(--amber-line,#e6cf9a);background:var(--amber-bg,#fdf6e7);border-radius:12px}",
".mlr-coverage-warn-title{font:800 12.5px var(--sans);color:var(--amber-ink,#8a5a12)}",
".mlr-coverage-warn-line{font:600 12px var(--sans);color:var(--slate,#3d4f61);margin-top:5px;line-height:1.5}",
".mlr-why{margin-top:9px}",
".mlr-controls{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}",
".mlr-whatnow-btn{background:var(--teal,#0e6e63);color:#fff;border:none;border-radius:9px;padding:8px 14px;font:800 12.5px var(--sans);cursor:pointer;min-height:40px}",
".mlr-whatnow-btn:active{transform:scale(.97)}",
".mlr-whatnow{margin-top:10px;border:1px solid var(--teal,#0e6e63);border-radius:11px;padding:12px 13px;background:var(--teal-soft,#e3f1ee)}",
".mlr-whatnow-lead{font:700 13px var(--sans);color:var(--ink,#14202b);line-height:1.45}",
".mlr-whatnow-label{font:800 10.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate,#2d4356);margin:11px 0 7px}",
".mlr-whatnow-actions{display:flex;flex-wrap:wrap;gap:8px}",
".mlr-remove-drug{background:var(--panel,#fff);color:var(--red,#ab1c2c);border:1px solid var(--red-line,#efa9b1);border-radius:9px;padding:8px 13px;font:800 12.5px var(--sans);cursor:pointer;min-height:40px}",
".mlr-remove-drug:active{transform:scale(.97)}",
".mlr-whatnow-note{font:500 11.5px var(--sans);color:var(--slate,#2d4356);line-height:1.45;margin-top:10px}",
".mlr-explain-wrap{margin-top:9px}",
".mlr-explain-btn{background:transparent;border:1px solid var(--line,#d7dee3);border-radius:9px;padding:7px 12px;font:800 11.5px var(--sans);cursor:pointer;color:var(--teal,#0e6e63);min-height:38px}",
".mlr-explain-btn:disabled{opacity:.7;cursor:default}",
".mlr-explain-out{margin-top:8px;box-shadow:0 2px 16px rgba(14,110,99,.12);background:var(--teal-soft,#e3f1ee);border-radius:8px;padding:9px 11px}",
".mlr-explain-out.mlr-explain-err{background:var(--red-bg,#fbe7e9)}",
".mlr-explain-label{font:800 10px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#5a7184)}",
".mlr-explain-note{font:500 10.5px var(--sans);color:var(--slate,#2d4356);margin:1px 0 5px;font-style:italic}",
".mlr-explain-body{font:500 12.5px var(--sans);color:var(--ink,#14202b);line-height:1.5;white-space:pre-wrap}",
/* ---- scan review ---- */
".ml-scan-ov{position:fixed;inset:0;z-index:45;display:flex;align-items:center;justify-content:center;background:rgba(8,18,26,.5);padding:16px}",
".ml-scan-box{background:var(--panel,#fff);border-radius:16px;padding:22px;text-align:center;color:var(--ink,#14202b);font:600 13.5px var(--sans);max-width:320px}",
".ml-scan-spin{width:26px;height:26px;box-sizing:border-box;border:3px solid var(--line,#d7dee3);border-top-color:var(--teal,#0e6e63);border-radius:50%;margin:0 auto 8px;animation:mlspin 1s linear infinite}",
".ml-scan-err{color:var(--red,#ab1c2c);font:600 13.5px/1.5 var(--sans);margin-bottom:12px}",
".ml-scan-rows{display:flex;flex-direction:column;gap:10px}",
".ml-scan-row{border:1px solid var(--line,#d7dee3);border-radius:12px;padding:11px 12px;background:var(--panel,#fff)}",
".ml-scan-row.ml-scan-flagged{box-shadow:0 2px 18px rgba(179,137,47,.14);background:#fdf9f0}",
".ml-scan-top{display:flex;align-items:flex-start;gap:9px}",
".ml-scan-top input{width:18px;height:18px;margin-top:2px;flex:0 0 auto}",
".ml-scan-titlewrap{flex:1;min-width:0}",
".ml-scan-mapped{font:700 14px var(--sans);color:var(--ink,#14202b)}",
".ml-scan-detected{font:500 12px var(--sans);color:var(--slate,#2d4356);margin-top:1px;word-break:break-word}",
".ml-scan-line{font:500 12px var(--mono,monospace);color:var(--slate-soft,#5a7184);margin:6px 0 0 27px}",
".ml-scan-edit{margin-top:8px}",
".ml-scan-flag{font:800 11.5px var(--sans);color:var(--amber,#92620a);margin-top:7px}",
".ml-scan-footer{display:flex;gap:10px}.ml-scan-footer .ml-sheet-cancel{min-height:48px}.ml-scan-footer .ml-check-btn{flex:1;min-height:48px}",
/* headings kept for scan/list titles */
".ml-header{flex:0 0 auto;padding:14px 16px 6px}.ml-title{margin:0;font:800 17px var(--sans)}.ml-subtitle{margin:2px 0 0;font:500 12.5px var(--sans);color:var(--slate,#2d4356)}.ml-advisory{font:600 11.5px var(--sans);color:var(--slate,#2d4356);margin-top:8px}",
".ml-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 16px}",
/* Clinical Ledger: theme-derived, list-first entry and action-first findings. */
".ddi-overlay{--ddi-on-accent:#fff}.ddi-head{padding:calc(11px + env(safe-area-inset-top)) 20px 11px}.ddi-back{border:0;background:none;border-radius:0;width:32px;color:var(--teal)}.ddi-head-title{font-size:16px;font-weight:750}.ddi-head-sub{font-size:11px;font-weight:500}.ddi-patient{border:0;background:var(--teal-soft);color:var(--teal)}",
"body.dark .ddi-overlay,body.v3-dark .ddi-overlay{--ddi-on-accent:#0b1814}",
".ddi-advisory{border:0;background:var(--paper);padding:10px 20px 0;color:var(--slate-soft);font-weight:500}",
".ml-work{max-width:1020px;padding:22px 24px 28px;gap:34px;grid-template-columns:minmax(0,1fr)}@media(min-width:900px){.ml-work{grid-template-columns:minmax(0,1.75fr) minmax(230px,.82fr);padding:30px 28px 32px;gap:38px}}",
".ml-empty-head{margin:0 0 18px}.ml-empty-title{font-size:29px;line-height:1.15;letter-spacing:-.035em;font-weight:750}.ml-empty-sub{font-size:13px;margin-top:8px;max-width:45ch}",
".ml-list-head{margin:0 0 15px;align-items:end}.ml-list-count{font-size:25px;line-height:1.2;letter-spacing:-.03em;font-weight:750}.ml-list-updated{font-weight:500}",
".ml-list-actions{margin:0 0 15px}.ml-mini-btn{border-radius:8px;background:transparent;min-height:38px}.ml-mini-btn-primary{color:var(--teal);background:var(--teal-soft);border-color:transparent}",
".ml-rows{gap:0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.ml-row,.ml-row-grouped{background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:12px 2px}.ml-rows>.ml-row:last-child,.ml-rows>.ml-row-grouped:last-child{border-bottom:0}",
".ml-row-grouped{padding:0}.ml-row-group-header{border:0;border-radius:0;background:transparent;padding:12px 2px 3px}.ml-row-group-sublist{padding-bottom:8px}.ml-sub-row{border:0;padding:4px 2px}.ml-row-title{font-size:15px}.ml-source-badge{border:0;background:var(--teal-soft);color:var(--teal)}",
".ml-action-grid{gap:8px}.ml-action-card{min-height:83px;border-radius:10px;padding:12px;background:var(--panel);box-shadow:none}.ml-action-card:hover{box-shadow:none;border-color:var(--teal)}.ml-action-primary{background:var(--teal-soft);border-color:transparent}.ml-action-ic svg{width:19px;height:19px}.ml-action-t{font-size:13px}.ml-action-d{font-size:11px}",
".ml-action-grid-compact{display:flex;flex-wrap:wrap;gap:7px}.ml-action-grid-compact .ml-action-card{min-height:40px;display:inline-flex;flex:0 1 auto;align-items:center;gap:6px;padding:8px 11px;border-radius:8px}.ml-action-grid-compact .ml-action-d{display:none}.ml-action-grid-compact .ml-action-ic svg{width:15px;height:15px}",
".ml-aside-card{border:0;background:var(--teal-soft);border-radius:13px;padding:17px}.ml-aside-title{color:var(--ink);font-size:12px;letter-spacing:0;text-transform:none}.ml-review-list{display:block}.ml-review-chip{display:block;border:0;border-bottom:1px solid var(--line);border-radius:0;background:none;padding:7px 0;font-weight:550}.ml-aside-note{margin-top:15px}",
".ml-ward-card{border-radius:9px}.ml-footer{box-shadow:none}.ml-footer-inner{max-width:964px}.ml-check-btn{border-radius:10px;background:var(--teal);color:var(--ddi-on-accent);font-weight:750;letter-spacing:0}.ddi-overlay .ml-ward-btn,.ddi-overlay .ml-index-add,.ddi-overlay .mlr-whatnow-btn,.ddi-overlay .ml-chip.on{color:var(--ddi-on-accent)}",
".mlr-summary-panel{background:transparent;border:0;border-radius:0;padding:0;margin:0 0 17px}.mlr-summary-title{font-size:29px;line-height:1.15;letter-spacing:-.035em;font-weight:750}.mlr-summary-sub{font-size:13px;margin-top:8px;font-weight:500}",
".mlr-chips{display:flex;gap:0;flex-wrap:wrap;margin-top:18px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.mlr-chip,.mlr-chip-critical,.mlr-chip-major,.mlr-chip-monitor,.mlr-chip-duplicate{display:flex;align-items:baseline;flex-direction:column;gap:1px;min-width:96px;flex:1;background:transparent;color:var(--ink);border:0;border-radius:0;padding:10px 13px 10px 0;font-weight:550}.mlr-chip-num{font-size:20px;color:var(--ink)}.mlr-chip-zero{opacity:1}.mlr-chip-zero .mlr-chip-num{color:var(--slate-soft)}",
".mlr-summary-panel .ml-aside-note{max-width:66ch;line-height:1.5}.mlr-dataset-note{opacity:1}.mlr-filters{margin:14px 0 22px}.mlr-filter-btn{border-radius:8px;background:transparent}.mlr-back-btn{border-color:transparent;padding-left:0}",
".mlr-section{margin:0 0 25px}.mlr-section-h{border-bottom:1px solid var(--line);padding-bottom:9px;margin-bottom:0;gap:10px}.mlr-section-title{font-size:14px;letter-spacing:0;text-transform:none;color:var(--ink)}.mlr-section-count{background:transparent;border:0;border-radius:0;padding:0;color:var(--slate-soft)}",
".mlr-card,.mlr-card-critical,.mlr-card-major,.mlr-card-moderate,.mlr-card-monitor,.mlr-card-minor{background:var(--panel);box-shadow:none;border:1px solid var(--line);border-radius:11px;padding:16px;margin:12px 0 0}.mlr-card-pair{font-size:17px;letter-spacing:-.02em}.mlr-consequence{font-size:13px;font-weight:500}.mlr-detail{display:grid;grid-template-columns:60px minmax(0,1fr);gap:9px;border-top:1px solid var(--line);padding-top:11px;margin-top:12px}.mlr-detail-label{text-transform:none;letter-spacing:0;font-size:12px;color:var(--teal)}.mlr-detail-val{font-size:13px}",
".mlr-coverage-warn{border-radius:10px;margin:0 0 17px}.mlr-none{border-radius:10px}.mlr-explain-btn{background:none;border:0;border-radius:0;padding:8px 0;min-height:40px}.mlr-whatnow{box-shadow:none}.mlr-explain-out{box-shadow:none}",
"@media(max-width:899px){.ml-work{gap:20px}.ml-aside{order:2}.ml-aside-card{padding:15px}.ml-review-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}}",
"/* 2027-01-02 100/100: 48px targets, search hero, iPad */",
".ml-search-hero{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:14px 16px;border:1px solid var(--line,#d7dee3);border-radius:14px;background:var(--panel,#fff);color:var(--slate,#2d4356);font:600 16px var(--sans);cursor:pointer;text-align:left;box-sizing:border-box}",
".ml-search-hero-ic{display:inline-flex;flex:0 0 auto}.ml-search-hero-ic svg{width:20px;height:20px}",
".ml-eyebrow{font:750 11px var(--sans);letter-spacing:.08em;text-transform:uppercase;color:var(--teal,#0e6e63);margin-bottom:6px}",
".ml-list-badge{display:inline-flex;align-items:center;min-height:24px;padding:2px 8px;border-radius:999px;background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);font:700 11px var(--sans)}",
".ml-progress{height:6px;border-radius:999px;background:var(--line,#d7dee3);overflow:hidden;margin:10px 0 6px}.ml-progress-fill{height:100%;background:var(--teal,#0e6e63);border-radius:999px;transition:width .25s ease}.ml-progress-label{font:600 12px var(--sans);color:var(--slate,#2d4356)}",
".ml-check-btn{color:var(--ddi-on-accent,#fff)}",
".ddi-back{width:48px;height:48px;min-width:48px;min-height:48px}",
".ml-mini-btn,.mlr-filter-btn,.mlr-back-btn,.ml-ward-btn,.mlr-whatnow-btn,.mlr-explain-btn,.ml-undo-btn{min-height:48px}",
".ml-action-grid-compact .ml-action-card{min-height:48px}",
".ml-icon-btn,.ml-sheet-close,.ml-search-clear,.ml-index-add,.mlr-remove-drug{width:48px;height:48px;min-width:48px;min-height:48px}",
".ml-chip{min-height:48px}",
".ml-ctx-form{grid-template-columns:1fr 1fr}@media(max-width:380px){.ml-ctx-form{grid-template-columns:1fr}}",
"@media(min-width:700px) and (max-width:899px){.ml-work{max-width:820px}.ml-ctx-form{grid-template-columns:repeat(3,minmax(0,1fr))}}",
"@media(min-width:900px){.ml-ctx-form{grid-template-columns:1fr 1fr}.mlr-card{padding:18px}}",
"@media(min-width:1100px){.ml-work{max-width:1180px}}"
,
"@media(max-width:500px){.ddi-head{padding-left:14px;padding-right:14px}.ddi-advisory{padding-left:16px;padding-right:16px}.ml-work{padding:19px 16px 28px}.ml-empty-title,.mlr-summary-title{font-size:25px}.ml-list-count{font-size:22px}.ml-review-list{grid-template-columns:1fr}.ml-action-grid-compact .ml-action-card{flex:1 1 44%}.mlr-chip{min-width:70px;padding-right:6px}.mlr-chip-num{font-size:18px}}"
].join("");
    var st = document.createElement("style");
    st.id = "ml-styles"; st.textContent = css;
    document.head.appendChild(st);
  }

  function mount(containerEl) {
    if (!containerEl) return;
    injectStyles();
    _root = containerEl;
    _checkSeq++; _checking = false; _editingId = null;
    _view = "list"; _results = null; _hideMinor = true;
    _openAdd = null; _undoingId = null; clearUndoTimer();
    _manualState = { value: "", parsed: null };
    _indexState = { value: "", results: [], reqSeq: 0 };
    _pasteState = { value: "", rows: [] };
    _scanState = { rows: [] };
    render();
  }

  window.MEDLIST = { parseEntry: parseEntry, brandCandidates: brandCandidates, parsePasted: parsePasted,
    add: add, remove: remove, undoRemove: undoRemove, clearAll: clearAll, getList: getList,
    getClinicalList: getClinicalList, getClinicalKey: getClinicalKey,
    mount: mount, brandSearch: brandSearch,
    // Re-render the current list view (used by GHISMEDS to return from its review screen).
    _rerender: function () { _view = "list"; render(); },
    scanExtract: scanExtract, _compressImage: _compressImage, _openScanReview: _openScanReview,
    explainInteraction: explainInteraction };
})();
