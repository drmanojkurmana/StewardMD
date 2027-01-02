/* FASTUP 3.1: Knowledge Library search in a Web Worker (flag smd_fastup_kbworker, default ON).
 * The same kb-search.js runs here, on its own thread, over its own copy of the KB: the main thread never scores a
 * query (85-270 ms per keystroke at 4x CPU on the full text) and never loads the full text just to search.
 * The worker reads the FASTUP 1.1b files itself (the main thread sends their names; nothing large crosses):
 *   init  -> lite files -> lite index (names, aliases)            -> {t:"ready", gen:1, lite:true}
 *   full  -> every disease bucket -> full index, bodies warmed    -> {t:"ready", gen:2, lite:false}
 *   q     -> {t:"r", seq, q, gen, ids}  every match, best first (ids only; the main thread has the entries)
 * Any load error -> {t:"fail"}: the main thread goes back to searching itself. Entry order and scores are exactly
 * the main thread's (lite entries replaced in place by full ones, as kb-loader.js does). Owner direction 2026-12-07. */
(function () {
  "use strict";
  var KS = null, dir = "", buckets = null, H = null, idx = null, gen = 0, lite = true, fullState = 0, queue = [], busy = false;

  function post(m) { try { self.postMessage(m); } catch (e) {} }
  function fail(why) { post({ t: "fail", why: String(why || "") }); queue = []; }
  function getText(f) { return fetch(dir + f).then(function (r) { if (!r.ok) throw new Error(f + " " + r.status); return r.text(); }); }
  function setLiteIndex() {
    idx = KS.buildIndex(H, {});
    lite = true; gen++;
    post({ t: "ready", gen: gen, lite: true, n: idx.length });
    pump();
  }
  function init(m) {
    try { importScripts(m.ks); KS = self.SMD_KBSEARCH; } catch (e) { return fail("kb-search " + e); }
    if (!KS || !KS.buildIndex) return fail("no kb-search");
    try { if (m.other) importScripts(m.other); } catch (e2) {}   // other names (SMD_KB_OTHER); search still works without them
    dir = m.dir; buckets = m.buckets;
    if (!m.lite || !m.lite.length || !buckets || !buckets.length) return fail("no lite files");
    Promise.all(m.lite.map(getText)).then(function (texts) {
      H = null;
      for (var i = 0; i < texts.length; i++) { var part = JSON.parse(texts[i]); if (!H) H = part; else Object.assign(H, part); }
      if (!H) throw new Error("empty");
      setLiteIndex();
      if (fullState === 1) loadFull();
    }).catch(fail);
  }
  function loadFull() {
    if (fullState === 2) return;
    if (!H) { fullState = 1; return; }        // asked before the lite index was in: after it
    fullState = 2;
    var i = 0, bad = false;
    var next = function () {
      if (i >= buckets.length) {
        if (bad) return;                      // keep answering from the lite index; never half a full index
        // built and warmed in slices, so queries typed meanwhile are still answered from the lite index
        KS.buildIndexAsync(H, {}, function (err, full) {
          if (err || !full) return;
          (function warm() {
            var done; try { done = KS.warmStep(full, 30); } catch (e) { return; }
            if (!done) { setTimeout(warm, 0); return; }
            idx = full; lite = false; gen++;
            post({ t: "ready", gen: gen, lite: false, n: idx.length });
            pump();
          })();
        });
        return;
      }
      var grp = []; for (var k = 0; k < 8 && i < buckets.length; k++, i++) grp.push(getText(buckets[i]));
      Promise.all(grp).then(function (texts) {
        texts.forEach(function (t) { var part = JSON.parse(t), id; for (id in part) if (Object.prototype.hasOwnProperty.call(part, id)) H[id] = part[id]; });
        next();
      }, function () { bad = true; next(); });
    };
    next();
  }
  function pump() {
    if (busy || !idx) return;
    busy = true;
    while (queue.length) {
      var m = queue.shift(), ids = [];
      try { var r = KS.search(idx, m.q, {}); for (var i = 0; i < r.length; i++) ids.push(r[i].d.id); } catch (e) { ids = []; }
      post({ t: "r", seq: m.seq, q: m.q, gen: gen, ids: ids });
    }
    busy = false;
  }
  self.onmessage = function (ev) {
    var m = ev.data || {};
    if (m.t === "init") init(m);
    else if (m.t === "full") loadFull();
    else if (m.t === "q") { queue.push(m); pump(); }
  };
})();
