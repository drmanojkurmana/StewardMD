/* personal-clinic.js — StewardMD "My Clinic": on-device EMR for solo/personal clinics.
 * ---------------------------------------------------------------------------------------
 * A doctor WITHOUT a hospital EMR (GHIS) gets the SAME assessment template + Voice Consult +
 * MaiK, but every patient + consult is stored ON THIS PHONE (localStorage) — no server, fully
 * offline. Reuses opd-emr's whole overlay via openProfile({ source:"local", localStore }).
 *
 * Backup / Google Drive: exportJSON() serialises every patient+consult; backup() writes it to a
 * file and opens the native Share sheet so the doctor can "Save to Drive" (no OAuth needed).
 * uploadToDrive(accessToken) is the direct Drive REST path for when an OAuth client is wired.
 *
 * Store is headless-testable (localStorage injected via configure). window.SMD_CLINIC + module.exports.
 * Flag: smd_personal_clinic (default ON for dev/testing; PUBLIC-RELEASE-GATE). No PHI leaves the device
 * unless the doctor shares a backup (which is AES-256-GCM encrypted with the doctor's backup password).
 */
(function () {
  "use strict";

  var KEY_PTS = "stewardmd.clinic.patients";              // legacy plaintext index (migrated + deleted)
  var KEY_P = function (id) { return "stewardmd.clinic.p." + id; };   // legacy plaintext per-patient (migrated + deleted)
  var KEY_LEGACY_PW = "stewardmd.clinic.pw";              // legacy plaintext password (migrated + deleted)

  var KEY_VERIFIER = "stewardmd.clinic.verifier";         // PBKDF2-SHA256 verifier (never plaintext password)
  var KEY_DATA_SALT = "stewardmd.clinic.salt";            // 16-byte random salt for at-rest PBKDF2 key
  var KEY_ENC_PTS = "stewardmd.clinic.enc.patients";      // AES-256-GCM encrypted patient index
  var KEY_ENC_P = function (id) { return "stewardmd.clinic.enc.p." + id; }; // AES-256-GCM encrypted patient record
  var KDF_ITER = 200000;
  var BACKUP_FORMAT_VERSION = 1;

  var LS = (function () { try { return (typeof localStorage !== "undefined") ? localStorage : (typeof window !== "undefined" ? window.localStorage : null); } catch (e) { return null; } })();
  var _customSS = undefined;
  var _customCrypto = undefined;

  var _cache = { pts: [], byId: {} };
  var _key = null;
  var _keyMode = "";       // "" | "passcode" | "keychain"
  var _passcode = null;    // held in memory only while unlocked (never persisted to localStorage)
  var _unlocked = false;
  var _active = {};
  var _persistQueue = Promise.resolve();
  var _lastPersistErr = null;
  var _initP = null;
  var _syncTmr = null;
  var _manualLock = false;
  var _pendingOpenOpts = null;
  var _uiNotice = "";

  function resetMemory() {
    if (_syncTmr) { clearTimeout(_syncTmr); _syncTmr = null; }
    _cache = { pts: [], byId: {} };
    _key = null;
    _keyMode = "";
    _passcode = null;
    _unlocked = false;
    _manualLock = false;
    _pendingOpenOpts = null;
    _uiNotice = "";
    _active = {};
    _persistQueue = Promise.resolve();
    _lastPersistErr = null;
    _initP = null;
  }

  function configure(deps) {
    deps = deps || {};
    if ("localStorage" in deps) LS = deps.localStorage;
    if ("secureStorage" in deps) _customSS = deps.secureStorage;
    if ("crypto" in deps) _customCrypto = deps.crypto;
    resetMemory();
  }

  function lsGet(k) { try { return LS ? LS.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (!LS) return false; LS.setItem(k, String(v)); return true; } catch (e) { return false; } }
  function lsRemove(k) { try { if (LS) LS.removeItem(k); return true; } catch (e) { return false; } }
  function lsKeys() {
    var out = [];
    try {
      if (!LS || typeof LS.length !== "number" || typeof LS.key !== "function") return out;
      for (var i = 0; i < LS.length; i++) {
        var k = LS.key(i);
        if (k != null) out.push(String(k));
      }
    } catch (e) {}
    return out;
  }
  function cloneObj(v) { return JSON.parse(JSON.stringify(v)); }
  function nowISO() { try { return new Date().toISOString(); } catch (e) { return ""; } }
  var _seq = 0;
  function uid() { _seq++; try { return "pc" + Date.now().toString(36) + _seq.toString(36); } catch (e) { return "pc" + _seq; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // Privacy mode (privacy-mode.js): identifiers wrapped so they can be masked on screen; plain esc() without it.
  function phi(kind, v, html) { var P = (typeof window !== "undefined") && window.SMD_PRIVACY_MODE; return P ? P.wrap(kind, v, html) : (html == null ? esc(v) : html); }

  /* ------------------------------ crypto + verifier ------------------------------ */
  var B64 = {
    enc: function (s) { return (typeof btoa !== "undefined") ? btoa(s) : Buffer.from(s, "binary").toString("base64"); },
    dec: function (s) { return (typeof atob !== "undefined") ? atob(s) : Buffer.from(s, "base64").toString("binary"); }
  };
  function b64(buf) { var b = new Uint8Array(buf), s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return B64.enc(s); }
  function unb64(str) { var s = B64.dec(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function utf8Enc(str) { return (typeof TextEncoder !== "undefined") ? new TextEncoder().encode(str) : new Uint8Array(Buffer.from(str, "utf8")); }
  function utf8Dec(buf) { return (typeof TextDecoder !== "undefined") ? new TextDecoder().decode(buf) : Buffer.from(new Uint8Array(buf)).toString("utf8"); }
  function subtle() {
    if (_customCrypto !== undefined) return _customCrypto;
    var c = (typeof crypto !== "undefined" && crypto) || (typeof window !== "undefined" && window.crypto) || null;
    return (c && c.subtle && c.getRandomValues) ? c : null;
  }
  function randBytes(n) {
    var c = subtle();
    if (!c) throw new Error("no_webcrypto");
    var a = new Uint8Array(n);
    c.getRandomValues(a);
    return a;
  }
  function ctEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= (a[i] ^ b[i]);
    return diff === 0;
  }
  function deepEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null || typeof a !== typeof b) return false;
    if (typeof a !== "object") return false;
    var isArrA = Array.isArray(a), isArrB = Array.isArray(b);
    if (isArrA !== isArrB) return false;
    var i;
    if (isArrA) {
      if (a.length !== b.length) return false;
      for (i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
      return true;
    }
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (i = 0; i < ka.length; i++) {
      var k = ka[i];
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual(a[k], b[k])) return false;
    }
    return true;
  }

  function deriveKey(password, salt, iter) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("no_webcrypto"));
    var iterations = iter || KDF_ITER;
    return c.subtle.importKey("raw", utf8Enc(password), "PBKDF2", false, ["deriveKey"]).then(function (mat) {
      return c.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" }, mat, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function deriveBits(password, salt, iter) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("no_webcrypto"));
    return c.subtle.importKey("raw", utf8Enc(password), "PBKDF2", false, ["deriveBits"]).then(function (mat) {
      return c.subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: iter || KDF_ITER, hash: "SHA-256" }, mat, 256);
    }).then(function (bits) { return new Uint8Array(bits); });
  }
  function importRawKey(rawBytes) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("no_webcrypto"));
    return c.subtle.importKey("raw", rawBytes, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  function readVerifier() {
    try {
      var s = lsGet(KEY_VERIFIER);
      if (!s) return null;
      var v = JSON.parse(s);
      if (!v || v.v !== 1 || v.kdf !== "PBKDF2-SHA256" || !v.salt || !v.hash) return null;
      if (!Number.isFinite(Number(v.iter)) || Number(v.iter) < KDF_ITER) return null;
      return v;
    } catch (e) { return null; }
  }
  function hasVerifier() { return !!readVerifier(); }
  function makeVerifier(password) {
    var salt;
    try { salt = randBytes(16); } catch (e) { return Promise.reject(e); }
    return deriveBits(password, salt, KDF_ITER).then(function (bits) {
      return { v: 1, kdf: "PBKDF2-SHA256", iter: KDF_ITER, salt: b64(salt), hash: b64(bits) };
    });
  }
  function verifyPasscode(password) {
    var v = readVerifier();
    if (!v || typeof password !== "string" || !password.length) return Promise.resolve(false);
    return deriveBits(password, unb64(v.salt), Number(v.iter)).then(function (got) {
      return ctEqual(got, unb64(v.hash));
    }).catch(function () { return false; });
  }

  function encRecord(key, obj, aad) {
    var c = subtle();
    if (!c || !key) return Promise.reject(new Error("no_webcrypto"));
    var iv = randBytes(12);
    var params = { name: "AES-GCM", iv: iv };
    if (aad) params.additionalData = utf8Enc(aad);
    return c.subtle.encrypt(params, key, utf8Enc(JSON.stringify(obj))).then(function (ct) {
      return JSON.stringify({ v: 1, alg: "AES-GCM", iv: b64(iv), ct: b64(ct) });
    });
  }
  function decRecord(key, rawStr, aad) {
    var c = subtle();
    if (!c || !key) return Promise.reject(new Error("no_webcrypto"));
    var o;
    try { o = (typeof rawStr === "string") ? JSON.parse(rawStr) : rawStr; } catch (e) { return Promise.reject(new Error("bad_record")); }
    if (!o || o.v !== 1 || o.alg !== "AES-GCM" || !o.iv || !o.ct) return Promise.reject(new Error("bad_record"));
    var params = { name: "AES-GCM", iv: unb64(o.iv) };
    if (aad) params.additionalData = utf8Enc(aad);
    return c.subtle.decrypt(params, key, unb64(o.ct)).then(function (pt) {
      return JSON.parse(utf8Dec(pt));
    });
  }

  /* ------------------------------ encrypted storage + migration ------------------------------ */
  function queuePersist(dirtyIds, deletedIds) {
    if (!_unlocked || !_key) return;
    var key = _key;
    var ptsSnap = cloneObj(_cache.pts);
    var recSnaps = {};
    (dirtyIds || []).forEach(function (id) {
      if (_cache.byId[id]) recSnaps[id] = cloneObj(_cache.byId[id]);
    });
    var delList = (deletedIds || []).slice();
    _persistQueue = _persistQueue.then(function () {
      if (!subtle()) { _lastPersistErr = "no_webcrypto"; return; }
      var tasks = [
        encRecord(key, ptsSnap, "patients").then(function (blob) {
          if (!lsSet(KEY_ENC_PTS, blob)) throw new Error("storage_write_failed");
        })
      ];
      Object.keys(recSnaps).forEach(function (id) {
        tasks.push(encRecord(key, recSnaps[id], "p:" + id).then(function (blob) {
          if (!lsSet(KEY_ENC_P(id), blob)) throw new Error("storage_write_failed");
        }));
      });
      delList.forEach(function (id) { lsRemove(KEY_ENC_P(id)); });
      return Promise.all(tasks);
    }).catch(function (e) {
      _lastPersistErr = String((e && e.message) || e || "persist_failed");
    });
  }
  function flush() { return _persistQueue; }
  // Did everything queued so far reach the phone's storage? Resolves false when it was full.
  function settled() { return flush().then(function () { var bad = _lastPersistErr; _lastPersistErr = null; return !bad; }); }

  function legacyPlaintextPatientKeys() {
    var out = [];
    var keys = lsKeys();
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf("stewardmd.clinic.p.") === 0) out.push(keys[i]);
    }
    return out;
  }
  function hasPlaintextData() {
    if (lsGet(KEY_PTS) !== null) return true;
    if (lsGet(KEY_LEGACY_PW) !== null) return true;
    return legacyPlaintextPatientKeys().length > 0;
  }
  function hasEncryptedData() {
    return lsGet(KEY_ENC_PTS) !== null;
  }

  function loadEncryptedIntoCache(key) {
    var rawPts = lsGet(KEY_ENC_PTS);
    if (!rawPts) return Promise.resolve({ pts: [], byId: {} });
    return decRecord(key, rawPts, "patients").then(function (pts) {
      if (!Array.isArray(pts)) throw new Error("corrupt_index");
      var byId = {};
      // Connected-hospital consults (queue.js openTicketEmr, ids "cx:...") are records without a place on the
      // patient list, so they are found by their own key.
      var cxPre = KEY_ENC_P("cx:");
      var cx = lsKeys().filter(function (k) { return k.indexOf(cxPre) === 0; }).map(function (k) {
        var id = k.slice(KEY_ENC_P("").length);
        // One unreadable record must not lock the doctor out of the whole clinic.
        return decRecord(key, lsGet(k), "p:" + id).then(function (rec) { if (rec) byId[id] = rec; }, function () {});
      });
      var tasks = pts.map(function (p) {
        if (!p || !p.id) return Promise.resolve();
        var rawRec = lsGet(KEY_ENC_P(p.id));
        if (!rawRec) { byId[p.id] = { patient: p, latest: {}, consults: [] }; return Promise.resolve(); }
        return decRecord(key, rawRec, "p:" + p.id).then(function (rec) {
          byId[p.id] = rec || { patient: p, latest: {}, consults: [] };
        });
      });
      return Promise.all(tasks.concat(cx)).then(function () {
        return { pts: pts, byId: byId };
      });
    });
  }

  function writeAndVerifySnapshot(key, pts, byId) {
    var ids = Object.keys(byId);
    var pWrites = [
      encRecord(key, pts, "patients").then(function (blob) {
        if (!lsSet(KEY_ENC_PTS, blob)) throw new Error("storage_write_failed");
      })
    ];
    ids.forEach(function (id) {
      pWrites.push(encRecord(key, byId[id], "p:" + id).then(function (blob) {
        if (!lsSet(KEY_ENC_P(id), blob)) throw new Error("storage_write_failed");
      }));
    });
    return Promise.all(pWrites).then(function () {
      // Read back every encrypted record from localStorage and verify identical before removing plaintext.
      var rbPtsRaw = lsGet(KEY_ENC_PTS);
      if (!rbPtsRaw) throw new Error("readback_missing");
      var checks = [
        decRecord(key, rbPtsRaw, "patients").then(function (rbPts) {
          if (!deepEqual(rbPts, pts)) throw new Error("readback_mismatch");
        })
      ];
      ids.forEach(function (id) {
        var rbRecRaw = lsGet(KEY_ENC_P(id));
        if (!rbRecRaw) { checks.push(Promise.reject(new Error("readback_missing"))); return; }
        checks.push(decRecord(key, rbRecRaw, "p:" + id).then(function (rbRec) {
          if (!deepEqual(rbRec, byId[id])) throw new Error("readback_mismatch");
        }));
      });
      return Promise.all(checks);
    });
  }

  function migratePlaintextWithKey(key, baseCache) {
    var rawPts = lsGet(KEY_PTS);
    var extraKeys = legacyPlaintextPatientKeys();
    var hasLegacyPw = lsGet(KEY_LEGACY_PW) !== null;
    if (rawPts === null && extraKeys.length === 0) {
      if (hasLegacyPw) lsRemove(KEY_LEGACY_PW);
      return Promise.resolve({ ok: true, migrated: 0, cache: baseCache || { pts: [], byId: {} } });
    }
    var plainPts = [];
    if (rawPts !== null && rawPts !== "") {
      try {
        plainPts = JSON.parse(rawPts);
        if (!Array.isArray(plainPts)) return Promise.resolve({ ok: false, error: "corrupt_plaintext" });
      } catch (e) {
        return Promise.resolve({ ok: false, error: "corrupt_plaintext" });
      }
    }
    var mergedPts = baseCache && Array.isArray(baseCache.pts) ? cloneObj(baseCache.pts) : [];
    var mergedById = baseCache && baseCache.byId ? cloneObj(baseCache.byId) : {};
    var seen = {};
    mergedPts.forEach(function (p) { if (p && p.id) seen[p.id] = true; });
    var legacyIdsToRemove = [];

    plainPts.forEach(function (p) {
      if (!p || !p.id) return;
      legacyIdsToRemove.push(p.id);
      var rawR = lsGet(KEY_P(p.id));
      var parsedR = null;
      if (rawR) { try { parsedR = JSON.parse(rawR); } catch (e) { parsedR = null; } }
      if (!parsedR || typeof parsedR !== "object") parsedR = { patient: p, latest: {}, consults: [] };
      if (!parsedR.patient) parsedR.patient = p;
      if (!seen[p.id]) { mergedPts.push(p); seen[p.id] = true; }
      if (!mergedById[p.id]) mergedById[p.id] = parsedR;
    });

    extraKeys.forEach(function (k) {
      var id = k.slice("stewardmd.clinic.p.".length);
      if (!id) return;
      if (legacyIdsToRemove.indexOf(id) < 0) legacyIdsToRemove.push(id);
      if (mergedById[id]) return;
      var rawR = lsGet(k);
      if (!rawR) return;
      try {
        var parsedR = JSON.parse(rawR);
        if (parsedR && typeof parsedR === "object") {
          var pt = parsedR.patient || { id: id, name: "Unnamed", age: "", sex: "", phone: "", mrn: "", at: nowISO(), updatedAt: nowISO() };
          if (!parsedR.patient) parsedR.patient = pt;
          if (!seen[id]) { mergedPts.push(pt); seen[id] = true; }
          mergedById[id] = parsedR;
        }
      } catch (e) {}
    });

    return writeAndVerifySnapshot(key, mergedPts, mergedById).then(function () {
      lsRemove(KEY_PTS);
      legacyIdsToRemove.forEach(function (id) { lsRemove(KEY_P(id)); });
      if (hasLegacyPw) lsRemove(KEY_LEGACY_PW);
      return { ok: true, migrated: plainPts.length || legacyIdsToRemove.length, cache: { pts: mergedPts, byId: mergedById } };
    }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e || "migration_failed") };
    });
  }

  function migratePlaintext() {
    if (!_unlocked || !_key) return Promise.resolve({ ok: false, error: "locked" });
    return _persistQueue.then(function () {
      return migratePlaintextWithKey(_key, _cache).then(function (res) {
        if (res && res.ok && res.cache) _cache = res.cache;
        return { ok: !!(res && res.ok), migrated: (res && res.migrated) || 0, error: res && res.error };
      });
    });
  }

  /* ------------------------------ store ------------------------------ */
  function listPatients() { return _unlocked ? cloneObj(_cache.pts) : []; }
  function getPatient(id) {
    if (!_unlocked) return null;
    var r = _cache.byId[id];
    return (r && r.patient) ? cloneObj(r.patient) : null;
  }
  // Stable hospital-style id (SMD-<clinic code>-<seq>) for every clinic patient, assigned at creation.
  // The clinic code shares the queue's localStorage key so queue- and list-created patients match.
  function pad3(n) { n = String(n); while (n.length < 3) n = "0" + n; return n; }
  function clinicCode() { try { var k = "smd_opd_clinic_code", v = lsGet(k); if (!v) { v = String(Math.random().toString(36).slice(2, 5)).toUpperCase(); lsSet(k, v); } return v; } catch (e) { return "CLN"; } }
  function addPatient(p) {
    if (!_unlocked || !_key) return null;
    p = p || {}; var id = uid();
    var mrn = String(p.mrn || "").trim(); if (!mrn) mrn = "SMD-" + clinicCode() + "-" + pad3(listPatients().length + 1);
    var rec = { id: id, name: String(p.name || "").trim() || "Unnamed", age: String(p.age || "").trim(), sex: p.sex || "", phone: String(p.phone || "").trim(), mrn: mrn, at: nowISO(), updatedAt: nowISO() };
    _cache.pts.unshift(rec);
    _cache.byId[id] = { patient: cloneObj(rec), latest: {}, consults: [] };
    queuePersist([id], null);
    return id;
  }
  function deletePatient(id) {
    if (!_unlocked || !_key) return false;
    _cache.pts = _cache.pts.filter(function (x) { return x.id !== id; });
    delete _cache.byId[id];
    queuePersist(null, [id]);
    return true;
  }
  // opd-emr backend: current assessment values for prefill (carry forward the latest visit).
  function getConsult(id) {
    if (!_unlocked) return {};
    var r = _cache.byId[id];
    return (r && r.latest) ? cloneObj(r.latest) : {};
  }
  // Per-consult-open history: opening a patient starts a fresh visit; the first save appends a NEW dated
  // consult, later saves in the same open update it. Reopening = a new timeline entry.
  function startConsult(id) { _active[id] = false; }
  // opd-emr backend: persist a saved consult (fields = GHIS payload, vals = form state, meta.author = who).
  function saveConsult(id, fields, vals, meta) {
    if (!_unlocked || !_key) return false;
    meta = meta || {};
    var r = _cache.byId[id] || { patient: getPatient(id), latest: {}, consults: [] };
    r.latest = cloneObj(vals || {}); r.consults = r.consults || [];
    var entry = { at: nowISO(), fields: cloneObj(fields || {}), vals: cloneObj(vals || {}), author: meta.author || "" };
    if (_active[id] && r.consults.length) r.consults[0] = entry;   // same open -> update the current entry
    else { r.consults.unshift(entry); _active[id] = true; }        // first save of this open -> new dated entry
    _cache.byId[id] = r;
    touchIdxLocal(id);
    queuePersist([id], null);
    try { scheduleSync(); } catch (e) {}   // auto-encrypt + upload to Drive (debounced)
    return true;
  }
  function toMs(at) { var ts = 0; try { ts = at ? new Date(at).getTime() : 0; } catch (x) {} return ts; }
  function touchIdxLocal(id) { for (var i = 0; i < _cache.pts.length; i++) if (_cache.pts[i].id === id) { _cache.pts[i].updatedAt = nowISO(); break; } }
  function withTs(e) { var o = { ts: toMs(e.at) }; for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k]; return o; }
  // ---- standalone Investigations + Prescriptions (My Clinic; no GHIS) ----
  function addInvestigation(id, data, meta) {
    if (!_unlocked || !_key) return false;
    data = data || {}; meta = meta || {};
    var r = _cache.byId[id] || { patient: getPatient(id), latest: {}, consults: [] };
    r.investigations = r.investigations || [];
    r.investigations.unshift({ at: nowISO(), name: String(data.name || "").trim(), note: String(data.note || "").trim(), status: data.status || "ordered", author: meta.author || "" });
    _cache.byId[id] = r;
    touchIdxLocal(id);
    queuePersist([id], null);
    try { scheduleSync(); } catch (e) {}
    return true;
  }
  function addPrescription(id, data, meta) {
    if (!_unlocked || !_key) return false;
    data = data || {}; meta = meta || {};
    var r = _cache.byId[id] || { patient: getPatient(id), latest: {}, consults: [] };
    r.prescriptions = r.prescriptions || [];
    r.prescriptions.unshift({ at: nowISO(), drug: String(data.drug || "").trim(), dose: String(data.dose || "").trim(), freq: String(data.freq || "").trim(), duration: String(data.duration || "").trim(), remarks: String(data.remarks || "").trim(), author: meta.author || "" });
    _cache.byId[id] = r;
    touchIdxLocal(id);
    queuePersist([id], null);
    try { scheduleSync(); } catch (e) {}
    return true;
  }
  function listInvestigations(id) {
    if (!_unlocked) return [];
    var r = _cache.byId[id];
    return ((r && r.investigations) || []).map(withTs);
  }
  function listPrescriptions(id) {
    if (!_unlocked) return [];
    var r = _cache.byId[id];
    return ((r && r.prescriptions) || []).map(withTs);
  }
  // chronological footprint (newest first): consults + investigations + prescriptions.
  function timeline(id) {
    if (!_unlocked) return [];
    var r = _cache.byId[id]; if (!r) return [];
    var out = [];
    (r.consults || []).forEach(function (e) { out.push({ ts: toMs(e.at), kind: "note", author: e.author || "", vals: cloneObj(e.vals || {}), fields: cloneObj(e.fields || {}) }); });
    (r.investigations || []).forEach(function (e) { out.push({ ts: toMs(e.at), kind: "investigation", author: e.author || "", text: "Investigation ordered: " + (e.name || "") + (e.note ? " - " + e.note : "") }); });
    (r.prescriptions || []).forEach(function (e) { out.push({ ts: toMs(e.at), kind: "prescription", author: e.author || "", text: "Rx: " + [e.drug, e.dose, e.freq, e.duration].filter(Boolean).join(" ") + (e.remarks ? " - " + e.remarks : "") }); });
    out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return out;
  }
  var localStore = { getConsult: getConsult, saveConsult: saveConsult, settled: settled, startConsult: startConsult, timeline: timeline, addInvestigation: addInvestigation, addPrescription: addPrescription, listInvestigations: listInvestigations, listPrescriptions: listPrescriptions };

  /* ------------------------------ backup / Drive ------------------------------ */
  function exportJSON() {
    if (!_unlocked) return "";
    var out = { app: "StewardMD My Clinic", version: 1, exportedAt: nowISO(), patients: [] };
    _cache.pts.forEach(function (p) { out.patients.push(cloneObj(_cache.byId[p.id] || { patient: p, latest: {}, consults: [] })); });
    return JSON.stringify(out, null, 2);
  }
  function importJSON(json) {
    if (!_unlocked || !_key) return { ok: false, error: "locked" };
    var data; try { data = (typeof json === "string") ? JSON.parse(json) : json; } catch (e) { return { ok: false, error: "bad_json" }; }
    if (!data || !Array.isArray(data.patients)) return { ok: false, error: "bad_shape" };
    var byId = {}; _cache.pts.forEach(function (p) { byId[p.id] = 1; }); var added = 0; var dirty = [];
    data.patients.forEach(function (rec) {
      var p = rec && rec.patient; if (!p || !p.id) return;
      _cache.byId[p.id] = {
        patient: cloneObj(p),
        latest: cloneObj(rec.latest || {}),
        consults: cloneObj(rec.consults || []),
        investigations: cloneObj(rec.investigations || []),
        prescriptions: cloneObj(rec.prescriptions || [])
      };
      if (!byId[p.id]) { _cache.pts.unshift(cloneObj(p)); byId[p.id] = 1; added++; }
      dirty.push(p.id);
    });
    if (dirty.length) queuePersist(dirty, null);
    return { ok: true, added: added };
  }
  function exportBackup(passwordOpt) {
    var c = subtle();
    if (!c) return Promise.resolve({ ok: false, error: "no_webcrypto" });
    if (!_unlocked) return Promise.resolve({ ok: false, error: "locked" });
    var pwP = (typeof passwordOpt === "string" && passwordOpt.length > 0) ? Promise.resolve(passwordOpt) : getPassword();
    return pwP.then(function (pw) {
      if (!pw) return { ok: false, error: "no_password" };
      var plain = exportJSON();
      return encryptBackup(plain, pw).then(function (env) {
        return { ok: true, envelope: env, filename: "stewardmd-clinic-backup.smdbak" };
      });
    }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e || "encrypt_failed") };
    });
  }
  function importBackup(rawOrObj, passwordOpt) {
    if (!_unlocked || !_key) return Promise.resolve({ ok: false, error: "locked" });
    var parsed;
    if (typeof rawOrObj === "string") {
      try { parsed = JSON.parse(rawOrObj); } catch (e) { return Promise.resolve({ ok: false, error: "bad_json" }); }
    } else {
      parsed = rawOrObj;
    }
    if (!parsed || typeof parsed !== "object") return Promise.resolve({ ok: false, error: "bad_shape" });
    if (parsed.smd_enc === 1) {
      var pwP = (typeof passwordOpt === "string" && passwordOpt.length > 0) ? Promise.resolve(passwordOpt) : getPassword();
      return pwP.then(function (pw) {
        if (!pw) return { ok: false, error: "no_password" };
        return decryptBackup(parsed, pw).then(function (plain) {
          var r = importJSON(plain);
          return flush().then(function () {
            return { ok: r.ok, added: r.added || 0, encrypted: true, error: r.error };
          });
        }, function (err) {
          var msg = err && err.message ? err.message : "";
          if (msg === "not_clinic_backup" || msg === "unsupported_version" || msg === "weak_kdf" || msg === "unsupported_alg" || msg === "unsupported_kdf" || msg === "bad_envelope") {
            return { ok: false, error: msg };
          }
          return { ok: false, error: "wrong_password" };
        });
      });
    }
    if (Array.isArray(parsed.patients)) {
      var r = importJSON(parsed);
      return flush().then(function () {
        return { ok: r.ok, added: r.added || 0, legacyPlaintext: true, error: r.error };
      });
    }
    return Promise.resolve({ ok: false, error: "bad_shape" });
  }
  // Save an encrypted backup file and open the native Share sheet (never plaintext).
  function backup(passwordOpt) {
    return exportBackup(passwordOpt).then(function (res) {
      if (!res || !res.ok) return res || { ok: false, error: "encrypt_failed" };
      var data = res.envelope, name = res.filename || "stewardmd-clinic-backup.smdbak";
      try {
        var C = (typeof window !== "undefined") && window.Capacitor, P = C && C.Plugins;
        if (P && P.Filesystem && P.Share) {
          return P.Filesystem.writeFile({ path: name, data: data, directory: "CACHE", encoding: "utf8" })
            .then(function (w) { return P.Share.share({ title: "StewardMD clinic backup", text: "My Clinic encrypted backup", url: w.uri }); })
            .then(function () { return { ok: true, shared: true, encrypted: true }; })
            .catch(function () { return webDownload(name, data); });
        }
      } catch (e) {}
      return webDownload(name, data);
    });
  }
  function webDownload(name, data) {
    try {
      var b = new Blob([data], { type: "application/json" }), u = URL.createObjectURL(b);
      var a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(u); } catch (e) {} }, 500);
      return { ok: true, downloaded: true, encrypted: true };
    } catch (e) { return { ok: false, error: "share_unavailable" }; }
  }
  /* ---- encryption (AES-GCM + PBKDF2). Encrypted backups carry format version + KDF metadata. ---- */
  var DRIVE_FILE = "stewardmd-clinic.smdbak";
  function encryptBackup(plaintext, password) {
    var c = subtle(); if (!c) return Promise.reject(new Error("no_webcrypto"));
    var salt = randBytes(16), iv = randBytes(12);
    return deriveKey(password, salt, KDF_ITER).then(function (key) {
      return c.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, utf8Enc(plaintext));
    }).then(function (ct) {
      return JSON.stringify({ smd_enc: 1, version: BACKUP_FORMAT_VERSION, app: "StewardMD My Clinic", alg: "AES-GCM", kdf: "PBKDF2-SHA256", iter: KDF_ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
    });
  }
  function decryptBackup(envelope, password) {
    var c = subtle(); if (!c) return Promise.reject(new Error("no_webcrypto"));
    var e; try { e = (typeof envelope === "string") ? JSON.parse(envelope) : envelope; } catch (x) { return Promise.reject(new Error("bad_envelope")); }
    if (!e || e.smd_enc !== 1) return Promise.reject(new Error("not_encrypted_backup"));
    if (e.version != null && Number(e.version) !== 1) return Promise.reject(new Error("unsupported_version"));
    if (e.app && e.app !== "StewardMD My Clinic") return Promise.reject(new Error("not_clinic_backup"));
    if (e.alg && e.alg !== "AES-GCM") return Promise.reject(new Error("unsupported_alg"));
    if (e.kdf && e.kdf !== "PBKDF2-SHA256") return Promise.reject(new Error("unsupported_kdf"));
    var iter = (e.iter != null) ? Number(e.iter) : KDF_ITER;
    if (!Number.isFinite(iter) || iter < KDF_ITER) return Promise.reject(new Error("weak_kdf"));
    if (!e.salt || !e.iv || !e.ct) return Promise.reject(new Error("bad_envelope"));
    return deriveKey(password, unb64(e.salt), iter).then(function (key) {
      return c.subtle.decrypt({ name: "AES-GCM", iv: unb64(e.iv) }, key, unb64(e.ct));
    }).then(function (pt) { return utf8Dec(pt); });
  }

  /* ---- clinic passcode + native Keychain (SecureStoragePlugin); NO plaintext password in localStorage ---- */
  function SS() {
    if (_customSS !== undefined) return _customSS;
    try { var P = (typeof window !== "undefined") && window.Capacitor && window.Capacitor.Plugins; return (P && P.SecureStoragePlugin) || null; } catch (e) { return null; }
  }
  function ssGet(key) {
    var s = SS();
    if (!s || !s.get) return Promise.resolve(null);
    return Promise.resolve(s.get({ key: key })).then(function (r) { return (r && r.value != null && r.value !== "") ? String(r.value) : null; }).catch(function () { return null; });
  }
  function ssSet(key, val) {
    var s = SS();
    if (!s || !s.set) return Promise.resolve(false);
    return Promise.resolve(s.set({ key: key, value: String(val) })).then(function () { return true; }).catch(function () { return false; });
  }
  function ssRemove(key) {
    var s = SS();
    if (!s || !s.remove) return Promise.resolve(false);
    return Promise.resolve(s.remove({ key: key })).then(function () { return true; }).catch(function () { return false; });
  }

  function snapshotRawEncrypted() {
    var snap = {
      verifier: lsGet(KEY_VERIFIER),
      salt: lsGet(KEY_DATA_SALT),
      pts: lsGet(KEY_ENC_PTS),
      recs: {}
    };
    Object.keys(_cache.byId).forEach(function (id) { snap.recs[id] = lsGet(KEY_ENC_P(id)); });
    return snap;
  }
  function restoreRawEncrypted(snap) {
    if (!snap) return;
    if (snap.verifier != null) lsSet(KEY_VERIFIER, snap.verifier); else lsRemove(KEY_VERIFIER);
    if (snap.salt != null) lsSet(KEY_DATA_SALT, snap.salt); else lsRemove(KEY_DATA_SALT);
    if (snap.pts != null) lsSet(KEY_ENC_PTS, snap.pts); else lsRemove(KEY_ENC_PTS);
    Object.keys(snap.recs || {}).forEach(function (id) {
      if (snap.recs[id] != null) lsSet(KEY_ENC_P(id), snap.recs[id]); else lsRemove(KEY_ENC_P(id));
    });
  }

  function setupPasscode(pw) {
    if (!subtle()) return Promise.resolve({ ok: false, error: "no_webcrypto" });
    if (typeof pw !== "string" || !pw.length) return Promise.resolve({ ok: false, error: "empty_password" });
    if (hasVerifier() && !_unlocked) return Promise.resolve({ ok: false, error: "locked" });
    if (!hasVerifier() && !_unlocked && hasEncryptedData() && !hasPlaintextData()) {
      return Promise.resolve({ ok: false, error: "locked" });
    }
    return _persistQueue.then(function () {
      var prevSnap = snapshotRawEncrypted();
      var dataSalt = randBytes(16);
      var dataSaltB64 = b64(dataSalt);
      return Promise.all([makeVerifier(pw), deriveKey(pw, dataSalt, KDF_ITER)]).then(function (pair) {
        var verifier = pair[0], newKey = pair[1];
        var nextAction;
        if (hasPlaintextData()) {
          nextAction = migratePlaintextWithKey(newKey, _cache);
        } else {
          nextAction = writeAndVerifySnapshot(newKey, _cache.pts, _cache.byId).then(function () {
            return { ok: true, migrated: 0, cache: _cache };
          }).catch(function (e) {
            return { ok: false, error: String((e && e.message) || e || "reencrypt_failed") };
          });
        }
        return nextAction.then(function (res) {
          if (!res || !res.ok) {
            restoreRawEncrypted(prevSnap);
            return { ok: false, error: (res && res.error) || "setup_failed" };
          }
          if (!lsSet(KEY_DATA_SALT, dataSaltB64) || !lsSet(KEY_VERIFIER, JSON.stringify(verifier))) {
            restoreRawEncrypted(prevSnap);
            return { ok: false, error: "storage_write_failed" };
          }
          if (res.cache) _cache = res.cache;
          _key = newKey;
          _keyMode = "passcode";
          _passcode = pw;
          _unlocked = true;
          _manualLock = false;
          lsRemove(KEY_LEGACY_PW);
          var ssDone = SS() ? ssSet("smd_clinic_pw", pw).then(function () { return ssRemove("smd_clinic_key"); }) : Promise.resolve();
          return ssDone.then(function () {
            return { ok: true, migrated: res.migrated || 0 };
          });
        });
      });
    }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e || "setup_failed") };
    });
  }

  function unlock(pw) {
    if (!subtle()) return Promise.resolve({ ok: false, error: "no_webcrypto" });
    if (typeof pw !== "string" || !pw.length) return Promise.resolve({ ok: false, error: "wrong_password" });
    var v = readVerifier();
    if (!v) return Promise.resolve({ ok: false, error: "no_password" });
    return verifyPasscode(pw).then(function (match) {
      if (!match) return { ok: false, error: "wrong_password" };
      var saltB64 = lsGet(KEY_DATA_SALT);
      var saltBytes = saltB64 ? unb64(saltB64) : randBytes(16);
      return deriveKey(pw, saltBytes, KDF_ITER).then(function (key) {
        if (!saltB64) lsSet(KEY_DATA_SALT, b64(saltBytes));
        return loadEncryptedIntoCache(key).then(function (loaded) {
          return migratePlaintextWithKey(key, loaded).then(function (mig) {
            if (!mig || !mig.ok) return { ok: false, error: (mig && mig.error) || "migration_failed" };
            _cache = mig.cache || loaded;
            _key = key;
            _keyMode = "passcode";
            _passcode = pw;
            _unlocked = true;
            _manualLock = false;
            lsRemove(KEY_LEGACY_PW);
            return { ok: true, migrated: mig.migrated || 0 };
          });
        });
      });
    }).catch(function () {
      return { ok: false, error: "wrong_password" };
    });
  }

  function unlockWithKeychainSecret() {
    if (!subtle() || !SS()) return Promise.resolve({ ok: false, error: "no_keychain" });
    return ssGet("smd_clinic_key").then(function (secretB64) {
      var rawBytes;
      if (secretB64) {
        rawBytes = unb64(secretB64);
      } else {
        rawBytes = randBytes(32);
        return ssSet("smd_clinic_key", b64(rawBytes)).then(function (saved) {
          if (!saved) return null;
          return rawBytes;
        });
      }
      return rawBytes;
    }).then(function (rawBytes) {
      if (!rawBytes) return { ok: false, error: "keychain_unavailable" };
      return importRawKey(rawBytes).then(function (key) {
        return loadEncryptedIntoCache(key).then(function (loaded) {
          return migratePlaintextWithKey(key, loaded).then(function (mig) {
            if (!mig || !mig.ok) return { ok: false, error: (mig && mig.error) || "migration_failed" };
            _cache = mig.cache || loaded;
            _key = key;
            _keyMode = "keychain";
            _passcode = null;
            _unlocked = true;
            _manualLock = false;
            return { ok: true, mode: "keychain", migrated: mig.migrated || 0 };
          });
        });
      });
    }).catch(function () {
      return { ok: false, error: "keychain_unlock_failed" };
    });
  }

  function init() {
    if (_unlocked && _key) {
      if (hasPlaintextData()) {
        return migratePlaintext().then(function (m) { return { ok: true, mode: _keyMode, migrated: m.migrated || 0 }; });
      }
      return Promise.resolve({ ok: true, mode: _keyMode, migrated: 0 });
    }
    if (!subtle()) return Promise.resolve({ ok: false, mode: "no_webcrypto", error: "no_webcrypto" });
    if (_initP) return _initP;
    _initP = (function () {
      if (hasVerifier()) {
        if (_manualLock) {
          return Promise.resolve({ ok: false, mode: "needs_unlock", hasPlaintext: hasPlaintextData() });
        }
        return ssGet("smd_clinic_pw").then(function (ssPw) {
          if (ssPw) {
            return unlock(ssPw).then(function (r) {
              if (r && r.ok) return { ok: true, mode: "passcode", migrated: r.migrated || 0 };
              return { ok: false, mode: "needs_unlock", hasPlaintext: hasPlaintextData() };
            });
          }
          return { ok: false, mode: "needs_unlock", hasPlaintext: hasPlaintextData() };
        });
      }
      // No verifier yet: check legacy Keychain password, legacy plaintext password, or native Keychain device key.
      return ssGet("smd_clinic_pw").then(function (ssPw) {
        if (ssPw) return setupPasscode(ssPw).then(function (r) { return r && r.ok ? { ok: true, mode: "passcode", migrated: r.migrated || 0 } : { ok: false, mode: "needs_setup", hasPlaintext: hasPlaintextData() }; });
        var legacyPw = lsGet(KEY_LEGACY_PW);
        if (legacyPw) return setupPasscode(legacyPw).then(function (r) { return r && r.ok ? { ok: true, mode: "passcode", migrated: r.migrated || 0 } : { ok: false, mode: "needs_setup", hasPlaintext: hasPlaintextData() }; });
        if (SS()) return unlockWithKeychainSecret();
        return { ok: false, mode: "needs_setup", hasPlaintext: hasPlaintextData() };
      });
    })().then(function (res) { _initP = null; return res; }, function (err) { _initP = null; return { ok: false, error: String(err && err.message || err) }; });
    return _initP;
  }

  function lock() {
    if (_syncTmr) { clearTimeout(_syncTmr); _syncTmr = null; }
    return _persistQueue.then(function () {
      _cache = { pts: [], byId: {} };
      _key = null;
      _keyMode = "";
      _passcode = null;
      _unlocked = false;
      _manualLock = true;
      _active = {};
      _initP = null;
      return true;
    });
  }
  function isUnlocked() { return _unlocked; }
  function needsUnlock() { return !_unlocked; }
  function changePasscode(currentPw, newPw) {
    if (!hasVerifier()) return setupPasscode(newPw);
    return verifyPasscode(currentPw).then(function (ok) {
      if (!ok) return { ok: false, error: "wrong_password" };
      return setupPasscode(newPw);
    });
  }

  function setPassword(pw) { return setupPasscode(pw).then(function (r) { return !!(r && r.ok); }); }
  function getPassword() {
    if (_passcode) return Promise.resolve(_passcode);
    return ssGet("smd_clinic_pw");
  }
  function hasPassword() {
    if (hasVerifier() || _passcode) return Promise.resolve(true);
    return ssGet("smd_clinic_pw").then(function (p) { return !!p; });
  }

  /* ---- Drive auth token (drive.file scope) — from native-auth's SMD_getDriveToken(), cached ~50 min
     so debounced auto-sync doesn't re-trigger the scoped Google sign-in on every save. ---- */
  var _tok = null, _tokAt = 0;
  function getDriveToken() {
    try { if (_tok && (Date.now() - _tokAt) < 50 * 60 * 1000) return Promise.resolve(_tok); } catch (e) {}
    try { if (window.SMD_getDriveToken) return Promise.resolve(window.SMD_getDriveToken()).then(function (t) { if (t) { _tok = t; try { _tokAt = Date.now(); } catch (e) {} } return t; }); } catch (e) {}
    return Promise.resolve(null);
  }

  /* ---- sync: encrypt the whole clinic + upload to Drive (create or update ONE file) ---- */
  function uploadEncrypted(token, envelope) {
    var q = encodeURIComponent("name='" + DRIVE_FILE + "' and trashed=false");
    return fetch("https://www.googleapis.com/drive/v3/files?q=" + q + "&spaces=drive&fields=files(id)", { headers: { "Authorization": "Bearer " + token } })
      .then(function (r) { return r.json(); })
      .then(function (fj) {
        var id = fj && fj.files && fj.files[0] && fj.files[0].id;
        var boundary = "smdc" + Date.now();
        var meta = id ? {} : { name: DRIVE_FILE, description: "StewardMD My Clinic encrypted backup" };
        var body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(meta) +
          "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n" + envelope + "\r\n--" + boundary + "--";
        var url = id ? ("https://www.googleapis.com/upload/drive/v3/files/" + id + "?uploadType=multipart")
          : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
        return fetch(url, { method: id ? "PATCH" : "POST", headers: { "Authorization": "Bearer " + token, "Content-Type": "multipart/related; boundary=" + boundary }, body: body });
      })
      .then(function (r) { return r.ok ? { ok: true } : { ok: false, error: "http_" + r.status }; })
      .catch(function (e) { return { ok: false, error: String(e && e.message || e) }; });
  }
  var LAST_KEY = "stewardmd.clinic.lastbackup";
  function lastBackupAt() { try { return +(lsGet(LAST_KEY) || 0); } catch (e) { return 0; } }
  function markBackup() { try { lsSet(LAST_KEY, String(Date.now())); } catch (e) {} }
  function syncNow() {
    if (!_unlocked) return Promise.resolve({ ok: false, error: "locked" });
    return getPassword().then(function (pw) {
      if (!pw) return { ok: false, error: "no_password" };
      return getDriveToken().then(function (token) {
        if (!token) return { ok: false, error: "no_token" };
        return encryptBackup(exportJSON(), pw).then(function (env) { return uploadEncrypted(token, env); })
          .then(function (r) { if (r && r.ok) markBackup(); return r; });
      });
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e) }; });
  }
  // Local is the source of truth (instant reads, Drive never read during use). Drive is an encrypted
  // backup after EVERY save — debounced ~15s so a burst of edits in one consult coalesces into a single
  // upload. Clinic data is small text, so per-save backup is cheap AND safe (no on-phone-only window).
  function autoSyncOn() { try { return lsGet("smd_clinic_autosync") !== "0"; } catch (e) { return true; } }
  function scheduleSync() {
    if (!autoSyncOn()) return;
    if (_syncTmr) clearTimeout(_syncTmr);
    _syncTmr = setTimeout(function () { _syncTmr = null; syncNow(); }, 15000);   // silent, ~15s after the last edit
  }
  // Restore from an encrypted envelope (reinstall / new device) with the clinic password. Local only after.
  function restoreFromEnvelope(envelope, password) {
    return decryptBackup(envelope, password).then(function (plain) {
      if (!_unlocked && !hasVerifier() && !hasEncryptedData()) {
        return setupPasscode(password).then(function (sr) {
          if (!sr || !sr.ok) return { ok: false, error: (sr && sr.error) || "setup_failed" };
          var r = importJSON(plain);
          return flush().then(function () { return r; });
        });
      }
      if (!_unlocked) return { ok: false, error: "locked" };
      var r = importJSON(plain);
      return flush().then(function () { return r; });
    });
  }
  // Download the encrypted backup FROM Drive (one-time, on reinstall) and restore it into local storage.
  function downloadFromDrive(token) {
    var q = encodeURIComponent("name='" + DRIVE_FILE + "' and trashed=false");
    return fetch("https://www.googleapis.com/drive/v3/files?q=" + q + "&spaces=drive&fields=files(id)", { headers: { "Authorization": "Bearer " + token } })
      .then(function (r) { return r.json(); })
      .then(function (fj) {
        var id = fj && fj.files && fj.files[0] && fj.files[0].id; if (!id) return null;
        return fetch("https://www.googleapis.com/drive/v3/files/" + id + "?alt=media", { headers: { "Authorization": "Bearer " + token } }).then(function (r) { return r.ok ? r.text() : null; });
      });
  }
  function restoreFromDrive(password) {
    if (!password) return Promise.resolve({ ok: false, error: "no_password" });
    return getDriveToken().then(function (token) {
      if (!token) return { ok: false, error: "no_token" };
      return downloadFromDrive(token).then(function (env) {
        if (!env) return { ok: false, error: "no_backup" };
        return restoreFromEnvelope(env, password).then(function (r) {
          if (r && r.ok) {
            markBackup();
            _uiNotice = "Restored " + (r.added || 0) + " patient" + (r.added === 1 ? "" : "s") + " from Google Drive.";
            if (typeof window !== "undefined" && window.SMD_CLINIC) try { renderList(); } catch (e) {}
          }
          return r;
        })
          .catch(function () { return { ok: false, error: "wrong_password" }; });
      });
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e) }; });
  }

  /* ------------------------------ UI ------------------------------ */
  var _importDraft = null;
  var _setupRestoreDraft = null;
  var _keyBound = false;

  function flagOn() { try { return localStorage.getItem("smd_personal_clinic") !== "0"; } catch (e) { return true; } }
  function toast(m) { try { (window.toast || function () {})(m); } catch (e) {} }
  function icon(name) {
    if (name === "close") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    if (name === "back") return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
    if (name === "chev") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';
    if (name === "lock") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    if (name === "backup") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
    if (name === "plus") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    if (name === "shield") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>';
    if (name === "eye") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/></svg>';
    return "";
  }
  function root() {
    var el = document.getElementById("smdClinic");
    if (!el) {
      el = document.createElement("div");
      el.id = "smdClinic";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "My Clinic");
      document.body.appendChild(el);
      injectCSS();
    }
    if (!_keyBound && typeof document !== "undefined") {
      _keyBound = true;
      document.addEventListener("keydown", function (ev) {
        if (ev && ev.key === "Escape") {
          var node = document.getElementById("smdClinic");
          if (node && node.classList.contains("on")) close();
        }
      });
    }
    return el;
  }
  function finishOpenAction() {
    if (_pendingOpenOpts && typeof _pendingOpenOpts.afterUnlock === "function") {
      var cb = _pendingOpenOpts.afterUnlock;
      var closeFirst = _pendingOpenOpts.closeOnUnlock !== false;
      _pendingOpenOpts = null;
      if (closeFirst) close();
      cb();
      return true;
    }
    var targetView = _pendingOpenOpts && _pendingOpenOpts.view;
    _pendingOpenOpts = null;
    var node = document.getElementById("smdClinic");
    if (!node || !node.classList.contains("on")) return false;
    if (targetView === "backup") renderBackup();
    else if (targetView === "new") renderNew();
    else renderList();
    return true;
  }

  function open(opts) {
    if (!flagOn()) { toast("Enable My Clinic in Settings first."); return; }
    var el = root();
    el.classList.add("on");
    try { document.documentElement.classList.add("pc-lock"); } catch (e) {}
    el.onclick = onClick;
    _pendingOpenOpts = opts || null;
    if (_unlocked && _key) {
      finishOpenAction();
      return;
    }
    renderLoading("Checking clinic encryption...");
    init().then(function (res) {
      if (res && res.ok) {
        if (res.migrated > 0) {
          _uiNotice = "Encrypted " + res.migrated + " existing patient record" + (res.migrated === 1 ? "" : "s") + " on this device.";
        }
        finishOpenAction();
        return;
      }
      var node = document.getElementById("smdClinic");
      if (!node || !node.classList.contains("on")) return;
      if (res && res.mode === "no_webcrypto") {
        renderUnavailable();
      } else if (res && res.mode === "needs_unlock") {
        renderUnlock(!!(res && res.hasPlaintext));
      } else {
        renderSetup(!!(res && res.hasPlaintext));
      }
    });
  }

  function close() {
    _pendingOpenOpts = null;
    _importDraft = null;
    _setupRestoreDraft = null;
    var el = document.getElementById("smdClinic");
    if (el) el.classList.remove("on");
    try { document.documentElement.classList.remove("pc-lock"); } catch (e) {}
  }

  function pwFieldHtml(id, name, label, autocomplete, placeholder, minlength) {
    return '<div class="pc-f">' +
      '<label for="' + esc(id) + '">' + esc(label) + '</label>' +
      '<div class="pc-pw-wrap">' +
        '<input id="' + esc(id) + '" name="' + esc(name) + '" type="password" aria-invalid="false"' +
          (autocomplete ? ' autocomplete="' + esc(autocomplete) + '"' : '') +
          (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') +
          (minlength ? ' minlength="' + esc(minlength) + '"' : '') +
          ' required>' +
        '<button type="button" class="pc-pw-eye" data-pc-eye="' + esc(id) + '" aria-label="Show passcode" aria-pressed="false">' + icon("eye") + '</button>' +
      '</div>' +
    '</div>';
  }
  function setFieldError(inp, errId, clearOnInput) {
    if (!inp) return;
    inp.setAttribute("aria-invalid", "true");
    if (errId) inp.setAttribute("aria-describedby", errId);
    try { inp.focus(); } catch (e) {}
    if (clearOnInput && !inp._pcErrBound) {
      inp._pcErrBound = true;
      inp.addEventListener("input", function () {
        inp.setAttribute("aria-invalid", "false");
        inp.removeAttribute("aria-describedby");
      });
    }
  }

  function renderLoading(msg) {
    var el = document.getElementById("smdClinic"); if (!el) return;
    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="close" aria-label="Close">' + icon("close") + '</button>' +
        '<div class="pc-ttl">My Clinic</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body"><div class="pc-empty" role="status">' + esc(msg || "Loading...") + '</div></div></div>';
  }

  function renderUnavailable() {
    var el = document.getElementById("smdClinic"); if (!el) return;
    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="close" aria-label="Close">' + icon("close") + '</button>' +
        '<div class="pc-ttl">My Clinic</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body">' +
        '<div class="pc-card">' +
          '<h2 class="pc-card-t">Device encryption unavailable</h2>' +
          '<p class="pc-card-s">WebCrypto AES-256-GCM is unavailable in this environment. Patient records cannot be unlocked or saved unencrypted.</p>' +
          '<button type="button" class="pc-btn2" data-pc="close" style="margin-top:12px">Close</button>' +
        '</div>' +
      '</div></div>';
  }

  function renderSetup(hasPlaintext, errMsg) {
    var el = document.getElementById("smdClinic"); if (!el) return;
    var migNote = hasPlaintext
      ? '<div class="pc-banner pc-banner-warn" role="status">Existing unencrypted records on this device will be encrypted in place and verified before the old copy is removed.</div>'
      : "";
    var errHtml = errMsg ? '<div id="pcSetupErr" class="pc-banner pc-banner-bad" role="alert">' + esc(errMsg) + '</div>' : '<div id="pcSetupErr" class="pc-banner pc-banner-bad" role="alert" hidden></div>';
    var restoreHtml = "";
    if (_setupRestoreDraft) {
      restoreHtml =
        '<div class="pc-card"><h2 class="pc-card-t">Restore encrypted backup</h2>' +
          '<p class="pc-card-s">Selected file: ' + esc(_setupRestoreDraft.filename) + '. Enter the passcode used when this backup was created.</p>' +
          '<form id="pcSetupRestoreForm" class="pc-form" style="margin-top:12px">' +
            pwFieldHtml("pcSetupRestorePw", "pw", "Backup passcode", "current-password", "Enter backup passcode", 1) +
            '<div id="pcSetupRestoreErr" class="pc-banner pc-banner-bad" role="alert" hidden></div>' +
            '<button id="pcSetupRestoreBtn" class="pc-btn2" type="submit">Decrypt and restore</button>' +
            '<button type="button" class="pc-btn-ghost" data-pc="cancelsetuprestore">Cancel file restore</button>' +
          '</form></div>';
    } else {
      restoreHtml =
        '<div class="pc-card"><h2 class="pc-card-t">Restoring from an existing backup?</h2>' +
          '<p class="pc-card-s">Setting up on a new phone? Import an encrypted .smdbak backup file to set up your clinic with that backup passcode.</p>' +
          '<input id="pcSetupImportFile" type="file" accept=".smdbak,.json,application/json" class="sr-only">' +
          '<button type="button" class="pc-btn2" data-pc="picksetupimport" style="margin-top:12px">Import .smdbak backup</button>' +
          '<div id="pcSetupRestoreErr" class="pc-banner pc-banner-bad" role="alert" hidden></div>' +
        '</div>';
    }
    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="close" aria-label="Close">' + icon("close") + '</button>' +
        '<div class="pc-ttl">Set up My Clinic</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body">' +
        migNote +
        '<div class="pc-card">' +
          '<h2 class="pc-card-t">Create a clinic passcode</h2>' +
          '<p class="pc-card-s">All patient records and backups are encrypted on this device with AES-256-GCM (PBKDF2-SHA256). Use at least 12 characters. Keep this passcode safe, it cannot be recovered.</p>' +
          '<form id="pcSetupForm" class="pc-form" style="margin-top:12px" novalidate>' +
            pwFieldHtml("pcSetupPw", "pw", "Clinic passcode (12+ characters)", "new-password", "At least 12 characters", 12) +
            pwFieldHtml("pcSetupPw2", "pw2", "Confirm clinic passcode", "new-password", "Re-enter passcode", 12) +
            errHtml +
            '<button id="pcSetupSubmit" class="pc-add" type="submit" style="margin:4px 0 0">' + (hasPlaintext ? "Encrypt records and open" : "Save passcode and open") + '</button>' +
          '</form>' +
        '</div>' +
        restoreHtml +
      '</div></div>';

    var f = document.getElementById("pcSetupForm");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var pwInp = f.elements.pw, pw2Inp = f.elements.pw2;
      var pw = (pwInp && pwInp.value) || "";
      var pw2 = (pw2Inp && pw2Inp.value) || "";
      var errEl = document.getElementById("pcSetupErr");
      var btn = document.getElementById("pcSetupSubmit");
      function showErr(msg, targetInp) {
        if (errEl) {
          errEl.textContent = msg;
          errEl.hidden = false;
        }
        if (targetInp) setFieldError(targetInp, "pcSetupErr", true);
        if (msg) { try { window.SMD_HAPTICS && SMD_HAPTICS.error(); } catch (e0) {} }
      }
      if (pw.length < 12) { showErr("Use at least 12 characters for your clinic passcode.", pwInp); return; }
      if (pw !== pw2) { showErr("Passcodes do not match.", pw2Inp); return; }
      if (pwInp) pwInp.setAttribute("aria-invalid", "false");
      if (pw2Inp) pw2Inp.setAttribute("aria-invalid", "false");
      if (errEl) errEl.hidden = true;
      if (btn) { btn.disabled = true; btn.textContent = hasPlaintext ? "Encrypting records..." : "Setting up clinic..."; }
      setupPasscode(pw).then(function (r) {
        if (r && r.ok) {
          if (r.migrated > 0) {
            _uiNotice = "Encrypted " + r.migrated + " existing patient record" + (r.migrated === 1 ? "" : "s") + " on this device.";
          }
          finishOpenAction();
          return;
        }
        if (btn) { btn.disabled = false; btn.textContent = hasPlaintext ? "Encrypt records and open" : "Save passcode and open"; }
        showErr((r && r.error === "no_webcrypto") ? "Device encryption is unavailable." : "Could not encrypt records (" + ((r && r.error) || "error") + "). Existing records were left untouched.", pwInp);
      });
    });

    var pickIn = document.getElementById("pcSetupImportFile");
    if (pickIn) pickIn.addEventListener("change", function () {
      var file = pickIn.files && pickIn.files[0];
      if (!file) return;
      readBackupFile(file, function (err, text, parsed) {
        var rErr = document.getElementById("pcSetupRestoreErr");
        if (err) { if (rErr) { rErr.textContent = err; rErr.hidden = false; } return; }
        if (parsed && parsed.smd_enc === 1) {
          _setupRestoreDraft = { filename: file.name || "backup.smdbak", text: text };
          renderSetup(hasPlaintext);
          return;
        }
        if (parsed && Array.isArray(parsed.patients)) {
          if (rErr) { rErr.textContent = "Create a clinic passcode above first, then import the legacy JSON backup in Backup & Sync."; rErr.hidden = false; }
          return;
        }
        if (rErr) { rErr.textContent = "This file is not a valid My Clinic backup."; rErr.hidden = false; }
      });
    });

    var rf = document.getElementById("pcSetupRestoreForm");
    if (rf) rf.addEventListener("submit", function (e) {
      e.preventDefault();
      var pwInp = rf.elements.pw;
      var pw = (pwInp && pwInp.value) || "";
      var errEl = document.getElementById("pcSetupRestoreErr");
      var btn = document.getElementById("pcSetupRestoreBtn");
      if (!pw) {
        if (errEl) { errEl.textContent = "Enter the backup passcode."; errEl.hidden = false; }
        setFieldError(pwInp, "pcSetupRestoreErr", true);
        return;
      }
      if (pwInp) pwInp.setAttribute("aria-invalid", "false");
      if (btn) { btn.disabled = true; btn.textContent = "Decrypting backup..."; }
      restoreFromEnvelope(_setupRestoreDraft.text, pw).then(function (r) {
        if (r && r.ok) {
          _setupRestoreDraft = null;
          _uiNotice = "Restored " + (r.added || 0) + " patient" + (r.added === 1 ? "" : "s") + " from encrypted backup.";
          finishOpenAction();
          return;
        }
        if (btn) { btn.disabled = false; btn.textContent = "Decrypt and restore"; }
        if (errEl) { errEl.textContent = "Could not restore: " + ((r && r.error) || "wrong_password"); errEl.hidden = false; }
        setFieldError(pwInp, "pcSetupRestoreErr", true);
      }).catch(function (err) {
        if (btn) { btn.disabled = false; btn.textContent = "Decrypt and restore"; }
        if (errEl) {
          var code = err && err.message ? err.message : "";
          errEl.textContent = (code === "not_clinic_backup" || code === "unsupported_version" || code === "weak_kdf")
            ? ("Rejected backup: " + code + ".")
            : "Wrong passcode for this encrypted backup.";
          errEl.hidden = false;
        }
        setFieldError(pwInp, "pcSetupRestoreErr", true);
      });
    });
  }

  function renderUnlock(hasPlaintext, errMsg) {
    var el = document.getElementById("smdClinic"); if (!el) return;
    var errHtml = errMsg
      ? '<div id="pcUnlockErr" class="pc-banner pc-banner-bad" role="alert">' + esc(errMsg) + '</div>'
      : '<div id="pcUnlockErr" class="pc-banner pc-banner-bad" role="alert" hidden></div>';
    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="close" aria-label="Close">' + icon("close") + '</button>' +
        '<div class="pc-ttl">Unlock My Clinic</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body">' +
        '<div class="pc-card">' +
          '<h2 class="pc-card-t">Enter your clinic passcode</h2>' +
          '<p class="pc-card-s">Patient records on this device are encrypted with AES-256-GCM.' +
            (hasPlaintext ? ' Remaining unencrypted legacy records will be migrated once unlocked.' : '') + '</p>' +
          '<form id="pcUnlockForm" class="pc-form" style="margin-top:12px" novalidate>' +
            pwFieldHtml("pcUnlockPw", "pw", "Clinic passcode", "current-password", "Enter passcode", 1) +
            errHtml +
            '<button id="pcUnlockSubmit" class="pc-add" type="submit" style="margin:4px 0 0">Unlock clinic</button>' +
          '</form>' +
        '</div>' +
      '</div></div>';

    var f = document.getElementById("pcUnlockForm");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = f.elements.pw;
      var pw = (inp && inp.value) || "";
      var errEl = document.getElementById("pcUnlockErr");
      var btn = document.getElementById("pcUnlockSubmit");
      if (!pw) {
        if (errEl) { errEl.textContent = "Enter your clinic passcode."; errEl.hidden = false; }
        setFieldError(inp, "pcUnlockErr", true);
        return;
      }
      if (inp) inp.setAttribute("aria-invalid", "false");
      if (errEl) errEl.hidden = true;
      if (btn) { btn.disabled = true; btn.textContent = "Unlocking..."; }
      unlock(pw).then(function (r) {
        if (r && r.ok) {
          if (r.migrated > 0) {
            _uiNotice = "Encrypted " + r.migrated + " existing patient record" + (r.migrated === 1 ? "" : "s") + " on this device.";
          }
          finishOpenAction();
          return;
        }
        if (btn) { btn.disabled = false; btn.textContent = "Unlock clinic"; }
        if (errEl) {
          errEl.textContent = (r && r.error === "wrong_password")
            ? "Incorrect passcode. Check your passcode and try again."
            : "Could not unlock clinic (" + ((r && r.error) || "error") + ").";
          errEl.hidden = false;
        }
        if (inp) inp.value = "";
        setFieldError(inp, "pcUnlockErr", true);
      });
    });
  }

  function renderList() {
    var el = document.getElementById("smdClinic"); if (!el) return;
    if (!_unlocked || !_key) { open(); return; }
    var pts = listPatients();
    var verifierSet = hasVerifier();
    var lockBtn = verifierSet
      ? '<button type="button" class="pc-ic" data-pc="lock" aria-label="Lock clinic" title="Lock My Clinic">' + icon("lock") + '</button>'
      : "";
    var noticeHtml = "";
    if (_uiNotice) {
      noticeHtml = '<div class="pc-banner pc-banner-ok" role="status">' + esc(_uiNotice) + '</div>';
      _uiNotice = "";
    }
    var keychainHint = (!verifierSet && _keyMode === "keychain")
      ? '<div class="pc-card pc-card-inline"><div class="pc-card-s">Records are encrypted with your device Keychain key. Set a clinic passcode to export encrypted backups or sync to Drive.</div>' +
        '<button type="button" class="pc-btn2" data-pc="backupmenu" style="margin-top:10px">Set clinic passcode</button></div>'
      : "";

    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="close" aria-label="Close">' + icon("close") + '</button>' +
        '<div class="pc-ttl">My Clinic</div>' +
        '<div class="pc-top-acts">' + lockBtn +
          '<button type="button" class="pc-ic" data-pc="backupmenu" aria-label="Backup and sync" title="Backup &amp; Google Drive sync">' + icon("backup") + '</button>' +
        '</div></div>' +
      '<div class="pc-scroll"><div class="pc-body">' +
        noticeHtml +
        keychainHint +
        '<button type="button" class="pc-add" data-pc="new">' + icon("plus") + '<span>New patient</span></button>' +
        (pts.length ? '<div class="pc-list">' + pts.map(function (p) {
          var sub = [p.age && esc(p.age + "y"), esc(p.sex), p.phone && phi("phone", p.phone)].filter(Boolean).join(" · ");
          return '<button type="button" class="pc-row" data-pc="open:' + esc(p.id) + '"><div class="pc-row-b"><span class="pc-row-n">' + phi("name", p.name) + '</span>' +
            (sub ? '<span class="pc-row-s">' + sub + '</span>' : "") + '</div><span class="pc-row-c">' + icon("chev") + '</span></button>';
        }).join("") + '</div>'
          : '<div class="pc-empty">No patients yet. Tap <strong>New patient</strong> to start a consult. Records are encrypted on this device.</div>') +
        '<div class="pc-foot">' + icon("shield") + '<span>Encrypted on this device (AES-256-GCM)</span></div>' +
      '</div></div>';
  }

  function renderNew() {
    var el = document.getElementById("smdClinic"); if (!el) return;
    if (!_unlocked || !_key) { open({ view: "new" }); return; }
    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="list" aria-label="Back">' + icon("back") + '</button><div class="pc-ttl">New patient</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body"><form id="pcForm" class="pc-form" novalidate>' +
        '<div class="pc-f"><label for="pcNewName">Name</label><input id="pcNewName" data-phi-input name="name" autocomplete="off" aria-invalid="false" required></div>' +
        '<div class="pc-frow">' +
          '<div class="pc-f"><label for="pcNewAge">Age</label><input id="pcNewAge" name="age" inputmode="numeric"></div>' +
          '<div class="pc-f"><label for="pcNewSex">Sex</label><select id="pcNewSex" name="sex"><option value="">-</option><option>Male</option><option>Female</option><option>Other</option></select></div>' +
        '</div>' +
        '<div class="pc-f"><label for="pcNewPhone">Phone</label><input id="pcNewPhone" data-phi-input name="phone" inputmode="tel" autocomplete="off"></div>' +
        '<div id="pcNewErr" class="pc-banner pc-banner-bad" role="alert" hidden></div>' +
        '<button class="pc-add" type="submit">Create and start consult</button>' +
      '</form></div></div>';
    var f = document.getElementById("pcForm");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = {}; ["name", "age", "sex", "phone"].forEach(function (k) { var i = f.elements[k]; if (i) d[k] = i.value; });
      if (!String(d.name || "").trim()) {
        var errEl = document.getElementById("pcNewErr");
        if (errEl) { errEl.textContent = "Enter the patient name."; errEl.hidden = false; }
        setFieldError(f.elements.name, "pcNewErr", true);
        return;
      }
      var id = addPatient(d); openConsult(id);
    });
  }

  function readBackupFile(file, cb) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { cb("File exceeds 20 MB limit."); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      var parsed = null;
      try { parsed = JSON.parse(text); } catch (e) {}
      if (!parsed || typeof parsed !== "object") { cb("File is not valid JSON."); return; }
      cb(null, text, parsed);
    };
    reader.onerror = function () { cb("Could not read selected file."); };
    reader.readAsText(file);
  }

  function renderBackup(pwFeedback, importFeedback) {
    var el = document.getElementById("smdClinic"); if (!el) return;
    if (!_unlocked || !_key) { open({ view: "backup" }); return; }
    var verifierSet = hasVerifier();
    var pwBanner = pwFeedback
      ? '<div id="pcPwMsg" class="pc-banner ' + (pwFeedback.ok ? "pc-banner-ok" : "pc-banner-bad") + '" role="' + (pwFeedback.ok ? "status" : "alert") + '">' + esc(pwFeedback.msg) + '</div>'
      : '<div id="pcPwMsg" class="pc-banner" hidden></div>';
    var impBanner = importFeedback
      ? '<div id="pcImportMsg" class="pc-banner ' + (importFeedback.ok ? "pc-banner-ok" : "pc-banner-bad") + '" role="' + (importFeedback.ok ? "status" : "alert") + '">' + esc(importFeedback.msg) + '</div>'
      : '<div id="pcImportMsg" class="pc-banner" hidden></div>';

    var pwFormFields = verifierSet
      ? pwFieldHtml("pcCurPw", "cur", "Current passcode", "current-password", "Enter current passcode", 1) +
        pwFieldHtml("pcNewPw", "pw", "New passcode (12+ characters)", "new-password", "At least 12 characters", 12) +
        pwFieldHtml("pcNewPw2", "pw2", "Confirm new passcode", "new-password", "Re-enter new passcode", 12)
      : pwFieldHtml("pcNewPw", "pw", "Clinic passcode (12+ characters)", "new-password", "At least 12 characters", 12) +
        pwFieldHtml("pcNewPw2", "pw2", "Confirm passcode", "new-password", "Re-enter passcode", 12);

    var importPromptHtml = "";
    if (_importDraft && _importDraft.encrypted) {
      importPromptHtml =
        '<form id="pcImportPwForm" class="pc-form pc-subpanel">' +
          '<div class="pc-card-s">Enter the passcode used when <strong>' + esc(_importDraft.filename) + '</strong> was created.</div>' +
          pwFieldHtml("pcImportPw", "pw", "Backup passcode", "current-password", "Enter backup passcode", 1) +
          '<button id="pcImportPwBtn" class="pc-add" type="submit" style="margin:0">Decrypt and import</button>' +
          '<button type="button" class="pc-btn-ghost" data-pc="cancelimport">Cancel import</button>' +
        '</form>';
    }

    el.innerHTML =
      '<div class="pc-top"><button type="button" class="pc-ic" data-pc="list" aria-label="Back">' + icon("back") + '</button><div class="pc-ttl">Backup &amp; Sync</div><span class="pc-ic-sp" aria-hidden="true"></span></div>' +
      '<div class="pc-scroll"><div class="pc-body">' +
        '<div class="pc-card"><h2 class="pc-card-t">' + (verifierSet ? "Change clinic passcode" : "Set clinic passcode") + '</h2>' +
          '<p class="pc-card-s">' + (verifierSet
            ? "Your records and backups are encrypted with AES-256-GCM. Changing your passcode re-encrypts all records on this device."
            : "Set a clinic passcode (12+ characters) to protect your records and enable encrypted .smdbak and Google Drive backups.") + '</p>' +
          '<form id="pcPw" class="pc-form" style="margin-top:12px" novalidate>' +
            pwFormFields +
            pwBanner +
            '<button id="pcPwSubmit" class="pc-add" type="submit" style="margin:4px 0 0">' + (verifierSet ? "Update passcode" : "Save clinic passcode") + '</button>' +
          '</form>' +
        '</div>' +

        '<div class="pc-card"><h2 class="pc-card-t">Encrypted local backup</h2>' +
          '<p class="pc-card-s">Exports an AES-256-GCM encrypted .smdbak file (version 1). Import accepts encrypted .smdbak files and legacy .json backups (encrypted on import).</p>' +
          '<div class="pc-btn-stack" style="margin-top:12px">' +
            '<button type="button" class="pc-btn2" data-pc="backupfile">Export encrypted backup (.smdbak)</button>' +
            '<input id="pcImportFile" type="file" accept=".smdbak,.json,application/json" class="sr-only">' +
            '<button type="button" class="pc-btn2" data-pc="pickimport">Import backup file (.smdbak or .json)</button>' +
          '</div>' +
          impBanner +
          importPromptHtml +
        '</div>' +

        '<div class="pc-card"><h2 class="pc-card-t">Encrypted Google Drive sync</h2>' +
          '<div class="pc-card-s" data-pc-status>Checking...</div>' +
          '<div class="pc-btn-stack" style="margin-top:12px">' +
            '<button type="button" class="pc-btn2" data-pc="syncnow">Sync to Google Drive now</button>' +
            '<button type="button" class="pc-btn2" data-pc="restore">Restore from Drive</button>' +
          '</div>' +
        '</div>' +

        (verifierSet ? '<button type="button" class="pc-btn-ghost" data-pc="lock">' + icon("lock") + '<span>Lock My Clinic now</span></button>' : '') +
        '<div class="pc-foot">' + icon("shield") + '<span>Backups are encrypted with AES-256-GCM using your clinic passcode. Keep your passcode safe, it cannot be recovered.</span></div>' +
      '</div></div>';

    var f = document.getElementById("pcPw");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var curInp = f.elements.cur, pwInp = f.elements.pw, pw2Inp = f.elements.pw2;
      var cur = curInp ? String(curInp.value || "") : "";
      var pw = String((pwInp && pwInp.value) || "");
      var pw2 = String((pw2Inp && pw2Inp.value) || "");
      var msgEl = document.getElementById("pcPwMsg");
      var btn = document.getElementById("pcPwSubmit");
      function showPwMsg(ok, msg, targetInp) {
        if (msgEl) {
          msgEl.className = "pc-banner " + (ok ? "pc-banner-ok" : "pc-banner-bad");
          msgEl.setAttribute("role", ok ? "status" : "alert");
          msgEl.textContent = msg;
          msgEl.hidden = false;
        }
        if (!ok && targetInp) setFieldError(targetInp, "pcPwMsg", true);
      }
      if (verifierSet && !cur) { showPwMsg(false, "Enter your current passcode.", curInp); return; }
      if (pw.length < 12) { showPwMsg(false, "Use at least 12 characters for the new passcode.", pwInp); return; }
      if (pw !== pw2) { showPwMsg(false, "New passcodes do not match.", pw2Inp); return; }
      if (curInp) curInp.setAttribute("aria-invalid", "false");
      if (pwInp) pwInp.setAttribute("aria-invalid", "false");
      if (pw2Inp) pw2Inp.setAttribute("aria-invalid", "false");
      if (btn) { btn.disabled = true; btn.textContent = verifierSet ? "Updating passcode..." : "Saving passcode..."; }
      changePasscode(cur, pw).then(function (r) {
        if (r && r.ok) {
          toast("Clinic passcode updated.");
          renderBackup({ ok: true, msg: "Clinic passcode saved and all records re-encrypted." });
          return;
        }
        if (btn) { btn.disabled = false; btn.textContent = verifierSet ? "Update passcode" : "Save clinic passcode"; }
        showPwMsg(false, (r && r.error === "wrong_password") ? "Current passcode is incorrect." : "Could not update passcode.", curInp || pwInp);
      });
    });

    var impIn = document.getElementById("pcImportFile");
    if (impIn) impIn.addEventListener("change", function () {
      var file = impIn.files && impIn.files[0];
      if (!file) return;
      var fname = file.name || "backup";
      readBackupFile(file, function (err, text, parsed) {
        if (err) { renderBackup(null, { ok: false, msg: err }); return; }
        if (parsed && parsed.smd_enc === 1) {
          getPassword().then(function (curPw) {
            if (curPw) {
              return importBackup(text, curPw).then(function (r) {
                if (r && r.ok) {
                  _importDraft = null;
                  renderBackup(null, { ok: true, msg: "Imported " + (r.added || 0) + " new patient" + (r.added === 1 ? "" : "s") + " from encrypted backup." });
                } else if (r && (r.error === "wrong_password" || r.error === "no_password")) {
                  _importDraft = { filename: fname, text: text, encrypted: true };
                  renderBackup(null, { ok: false, msg: "This backup uses a different passcode. Enter it below." });
                } else {
                  renderBackup(null, { ok: false, msg: "Could not import backup (" + ((r && r.error) || "invalid") + ")." });
                }
              });
            }
            _importDraft = { filename: fname, text: text, encrypted: true };
            renderBackup(null, { ok: true, msg: "Encrypted backup selected. Enter its passcode below." });
          });
          return;
        }
        if (parsed && Array.isArray(parsed.patients)) {
          importBackup(text).then(function (r) {
            if (r && r.ok) {
              _importDraft = null;
              renderBackup(null, { ok: true, msg: "Imported " + (r.added || 0) + " new patient" + (r.added === 1 ? "" : "s") + " from legacy JSON backup. Records are now encrypted at rest." });
            } else {
              renderBackup(null, { ok: false, msg: "Could not import legacy backup (" + ((r && r.error) || "invalid") + ")." });
            }
          });
          return;
        }
        renderBackup(null, { ok: false, msg: "This file is not a valid My Clinic backup." });
      });
    });

    var impPwForm = document.getElementById("pcImportPwForm");
    if (impPwForm) impPwForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var pw = String((impPwForm.elements.pw && impPwForm.elements.pw.value) || "");
      var btn = document.getElementById("pcImportPwBtn");
      if (!pw) { renderBackup(null, { ok: false, msg: "Enter the backup passcode." }); return; }
      if (btn) { btn.disabled = true; btn.textContent = "Decrypting..."; }
      importBackup(_importDraft.text, pw).then(function (r) {
        if (r && r.ok) {
          _importDraft = null;
          renderBackup(null, { ok: true, msg: "Imported " + (r.added || 0) + " new patient" + (r.added === 1 ? "" : "s") + " from encrypted backup." });
          return;
        }
        renderBackup(null, { ok: false, msg: (r && r.error === "wrong_password") ? "Wrong passcode for this backup." : "Import failed (" + ((r && r.error) || "error") + ")." });
      });
    });

    refreshBackupStatus();
  }

  function refreshBackupStatus() {
    var s = document.querySelector("#smdClinic [data-pc-status]"); if (!s) return;
    hasPassword().then(function (has) {
      var drive = !!(window.SMD_getDriveToken);
      s.innerHTML = (has ? "Passcode set. " : "<strong>Set a clinic passcode above to enable sync.</strong> ") +
        (drive ? "Auto-syncs an encrypted backup to Google Drive after every save." : "Google sign-in required for Drive sync.");
    });
  }
  function openConsult(id) {
    var p = getPatient(id); if (!p) return;
    close();
    var author = (function () { try { var u = window.SMD_AUTH && SMD_AUTH.currentUser; return (u && (u.displayName || u.email)) || ""; } catch (e) { return ""; } })();
    if (window.OPDEMR && OPDEMR.openProfile) OPDEMR.openProfile({ source: "local", localStore: localStore, name: p.name, patientId: id, displayId: p.mrn || "", age: p.age || "", sex: p.sex || "", phone: p.phone || "", author: author, tab: "assess" });
    else toast("EMR module not available.");
  }

  function onClick(e) {
    var eye = e.target.closest && e.target.closest("[data-pc-eye]");
    if (eye) {
      var tid = eye.getAttribute("data-pc-eye");
      var inp = tid && document.getElementById(tid);
      if (inp) {
        var showing = inp.type === "text";
        inp.type = showing ? "password" : "text";
        eye.setAttribute("aria-pressed", showing ? "false" : "true");
        eye.setAttribute("aria-label", showing ? "Show passcode" : "Hide passcode");
      }
      return;
    }
    var b = e.target.closest && e.target.closest("[data-pc]"); if (!b) return;
    var act = b.getAttribute("data-pc");
    if (act === "close") return close();
    if (act === "list") return renderList();
    if (act === "new") return renderNew();
    if (act === "backupmenu") { _importDraft = null; return renderBackup(); }
    if (act === "pickimport") { var fi = document.getElementById("pcImportFile"); if (fi) { fi.value = ""; fi.click(); } return; }
    if (act === "cancelimport") { _importDraft = null; return renderBackup(); }
    if (act === "picksetupimport") { var sfi = document.getElementById("pcSetupImportFile"); if (sfi) { sfi.value = ""; sfi.click(); } return; }
    if (act === "cancelsetuprestore") { _setupRestoreDraft = null; return renderSetup(hasPlaintextData()); }
    if (act === "lock") { lock().then(function () { renderUnlock(hasPlaintextData()); toast("My Clinic locked."); }); return; }
    if (act === "syncnow") { Promise.resolve(syncNow()).then(function (r) { toast(r && r.ok ? "Synced to Google Drive." : (r && r.error === "no_password" ? "Set a clinic passcode first." : r && r.error === "no_token" ? "Sign in with Google (Drive) to sync." : "Sync failed. Check your Google Drive setup.")); }); return; }
    if (act === "backupfile") {
      Promise.resolve(backup()).then(function (r) {
        if (r && r.ok) {
          var okMsg = r.downloaded ? "Encrypted backup downloaded (.smdbak)." : "Choose where to save your encrypted backup (.smdbak).";
          toast(okMsg);
          renderBackup(null, { ok: true, msg: okMsg });
        } else if (r && r.error === "no_password") {
          renderBackup(null, { ok: false, msg: "Set a clinic passcode above before exporting a backup." });
        } else {
          renderBackup(null, { ok: false, msg: "Could not export backup (" + ((r && r.error) || "error") + ")." });
        }
      });
      return;
    }
    if (act === "restore") {
      getPassword().then(function (pw) {
        if (!pw) { toast("Set your clinic passcode first (the one you backed up with)."); return; }
        toast("Restoring from Drive...");
        Promise.resolve(restoreFromDrive(pw)).then(function (r) {
          toast(r && r.ok ? ("Restored " + (r.added || 0) + " patient(s) from Drive.") :
            r && r.error === "no_backup" ? "No backup found in your Drive." :
            r && r.error === "wrong_password" ? "Wrong passcode for this backup." :
            r && r.error === "no_token" ? "Sign in with Google to restore." : "Restore failed.");
        });
      });
      return;
    }
    if (act.indexOf("open:") === 0) return openConsult(act.slice(5));
  }

  function injectCSS() {
    if (document.getElementById("smd-clinic-css")) return;
    var s = document.createElement("style"); s.id = "smd-clinic-css";
    s.textContent = [
      "html.pc-lock,html.pc-lock body{overflow:hidden}",
      "#smdClinic{--pc-bg:#F6F7F5;--pc-surface:#FFFFFF;--pc-surface-2:#EEF2F5;--pc-ink:#14202B;--pc-muted:#475569;--pc-faint:#526273;--pc-line:#D7DEE3;--pc-accent:#0E6E63;--pc-accent-on:#FFFFFF;--pc-accent-text:#0B564D;--pc-accent-soft:#E3F1EE;--pc-ok:#146B43;--pc-ok-bg:#E7F5EC;--pc-ok-line:#AEDCC1;--pc-warn:#7D4800;--pc-warn-bg:#FEF4E2;--pc-warn-line:#E8C587;--pc-bad:#AB1C2C;--pc-bad-bg:#FBE7E9;--pc-bad-line:#EFA9B1;--pc-ease:cubic-bezier(0.23,1,0.32,1);--pc-sans:var(--sans,-apple-system,'Segoe UI',Roboto,system-ui,sans-serif);position:fixed;inset:0;z-index:12020;display:none;flex-direction:column;background:var(--pc-bg);color:var(--pc-ink);font-family:var(--pc-sans);font-size:15px;line-height:1.45;-webkit-font-smoothing:antialiased}",
      "body.dark #smdClinic{--pc-bg:#071318;--pc-surface:#0D1D23;--pc-surface-2:#132830;--pc-ink:#EDF3F5;--pc-muted:#9CB3BE;--pc-faint:#8CA5B2;--pc-line:#1E353E;--pc-accent:#42CDB5;--pc-accent-on:#071318;--pc-accent-text:#42CDB5;--pc-accent-soft:#0F2B2A;--pc-ok:#5EE0A3;--pc-ok-bg:#0B281B;--pc-ok-line:#1C4D37;--pc-warn:#F0C060;--pc-warn-bg:#261C06;--pc-warn-line:#5C4310;--pc-bad:#F27484;--pc-bad-bg:#2B0D14;--pc-bad-line:#611F2D}",
      "#smdClinic.on{display:flex}",
      "#smdClinic *,#smdClinic *::before,#smdClinic *::after{box-sizing:border-box}",
      "#smdClinic :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--pc-accent);outline-offset:2px}",
      "#smdClinic .sr-only{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
      "#smdClinic .pc-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 16px 10px;background:var(--pc-surface);border-bottom:1px solid var(--pc-line)}",
      "#smdClinic .pc-top-acts{display:flex;align-items:center;gap:8px}",
      "#smdClinic .pc-ttl{font:600 18px/1.25 var(--pc-sans);color:var(--pc-ink);flex:1;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      "#smdClinic .pc-ic{min-width:44px;min-height:44px;border:1px solid var(--pc-line);background:var(--pc-surface);color:var(--pc-ink);border-radius:12px;cursor:pointer;display:grid;place-items:center;padding:0;transition:transform 120ms var(--pc-ease),background-color 140ms ease,border-color 140ms ease}",
      "#smdClinic .pc-ic:active{transform:scale(0.97)}",
      "#smdClinic .pc-ic-sp{width:44px;height:44px;flex:0 0 44px}",
      "#smdClinic .pc-scroll{flex:1 1 auto;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch}",
      "#smdClinic .pc-body{padding:16px;max-width:640px;margin:0 auto;padding-bottom:calc(32px + env(safe-area-inset-bottom,0px))}",
      "#smdClinic .pc-add{width:100%;min-height:48px;border:none;border-radius:12px;background:var(--pc-accent);color:var(--pc-accent-on);font:600 15px/1.2 var(--pc-sans);padding:12px 16px;cursor:pointer;margin-bottom:16px;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:transform 120ms var(--pc-ease),opacity 140ms ease}",
      "#smdClinic .pc-add:active{transform:scale(0.98)}",
      "#smdClinic .pc-add:disabled{opacity:0.65;cursor:not-allowed}",
      "#smdClinic .pc-list{display:flex;flex-direction:column;gap:8px}",
      "#smdClinic .pc-row{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;text-align:left;border:1px solid var(--pc-line);background:var(--pc-surface);border-radius:12px;padding:12px 14px;cursor:pointer;transition:transform 120ms var(--pc-ease),border-color 140ms ease}",
      "#smdClinic .pc-row:active{transform:scale(0.99)}",
      "#smdClinic .pc-row-b{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}",
      "#smdClinic .pc-row-n{font:600 15px/1.35 var(--pc-sans);color:var(--pc-ink);overflow-wrap:anywhere}",
      "#smdClinic .pc-row-s{font:400 13px/1.4 var(--pc-sans);color:var(--pc-muted);overflow-wrap:anywhere}",
      "#smdClinic .pc-row-c{color:var(--pc-faint);display:grid;place-items:center;flex:0 0 auto}",
      "#smdClinic .pc-empty{text-align:center;color:var(--pc-muted);font:400 14px/1.55 var(--pc-sans);padding:24px 16px;border:1px dashed var(--pc-line);background:var(--pc-surface);border-radius:12px}",
      "#smdClinic .pc-foot{display:flex;align-items:center;justify-content:center;gap:6px;text-align:center;color:var(--pc-faint);font:500 12px/1.45 var(--pc-sans);margin-top:20px}",
      "#smdClinic .pc-form{display:flex;flex-direction:column;gap:12px}",
      "#smdClinic .pc-frow{display:flex;gap:12px}#smdClinic .pc-frow .pc-f{flex:1;min-width:0}",
      "#smdClinic .pc-f{display:flex;flex-direction:column;gap:6px}",
      "#smdClinic .pc-f label{font:600 13px/1.3 var(--pc-sans);color:var(--pc-ink)}",
      "#smdClinic .pc-f input,#smdClinic .pc-f select{width:100%;min-height:46px;border:1.5px solid var(--pc-line);border-radius:10px;padding:10px 12px;font:400 16px/1.4 var(--pc-sans);background:var(--pc-surface);color:var(--pc-ink)}",
      "#smdClinic .pc-f input[aria-invalid=\"true\"],#smdClinic .pc-f select[aria-invalid=\"true\"]{border-color:var(--pc-bad)}",
      "#smdClinic .pc-f input::placeholder{color:var(--pc-faint);opacity:1}",
      "#smdClinic .pc-pw-wrap{position:relative;display:flex;align-items:center}",
      "#smdClinic .pc-pw-wrap input{padding-right:48px}",
      "#smdClinic .pc-pw-eye{position:absolute;right:2px;top:50%;transform:translateY(-50%);min-width:44px;min-height:44px;border:none;background:transparent;color:var(--pc-muted);border-radius:8px;cursor:pointer;display:grid;place-items:center}",
      "#smdClinic .pc-card{border:1px solid var(--pc-line);border-radius:14px;background:var(--pc-surface);padding:16px;margin-bottom:16px}",
      "#smdClinic .pc-card-inline{background:var(--pc-surface-2)}",
      "#smdClinic .pc-card-t{margin:0 0 6px;font:600 16px/1.3 var(--pc-sans);color:var(--pc-ink)}",
      "#smdClinic .pc-card-s{margin:0;font:400 13.5px/1.5 var(--pc-sans);color:var(--pc-muted);overflow-wrap:anywhere}",
      "#smdClinic .pc-btn-stack{display:flex;flex-direction:column;gap:10px}",
      "#smdClinic .pc-btn2{width:100%;min-height:46px;border:1px solid var(--pc-accent);background:var(--pc-accent-soft);color:var(--pc-accent-text);font:600 14px/1.2 var(--pc-sans);padding:12px 14px;border-radius:10px;cursor:pointer;transition:transform 120ms var(--pc-ease)}",
      "#smdClinic .pc-btn2:active{transform:scale(0.98)}",
      "#smdClinic .pc-btn-ghost{width:100%;min-height:44px;border:1px solid var(--pc-line);background:var(--pc-surface);color:var(--pc-ink);font:600 14px/1.2 var(--pc-sans);padding:10px 14px;border-radius:10px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:transform 120ms var(--pc-ease)}",
      "#smdClinic .pc-btn-ghost:active{transform:scale(0.98)}",
      "#smdClinic .pc-banner{padding:12px 14px;border-radius:10px;border:1px solid var(--pc-line);font:500 13.5px/1.45 var(--pc-sans);margin-bottom:12px;overflow-wrap:anywhere}",
      "#smdClinic .pc-banner[hidden]{display:none}",
      "#smdClinic .pc-banner-ok{background:var(--pc-ok-bg);border-color:var(--pc-ok-line);color:var(--pc-ok)}",
      "#smdClinic .pc-banner-warn{background:var(--pc-warn-bg);border-color:var(--pc-warn-line);color:var(--pc-warn)}",
      "#smdClinic .pc-banner-bad{background:var(--pc-bad-bg);border-color:var(--pc-bad-line);color:var(--pc-bad)}",
      "#smdClinic .pc-subpanel{margin-top:14px;padding-top:14px;border-top:1px solid var(--pc-line)}",
      "@media (prefers-reduced-motion:reduce){#smdClinic .pc-ic,#smdClinic .pc-add,#smdClinic .pc-row,#smdClinic .pc-btn2,#smdClinic .pc-btn-ghost{transition:none}#smdClinic .pc-ic:active,#smdClinic .pc-add:active,#smdClinic .pc-row:active,#smdClinic .pc-btn2:active,#smdClinic .pc-btn-ghost:active{transform:none}}"
    ].join("");
    (document.head || document.documentElement).appendChild(s);
  }

  function autoMigrateOnBoot() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (hasPlaintextData() || hasEncryptedData() || hasVerifier() || (SS() && flagOn())) {
      try { init(); } catch (e) {}
    }
  }
  if (typeof document !== "undefined" && typeof window !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoMigrateOnBoot);
    else autoMigrateOnBoot();
  }

  var API = { open: open, close: close, flagOn: flagOn, localStore: localStore,
    listPatients: listPatients, getPatient: getPatient, addPatient: addPatient, deletePatient: deletePatient,
    getConsult: getConsult, saveConsult: saveConsult, startConsult: startConsult, timeline: timeline, exportJSON: exportJSON, importJSON: importJSON,
    backup: backup, exportBackup: exportBackup, importBackup: importBackup, configure: configure,
    encryptBackup: encryptBackup, decryptBackup: decryptBackup, setPassword: setPassword, getPassword: getPassword, hasPassword: hasPassword,
    init: init, setupPasscode: setupPasscode, unlock: unlock, lock: lock, isUnlocked: isUnlocked, needsUnlock: needsUnlock,
    changePasscode: changePasscode, keyMode: function () { return _keyMode; },
    hasVerifier: hasVerifier, verifyPasscode: verifyPasscode, hasPlaintextData: hasPlaintextData, hasEncryptedData: hasEncryptedData, migratePlaintext: migratePlaintext, flush: flush,
    syncNow: syncNow, restoreFromEnvelope: restoreFromEnvelope, restoreFromDrive: restoreFromDrive, lastBackupAt: lastBackupAt };
  if (typeof window !== "undefined") window.SMD_CLINIC = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})();
