/* Study NoteBook Native Editor Bridge (iOS PencilKit + PDFKit). Strict ES5. */
(function (G) {
  "use strict";

  function isDisabledByQuery(search) {
    var s = String(search || "");
    return /(?:^|[?&])studynative=0(?:&|$)/.test(s);
  }

  function pluginOf(cap) {
    return cap && cap.Plugins && cap.Plugins.StudyEditor ? cap.Plugins.StudyEditor : null;
  }

  function isAvailable(opts) {
    var o = opts || {};
    var cap = o.capacitor !== undefined ? o.capacitor : G.Capacitor;
    var search = o.search !== undefined ? o.search : (G.location && G.location.search) || "";
    if (isDisabledByQuery(search)) return false;
    if (!cap || typeof cap.getPlatform !== "function") return false;
    if (cap.getPlatform() !== "ios") return false;
    return !!pluginOf(cap);
  }

  function u8ToBase64(bytes) {
    if (!bytes || !bytes.length) return "";
    var s = "", i, n = bytes.length;
    for (i = 0; i < n; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(n, i + 0x8000)));
    }
    return G.btoa(s);
  }

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function buildOpenPayload(opts) {
    var doc = opts.doc;
    var strokes = opts.strokes || [];
    var items = opts.items || [];
    var overlays = opts.itemsOverlayPngs || {};
    var isNb = doc && doc.kind === "nb";

    var insertPages = {};
    var i, it;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it && !it.gone && it.page != null) insertPages[it.page] = true;
    }

    var pages = [];
    if (isNb) {
      var ord = (doc.ord && doc.ord.length) ? doc.ord : [1];
      var ratio = doc.ratio || (doc.size === "phone" ? 2 : 1.414);
      var w = 600, h = Math.round(w * ratio);
      for (i = 0; i < ord.length; i++) {
        var pid = ord[i];
        var tpl = (doc.tplMap && (doc.tplMap[pid] || doc.tplMap[String(pid)])) || doc.style || "ruled";
        pages.push({
          n: i + 1,
          pageKey: pid,
          w: w,
          h: h,
          style: tpl,
          hasInserts: !!insertPages[pid],
          itemsOverlayPngBase64: overlays[pid] || overlays[String(pid)] || ""
        });
      }
    } else {
      var pageCount = Math.max(1, (doc && doc.pageCount) || 1);
      var pdfRatio = (doc && doc.ratio) || 1.414;
      for (i = 0; i < pageCount; i++) {
        var pNum = i + 1;
        pages.push({
          n: pNum,
          pageKey: pNum,
          w: 600,
          h: Math.round(600 * pdfRatio),
          style: "blank",
          hasInserts: !!insertPages[pNum],
          itemsOverlayPngBase64: overlays[pNum] || overlays[String(pNum)] || ""
        });
      }
    }

    var liveStrokes = [];
    for (i = 0; i < strokes.length; i++) {
      if (strokes[i] && !strokes[i].gone) liveStrokes.push(cloneJson(strokes[i]));
    }

    var pdfBase64 = "";
    if (!isNb) {
      pdfBase64 = opts.pdfBase64 || (opts.bytes ? u8ToBase64(opts.bytes) : "");
    }

    return {
      docId: doc.id,
      title: doc.title || "Document",
      kind: isNb ? "nb" : "pdf",
      pdfBase64: pdfBase64,
      pages: pages,
      strokes: liveStrokes,
      initialPage: Math.max(1, parseInt(opts.initialPage, 10) || 1),
      pencilSeen: !!opts.pencilSeen
    };
  }

  function applyStrokeDelta(sessionState, delta, storePut) {
    if (!delta || !delta.docId) return Promise.resolve();
    var docId = delta.docId;
    var action = delta.action || "stroke";
    var putList = delta.put || [];
    var goneIds = delta.gone || [];
    var writes = [];
    var byId = sessionState.byId || (sessionState.byId = {});
    var i, s, gid, ns;

    for (i = 0; i < sessionState.strokes.length; i++) {
      byId[sessionState.strokes[i].id] = sessionState.strokes[i];
    }

    var putIds = [];
    for (i = 0; i < goneIds.length; i++) {
      gid = goneIds[i];
      s = byId[gid];
      if (s) {
        s.gone = true;
      } else {
        s = { id: gid, doc: docId, page: 1, tool: "pen", color: "#111111", w: 0.0032, pts: [], gone: true, t: Date.now() };
        sessionState.strokes.push(s);
        byId[gid] = s;
      }
      writes.push(storePut("strokes", s));
    }

    for (i = 0; i < putList.length; i++) {
      ns = cloneJson(putList[i]);
      ns.doc = ns.doc || docId;
      ns.gone = !!ns.gone;
      putIds.push(ns.id);
      if (byId[ns.id]) {
        for (var idx = 0; idx < sessionState.strokes.length; idx++) {
          if (sessionState.strokes[idx].id === ns.id) { sessionState.strokes[idx] = ns; break; }
        }
      } else {
        sessionState.strokes.push(ns);
      }
      byId[ns.id] = ns;
      writes.push(storePut("strokes", ns));
    }

    // Keep IndexedDB undo stack aligned with native actions (one undo step per action)
    var st = sessionState.stack || (sessionState.stack = { u: [], r: [] });
    if (action === "undo") {
      if (st.u.length) st.r.push(st.u.pop());
    } else if (action === "redo") {
      if (st.r.length) st.u.push(st.r.pop());
    } else if (action !== "flush") {
      var op = null;
      if (putIds.length && !goneIds.length) {
        op = putIds.length === 1 ? { t: "add", id: putIds[0] } : { t: "addmulti", ids: putIds };
      } else if (!putIds.length && goneIds.length) {
        op = { t: "del", ids: goneIds.slice() };
      } else if (putIds.length && goneIds.length) {
        op = { t: "split", orig: goneIds.slice(), pieces: putIds.slice() };
      }
      if (op) {
        st.u.push(op);
        if (st.u.length > 200) st.u.shift();
        st.r = [];
      }
    }

    writes.push(storePut("undo", { doc: docId, u: st.u, r: st.r }));
    return Promise.all(writes);
  }

  var PURE = {
    isDisabledByQuery: isDisabledByQuery,
    isAvailable: isAvailable,
    u8ToBase64: u8ToBase64,
    buildOpenPayload: buildOpenPayload,
    applyStrokeDelta: applyStrokeDelta
  };

  if (typeof module !== "undefined" && module.exports && !(G && G.document)) {
    module.exports = PURE;
    return;
  }

  /* ================= runtime Capacitor bridge ================= */
  var D = G.document;
  var activeSession = null;

  function renderItemsOverlayForPage(items, pageKey, w, h) {
    if (!D || !items || !items.length) return "";
    var matches = [], i, it;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it && !it.gone && it.page === pageKey) matches.push(it);
    }
    if (!matches.length) return "";
    try {
      var cv = D.createElement("canvas");
      cv.width = w;
      cv.height = h;
      var ctx = cv.getContext("2d");
      if (!ctx) return "";
      var INS = G.STUDY_INSERT;
      if (INS && typeof INS.drawItemToCanvas === "function") {
        for (i = 0; i < matches.length; i++) {
          INS.drawItemToCanvas(ctx, matches[i], w, h);
        }
        return cv.toDataURL("image/png");
      }
      for (i = 0; i < matches.length; i++) {
        it = matches[i];
        var rx = (it.x || 0) * w, ry = (it.y || 0) * h, rw = (it.w || 0.2) * w, rh = (it.h || 0.08) * h;
        if (it.kind === "text" && it.data && it.data.text) {
          ctx.save();
          if (it.data.fill && it.data.fill !== "none") {
            ctx.fillStyle = it.data.fill;
            ctx.fillRect(rx, ry, rw, rh);
          }
          ctx.fillStyle = it.data.color || "#111111";
          var fs = Math.max(12, Math.round((it.data.size || 16) * (w / 600)));
          ctx.font = fs + "px -apple-system, sans-serif";
          ctx.fillText(String(it.data.text), rx + 6, ry + fs + 4, Math.max(20, rw - 12));
          ctx.restore();
        }
      }
      return cv.toDataURL("image/png");
    } catch (e) {
      return "";
    }
  }

  function buildAllItemOverlays(doc, items) {
    var out = {};
    if (!items || !items.length) return out;
    var pagesWithItems = {}, i;
    for (i = 0; i < items.length; i++) {
      if (items[i] && !items[i].gone && items[i].page != null) pagesWithItems[items[i].page] = true;
    }
    var ratio = (doc && doc.ratio) || 1.414;
    var w = 600, h = Math.round(w * ratio);
    Object.keys(pagesWithItems).forEach(function (k) {
      var pk = parseInt(k, 10);
      var png = renderItemsOverlayForPage(items, pk, w, h);
      if (png) out[pk] = png;
    });
    return out;
  }

  function removeHandles(handles) {
    if (!handles) return;
    handles.forEach(function (h) {
      if (!h) return;
      if (typeof h.then === "function") {
        h.then(function (resolved) { if (resolved && typeof resolved.remove === "function") resolved.remove(); }, function () {});
      } else if (typeof h.remove === "function") {
        try { h.remove(); } catch (e) {}
      }
    });
  }

  function getPencilPrefSeen() {
    try { return G.localStorage && G.localStorage.getItem("smd_study_pencil") === "1"; } catch (e) { return false; }
  }

  function setPencilPrefSeen(val) {
    if (!val) return;
    try { if (G.localStorage) G.localStorage.setItem("smd_study_pencil", "1"); } catch (e) {}
  }

  function open(id, goto, opts) {
    var S = G.STUDY;
    var plugin = pluginOf(G.Capacitor);
    if (!S || !plugin || !isAvailable()) {
      return S && S._openClassic ? S._openClassic(id, goto) : Promise.resolve();
    }

    if (activeSession && activeSession.opening) return activeSession.opening;

    var handles = [];
    var cleanup = function () {
      removeHandles(handles);
      handles = [];
      activeSession = null;
    };

    var p = Promise.all([
      S.get("docs", id),
      S._strokesOf(id),
      S.get("undo", id),
      S.itemsOf(id)
    ]).then(function (res) {
      var doc = res[0];
      if (!doc) return;
      doc.lastOpened = Date.now();
      S.put("docs", doc);

      var bytesPromise = (doc.kind === "nb") ? Promise.resolve(null) : S._loadOriginal(doc);
      return bytesPromise.then(function (bytes) {
        var sessionState = {
          docId: id,
          doc: doc,
          strokes: res[1] || [],
          byId: {},
          stack: { u: (res[2] && res[2].u) || [], r: (res[2] && res[2].r) || [] },
          handles: handles,
          writeChain: Promise.resolve(),
          closed: false
        };
        activeSession = sessionState;

        var overlayPngs = buildAllItemOverlays(doc, res[3] || []);
        var payload = buildOpenPayload({
          doc: doc,
          bytes: bytes,
          strokes: sessionState.strokes,
          items: res[3] || [],
          itemsOverlayPngs: overlayPngs,
          initialPage: goto || 1,
          pencilSeen: getPencilPrefSeen()
        });

        handles.push(plugin.addListener("strokes", function (ev) {
          if (!ev || ev.docId !== id || sessionState.closed) return;
          // A failed IndexedDB write is retried once, then the user is told: ink must never vanish silently.
          sessionState.writeChain = sessionState.writeChain.then(function () {
            return applyStrokeDelta(sessionState, ev, S.put);
          }).catch(function () {
            return applyStrokeDelta(sessionState, ev, S.put);
          }).catch(function () {
            try { var hh = S._host && S._host(); if (hh && hh.toast) hh.toast("Some ink could not be saved. Close and reopen this page."); } catch (e) {}
          });
        }));

        handles.push(plugin.addListener("closed", function (ev) {
          if (ev && ev.docId && ev.docId !== id) return;
          sessionState.closed = true;
          if (ev && ev.pencilSeen) setPencilPrefSeen(true);
          var waitWrites = sessionState.writeChain || Promise.resolve();
          cleanup();
          waitWrites.then(function () {
            if (ev && ev.reason === "more") {
              S._openClassic(id, (ev && ev.page) || goto || 1);
              G.setTimeout(function () {
                try { if (G.STUDY_LIB && G.STUDY_LIB.injectTabs) G.STUDY_LIB.injectTabs(); } catch (e) {}
              }, 80);
            } else {
              try {
                if (G.STUDY_LIB && typeof G.STUDY_LIB.renderBody === "function") G.STUDY_LIB.renderBody();
              } catch (e) {}
            }
          });
        }));

        return plugin.open(payload).catch(function (err) {
          cleanup();
          var h = S._host && S._host();
          if (h && typeof h.toast === "function") h.toast("Opening classic editor.");
          return S._openClassic(id, goto);
        });
      });
    }).catch(function () {
      cleanup();
      return S._openClassic(id, goto);
    });

    return p;
  }

  G.STUDY_NATIVE = {
    PURE: PURE,
    isAvailable: isAvailable,
    open: open,
    buildOpenPayload: buildOpenPayload,
    applyStrokeDelta: applyStrokeDelta
  };
}(typeof window !== "undefined" ? window : globalThis));
