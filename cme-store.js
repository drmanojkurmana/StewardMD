/* cme-store.js - CME/CPD device-local encrypted store.
 * Mirrors surgx-store.js and pglog-photos.js:
 *   1. Entries and cycle profile (stateCouncilId, renewalDate, cycleStartDate) are
 *      AES-256-GCM encrypted via SMD_CLINIC_CRYPTO (PBKDF2-SHA256 200k) and stored in
 *      account-scoped localStorage (`smd_cme_data_<uid>`).
 *   2. Certificate photos and PDFs are AES-256-GCM encrypted with the same per-device,
 *      per-account key and stored in IndexedDB (`smd_cme_files` / `certs`), keyed by
 *      attachment id + owner uid. Nothing is uploaded automatically.
 *   3. FAILS CLOSED: if WebCrypto / SMD_CLINIC_CRYPTO is unavailable, writes are
 *      refused (`{ ok: false, reason: "no-crypto" }`) rather than writing plaintext.
 *   4. Supports JSON import/export round trip AND password-encrypted `.smdcmebk`
 *      backup envelopes (same PBKDF2-SHA256 200k + AES-256-GCM scheme).
 *
 * ES5 IIFE. Dual export: window.SMD_CME_STORE + module.exports.
 */
(function () {
  "use strict";

  var G = (typeof globalThis !== "undefined") ? globalThis : (typeof window !== "undefined" ? window : this);
  var DB_NAME = "smd_cme_files";
  var DB_STORE = "certs";
  var DB_VERSION = 1;
  var MAX_CERT_BYTES = 5 * 1024 * 1024;
  var BACKUP_ENVELOPE = 1;
  var BACKUP_APP = "stewardmd-cme";

  function M() {
    try { if (G && G.SMD_CME_MODEL) return G.SMD_CME_MODEL; } catch (e) {}
    try { if (typeof require === "function") return require("./cme-model.js"); } catch (e2) {}
    return null;
  }

  function C() {
    try { if (G && G.SMD_CLINIC_CRYPTO) return G.SMD_CLINIC_CRYPTO; } catch (e) {}
    try { if (typeof require === "function") return require("./clinic-crypto.js"); } catch (e2) {}
    return null;
  }

  function lsKV() {
    return {
      get: function (k) { try { return G.localStorage ? G.localStorage.getItem(k) : null; } catch (e) { return null; } },
      set: function (k, v) { try { if (!G.localStorage) return false; G.localStorage.setItem(k, String(v)); return true; } catch (e) { return false; } },
      del: function (k) { try { if (G.localStorage) G.localStorage.removeItem(k); return true; } catch (e) { return false; } },
      keys: function () {
        var out = [];
        try {
          if (!G.localStorage) return out;
          for (var i = 0; i < G.localStorage.length; i++) {
            var k = G.localStorage.key(i);
            if (k) out.push(k);
          }
        } catch (e) {}
        return out;
      }
    };
  }

  function memKV() {
    var m = {};
    return {
      get: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      set: function (k, v) { m[k] = String(v); return true; },
      del: function (k) { delete m[k]; return true; },
      keys: function () { return Object.keys(m); }
    };
  }

  function memFileStore() {
    var rows = {};
    return {
      put: function (rec) { rows[rec.id] = rec; return Promise.resolve(true); },
      get: function (id) { return Promise.resolve(rows[id] || null); },
      del: function (id) { delete rows[id]; return Promise.resolve(true); },
      listByOwner: function (owner) {
        var out = [];
        for (var k in rows) {
          if (Object.prototype.hasOwnProperty.call(rows, k) && rows[k] && rows[k].owner === owner) out.push(rows[k]);
        }
        return Promise.resolve(out);
      },
      wipeOwner: function (owner) {
        for (var k in rows) {
          if (Object.prototype.hasOwnProperty.call(rows, k) && rows[k] && rows[k].owner === owner) delete rows[k];
        }
        return Promise.resolve(true);
      }
    };
  }

  function idbFileStore() {
    function openDb() {
      return new Promise(function (res, rej) {
        if (!G || !G.indexedDB) return rej(new Error("no_idb"));
        var r;
        try { r = G.indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return rej(e); }
        r.onupgradeneeded = function () {
          var d = r.result;
          if (!d.objectStoreNames.contains(DB_STORE)) d.createObjectStore(DB_STORE, { keyPath: "id" });
        };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error || new Error("idb_open_failed")); };
      });
    }
    function tx(mode, fn) {
      return openDb().then(function (d) {
        return new Promise(function (res, rej) {
          var t = d.transaction(DB_STORE, mode), s = t.objectStore(DB_STORE), out;
          try { out = fn(s); } catch (e) { return rej(e); }
          t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
          t.onerror = function () { rej(t.error || new Error("idb_tx_failed")); };
        });
      });
    }
    return {
      put: function (rec) { return tx("readwrite", function (s) { s.put(rec); }).then(function () { return true; }); },
      get: function (id) { return tx("readonly", function (s) { return s.get(String(id)); }); },
      del: function (id) { return tx("readwrite", function (s) { s.delete(String(id)); }).then(function () { return true; }); },
      listByOwner: function (owner) {
        return tx("readonly", function (s) { return s.getAll ? s.getAll() : []; }).then(function (rows) {
          return (rows || []).filter(function (r) { return r && r.owner === owner; });
        });
      },
      wipeOwner: function (owner) {
        return tx("readwrite", function (s) {
          var req = s.getAll ? s.getAll() : null;
          if (req) req.onsuccess = function () {
            var rows = req.result || [];
            for (var i = 0; i < rows.length; i++) {
              if (rows[i] && rows[i].owner === owner) s.delete(rows[i].id);
            }
          };
        }).then(function () { return true; }).catch(function () { return false; });
      }
    };
  }

  function makeStore(deps) {
    deps = deps || {};
    var kv = deps.kv || (G && G.localStorage ? lsKV() : memKV());
    var files = deps.fileStore || (G && G.indexedDB ? idbFileStore() : memFileStore());
    var getUid = deps.uid || function () {
      try {
        var a = JSON.parse(kv.get("stewardmd_account") || "null");
        return (a && (a.uid || a.email)) || "guest";
      } catch (e) { return "guest"; }
    };

    var _box = null;
    var _boxFor = "";
    var _councilsCache = null;

    function cryptoAdapter() { return ("crypto" in deps) ? deps.crypto : C(); }
    function webcryptoObj() { return ("webcrypto" in deps) ? deps.webcrypto : (G && G.crypto); }
    function hasWebCrypto() {
      var cr = cryptoAdapter();
      if (!cr || typeof cr.create !== "function" || typeof cr.newSalt !== "function") return false;
      try {
        var c = webcryptoObj();
        return !!(c && c.subtle && c.getRandomValues);
      } catch (e) { return false; }
    }

    function dataKey() { return "smd_cme_data_" + getUid(); }
    function secretKey() { return "smd_cme_k_" + getUid(); }
    function saltKey() { return "smd_cme_k_" + getUid() + "_s"; }
    function profileCacheKey() { return "smd_profile_cache:" + getUid(); }

    function randomHex32() {
      var c = webcryptoObj();
      var a = new Uint8Array(32);
      c.getRandomValues(a);
      var hex = "";
      for (var i = 0; i < a.length; i++) hex += ("0" + a[i].toString(16)).slice(-2);
      return hex;
    }

    function deviceSecret() {
      var k = secretKey();
      var v = kv.get(k);
      if (v) return v;
      try {
        v = randomHex32();
        if (!kv.set(k, v)) return null;
        return v;
      } catch (e) { return null; }
    }

    function box() {
      var u = getUid();
      if (_box && _boxFor === u) return _box;
      if (!hasWebCrypto()) return null;
      var secret = deviceSecret();
      if (!secret) return null;
      var salt = kv.get(saltKey());
      if (!salt) {
        try {
          salt = cryptoAdapter().newSalt();
          if (!kv.set(saltKey(), salt)) return null;
        } catch (e) { return null; }
      }
      try {
        _box = cryptoAdapter().create(secret, salt);
        _boxFor = u;
        return _box;
      } catch (e) { return null; }
    }

    function emptyState() {
      var cachedCouncil = "";
      try {
        var pc = JSON.parse(kv.get(profileCacheKey()) || "null");
        if (pc && pc.stateCouncil) cachedCouncil = String(pc.stateCouncil);
      } catch (e) {}
      return {
        version: 1,
        profile: {
          stateCouncilId: cachedCouncil,
          renewalDate: "",
          cycleStartDate: ""
        },
        entries: [],
        updatedAt: 0
      };
    }

    function loadState() {
      var raw = kv.get(dataKey());
      if (!raw) return Promise.resolve({ ok: true, state: emptyState() });
      var b = box();
      if (!b) return Promise.resolve({ ok: false, reason: "no-crypto", state: emptyState() });
      return Promise.resolve(b.decrypt(raw)).then(function (plain) {
        var parsed = JSON.parse(plain);
        if (!parsed || typeof parsed !== "object") return { ok: false, reason: "corrupt", state: emptyState() };
        var def = emptyState();
        var prof = parsed.profile && typeof parsed.profile === "object" ? parsed.profile : {};
        return {
          ok: true,
          state: {
            version: 1,
            profile: {
              stateCouncilId: String(prof.stateCouncilId || def.profile.stateCouncilId || ""),
              renewalDate: String(prof.renewalDate || ""),
              cycleStartDate: String(prof.cycleStartDate || "")
            },
            entries: Array.isArray(parsed.entries) ? parsed.entries : [],
            updatedAt: Number(parsed.updatedAt) || 0
          }
        };
      }).catch(function () {
        return { ok: false, reason: "decrypt-failed", state: emptyState() };
      });
    }

    function saveState(state) {
      var b = box();
      if (!b) return Promise.resolve({ ok: false, reason: "no-crypto" });
      var clean = {
        version: 1,
        profile: {
          stateCouncilId: String((state && state.profile && state.profile.stateCouncilId) || ""),
          renewalDate: String((state && state.profile && state.profile.renewalDate) || ""),
          cycleStartDate: String((state && state.profile && state.profile.cycleStartDate) || "")
        },
        entries: Array.isArray(state && state.entries) ? state.entries : [],
        updatedAt: Date.now()
      };
      return Promise.resolve(b.encrypt(JSON.stringify(clean))).then(function (blob) {
        if (!kv.set(dataKey(), blob)) return { ok: false, reason: "storage-full" };
        // Mirror non-PHI council preference into profile cache so Profile and CME agree offline.
        try {
          var pc = JSON.parse(kv.get(profileCacheKey()) || "null") || {};
          if (clean.profile.stateCouncilId) pc.stateCouncil = clean.profile.stateCouncilId;
          kv.set(profileCacheKey(), JSON.stringify(pc));
        } catch (e) {}
        return { ok: true, state: clean };
      }).catch(function () {
        return { ok: false, reason: "encrypt-failed" };
      });
    }

    function setProfile(patch) {
      patch = patch || {};
      return loadState().then(function (res) {
        if (!res.ok && res.reason === "no-crypto") return res;
        var st = res.state;
        if (patch.stateCouncilId !== undefined) st.profile.stateCouncilId = String(patch.stateCouncilId || "");
        if (patch.renewalDate !== undefined) st.profile.renewalDate = String(patch.renewalDate || "");
        if (patch.cycleStartDate !== undefined) st.profile.cycleStartDate = String(patch.cycleStartDate || "");
        return saveState(st);
      });
    }

    function saveEntry(rawEntry) {
      var model = M();
      if (!model) return Promise.resolve({ ok: false, reason: "no-model" });
      var b = box();
      if (!b) return Promise.resolve({ ok: false, reason: "no-crypto" });
      var norm = model.normalizeEntry(rawEntry);
      var val = model.validateEntry(norm);
      if (!val.ok) return Promise.resolve({ ok: false, reason: "validation", errors: val.errors, fieldErrors: val.fieldErrors });

      return loadState().then(function (res) {
        if (!res.ok && res.reason === "no-crypto") return res;
        var st = res.state;
        var found = false;
        var next = [];
        for (var i = 0; i < st.entries.length; i++) {
          if (st.entries[i] && st.entries[i].id === norm.id) {
            norm.createdAt = st.entries[i].createdAt || norm.createdAt;
            norm.updatedAt = Date.now();
            next.push(norm);
            found = true;
          } else {
            next.push(st.entries[i]);
          }
        }
        if (!found) next.unshift(norm);
        st.entries = next;
        return saveState(st).then(function (sr) {
          if (!sr.ok) return sr;
          return { ok: true, entry: norm, state: sr.state };
        });
      });
    }

    function deleteEntry(id) {
      if (!id) return Promise.resolve({ ok: false, reason: "missing-id" });
      var targetAttId = null;
      return loadState().then(function (res) {
        if (!res.ok) return res;
        var st = res.state;
        var next = [];
        for (var i = 0; i < st.entries.length; i++) {
          var e = st.entries[i];
          if (e && e.id === id) {
            if (e.attachment && e.attachment.id) targetAttId = e.attachment.id;
          } else {
            next.push(e);
          }
        }
        st.entries = next;
        return saveState(st).then(function (sr) {
          if (!sr.ok) return sr;
          if (targetAttId) return deleteAttachment(targetAttId).then(function () { return { ok: true, state: sr.state }; });
          return { ok: true, state: sr.state };
        });
      });
    }

    function newAttachmentId() {
      var r = "";
      try {
        var c = webcryptoObj();
        var a = new Uint8Array(6);
        c.getRandomValues(a);
        for (var i = 0; i < a.length; i++) r += ("0" + a[i].toString(16)).slice(-2);
      } catch (e) { r = String(Math.floor(Math.random() * 1e9)); }
      return "cert_" + Date.now() + "_" + r;
    }

    function estimateDataUrlBytes(dataUrl) {
      var s = String(dataUrl || "");
      var idx = s.indexOf(",");
      if (idx < 0) return s.length;
      return Math.round((s.length - idx - 1) * 3 / 4);
    }

    function saveAttachment(input) {
      var b = box();
      if (!b) return Promise.resolve({ ok: false, reason: "no-crypto" });
      if (!input || !input.dataUrl) return Promise.resolve({ ok: false, reason: "empty" });
      var mime = String(input.mime || "").toLowerCase();
      if (!mime) {
        var m = /^data:([^;]+);/i.exec(String(input.dataUrl));
        mime = m ? m[1].toLowerCase() : "application/octet-stream";
      }
      var isPdf = mime === "application/pdf";
      var isImg = mime.indexOf("image/") === 0;
      if (!isPdf && !isImg) return Promise.resolve({ ok: false, reason: "unsupported-mime" });
      var size = Number(input.size) || estimateDataUrlBytes(input.dataUrl);
      if (size > MAX_CERT_BYTES) return Promise.resolve({ ok: false, reason: "too-large" });

      var id = String(input.id || newAttachmentId());
      var kind = isPdf ? "pdf" : "image";
      var name = String(input.name || (isPdf ? "certificate.pdf" : "certificate.jpg")).slice(0, 140);
      var at = Date.now();
      return Promise.resolve(b.encrypt(String(input.dataUrl))).then(function (cipher) {
        var rec = {
          id: id,
          owner: getUid(),
          name: name,
          mime: mime,
          kind: kind,
          size: size,
          at: at,
          cipher: cipher
        };
        return files.put(rec).then(function () {
          return { ok: true, meta: { id: id, name: name, mime: mime, kind: kind, size: size } };
        });
      }).catch(function () {
        return { ok: false, reason: "store-failed" };
      });
    }

    function loadAttachment(id) {
      var b = box();
      if (!b || !id) return Promise.resolve(null);
      return files.get(String(id)).then(function (rec) {
        if (!rec || !rec.cipher) return null;
        if (rec.owner && rec.owner !== getUid()) return null;
        return Promise.resolve(b.decrypt(rec.cipher)).then(function (dataUrl) {
          return {
            id: rec.id,
            name: rec.name,
            mime: rec.mime,
            kind: rec.kind,
            size: rec.size,
            at: rec.at,
            dataUrl: String(dataUrl || "")
          };
        });
      }).catch(function () { return null; });
    }

    function deleteAttachment(id) {
      if (!id) return Promise.resolve(false);
      return files.del(String(id)).catch(function () { return false; });
    }

    function exportBundle(opts) {
      opts = opts || {};
      var model = M();
      if (!model) return Promise.resolve({ ok: false, reason: "no-model" });
      var includeAtt = opts.includeAttachments !== false;
      return loadState().then(function (res) {
        if (!res.ok) return { ok: false, reason: res.reason };
        var st = res.state;
        if (!includeAtt) {
          var payload = model.buildExportPayload({ entries: st.entries, profile: st.profile, attachments: {} }, opts);
          return { ok: true, payload: payload, json: JSON.stringify(payload) };
        }
        return files.listByOwner(getUid()).then(function (rows) {
          var b = box();
          if (!b || !rows.length) {
            var p0 = model.buildExportPayload({ entries: st.entries, profile: st.profile, attachments: {} }, opts);
            return { ok: true, payload: p0, json: JSON.stringify(p0) };
          }
          return Promise.all(rows.map(function (r) {
            return Promise.resolve(b.decrypt(r.cipher)).then(function (dataUrl) {
              return { id: r.id, name: r.name, mime: r.mime, kind: r.kind, size: r.size, dataUrl: String(dataUrl || "") };
            }).catch(function () { return null; });
          })).then(function (list) {
            var atts = {};
            for (var i = 0; i < list.length; i++) {
              if (list[i]) atts[list[i].id] = list[i];
            }
            var payload = model.buildExportPayload({ entries: st.entries, profile: st.profile, attachments: atts }, opts);
            return { ok: true, payload: payload, json: JSON.stringify(payload) };
          });
        });
      });
    }

    function importBundle(rawOrObj, opts) {
      opts = opts || {};
      var model = M();
      if (!model) return Promise.resolve({ ok: false, reason: "no-model" });
      if (!box()) return Promise.resolve({ ok: false, reason: "no-crypto" });
      var parsed = model.parseImportPayload(rawOrObj);
      if (!parsed.ok) return Promise.resolve({ ok: false, reason: parsed.error });

      return loadState().then(function (res) {
        if (!res.ok && res.reason === "no-crypto") return res;
        var merged = model.mergeImport(res.state, parsed, opts.mode || "merge");
        var attKeys = Object.keys(merged.attachments || {});
        return Promise.all(attKeys.map(function (k) {
          var a = merged.attachments[k];
          if (!a || !a.dataUrl) return Promise.resolve(false);
          return saveAttachment({ id: a.id || k, name: a.name, mime: a.mime, size: a.size, dataUrl: a.dataUrl });
        })).then(function () {
          return saveState({
            profile: merged.profile,
            entries: merged.entries
          }).then(function (sr) {
            if (!sr.ok) return sr;
            return {
              ok: true,
              stats: merged.stats,
              skippedCount: parsed.skippedCount,
              state: sr.state
            };
          });
        });
      });
    }

    function exportEncryptedEnvelope(password, opts) {
      var cr = cryptoAdapter();
      if (!hasWebCrypto() || !cr) return Promise.resolve({ ok: false, reason: "no-crypto" });
      password = String(password || "");
      if (password.length < 8) return Promise.resolve({ ok: false, reason: "weak-password" });
      return exportBundle(opts).then(function (ex) {
        if (!ex.ok) return ex;
        var salt = cr.newSalt();
        var bkBox = cr.create(password, salt);
        return Promise.resolve(bkBox.encrypt(ex.json)).then(function (cipher) {
          var env = JSON.stringify({
            envelope: BACKUP_ENVELOPE,
            app: BACKUP_APP,
            kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 200000 },
            salt: salt,
            at: Date.now(),
            cipher: cipher
          });
          return { ok: true, envelope: env };
        });
      }).catch(function () {
        return { ok: false, reason: "encrypt-failed" };
      });
    }

    function importEncryptedEnvelope(envelopeText, password, opts) {
      var cr = cryptoAdapter();
      if (!hasWebCrypto() || !cr) return Promise.resolve({ ok: false, reason: "no-crypto" });
      var env;
      try { env = typeof envelopeText === "string" ? JSON.parse(envelopeText) : envelopeText; }
      catch (e) { return Promise.resolve({ ok: false, reason: "invalid_json" }); }
      if (!env || env.app !== BACKUP_APP || !env.salt || !env.cipher) {
        return Promise.resolve({ ok: false, reason: "unsupported_format" });
      }
      var bkBox = cr.create(String(password || ""), env.salt);
      return Promise.resolve(bkBox.decrypt(env.cipher)).then(function (plain) {
        return importBundle(plain, opts);
      }).catch(function () {
        return { ok: false, reason: "decrypt-failed" };
      });
    }

    function loadCouncils() {
      if (_councilsCache) return Promise.resolve(_councilsCache);
      if (deps.councilsData) {
        _councilsCache = deps.councilsData;
        return Promise.resolve(_councilsCache);
      }
      if (typeof G.fetch !== "function") return Promise.resolve({ councils: [], categories: M() ? M().DEFAULT_CATEGORIES : [] });
      return G.fetch("/data/cme/councils.json").then(function (r) {
        if (!r || !r.ok) throw new Error("councils_fetch");
        return r.json();
      }).then(function (d) {
        _councilsCache = d;
        return d;
      }).catch(function () {
        return { councils: [], categories: M() ? M().DEFAULT_CATEGORIES : [] };
      });
    }

    function wipe() {
      var owner = getUid();
      kv.del(dataKey());
      kv.del(secretKey());
      kv.del(saltKey());
      _box = null;
      _boxFor = "";
      return files.wipeOwner(owner);
    }

    return {
      uid: getUid,
      cryptoAvailable: hasWebCrypto,
      loadState: loadState,
      saveState: saveState,
      setProfile: setProfile,
      saveEntry: saveEntry,
      deleteEntry: deleteEntry,
      saveAttachment: saveAttachment,
      loadAttachment: loadAttachment,
      deleteAttachment: deleteAttachment,
      exportBundle: exportBundle,
      importBundle: importBundle,
      exportEncryptedEnvelope: exportEncryptedEnvelope,
      importEncryptedEnvelope: importEncryptedEnvelope,
      loadCouncils: loadCouncils,
      wipe: wipe,
      MAX_CERT_BYTES: MAX_CERT_BYTES,
      _reset: function () { _box = null; _boxFor = ""; _councilsCache = null; }
    };
  }

  var DEFAULT = makeStore();

  var _wired = false;
  function wireSignout() {
    if (_wired || !G || typeof G.addEventListener !== "function") return;
    _wired = true;
    ["smd:signout", "smd-signout", "signout", "smd:logout"].forEach(function (ev) {
      try { G.addEventListener(ev, function () { DEFAULT.wipe(); }); } catch (e) {}
    });
  }
  wireSignout();

  var API = {
    makeStore: makeStore,
    _memKV: memKV,
    _memFileStore: memFileStore,
    MAX_CERT_BYTES: MAX_CERT_BYTES,
    uid: DEFAULT.uid,
    cryptoAvailable: DEFAULT.cryptoAvailable,
    loadState: DEFAULT.loadState,
    saveState: DEFAULT.saveState,
    setProfile: DEFAULT.setProfile,
    saveEntry: DEFAULT.saveEntry,
    deleteEntry: DEFAULT.deleteEntry,
    saveAttachment: DEFAULT.saveAttachment,
    loadAttachment: DEFAULT.loadAttachment,
    deleteAttachment: DEFAULT.deleteAttachment,
    exportBundle: DEFAULT.exportBundle,
    importBundle: DEFAULT.importBundle,
    exportEncryptedEnvelope: DEFAULT.exportEncryptedEnvelope,
    importEncryptedEnvelope: DEFAULT.importEncryptedEnvelope,
    loadCouncils: DEFAULT.loadCouncils,
    wipe: DEFAULT.wipe,
    _reset: DEFAULT._reset
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_CME_STORE = API;
})();
