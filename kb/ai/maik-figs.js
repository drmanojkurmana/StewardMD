/* kb/ai/maik-figs.js — window.SMD_MAIK_FIGS
 *
 * On-device-first HybridRAG over the bundled redrawn textbook figures, plus the library pictures
 * checked against the asked disease's own knowledge page (image-library.js placed()).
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

  /* A figure must be ABOUT the disease asked (owner 2026-12-17: "shown unrelated or not useful"). The word score alone let "treatment" and
   * "clinical features" carry a vaping-injury chart under pneumonia and a diarrhoea table under leptospirosis. So the figure's own title names
   * the disease (any of its names), a children's figure needs a child in the question, and a question with no known disease needs one of its
   * own specific words in the title. Nothing fits = no strip. */
  var COMMON = /^(?:what|when|which|does|with|from|that|this|have|about|explain|detail|details|show|give|should|acute|chronic|severe|mild|moderate|adult|adults|child|children|childhood|paediatric|pediatric|patient|patients|disease|diseases|disorder|disorders|syndrome|infection|infections|treat|treatment|management|manage|diagnosis|diagnostic|clinical|features|feature|signs|symptoms|causes|etiology|aetiology|criteria|approach|algorithm|classification|initial|first|line|drug|drugs|dose|doses|therapy|risk|factors|changes|levels|level|findings|pathway|pathways|types|type|stages|staging|grading|complications|monitoring|evaluation|assessment|steps|between|difference|normal|used|using|unspecified)$/;
  // Bare words the disease list stores as names ("distal" = a wrist condition): alone they name no disease.
  var LOOSE = /^(?:distal|congenital|diffuse|temporal|cardiogenic|mediastinum|thyroid|endoscopy|malignancy|falls|flutter|type \d)$/;
  var CHILD = /\b(?:child(?:ren|hood)?|p(?:a)?ediatric|infants?|neonat\w*|newborns?|toddlers?|adolescents?)\b/i;
  function plain(s) { return String(s || "").toLowerCase().replace(/['\u2019]s?\b/g, "").replace(/aem/g, "em").replace(/oed/g, "ed").replace(/pr(?:a)?evia\b/g, "previa").replace(/[^a-z0-9]+/g, " ").replace(/\bpre eclamp/g, "preeclamp").trim(); }
  function words(s) { return plain(s).split(" ").filter(function (w) { return w.length > 1 && !/^(?:of|in|the|and|or|to|for|with|by|an|is|as|on|at)$/.test(w); }); }
  /* The letter or number that makes it another disease: hepatitis B is not C, type 1 diabetes is not type 2. */
  function kinds(s) {
    var out = [], re = /\b(hepatitis|influenza|vitamin|type|group|factor|hemophilia) (a|b|c|d|e|g|k|iii|ii|iv|i|\d{1,2})\b/g, m;
    s = plain(s).replace(/\bt([12])dm?\b/g, "type $1").replace(/\bh([abce])v\b/g, "hepatitis $1");
    while ((m = re.exec(s))) out.push(m[1] + " " + ({ i: 1, ii: 2, iii: 3, iv: 4 }[m[2]] || m[2]));
    return out;
  }
  /** A test (item, bm, sim) -> is this figure about what was asked? .disease = the question, or the chat's topic, names a known disease. */
  function aboutTest(query, topic, bmMin) {
    var C = g().SMD_MAIK_CARDS, d = "", all = [];
    try { d = (C && C.disease && (C.disease(query) || C.disease(topic))) || ""; if (LOOSE.test(d)) d = ""; if (d) all = C.aliases(d); } catch (e) { d = ""; }
    function key(n) { var w = words(n), s = w.filter(function (x) { return !COMMON.test(x); }); return s.length ? s : w; }
    function shares(a, b) { return a.some(function (x) { return x.length > 3 && b.indexOf(x) !== -1; }); }
    // The disease itself, its full name when typed as letters ("dka"), and other names sharing a word with those; never a group name ("tropical medicine").
    var base = d ? [d].concat(all.filter(function (n) { return n.split(" ").length > 1 && plain(n).split(" ").map(function (w) { return w.charAt(0); }).join("") === d; })) : [];
    var core = []; base.forEach(function (n) { core = core.concat(key(n)); });
    var names = base.concat(all.filter(function (n) { return shares(key(n), core); })).map(key);
    if (!names.length && topic && words(topic).length) names = [key(topic)];   // a chat about something the cards do not name: the title still names it
    var child = CHILD.test(query + " " + (topic || "") + " " + d);
    var specific = words(query).filter(function (w) { return w.length > 2 && !COMMON.test(w) && !/^(?:how|you|are|can|its|did|has|had|who|any|use|via|per|new|fever|normal|levels?|years?|old|man|men|woman|women|male|female|boy|girl|days?|weeks?|months?|history|case|after)$/.test(w); });
    var kind = kinds(query + " . " + (topic || "") + " . " + d);
    var non = /\bnon ([a-z]+)/.exec(plain(query + " " + (topic || "")));
    var asks = asked(query), scans = asks.filter(function (a) { return a[3]; });
    function test(it, bm, sim) {
      var title = String(it.t || it.title || ""), t = " " + plain(title) + " ";
      if (/boceprevir|telaprevir/i.test(title) && !/boceprevir|telaprevir/i.test(query)) return false;   // withdrawn drugs: never beside today's treatment
      if (non) { if (t.indexOf(" non " + non[1] + " ") === -1) return false; }   // non-small-cell is not small-cell
      else t = t.replace(/ non \w+/g, "");
      if (kind.length) { var tk = kinds(title); if (!kind.some(function (x) { return tk.indexOf(x) !== -1; })) return false; }
      if (!child && CHILD.test(title)) return false;
      var pace = /\b(acute|chronic)\b/i.exec(d || "");   // acute myeloid leukaemia is not the chronic one
      if (pace && new RegExp("\\b" + (/acute/i.test(pace[1]) ? "chronic" : "acute") + "\\b", "i").test(title) && !new RegExp("\\b" + pace[1] + "\\b", "i").test(title)) return false;
      if (/pregnan|obstetric|maternal/i.test(title) && !/pregnan|obstetric|maternal|eclampsia|partum|gestation/i.test(query + " " + (topic || "") + " " + d)) return false;
      var site = /\bof the (\w+)/i.exec(title);   // "Tuberculosis of the Hip" is not an answer about tuberculosis
      if (site && plain(query + " " + (topic || "") + " " + d).indexOf(site[1].toLowerCase()) === -1) return false;
      function has(w) { return t.indexOf(" " + (w.length > 6 ? w.slice(0, -2) : w + (w.length < 5 ? " " : ""))) !== -1; }
      if (names.length) return names.some(function (n) { return n.every(has); });
      if (scans.length && !scans.some(function (a) { return a[1].test(title + " " + (it.tg || it.tags || []).join(" ")); })) return false;   // "infarction ECG" wants an ECG
      if (specific.length === 1 && /\bnormal\b|\blevels?\b/i.test(query)) return false;   // "normal sodium level" wants a number
      if (specific.length === 1 && asks.length && !asks.some(function (a) { return a[1].test(title); })) return false;   // "amoxicillin dose" is not its rash
      if (specific.length && specific.every(has)) return true;
      // One or two shared words put a bile-duct chart under "absent distal pulse" and a shoulder under "hip joint": a third of the question's
      // own words must match, two at least when it has two, and one of them (two in a long question) in the title or tags.
      t += plain((it.tg || it.tags || []).join(" ")) + " ";
      var top = specific.filter(has).length >= (specific.length > 5 ? 2 : 1); t += plain(it.c || "") + " ";
      return (bm >= bmMin && top && specific.filter(has).length >= Math.max(Math.min(2, specific.length), Math.ceil(specific.length / 3))) || sim >= 0.85;
    }
    test.known = d; test.disease = !!names.length; test.followUp = !!(topic && C && C.disease && !C.disease(query));
    return test;
  }

  /* What kind of picture the question asks for: [asked, the title says it, the picture is of that kind, a scan or test]. */
  var ASKS = [
    [/\b(?:ecg|ekg|electrocardio\w*)\b/i, /\b(?:ecg|electrocardio\w*)/i, /^ecg$/i, true],
    [/\b(?:x.?rays?|cxr|radiograph\w*|radiolog\w*|imaging)\b/i, /x.?ray|radiograph|imaging/i, /^(?:x-ray|ct|mri|ultrasound)$/i, true],
    [/\bct\b/i, /\bct\b|tomograph/i, /^ct$/i, true],
    [/\bmri?\b/i, /\bmri?\b|magnetic resonance/i, /^mri$/i, true],
    [/\b(?:ultrasound|usg|sonograph\w*|echo(?:cardio\w*)?)\b/i, /ultraso|sonogra|echocardio/i, /^ultrasound$/i, true],
    [/\b(?:smear|blood film|histolog\w*|histopatholog\w*|biopsy|microscop\w*|cytolog\w*)\b/i, /smear|blood film|histo|biops|microscop|cytolog/i, /^(?:histo|cyto|immuno)/i, true],
    [/\b(?:fundus|oct)\b/i, /fundus|\boct\b/i, /^(?:fundus|oct)$/i, true],
    [/patho(?:genesis|physiology|logy)|mechanism|\bcauses?\b|a?etiolog|\bwhy\b/i, /patho|mechanism|cascade|cause|etiolog/i, /^(?:histo|gross|animation)/i],
    [/\b(?:treat\w*|manag\w*|therap\w*|drugs?|dos(?:e|es|age|ing)|rx|first.?line|protocol)\b/i, /treat|manag|therap|drug|stepwise|regimen/i, null],
    [/\b(?:classif\w*|severity|stag(?:e|ing)|grad(?:e|ing)|types?)\b/i, /classif|severity|stag(?:e|ing)|grading|types/i, null],
    [/\b(?:diagnos\w*|investigat\w*|work ?up|criteria)\b/i, /diagnos|criteria|approach|findings|imaging/i, /^(?:ecg|x-ray|ct|mri|ultrasound|histo|cyto)/i],
    [/\b(?:features?|signs?|symptoms?|rash|lesions?|present\w*|manifest\w*|looks? like|examination|deformit\w*|complications?)\b/i, /manifest|feature|findings|sign|rash|lesion|complication|deformit/i, /^(?:clinical photo|slit lamp|fundus)$/i],
    [/\b(?:anatomy|landmarks?)\b/i, /anatom|landmark/i, /^anatomy$/i]
  ];
  function asked(q) { return ASKS.filter(function (a) { return a[0].test(q); }); }
  /* The pictures a vision check already tied to the disease's own knowledge page, and the searched figures, ranked by what was asked. */
  var NOT_IT = /\b(?:no|not|without|absen\w*|exclud\w*|rul\w* out|mimic\w*|differential|versus|vs|rather than|unlike|negative)\b/i;   // "no evidence of pneumonia"
  function rank(q, about, ids, list) {
    var asks = asked(q), scans = asks.filter(function (a) { return a[3]; }), own = words(about.known);
    if (scans.length) asks = scans;   // "pneumonia x ray findings" wants the x-ray
    var qw = words(q), extra = words(ASKS.reduce(function (s, a) { return s.replace(a[0], " "); }, q)).filter(function (w) { return w.length > 2 && own.indexOf(w) === -1 && !COMMON.test(w); });
    var out = list.map(function (e, i) {
      var t = String(e.t || ""), tw = words(t), k = String(e.k || ""), cw = words(t + " " + (e.c || "")), searched = e._bm != null;
      var named = searched || ids.indexOf(e.ka) !== -1 || about(e, 0, 0);
      var hit = asks.filter(function (a) { return a[1].test(t) || (a[2] && a[2].test(k)); }).length;
      if (asks.length && !hit && (scans.length || !searched)) return null;
      if (!named && !(hit && scans.length && !NOT_IT.test(e.c || "") && about({ t: e.c }, 0, 0))) return null;   // a checked scan whose caption names the disease
      if (/\bwithout\b|^no /i.test(t) || (/prevalence|incidence|survival|outcomes?\b/i.test(t) && !/prevalence|incidence|survival|outcome|prognos|epidemiol/i.test(q))) return null;
      var same = tw.filter(function (w, j) { return tw.indexOf(w) === j && (own.indexOf(w) !== -1 || qw.indexOf(w) !== -1); }).length;
      var x = extra.filter(function (w) { return cw.indexOf(w) !== -1; }).length;
      return { e: e, i: i, x: x, s: hit * 2 + x + same / (tw.length || 1) + same * 0.4 + (searched && asks.length ? 1 : 0) - (named ? 0 : 2) - (!asks.length && k === "Table" ? 0.5 : 0) };
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s || a.i - b.i; });
    // "malaria life cycle": beside a picture of the life cycle, one that only says malaria adds nothing.
    if (out.length && out[0].x) out = out.filter(function (r) { return r.x; });
    return out.map(function (r) { return r.e; });
  }
  var NO_PICTURE = /\b(?:monitor\w*|follow.?up|refer|mistakes?|avoid|also has|negative|prognosis|counsel|side effects?)\b/i;
  /** Library pictures placed on the knowledge page of the disease asked; [] when the cards name none. */
  function placedFor(q, about) {
    var C = g().SMD_MAIK_CARDS, L = g().SMD_LAZY_BOOT, ids = about.known && C && C.kbIds ? C.kbIds(about.known) : [];
    if (!ids.length || (NO_PICTURE.test(q) && (about.followUp || !/\btreat|\bmanag/i.test(q)))) return Promise.resolve({ ids: ids, list: [] });
    var ready = L && L.isLazy && L.isLazy("fig_viewer") && !L.loaded("fig_viewer") ? Promise.resolve(L.load("fig_viewer")) : Promise.resolve();
    return ready.then(function () {
      var I = g().SMD_IMGLIB;
      return I && I.placed ? Promise.all(ids.slice(0, 3).map(I.placed)) : [];
    }).then(function (r) { return { ids: ids, list: [].concat.apply([], r) }; }).catch(function () { return { ids: ids, list: [] }; });
  }

  function search(query, opt) {
    opt = opt || {};
    if (!flagOn() && !opt.force) return Promise.resolve(null);
    var q = String(query == null ? "" : query).trim();
    if (q.length < 2) return Promise.resolve([]);

    return loadData(opt).then(function (ctx) {
      var about = aboutTest(q, opt.topic, typeof opt.bmMin === "number" ? opt.bmMin : BM_MIN), pool = opt.pool || 400;
      var bmHits = ctx.book.search(q + (about.disease && opt.topic ? " " + opt.topic : ""), pool);
      var E = embedder(opt);
      var denseP;
      if (opt.queryVec) {
        denseP = loadVec(opt).then(function (v) {
          return topDenseFor(opt.queryVec, v.vec, v.meta, pool, ctx.idToIdx);
        }, function () { return null; });
      } else if (E) {
        denseP = loadVec(opt).then(function (v) {
          return E.embedText(q).then(function (qv) {
            if (!qv || qv.length !== DIMS) return null;
            return topDenseFor(qv, v.vec, v.meta, pool, ctx.idToIdx);
          }, function () { return null; });
        }, function () { return null; });
      } else {
        denseP = Promise.resolve(null);
      }

      return denseP.then(function (denseHits) {
        var lim = (typeof opt.max === "number" && opt.max >= 0) ? opt.max : MAX_RESULTS;
        var fuseOpt = {}, fk;
        for (fk in opt) if (Object.prototype.hasOwnProperty.call(opt, fk)) fuseOpt[fk] = opt[fk];
        fuseOpt.max = lim > 0 ? pool : 0;
        var out = [], seen = {}, i;
        // The title check carries the relevance; the word score only ranks (the asthma emergency algorithm scored 7, a lab curve 15).
        if (fuseOpt.bmMin == null) fuseOpt.bmMin = 1;
        if (fuseOpt.denseMin == null && about.disease) fuseOpt.denseMin = 0;
        var hits = fuse(bmHits, denseHits, fuseOpt);
        // Useful = the figure shows the very thing asked (2026-12-18: one figure repeated under every follow-up of a chat). Monitoring, referral,
        // mistakes, another illness or a negative test have no figure of their own, so nothing is shown.
        var KINDS = [
          [/\b(?:monitor\w*|follow.?up|refer|mistakes?|avoid|also has|negative|prognosis|counsel|side effects?)\b/i, null],
          [/\b(?:mimics?|differentials?|differentiate|distinguish|versus|vs)\b/i, /differential|comparison|distinguish/i],
          [/patho(?:genesis|physiology|logy)|mechanism|\bcauses?\b|\bwhy\b/i, /patho|mechanism|cascade|causes|etiolog/i],
          [/\b(?:treat\w*|manag\w*|therap\w*|drugs?|dos(?:e|es|age|ing)|rx|not improving|what next|first.?line|protocol)\b/i, /treat|manag|therap|algorithm|drug|pathway/i],
          [/\b(?:classif\w*|severity|stag(?:e|ing)|grad(?:e|ing))\b/i, /classif|severity|staging|stages|grading|criteria/i],
          [/\b(?:diagnos\w*|investigat\w*|workup|work up|criteria|tests?|ecg|ekg|x.?ray|scan)\b/i, /^(?!.*(?:treat|manage|therap)).*(?:diagnos|approach|criteria|algorithm|ecg|electrocard|echocard|radiograph|biopsy)/i],
          [/\b(?:features?|signs?|symptoms?|rash|present\w*|manifest\w*|look like|examination)\b/i, /manifest|feature|findings|sign|rash|skin|clinical/i]
        ], want = /treat|manag|therap|algorithm|drug|diagnos|approach|criteria|classif|severity|ecg|electrocard|findings|manifest/i, kq;
        for (i = 0; i < KINDS.length; i++) { kq = KINDS[i][0].exec(q); if (kq && !(KINDS[i][1] === null && /\btreat|\bmanag/i.test(q) && !about.followUp)) { want = KINDS[i][1]; break; } }
        function useful(r) {
          var t = String(r.t || r.title || "");
          if (/\bwithout\b/i.test(t)) return false;   // "... Without Atrial Fibrillation"
          if (/outcomes?\b|distribution|prevalence|incidence|survival|determinants|differential/i.test(t) && !/outcome|prognos|differential|epidemiol|mimic/i.test(q)) return false;
          if (!about.disease) return true;
          return !!want && want.test(t);
        }
        for (i = 0; i < hits.length && out.length < (about.disease && lim ? 12 : lim); i++) {
          var raw = ctx.items[hits[i].idx];
          if (!raw || !about(raw, hits[i].bm, hits[i].sim)) continue;
          var rawId = String(raw.id || "");
          var baseId = rawId.replace(/-(?:v2|g)$/, "");
          if (seen[baseId]) continue;
          seen[baseId] = true;
          if (!/-v2$/.test(rawId) && (baseId + "-v2") in ctx.idToIdx) {
            raw = ctx.items[ctx.idToIdx[baseId + "-v2"]] || raw;
          } else if (/-g$/.test(rawId) && (baseId in ctx.idToIdx)) {
            raw = ctx.items[ctx.idToIdx[baseId]] || raw;
          }
          if (!useful(raw) || (opt.shown && opt.shown.indexOf(raw.s) !== -1)) continue;
          var item = viewerItem(raw);
          if (item) {
            item._score = hits[i].rrf;
            item._bm = hits[i].bm;
            item._sim = hits[i].sim;
            out.push(item);
          }
        }
        if (!about.disease || !lim) return out;
        return placedFor(q, about).then(function (P) {
          var got = {};
          return rank(q, about, P.ids, P.list.length ? P.list.concat(out) : out).filter(function (e) {
            var id = String(e.s).split("/").pop().replace(/(?:-v2|-g)?\.\w+$/, ""), same = e.t + "|" + e.c;
            if (got[id] || got[same] || (opt.shown && opt.shown.indexOf(e.s) !== -1)) return false;
            return (got[id] = got[same] = true);
          }).slice(0, lim);
        });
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
    _rank: function (q, ids, list) { return rank(q, aboutTest(q, "", BM_MIN), ids, list); },
    reset: reset
  };
});
