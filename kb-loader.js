/* kb-loader.js — StewardMD KB loader + native-only license gate (Phase 2b).
 *
 * Owns window.SMD_KB_READY (the Promise StewardRAG / the clinical engine await) and the "smd-kb-ready" event.
 * Two modes, selected by window.SMD_KB_ENC (baked by the build; default 0):
 *   0  PLAINTEXT  — script-inject the kb/dist/*.js exactly as before. ZERO behaviour change (this is a
 *                   byte-for-byte port of the old inline loader, so a normal build is unaffected).
 *   1  ENCRYPTED  — fetch the AES key from /api/license (Pro only, 2h grace), fetch the .enc KB blobs, decrypt
 *                   in memory (WebCrypto AES-GCM, matching scripts/encrypt-kb.mjs), and inject the plaintext.
 *                   No key (not signed in / not Pro / offline past the grace) -> the KB never loads, so
 *                   window.KB stays empty and the app is clinically inert, and a full-screen "Activate" lock
 *                   is shown. This is what makes "works only if the server allows it" real.
 * CSP note: index.html leaves script-src open (inline handlers), so injecting decrypted JS via <script>.text
 * is allowed.
 */
(function () {
  "use strict";
  var KB = ["/kb/dist/kb.core.js?v=gold364-dsh1", "/kb/dist/kb.clinical.js?v=gold364-dsh1", "/kb/dist/kb.othernames.js?v=oth1", "/kb/dist/kb.enrichment.js?v=gold413-dsh1", "/kb/dist/kb.enrichment.2.js?v=gold413-dsh1", "/kb/dist/kb.expanded.js?v=gold364-dsh1"];
  var ENC = (typeof window !== "undefined" && window.SMD_KB_ENC === 1);
  var CACHE = "smd_kb_lic";

  function apiBase() { try { var h = location.hostname || ""; return /(^|\.)stewardmd\.in$/i.test(h) ? "" : "https://stewardmd.in"; } catch (e) { return "https://stewardmd.in"; } }
  function encUrl(u) { return u.replace(/(\?|$)/, ".enc$1"); }               // /x.js?v=1 -> /x.js.enc?v=1
  function b64ToBytes(b) { return Uint8Array.from(atob(b), function (c) { return c.charCodeAt(0); }); }
  function decrypt(buf, keyBytes) {                                          // WebCrypto AES-GCM, iv(12)||ct||tag
    var data = new Uint8Array(buf), iv = data.slice(0, 12), body = data.slice(12);
    return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"])
      .then(function (key) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, body); })
      .then(function (pt) { return new TextDecoder().decode(pt); });
  }
  function done(res) { try { window.dispatchEvent(new Event("smd-kb-ready")); } catch (e) {} res(true); }
  function injectJs(js) { var s = document.createElement("script"); s.text = js; document.head.appendChild(s); }

  // key: cached within the 2h grace, else fetched from /api/license (Pro-only). Resolves null => locked.
  function cachedKey() { try { var j = JSON.parse(localStorage.getItem(CACHE) || "null"); if (j && j.key && j.expiresAt > Date.now()) return j.key; } catch (e) {} return null; }
  function token() { try { var u = window.SMD_AUTH && window.SMD_AUTH.currentUser; return (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function getKey() {
    var c = cachedKey(); if (c) return Promise.resolve(c);
    return token().then(function (t) {
      if (!t) return null;                                                   // not signed in -> locked
      return fetch(apiBase() + "/api/license", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + t }, body: "{}" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || !d.ok || !d.key) return null;                            // not Pro / no key
          try { localStorage.setItem(CACHE, JSON.stringify({ key: d.key, expiresAt: d.expiresAt || (Date.now() + (d.graceSeconds || 7200) * 1000) })); } catch (e) {}
          return d.key;
        }).catch(function () { return null; });
    });
  }

  function showLocked() {
    try {
      if (document.getElementById("smdKbLock")) return;
      var d = document.createElement("div"); d.id = "smdKbLock";
      d.setAttribute("style", "position:fixed;inset:0;z-index:2147483000;background:#0b1016;color:#e8eef4;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:-apple-system,'Segoe UI',Roboto,sans-serif");
      d.innerHTML = '<div style="font-size:20px;font-weight:800;margin-bottom:8px">Activate StewardMD</div>' +
        '<div style="font-size:14px;color:#9bb0c2;max-width:340px;line-height:1.5">Sign in with your subscribed account and connect to the internet once to activate. Your access then works offline for a short while.</div>' +
        '<button id="smdKbLockReload" style="margin-top:18px;background:#0e6e63;color:#fff;border:0;border-radius:10px;padding:11px 20px;font-weight:700;font-size:14px;font-family:inherit">Reload</button>';
      document.body.appendChild(d);
      var b = document.getElementById("smdKbLockReload"); if (b) b.onclick = function () { try { location.reload(); } catch (e) {} };
      try { window.dispatchEvent(new Event("smd-kb-locked")); } catch (e) {}
    } catch (e) {}
  }

  // FASTUP 1.1 (flag smd_fastup_kb, default ON (owner 2026-12-06); ?fastupkb=1|0 or localStorage smd_fastup_kb=1|0; else the umbrella smd_fastup).
  // The Harrison enrichment (kb.enrichment.js + .2.js, about 43 MB of JS) arrives instead as ~1 MB JSON chunks
  // (tools/kb-enrich-chunks.mjs, written into www by build-www.sh) and is parsed ONE CHUNK PER TASK, in the
  // order the two scripts set it. Same object, same key order at the end; the main thread is never blocked
  // for seconds. Nothing is published until every chunk is parsed, so a missing or bad file falls back to the
  // two scripts with nothing half-applied. Bump ENRICH_V with the gold token of the two scripts.
  var ENRICH_V = "gold413-dsh1-s1", ENRICH_DIR = "/kb/dist/enrich/";
  function fastOn() {
    try { var q = (location.search.match(/[?&]fastupkb=([^&]+)/) || [])[1]; if (q === "1" || q === "0") return q === "1"; } catch (e) {}
    try { var v = localStorage.getItem("smd_fastup_kb"); if (v === "1" || v === "0") return v === "1"; } catch (e2) {}
    // the umbrella switch for every FASTUP item (?fastup=1 or localStorage smd_fastup = "1")
    try { var u = (location.search.match(/[?&]fastup=([^&]+)/) || [])[1]; if (u === "1" || u === "0") return u === "1"; } catch (e3) {}
    try { return localStorage.getItem("smd_fastup") !== "0"; } catch (e4) {}   // DEFAULT ON (owner 2026-12-06)
    return false;
  }
  function isEnrich(u) { return /\/kb\.enrichment\.js/.test(u); }
  function isEnrich2(u) { return /\/kb\.enrichment\.2\.js/.test(u); }
  function nextTask(fn) { setTimeout(fn, 0); }
  // ok() once the whole object is published; fail() (nothing published) on any missing or bad file.
  function loadChunks(ok, fail) {
    if (typeof fetch !== "function") return fail();
    var t0 = Date.now();
    fetch(ENRICH_DIR + "manifest.json?v=" + ENRICH_V)
      .then(function (r) { if (!r.ok) throw new Error("manifest " + r.status); return r.json(); })
      .then(function (m) {
        if (!m || !m.meta || !m.files || !m.files.length) throw new Error("manifest empty");
        return Promise.all(m.files.map(function (f) {
          return fetch(ENRICH_DIR + f).then(function (r) { if (!r.ok) throw new Error("chunk " + r.status); return r.text(); });
        })).then(function (texts) { return { m: m, texts: texts }; });
      })
      .then(function (got) {
        // Built privately and published in ONE assignment at the end: no reader ever sees (and caches) a
        // half-loaded byId, which the two scripts allowed between part 1 and part 2.
        var texts = got.texts, i = 0, byId = null;
        var step = function () {
          if (i >= texts.length) {
            var meta = {}, k; for (k in got.m.meta) if (Object.prototype.hasOwnProperty.call(got.m.meta, k)) meta[k] = got.m.meta[k];
            window.KB_ENRICHMENT = Object.assign(meta, { byId: byId });
            try { window.SMD_KB_FAST = { chunks: texts.length, ms: Date.now() - t0 }; } catch (e0) {}
            return ok();
          }
          // As many chunks as fit in a ~12 ms slice (one on a slow phone), then yield to input and paint.
          var t1 = Date.now();
          do {
            var part;
            try { part = JSON.parse(texts[i]); } catch (e) { return fail(); }
            texts[i] = null;
            if (!byId) byId = part; else Object.assign(byId, part);
            i++;
          } while (i < texts.length && Date.now() - t1 < 12);
          nextTask(step);
        };
        step();
      })
      .catch(function () { fail(); });
  }

  /* FASTUP 1.1b (flag smd_fastup_kbsplit, default ON; needs 1.1a). Launch loads only the LITE fields of every
   * disease (names, aliases, class, system, source, pages, mimics: about 2.3 MB of JSON instead of 44 MB).
   * KB_ENRICHMENT.byId has every id from the start, in the same order; an entry is the lite one until its full
   * entry arrives, which then REPLACES it in place (same key, same position). Full entries arrive per bucket
   * (SMD_KBDATA.get(id): the ~170 KB file holding that disease) or all at once (SMD_KBDATA.full(): every bucket,
   * for full-text search and MaiK). Readers of a disease's clinical text wait: SMD_KBDATA.when([ids], fn) runs fn
   * at once when those entries are full, else after their buckets load.
   * With the flag off (or 1.1a off, or no lite files) SMD_KBDATA still exists and says everything is full. */
  var BUCKETS = 256;
  function bucketOf(id) {                  // same arithmetic as tools/kb-enrich-chunks.mjs kbBucket()
    var h = 0, s = String(id);
    for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return (h >>> 0) % BUCKETS;
  }
  function splitOn() {
    try { var q = (location.search.match(/[?&]fastupkbsplit=([^&]+)/) || [])[1]; if (q === "1" || q === "0") return q === "1"; } catch (e) {}
    try { if (window.SMD_FASTUP && window.SMD_FASTUP.on) return window.SMD_FASTUP.on("kbsplit"); } catch (e1) {}
    try { var v = localStorage.getItem("smd_fastup_kbsplit"); if (v === "1" || v === "0") return v === "1"; } catch (e2) {}
    try { return localStorage.getItem("smd_fastup") !== "0"; } catch (e3) {}
    return false;
  }
  var D = {
    lite: false,                    // true while some entries are still the lite ones
    loaded: {}, buckets: null, pend: {}, fullP: null, man: null,
    isFull: function (id) { return !D.lite || !!D.loaded[id] || !(window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId && Object.prototype.hasOwnProperty.call(window.KB_ENRICHMENT.byId, id)); },
    allFull: function () { return !D.lite; },
    // Promise of the full entry (null for an unknown id)
    get: function (id) {
      return D.getMany([id]).then(function () { var b = window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId; return (b && b[id]) || null; });
    },
    getMany: function (ids) {
      if (!D.lite) return Promise.resolve(true);
      var need = {}, list = [];
      (ids || []).forEach(function (id) { if (id != null && !D.isFull(id)) { var b = bucketOf(id); if (!need[b]) { need[b] = 1; list.push(b); } } });
      if (!list.length) return Promise.resolve(true);
      return Promise.all(list.map(loadBucket)).then(function () { return true; });
    },
    // fn() now if every id is full, else once their buckets have loaded (also if that fails: the lite entry is
    // still there and the reader shows what it has). Returns true when fn ran now.
    when: function (ids, fn) {
      var ok = true; (ids || []).forEach(function (id) { if (!D.isFull(id)) ok = false; });
      if (ok) { fn(); return true; }
      D.getMany(ids).then(fn, fn);
      return false;
    },
    // the differential graph kb-search.js related() would build from every disease (built at build time):
    // { out: {id: [ids]}, inn: {id: [ids]} }, or null with the flag off / once everything is full.
    ddx: null, ddxP: null,
    loadDdx: function () {
      if (!D.lite || !D.man || !D.man.ddx) return Promise.resolve(D.ddx);
      if (!D.ddxP) D.ddxP = fetch(ENRICH_DIR + D.man.ddx).then(function (r) { if (!r.ok) throw new Error("ddx " + r.status); return r.json(); })
        .then(function (g) { D.ddx = g; return g; }, function () { D.ddxP = null; return null; });
      return D.ddxP;
    },
    // every disease full (search over the text, MaiK). Resolves true; never rejects.
    full: function () {
      if (!D.lite) return Promise.resolve(true);
      if (D.fullP) return D.fullP;
      var t0 = Date.now();
      D.fullP = new Promise(function (resolve) {
        var i = 0;
        // a few buckets at a time, so the phone is never asked for 256 files at once
        var next = function () {
          if (i >= BUCKETS) {
            D.lite = false;
            try { window.SMD_KB_FAST_FULL = { ms: Date.now() - t0 }; } catch (e0) {}
            try { window.dispatchEvent(new Event("smd-kb-full")); } catch (e) {}
            return resolve(true);
          }
          var grp = []; for (var k = 0; k < 8 && i < BUCKETS; k++, i++) grp.push(loadBucket(i));
          Promise.all(grp).then(next, next);
        };
        next();
      });
      return D.fullP;
    }
  };
  window.SMD_KBDATA = D;
  // one bucket file -> its full entries replace the lite ones in place (parsed in its own task)
  function loadBucket(b) {
    if (D.pend[b]) return D.pend[b];
    D.pend[b] = fetch(ENRICH_DIR + D.buckets[b])
      .then(function (r) { if (!r.ok) throw new Error("bucket " + r.status); return r.text(); })
      .then(function (txt) {
        return new Promise(function (resolve) {
          nextTask(function () {
            var part = JSON.parse(txt), by = window.KB_ENRICHMENT.byId, id;
            for (id in part) if (Object.prototype.hasOwnProperty.call(part, id)) { by[id] = part[id]; D.loaded[id] = 1; }
            resolve(true);
          });
        });
      })
      .catch(function () { delete D.pend[b]; return false; });   // a later get() tries again
    return D.pend[b];
  }
  // ok() once KB_ENRICHMENT holds every lite entry; fail() (nothing published) otherwise
  function loadLite(ok, fail) {
    if (typeof fetch !== "function") return fail();
    var t0 = Date.now();
    fetch(ENRICH_DIR + "manifest.json?v=" + ENRICH_V)
      .then(function (r) { if (!r.ok) throw new Error("manifest " + r.status); return r.json(); })
      .then(function (m) {
        if (!m || !m.meta || !m.lite || !m.lite.length || !m.buckets || m.buckets.length !== BUCKETS) throw new Error("no lite");
        return Promise.all(m.lite.map(function (f) {
          return fetch(ENRICH_DIR + f).then(function (r) { if (!r.ok) throw new Error("lite " + r.status); return r.text(); });
        })).then(function (texts) { return { m: m, texts: texts }; });
      })
      .then(function (got) {
        var texts = got.texts, i = 0, byId = null;
        var step = function () {
          if (i >= texts.length) {
            var meta = {}, k; for (k in got.m.meta) if (Object.prototype.hasOwnProperty.call(got.m.meta, k)) meta[k] = got.m.meta[k];
            D.buckets = got.m.buckets; D.man = got.m; D.lite = true;
            window.KB_ENRICHMENT = Object.assign(meta, { byId: byId });
            try { window.SMD_KB_FAST = { lite: texts.length, ms: Date.now() - t0 }; } catch (e0) {}
            return ok();
          }
          var part;
          try { part = JSON.parse(texts[i]); } catch (e) { return fail(); }
          texts[i] = null;
          if (!byId) byId = part; else Object.assign(byId, part);
          i++;
          nextTask(step);
        };
        step();
      })
      .catch(function () { fail(); });
  }

  window.SMD_KB_READY = new Promise(function (res) {
    if (!ENC) {
      // PLAINTEXT: sequential script-injection of the plaintext KB (enrichment as JSON chunks under FASTUP 1.1).
      var fast = fastOn(), split = fast && splitOn();
      var load = function (i) {
        if (i >= KB.length) return done(res);
        if (fast && isEnrich(KB[i])) {
          var after = i + 1; while (after < KB.length && isEnrich2(KB[after])) after++;
          if (split) {                                     // 1.1b: lite at launch; a failure goes on to 1.1a
            split = false;
            return loadLite(function () { load(after); }, function () { load(i); });
          }
          fast = false;                                    // one attempt; a failure continues with the scripts
          return loadChunks(function () { load(after); }, function () { load(i); });
        }
        var s = document.createElement("script"); s.src = KB[i];
        s.onload = function () { load(i + 1); }; s.onerror = function () { load(i + 1); };
        document.head.appendChild(s);
      };
      var start = function () { requestAnimationFrame(function () { requestAnimationFrame(function () { load(0); }); }); };
      if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", start); else start();
      return;
    }
    // ENCRYPTED + LICENSED: key -> fetch .enc -> decrypt -> inject; any failure fails CLOSED (locked).
    getKey().then(function (k) {
      if (!k) { showLocked(); res(false); return; }
      var kb = b64ToBytes(k);
      var step = function (i) {
        if (i >= KB.length) return done(res);
        fetch(apiBase() + encUrl(KB[i])).then(function (r) { if (!r.ok) throw new Error("enc " + r.status); return r.arrayBuffer(); })
          .then(function (buf) { return decrypt(buf, kb); })
          .then(function (js) { injectJs(js); step(i + 1); })
          .catch(function () { showLocked(); res(false); });
      };
      step(0);
    }).catch(function () { showLocked(); res(false); });
  });

  // Test hooks (pure helpers; do not use in app code).
  try { window.SMD_KBL = { _encUrl: encUrl, _decrypt: decrypt, _b64: b64ToBytes, _apiBase: apiBase, _files: KB, _bucketOf: bucketOf }; } catch (e) {}
})();
