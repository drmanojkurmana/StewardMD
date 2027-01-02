/* endoreport-store.js - Endoscopy Clinical Reporting: encrypted, app-private storage for cases and their photographs.
   ES5 with Promises. window.ENDOREPORT_STORE.

   - Everything clinical is AES-GCM encrypted before it reaches IndexedDB. Nothing goes to localStorage, the photo
     library, sessionStorage, analytics or logs.
   - Each case has its own random key, wrapped by a device master key. Deleting a case deletes its wrapped key, so its
     encrypted records cannot be read even if a copy survives (crypto-shredding).
   - The master key lives in the iPhone Keychain or Android Keystore through the app's secure-storage plugin when it is
     available. On a device without it (a browser used for testing), a non-extractable WebCrypto key is kept in
     IndexedDB, which protects against reading the database file elsewhere but not against code running in the app.
     The screens say which one is in use.
   - Saves are written as one transaction per change, so a crash leaves either the old or the new record.
   - Audit lines record what happened (opened, saved, signed, exported, deleted) with time and a case reference, never
     findings, names, words or images.
   - Retention: unsigned drafts are removed after a set number of days; signed cases after the hospital's period. */
(function (G) {
  "use strict";
  var DB = "smd_endoreport", DBV = 1, MK = "smd_endoreport_mk_v1", ACTIVE = "active";
  var dbp = null, mkp = null, mode = null;

  function idb() { return G.indexedDB || null; }
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var I = idb(); if (!I) return rej(new Error("no-indexeddb"));
      var r = I.open(DB, DBV);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains("cases")) d.createObjectStore("cases", { keyPath: "id" });
        if (!d.objectStoreNames.contains("blobs")) { var b = d.createObjectStore("blobs", { keyPath: "key" }); b.createIndex("caseId", "caseId", { unique: false }); }
        if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "k" });
        if (!d.objectStoreNames.contains("audit")) d.createObjectStore("audit", { keyPath: "n", autoIncrement: true });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error("idb-open")); };
    });
    dbp.catch(function () { dbp = null; });
    return dbp;
  }
  function tx(stores, modeRW, fn) {
    return open().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(stores, modeRW ? "readwrite" : "readonly"), out;
        t.oncomplete = function () { res(out); };
        t.onerror = function () { rej(t.error || new Error("idb-tx")); };
        t.onabort = function () { rej(t.error || new Error("idb-abort")); };
        try { out = fn(t); } catch (e) { t.abort(); rej(e); }
      });
    });
  }
  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }

  /* ---------------- keys ---------------- */
  function subtle() { return G.crypto && G.crypto.subtle; }
  function b64(buf) { var b = new Uint8Array(buf), s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return G.btoa(s); }
  function unb64(s) { var bin = G.atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function secure() { var S = G.SMD_SECURE; return S && S.available && S.available() ? S : null; }
  function masterKey() {
    if (mkp) return mkp;
    var S = secure(), C = subtle();
    if (!C) return Promise.reject(new Error("no-webcrypto"));
    if (S) {
      mode = "keychain";
      mkp = S.get(MK).then(function (raw) {
        if (raw) return C.importKey("raw", unb64(raw), { name: "AES-GCM" }, false, ["encrypt", "decrypt", "wrapKey", "unwrapKey"]);
        var bytes = G.crypto.getRandomValues(new Uint8Array(32));
        return S.set(MK, b64(bytes)).then(function () { return C.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt", "wrapKey", "unwrapKey"]); });
      });
    } else {
      mode = "device-key";
      mkp = tx(["meta"], false, function (t) { return req(t.objectStore("meta").get("mk")); }).then(function (rec) {
        if (rec && rec.key) return rec.key;
        return C.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt", "wrapKey", "unwrapKey"]).then(function (k) {
          return tx(["meta"], true, function (t) { t.objectStore("meta").put({ k: "mk", key: k }); }).then(function () { return k; });
        });
      });
    }
    mkp.catch(function () { mkp = null; });
    return mkp;
  }
  function newCaseKey() { return subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]); }
  function wrap(caseKey) {
    return masterKey().then(function (mk) {
      var iv = G.crypto.getRandomValues(new Uint8Array(12));
      return subtle().wrapKey("raw", caseKey, mk, { name: "AES-GCM", iv: iv }).then(function (w) { return { iv: b64(iv), w: b64(w) }; });
    });
  }
  function unwrap(rec) {
    return masterKey().then(function (mk) {
      return subtle().unwrapKey("raw", unb64(rec.w), mk, { name: "AES-GCM", iv: unb64(rec.iv) }, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
    });
  }
  var keyCache = {};
  function caseKey(id) {
    if (keyCache[id]) return Promise.resolve(keyCache[id]);
    return tx(["cases"], false, function (t) { return req(t.objectStore("cases").get(id)); }).then(function (rec) {
      if (!rec || !rec.key) throw new Error("no-case");
      return unwrap(rec.key).then(function (k) { keyCache[id] = k; return k; });
    });
  }
  function enc(key, data, ad) {
    var iv = G.crypto.getRandomValues(new Uint8Array(12));
    var bytes = data instanceof Uint8Array ? data : (data instanceof ArrayBuffer ? new Uint8Array(data) : new TextEncoder().encode(JSON.stringify(data)));
    var p = { name: "AES-GCM", iv: iv }; if (ad) p.additionalData = new TextEncoder().encode(ad);
    return subtle().encrypt(p, key, bytes).then(function (ct) { return { iv: b64(iv), ct: ct }; });
  }
  function dec(key, rec, ad, asBytes) {
    var p = { name: "AES-GCM", iv: unb64(rec.iv) }; if (ad) p.additionalData = new TextEncoder().encode(ad);
    return subtle().decrypt(p, key, rec.ct).then(function (pt) { return asBytes ? new Uint8Array(pt) : JSON.parse(new TextDecoder().decode(pt)); });
  }

  /* ---------------- audit (no clinical content) ---------------- */
  function ref(id) { return id ? String(id).slice(0, 5) + "..." : ""; }
  function audit(action, caseId, extra) {
    var line = { t: Date.now(), a: String(action).slice(0, 40), c: ref(caseId) };
    if (extra && typeof extra === "object") {
      ["rev", "status", "count", "reason", "via"].forEach(function (k) { if (extra[k] != null) line[k] = String(extra[k]).slice(0, 40); });
    }
    return tx(["audit"], true, function (t) { t.objectStore("audit").add(line); }).catch(function () {});
  }
  function auditLines(limit) {
    return tx(["audit"], false, function (t) { return req(t.objectStore("audit").getAll()); }).then(function (a) { a = a || []; return limit ? a.slice(-limit) : a; });
  }

  /* ---------------- cases ---------------- */
  // Create a case record with its own key. `c` is the model's case object.
  function createCase(c) {
    return newCaseKey().then(function (k) {
      return wrap(k).then(function (w) {
        keyCache[c.id] = k;
        return enc(k, c, "case:" + c.id).then(function (box) {
          var rec = { id: c.id, key: w, box: box, updated: Date.now(), status: c.status, procedure: c.procedure, created: c.createdAt || Date.now(), purgeAt: purgeTime(c) };
          return tx(["cases"], true, function (t) { t.objectStore("cases").add(rec); }).then(function () { audit("case-created", c.id, { status: c.status }); return rec; });
        });
      });
    });
  }
  function activePhotos(c) {
    return c.photos.filter(function (p) { return p.status !== "removed"; });
  }
  function verifiedPhoto(id, p) {
    if (!p.storeKey || p.caseId !== id) return Promise.reject(new Error("photo-owner"));
    return getBlob(id, p.storeKey).then(function (bytes) {
      if (!bytes || !bytes.length) throw new Error("photo-missing");
      return bytes;
    });
  }
  function createAmendment(from, next) {
    var id = next.id, rows = [];
    return loadCase(from.id).then(function (old) {
      if (!old || old.status !== "signed" || old.revision !== from.revision ||
          next.status !== "draft" || next.amends.caseId !== from.id || next.amends.revision !== old.revision ||
          JSON.stringify(old.photos) !== JSON.stringify(next.photos)) throw new Error("invalid-amendment");
      return newCaseKey();
    }).then(function (key) {
      return activePhotos(next).reduce(function (chain, p) {
        return chain.then(function () {
          return verifiedPhoto(from.id, p).then(function (bytes) {
            var name = id + "-" + rows.length;
            return enc(key, bytes, "blob:" + id + ":" + name).then(function (box) {
              rows.push({ key:name, caseId:id, kind:"jpeg", box:box, size:bytes.length, at:Date.now() });
              p.caseId = id; p.storeKey = name;
            });
          });
        });
      }, Promise.resolve()).then(function () {
        next.photos.forEach(function (p) { if (p.status === "removed") { p.caseId=id; p.storeKey=null; } });
        return Promise.all([wrap(key), enc(key, next, "case:" + id)]);
      }).then(function (parts) {
        return tx(["cases","blobs"], true, function (t) {
          var cases=t.objectStore("cases"), read=cases.get(from.id);
          read.onsuccess=function () {
            if (!read.result || read.result.status !== "signed") { t.abort(); return; }
            cases.add({id:id,key:parts[0],box:parts[1],updated:Date.now(),status:"draft",rev:next.revision,
              procedure:next.procedure,created:Date.now(),purgeAt:purgeTime(next)});
            rows.forEach(function (row) { t.objectStore("blobs").add(row); });
          };
        });
      }).then(function () { keyCache[id]=key; audit("case-amended",id,{ revision:from.revision }); });
    });
  }
  function saveCase(c) {
    c = JSON.parse(JSON.stringify(c));
    var signed=c.status==="signed";
    var check=signed ? Promise.all(activePhotos(c).map(function (p) { return verifiedPhoto(c.id,p); })) : Promise.resolve();
    return check.then(function () { return caseKey(c.id); }).then(function (k) {
      return enc(k, c, "case:" + c.id).then(function (box) {
        return tx(signed ? ["cases","blobs"] : ["cases"], true, function (t) {
          var s = t.objectStore("cases");
          var g = s.get(c.id);
          g.onsuccess = function () {
            var rec = g.result; if (!rec) { t.abort(); return; }
            if (rec.status === "signed" || (rec.rev != null && c.revision < rec.rev)) { t.abort(); return; }
            if (signed) activePhotos(c).forEach(function (p) {
              var r=t.objectStore("blobs").get(p.storeKey);
              r.onsuccess=function () { if (!r.result || r.result.caseId!==c.id) t.abort(); };
            });
            rec.box = box; rec.updated = Date.now(); rec.status = c.status; rec.rev = c.revision; rec.purgeAt = purgeTime(c);
            s.put(rec);
          };
        }).then(function () { return true; });
      });
    });
  }
  function loadCase(id) {
    return tx(["cases"], false, function (t) { return req(t.objectStore("cases").get(id)); }).then(function (rec) {
      if (!rec) return null;
      return caseKey(id).then(function (k) { return dec(k, rec.box, "case:" + id); }).then(function (c) { audit("case-opened", id); return c; });
    });
  }
  // A list for the hub: decrypts each case to show its label. Only the caller's screen sees the result.
  function listCases() {
    return tx(["cases"], false, function (t) { return req(t.objectStore("cases").getAll()); }).then(function (recs) {
      return Promise.all((recs || []).map(function (rec) {
        return caseKey(rec.id).then(function (k) { return dec(k, rec.box, "case:" + rec.id); }).then(function (c) {
          return { id: c.id, procedure: c.procedure, status: c.status, updated: rec.updated, label: (c.patient && c.patient.label) || "", created: c.createdAt, revision: c.revision };
        }, function () { return { id: rec.id, procedure: rec.procedure, status: rec.status, updated: rec.updated, label: "", unreadable: true }; });
      }));
    }).then(function (rows) { return rows.sort(function (a, b) { return b.updated - a.updated; }); });
  }
  // Delete a case, its photographs and its key.
  function deleteCase(id, reason) {
    delete keyCache[id];
    return tx(["cases", "blobs", "meta"], true, function (t) {
      t.objectStore("cases").delete(id);
      var idx = t.objectStore("blobs").index("caseId"), cur = idx.openKeyCursor(G.IDBKeyRange ? G.IDBKeyRange.only(id) : id);
      cur.onsuccess = function () { var c = cur.result; if (c) { t.objectStore("blobs").delete(c.primaryKey); c.continue(); } };
      var m = t.objectStore("meta"), a = m.get(ACTIVE);
      a.onsuccess = function () { if (a.result && a.result.caseId === id) m.delete(ACTIVE); };
    }).then(function () { audit("case-deleted", id, { reason: reason || "" }); return true; });
  }

  /* ---------------- photographs and other binary items ---------------- */
  function putBlob(caseId, key, bytes, kind) {
    return caseKey(caseId).then(function (k) {
      return enc(k, bytes, "blob:" + caseId + ":" + key).then(function (box) {
        return tx(["blobs"], true, function (t) { t.objectStore("blobs").add({ key: key, caseId: caseId, kind: kind || "jpeg", box: box, size: bytes.byteLength || bytes.length || 0, at: Date.now() }); });
      });
    }).then(function () { return key; });
  }
  function getBlob(caseId, key) {
    return tx(["blobs"], false, function (t) { return req(t.objectStore("blobs").get(key)); }).then(function (rec) {
      if (!rec || rec.caseId !== caseId) return null;   // never hand one case's image to another
      return caseKey(caseId).then(function (k) { return dec(k, rec.box, "blob:" + caseId + ":" + key, true); });
    });
  }
  function deleteBlob(caseId, key) {
    return tx(["cases","blobs"], true, function (t) {
      var owner=t.objectStore("cases").get(caseId);
      owner.onsuccess=function () {
        if (!owner.result || owner.result.status==="signed") { t.abort(); return; }
        var s=t.objectStore("blobs"), g=s.get(key);
        g.onsuccess=function () { if (g.result && g.result.caseId===caseId) s.delete(key); };
      };
    });
  }


  /* ---------------- crash recovery ---------------- */
  // The case open on the capture screen. Recovery asks for app authentication and the patient check again.
  function setActive(caseId) { return tx(["meta"], true, function (t) { if (caseId) t.objectStore("meta").put({ k: ACTIVE, caseId: caseId, at: Date.now() }); else t.objectStore("meta").delete(ACTIVE); }); }
  function getActive() { return tx(["meta"], false, function (t) { return req(t.objectStore("meta").get(ACTIVE)); }).then(function (r) { return r || null; }); }

  /* ---------------- settings that hold no patient data ---------------- */
  function getSetting(k) { return tx(["meta"], false, function (t) { return req(t.objectStore("meta").get("set:" + k)); }).then(function (r) { return r ? r.v : null; }); }
  function setSetting(k, v) { return tx(["meta"], true, function (t) { t.objectStore("meta").put({ k: "set:" + k, v: v }); }); }

  /* ---------------- retention ---------------- */
  var DRAFT_DAYS = 14;
  function purgeTime(c) {
    if (c.status === "signed") return null;   // the hospital's retention period applies; see purge()
    return (c.createdAt || Date.now()) + DRAFT_DAYS * 86400000;
  }
  function purge(opts) {
    opts = opts || {};
    var now = opts.now || Date.now(), signedDays = opts.signedDays || null;
    return tx(["cases"], false, function (t) { return req(t.objectStore("cases").getAll()); }).then(function (recs) {
      var gone = (recs || []).filter(function (r) {
        if (r.purgeAt && r.purgeAt < now) return true;
        if (signedDays && r.status === "signed" && r.updated + signedDays * 86400000 < now) return true;
        return false;
      });
      return Promise.all(gone.map(function (r) { return deleteCase(r.id, "retention"); })).then(function () { return gone.length; });
    });
  }
  // Remove every case and the master key (used when a user signs out or asks for a wipe).
  function wipe() {
    keyCache = {};
    var S = secure();
    return tx(["cases", "blobs", "meta"], true, function (t) { t.objectStore("cases").clear(); t.objectStore("blobs").clear(); t.objectStore("meta").clear(); })
      .then(function () { mkp = null; return S ? S.remove(MK) : null; })
      .then(function () { audit("wipe", null); return true; });
  }
  function forget(id) { if (id) delete keyCache[id]; else keyCache = {}; }

  G.ENDOREPORT_STORE = {
    open: open, mode: function () { return mode || (secure() ? "keychain" : "device-key"); }, masterKey: masterKey,
    createAmendment:createAmendment, createCase: createCase, saveCase: saveCase, loadCase: loadCase, listCases: listCases, deleteCase: deleteCase,
    putBlob: putBlob, getBlob: getBlob, deleteBlob: deleteBlob, setActive: setActive, getActive: getActive,
    getSetting: getSetting, setSetting: setSetting, purge: purge, wipe: wipe, forget: forget, audit: audit, auditLines: auditLines, DRAFT_DAYS: DRAFT_DAYS
  };
})(typeof window !== "undefined" ? window : this);
