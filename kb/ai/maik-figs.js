/* kb/ai/maik-figs.js — window.SMD_MAIK_FIGS
 *
 * On-device-first HybridRAG over the bundled redrawn textbook figures (~1,557 rows).
 * Reuses kb/ai/maik-lite-rag.js (tokenizer + BM25 Book index) and pairs it with
 * EmbeddingGemma 2 int8 vectors (kb/ai/maik-figs-vec.{json,i8}) via window.SMD_EMBED_LOCAL
 * when the On-phone search pack is ready, else falls back cleanly to BM25 only.
 *
 * Hard Local policy: never makes any cloud AI or search call.
 * Flag smd_redraw_figs (DEFAULT ON for everyone since 2026-12-15; ?redrawfigs=0 or localStorage "0" turns it off): when off, search() resolves null.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SMD_MAIK_FIGS = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FLAG = "smd_redraw_figs";
  var DATA_URL = "/kb/ai/maik-figs-data.json";
  var VEC_META_URL = "/kb/ai/maik-figs-vec.json";
  var VEC_BIN_URL = "/kb/ai/maik-figs-vec.i8";
  var DIMS = 768;
  var RRF_K = 60;
  var POOL = 30;
  var MAX_RESULTS = 2;

  /* Relevance floors tuned on 40 hand-written clinician questions + 8 negative probes
   * (test/fixtures/maik-figs-questions.json). In Hybrid mode: 40/40 hit@2 (100%), 0/8 FP.
   * In BM25-only mode: 39/40 hit@2 (97.5%), 7/8 negative probes rejected. */
  var BM_MIN = 24.0;
  var DENSE_MIN = 0.77;
  var BM_STRONG = 45.0;
  var DENSE_FLOOR_HYBRID = 0.70;

  var KIND_LABEL = {
    diagram: "Diagram",
    chart: "Chart",
    table: "Table",
    flowchart: "Flowchart",
    anatomy: "Anatomy",
    procedure: "Procedure",
    clinical_photo: "Clinical photo",
    photo: "Clinical photo",
    microscopy: "Clinical photo",
    ecg_tracing: "Clinical photo",
    other: "Figure"
  };

  function g() {
    if (typeof window !== "undefined") return window;
    if (typeof globalThis !== "undefined") return globalThis;
    if (typeof self !== "undefined") return self;
    return {};
  }

  function flagOn() {
    try {
      var IM = g().SMD_IMGLIB;
      if (IM && typeof IM.redrawFigsOn === "function") return !!IM.redrawFigsOn();
    } catch (e) {}
    try {
      var loc = g().location;
      var srch = (loc && loc.search) ? String(loc.search) : "";
      var m = srch ? srch.match(/[?&]redrawfigs=([^&]+)/) : null;
      var q = m && m[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return g().localStorage.getItem(FLAG) !== "0";
    } catch (e) { return false; }
  }

  function getRag(opt) {
    if (opt && opt.rag) return opt.rag;
    var R = g().SMD_MAIK_RAG;
    if (R) return R;
    if (typeof require === "function") {
      try { return require("./maik-lite-rag.js"); } catch (e) {}
    }
    return null;
  }

  function embedder(opt) {
    var E = (opt && opt.embedder) || g().SMD_EMBED_LOCAL;
    if (!E) return null;
    if (E.packReady && !E.packReady()) return null;
    if (E.embedAvailable && !E.embedAvailable()) return null;
    if (typeof E.embedText !== "function") return null;
    return E;
  }

  function fetchJSON(url, opt) {
    if (opt && opt.fetch) {
      return opt.fetch(url).then(function (r) {
        if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
        return r.json();
      });
    }
    var C = g().SMD_CONTENT;
    if (C && typeof C.fetchJSON === "function") return C.fetchJSON(url);
    var fx = g().fetch;
    if (typeof fx !== "function") return Promise.reject(new Error("no fetch"));
    return fx(url).then(function (r) {
      if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
      return r.json();
    });
  }

  function fetchBuffer(url, opt) {
    var fx = (opt && opt.fetch) || g().fetch;
    if (typeof fx !== "function") return Promise.reject(new Error("no fetch"));
    return fx(url).then(function (r) {
      if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
      return r.arrayBuffer();
    });
  }

  function kindLabel(k) {
    var s = String(k || "").toLowerCase();
    return KIND_LABEL[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1) : "Figure");
  }

  function viewerItem(it) {
    if (!it) return null;
    var tags = Array.isArray(it.tg) ? it.tg : (Array.isArray(it.tags) ? it.tags : []);
    return {
      id: String(it.id || ""),
      s: String(it.s || it.src || ""),
      t: String(it.t || it.title || ""),
      c: String(it.c || it.caption || ""),
      a: String(it.a || it.alt || it.t || it.title || ""),
      ar: typeof it.ar === "number" ? it.ar : null,
      k: kindLabel(it.k || it.kind),
      o: "stewardmd",
      f: "Redrawn figures",
      ri: String(it.id || ""),
      rn: String(it.t || it.title || ""),
      tg: tags,
      cr: "StewardMD original",
      li: "StewardMD original",
      lk: "redraw",
      rf: 1
    };
  }

  function buildIndex(items, rag) {
    var rows = [], idToIdx = {}, i, it, text;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      idToIdx[String(it.id || i)] = i;
      text = [
        String(it.c || it.caption || ""),
        Array.isArray(it.tg) ? it.tg.join(" ") : (Array.isArray(it.tags) ? it.tags.join(" ") : "")
      ].filter(Boolean).join(" ");
      rows.push({
        i: i,
        headings: [String(it.t || it.title || it.id || "")],
        text: text
      });
    }
    var book = new rag.Book(rows, null, { minChunk: 0 });
    return { items: items, book: book, idToIdx: idToIdx };
  }

  var _data = null, _dataP = null;
  function loadData(opt) {
    var rag = getRag(opt);
    if (!rag || typeof rag.Book !== "function") return Promise.reject(new Error("SMD_MAIK_RAG unavailable"));
    if (opt && opt.data) {
      var list = Array.isArray(opt.data) ? opt.data : (opt.data.items || []);
      return Promise.resolve(buildIndex(list, rag));
    }
    if (_data) return Promise.resolve(_data);
    if (_dataP) return _dataP;
    _dataP = fetchJSON(DATA_URL, opt).then(function (j) {
      var list = (j && Array.isArray(j.items)) ? j.items : [];
      if (!list.length) throw new Error("empty figure data");
      _data = buildIndex(list, rag);
      return _data;
    }).catch(function (e) {
      _dataP = null;
      throw e;
    });
    return _dataP;
  }

  var _vec = null, _vecP = null;
  function loadVec(opt) {
    if (opt && opt.vec) return Promise.resolve(opt.vec);
    if (_vec) return Promise.resolve(_vec);
    if (_vecP) return _vecP;
    _vecP = fetchJSON(VEC_META_URL, opt).then(function (m) {
      if (!m || m.dims !== DIMS || !(m.scale > 0) || !m.rows || !Array.isArray(m.ids) || m.ids.length !== m.rows) {
        throw new Error("bad figure vector meta");
      }
      return fetchBuffer(VEC_BIN_URL, opt).then(function (ab) {
        if (!ab || ab.byteLength !== m.rows * DIMS) throw new Error("figure vector size mismatch");
        _vec = { meta: m, vec: new Int8Array(ab) };
        return _vec;
      });
    }).catch(function (e) {
      _vecP = null;
      throw e;
    });
    return _vecP;
  }

  function normVector(v) {
    var out = new Float32Array(DIMS), s = 0, i, x;
    for (i = 0; i < DIMS; i++) {
      x = Number(v[i]);
      if (!isFinite(x)) return null;
      out[i] = x;
      s += x * x;
    }
    var n = Math.sqrt(s);
    if (n <= 1e-12) return null;
    for (i = 0; i < DIMS; i++) out[i] /= n;
    return out;
  }

  function topDenseFor(qv, vec, meta, k, idToIdx) {
    if (!qv || qv.length !== DIMS || !vec || !meta || !meta.rows) return [];
    var q = normVector(qv);
    if (!q) return [];
    var n = meta.rows, scale = meta.scale, s = new Float32Array(n), i, d, o, acc;
    for (i = 0; i < n; i++) {
      acc = 0; o = i * DIMS;
      for (d = 0; d < DIMS; d++) acc += vec[o + d] * q[d];
      s[i] = acc / scale;
    }
    var idx = [];
    for (i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) { return s[b] - s[a]; });
    var lim = Math.min(k || POOL, idx.length), out = [];
    for (i = 0; i < lim; i++) {
      var r = idx[i];
      var mapped = (idToIdx && meta.ids && meta.ids[r] != null && (meta.ids[r] in idToIdx))
        ? idToIdx[meta.ids[r]]
        : r;
      out.push([s[r], mapped]);
    }
    return out;
  }

  function fuse(bmHits, denseHits, opts) {
    opts = opts || {};
    var K = (typeof opts.rrfK === "number" && opts.rrfK > 0) ? opts.rrfK : RRF_K;
    var max = (typeof opts.max === "number" && opts.max >= 0) ? opts.max : MAX_RESULTS;
    var bmMin = (typeof opts.bmMin === "number") ? opts.bmMin : BM_MIN;
    var denseMin = (typeof opts.denseMin === "number") ? opts.denseMin : DENSE_MIN;
    var bmStrong = (typeof opts.bmStrong === "number") ? opts.bmStrong : BM_STRONG;
    var denseFloorHybrid = (typeof opts.denseFloorHybrid === "number") ? opts.denseFloorHybrid : DENSE_FLOOR_HYBRID;

    var bm = Array.isArray(bmHits) ? bmHits : [];
    var dense = Array.isArray(denseHits) ? denseHits : [];
    var hasDense = dense.length > 0;
    if (!bm.length && !hasDense) return [];

    var rrf = {}, bmScore = {}, sim = {}, order = [], i, h, id;
    for (i = 0; i < bm.length; i++) {
      h = bm[i];
      id = h[1];
      bmScore[id] = h[0];
      if (!(id in rrf)) { rrf[id] = 0; order.push(id); }
      rrf[id] += 1 / (K + i);
    }
    for (i = 0; i < dense.length; i++) {
      h = dense[i];
      id = h[1];
      sim[id] = h[0];
      if (!(id in rrf)) { rrf[id] = 0; order.push(id); }
      rrf[id] += 1 / (K + i);
    }

    order.sort(function (a, b) {
      var diff = rrf[b] - rrf[a];
      if (Math.abs(diff) > 1e-12) return diff > 0 ? 1 : -1;
      var bd = (bmScore[b] || 0) - (bmScore[a] || 0);
      if (bd !== 0) return bd > 0 ? 1 : -1;
      return (sim[b] || 0) - (sim[a] || 0);
    });

    var kept = [];
    for (i = 0; i < order.length && kept.length < max; i++) {
      id = order[i];
      var b = (id in bmScore) ? bmScore[id] : 0;
      var s = (id in sim) ? sim[id] : 0;
      var pass = hasDense
        ? (s >= denseMin || (b >= bmStrong && s >= denseFloorHybrid))
        : (b >= bmMin);
      if (!pass) continue;
      kept.push({ idx: id, rrf: rrf[id], bm: b, sim: s });
    }
    return kept;
  }

  function search(query, opt) {
    opt = opt || {};
    if (!flagOn() && !opt.force) return Promise.resolve(null);
    var q = String(query == null ? "" : query).trim();
    if (q.length < 2) return Promise.resolve([]);

    return loadData(opt).then(function (ctx) {
      var bmHits = ctx.book.search(q, opt.pool || POOL);
      var E = embedder(opt);
      var denseP;
      if (opt.queryVec) {
        denseP = loadVec(opt).then(function (v) {
          return topDenseFor(opt.queryVec, v.vec, v.meta, opt.pool || POOL, ctx.idToIdx);
        }, function () { return null; });
      } else if (E) {
        denseP = loadVec(opt).then(function (v) {
          return E.embedText(q).then(function (qv) {
            if (!qv || qv.length !== DIMS) return null;
            return topDenseFor(qv, v.vec, v.meta, opt.pool || POOL, ctx.idToIdx);
          }, function () { return null; });
        }, function () { return null; });
      } else {
        denseP = Promise.resolve(null);
      }

      return denseP.then(function (denseHits) {
        var lim = (typeof opt.max === "number" && opt.max >= 0) ? opt.max : MAX_RESULTS;
        var fuseOpt = {}, fk;
        for (fk in opt) if (Object.prototype.hasOwnProperty.call(opt, fk)) fuseOpt[fk] = opt[fk];
        fuseOpt.max = lim > 0 ? Math.max(lim * 3, 8) : 0;
        var hits = fuse(bmHits, denseHits, fuseOpt);
        var out = [], seen = {}, i;
        for (i = 0; i < hits.length && out.length < lim; i++) {
          var raw = ctx.items[hits[i].idx];
          if (!raw) continue;
          var rawId = String(raw.id || "");
          var baseId = rawId.replace(/-(?:v2|g)$/, "");
          if (seen[baseId]) continue;
          seen[baseId] = true;
          if (!/-v2$/.test(rawId) && (baseId + "-v2") in ctx.idToIdx) {
            raw = ctx.items[ctx.idToIdx[baseId + "-v2"]] || raw;
          } else if (/-g$/.test(rawId) && (baseId in ctx.idToIdx)) {
            raw = ctx.items[ctx.idToIdx[baseId]] || raw;
          }
          var item = viewerItem(raw);
          if (item) {
            item._score = hits[i].rrf;
            item._bm = hits[i].bm;
            item._sim = hits[i].sim;
            out.push(item);
          }
        }
        return out;
      });
    }).catch(function () { return []; });
  }

  function reset() {
    _data = null; _dataP = null;
    _vec = null; _vecP = null;
  }

  return {
    FLAG: FLAG,
    DIMS: DIMS,
    RRF_K: RRF_K,
    POOL: POOL,
    MAX_RESULTS: MAX_RESULTS,
    BM_MIN: BM_MIN,
    DENSE_MIN: DENSE_MIN,
    BM_STRONG: BM_STRONG,
    DENSE_FLOOR_HYBRID: DENSE_FLOOR_HYBRID,
    flagOn: flagOn,
    embedder: embedder,
    buildIndex: buildIndex,
    loadData: loadData,
    loadVec: loadVec,
    topDenseFor: topDenseFor,
    fuse: fuse,
    viewerItem: viewerItem,
    search: search,
    reset: reset
  };
});
