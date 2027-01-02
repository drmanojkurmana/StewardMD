/* MaiK history store: IndexedDB instead of localStorage (owner 2026-12-07, "Rest indexed as you said"). window.SMD_MKSTORE. ES5.
 *
 * Why: conversations, their html, the open thread and saved answers lived in localStorage, whose ~5 MB quota is shared with
 * the whole app. Once full, setItem threw inside a try and the history stopped saving without a word. IndexedDB has a
 * quota of a share of the free disk.
 *
 * Keys stay the same strings home.js always used (per account): smd_maik_convos_<acct> (index), smd_maik_convh_<acct>_<id>
 * (one conversation's html), smd_maik_thread_<acct> (the open thread), smd_maik_saved_<acct> (saved answers). Small keys
 * (About me, the active id, the route cache) stay in localStorage.
 *
 * Model: IDB database "smd_maik", store "kv" (key -> string). At start the small keys are read into memory (get is
 * synchronous); the conversation html keys (the bulk) are only listed, and read with getAsync when a conversation is
 * opened. A write updates memory at once and is queued to IDB. Until the first load finishes (ready), get reads a pending
 * write or localStorage; read-modify-write callers wait with whenReady so they never write an index built from nothing.
 *
 * Migration: every start moves any of those keys still in localStorage into IDB (localStorage wins: it is the newer copy
 * when the store was switched off for a while), and removes them from localStorage only after the IDB transaction commits.
 *
 * Kill switch: localStorage smd_maik_idb = "0". Then everything reads and writes localStorage as before, and anything left
 * in IDB is copied back to localStorage (what fits; the rest stays in IDB, never deleted unread). If IDB cannot be opened
 * the store falls back to localStorage the same way. A failed IDB write dispatches "smd-mkstore-error" on window. */
(function (G) {
  "use strict";
  var DB = "smd_maik", ST = "kv";
  var PREFIX = ["smd_maik_convos_", "smd_maik_convh_", "smd_maik_thread_", "smd_maik_saved_"];
  var LAZY = "smd_maik_convh_";
  var LS = null; try { LS = G.localStorage; } catch (e) { LS = null; }
  function ours(k) { if (!k) return false; for (var i = 0; i < PREFIX.length; i++) if (k.indexOf(PREFIX[i]) === 0) return true; return false; }
  function lsGet(k) { try { return LS ? LS.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { LS.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { if (LS) LS.removeItem(k); } catch (e) {} }
  function lsKeys() { var a = []; try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (ours(k)) a.push(k); } } catch (e) {} return a; }
  function flagOn() { try { return !LS || LS.getItem("smd_maik_idb") !== "0"; } catch (e) { return true; } }

  var mode = "idb";            // "idb" | "ls"
  var ready = false, db = null, waiters = [];
  var mem = {};                // small keys: key -> value
  var lazyKeys = {};           // html keys present in IDB: key -> 1
  var cache = {};              // recently read or written html: key -> value
  var pending = [];            // ops before db is open: [op, k, v]
  var pendingVal = {};         // key -> value | null (deleted), for reads before ready

  function fire(name, detail) { try { G.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) {} }
  function done() {
    ready = true;
    var w = waiters; waiters = [];
    w.forEach(function (fn) { try { fn(); } catch (e) {} });
    fire("smd-mkstore-ready", { mode: mode });
  }
  function lsMode(why) {
    mode = "ls"; db = null;
    pending.forEach(function (p) { if (p[0] === "set") lsSet(p[1], p[2]); else lsDel(p[1]); });
    pending = []; pendingVal = {};
    done();
  }

  function idbWrite(op, k, v) {
    try {
      var tx = db.transaction(ST, "readwrite"), s = tx.objectStore(ST);
      if (op === "set") s.put(v, k); else s.delete(k);
      tx.onabort = tx.onerror = function () { fire("smd-mkstore-error", { key: k, op: op }); };
      // An older copy left in localStorage (a migration that hit the quota) would win the next start: drop it.
      tx.oncomplete = function () { lsDel(k); };
    } catch (e) { fire("smd-mkstore-error", { key: k, op: op }); }
  }

  function api_get(k) {
    if (mode === "ls") return lsGet(k);
    if (!ready) { if (Object.prototype.hasOwnProperty.call(pendingVal, k)) return pendingVal[k]; return lsGet(k); }
    // Written straight to localStorage after start (older code, a restore): it is the newest copy, adopt it.
    var l = ours(k) ? lsGet(k) : null;
    if (l != null && db) { remember(k, l); idbWrite("set", k, l); return l; }
    if (k.indexOf(LAZY) === 0) return Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null;
    return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
  }
  function api_getAsync(k) {
    if (mode === "ls") return Promise.resolve(lsGet(k));
    return new Promise(function (res) {
      whenReady(function () {
        if (mode === "ls") return res(lsGet(k));
        if (k.indexOf(LAZY) !== 0 || Object.prototype.hasOwnProperty.call(cache, k) || lsGet(k) != null) return res(api_get(k));
        if (!lazyKeys[k]) return res(null);
        try {
          var r = db.transaction(ST, "readonly").objectStore(ST).get(k);
          r.onsuccess = function () { var v = r.result == null ? null : String(r.result); res(v); };
          r.onerror = function () { res(null); };
        } catch (e) { res(null); }
      });
    });
  }
  function remember(k, v) {
    if (k.indexOf(LAZY) === 0) {
      if (v == null) { delete lazyKeys[k]; delete cache[k]; } else { lazyKeys[k] = 1; cache[k] = v; }
      var ck = Object.keys(cache); if (ck.length > 12) delete cache[ck[0]];
    } else if (v == null) delete mem[k]; else mem[k] = v;
  }
  function api_set(k, v) {
    v = String(v == null ? "" : v);
    if (mode === "ls") return lsSet(k, v);
    if (!ready || !db) { pending.push(["set", k, v]); pendingVal[k] = v; if (ready) remember(k, v); return true; }
    remember(k, v); idbWrite("set", k, v);
    return true;
  }
  function api_remove(k) {
    lsDel(k);
    if (mode === "ls") return;
    if (!ready || !db) { pending.push(["del", k]); pendingVal[k] = null; return; }
    remember(k, null); idbWrite("del", k);
  }
  function api_keys(prefix) {
    var out = {}, i;
    lsKeys().forEach(function (k) { if (k.indexOf(prefix) === 0) out[k] = 1; });
    if (mode === "idb") {
      for (i in mem) if (i.indexOf(prefix) === 0) out[i] = 1;
      for (i in lazyKeys) if (i.indexOf(prefix) === 0) out[i] = 1;
      for (i in pendingVal) if (i.indexOf(prefix) === 0) { if (pendingVal[i] == null) delete out[i]; else out[i] = 1; }
    }
    return Object.keys(out);
  }
  /* Sign-out wipe. signout-fix.js reloads the page right after the event, which can abort an IDB transaction, so the
   * request is written to localStorage first (synchronous) and finished at the next start if it did not commit.
   * Each rule is a key prefix, or "=" + an exact key. */
  var WIPE = "smd_maik_wipe";
  function wipeRules() { try { var a = JSON.parse(lsGet(WIPE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function hit(rules, k) { for (var i = 0; i < rules.length; i++) { var r = rules[i]; if (r.charAt(0) === "=" ? k === r.slice(1) : k.indexOf(r) === 0) return true; } return false; }
  function api_wipe(rules) {
    rules = (rules || []).filter(function (r) { return typeof r === "string" && r.length > 1; });
    if (!rules.length) return;
    lsKeys().forEach(function (k) { if (hit(rules, k)) lsDel(k); });
    if (mode === "ls") return;
    var all = wipeRules().concat(rules);
    lsSet(WIPE, JSON.stringify(all));
    var i;
    for (i in mem) if (hit(rules, i)) delete mem[i];
    for (i in lazyKeys) if (hit(rules, i)) delete lazyKeys[i];
    for (i in cache) if (hit(rules, i)) delete cache[i];
    for (i in pendingVal) if (hit(rules, i)) pendingVal[i] = null;
    pending = pending.filter(function (p) { return !hit(rules, p[1]); });
    if (ready && db) {
      try {
        var tx = db.transaction(ST, "readwrite"), s = tx.objectStore(ST), rk = s.getAllKeys();
        rk.onsuccess = function () { (rk.result || []).forEach(function (k) { if (hit(all, String(k))) s.delete(k); }); };
        tx.oncomplete = function () { lsDel(WIPE); };
      } catch (e) {}
    }
  }
  function whenReady(fn) { if (ready) { try { fn(); } catch (e) {} } else waiters.push(fn); }

  function open(cb, fail) {
    var idb = null; try { idb = G.indexedDB; } catch (e) { idb = null; }
    if (!idb) return fail("no-idb");
    var req;
    try { req = idb.open(DB, 1); } catch (e) { return fail("open-threw"); }
    var t = setTimeout(function () { t = null; fail("open-timeout"); }, 6000);
    req.onupgradeneeded = function () { try { req.result.createObjectStore(ST); } catch (e) {} };
    req.onsuccess = function () { if (!t) { try { req.result.close(); } catch (e) {} return; } clearTimeout(t); cb(req.result); };
    req.onerror = req.onblocked = function () { if (t) { clearTimeout(t); t = null; fail("open-error"); } };
  }

  // localStorage -> IDB, then load memory, then apply writes made before ready.
  function boot(d) {
    db = d;
    var moved = lsKeys(), tx;
    try { tx = db.transaction(ST, "readwrite"); } catch (e) { return lsMode("tx"); }
    var s = tx.objectStore(ST), rules = wipeRules();
    if (rules.length) {   // a sign-out wipe that the reload cut short
      var rk = s.getAllKeys();
      rk.onsuccess = function () { (rk.result || []).forEach(function (k) { if (hit(rules, String(k))) s.delete(k); }); };
    }
    moved.forEach(function (k) { var v = lsGet(k); if (v != null) s.put(v, k); });
    tx.oncomplete = function () {
      moved.forEach(lsDel);
      if (rules.length) lsDel(WIPE);
      load();
    };
    tx.onabort = tx.onerror = function () { load(); };   // quota: leave localStorage as it is, read both
  }
  function load() {
    var tx; try { tx = db.transaction(ST, "readonly"); } catch (e) { return lsMode("tx2"); }
    var s = tx.objectStore(ST), keys = null, small = {};
    var rk = s.getAllKeys();
    rk.onsuccess = function () {
      keys = rk.result || [];
      keys.forEach(function (k) {
        k = String(k);
        if (k.indexOf(LAZY) === 0) lazyKeys[k] = 1;
        else { var r = s.get(k); r.onsuccess = function () { if (r.result != null) small[k] = String(r.result); }; }
      });
    };
    tx.oncomplete = function () {
      mem = small;
      // A key that failed to migrate (quota) is still in localStorage: it is the newer copy.
      lsKeys().forEach(function (k) { var v = lsGet(k); if (v != null) { if (k.indexOf(LAZY) === 0) { lazyKeys[k] = 1; cache[k] = v; } else mem[k] = v; } });
      var p = pending; pending = []; pendingVal = {};
      p.forEach(function (x) { if (x[0] === "set") { remember(x[1], x[2]); idbWrite("set", x[1], x[2]); } else { remember(x[1], null); idbWrite("del", x[1]); } });
      var wr = wipeRules();
      done();
      if (wr.length) api_wipe(wr);   // a sign-out during the first load
    };
    tx.onabort = tx.onerror = function () { lsMode("load"); };
  }

  // Kill switch on: copy anything in IDB back to localStorage, delete from IDB only what was copied.
  function exportBack() {
    function go() {
      open(function (d) {
        var tx; try { tx = d.transaction(ST, "readwrite"); } catch (e) { try { d.close(); } catch (x) {} return done(); }
        var s = tx.objectStore(ST), rk = s.getAllKeys();
        rk.onsuccess = function () {
          (rk.result || []).forEach(function (k) {
            k = String(k);
            var r = s.get(k);
            r.onsuccess = function () {
              if (r.result == null) return;
              if (lsGet(k) == null && !lsSet(k, String(r.result))) return;   // full: keep it in IDB
              s.delete(k);
            };
          });
        };
        tx.oncomplete = tx.onabort = tx.onerror = function () { try { d.close(); } catch (x) {} done(); };
      }, function () { done(); });
    }
    var idb = null; try { idb = G.indexedDB; } catch (e) {}
    if (idb && typeof idb.databases === "function") {
      idb.databases().then(function (list) {
        if ((list || []).some(function (x) { return x && x.name === DB; })) go(); else done();
      }, go);
    } else if (idb) go(); else done();
  }

  if (flagOn()) open(boot, lsMode);
  else { mode = "ls"; exportBack(); }

  G.SMD_MKSTORE = {
    get: api_get, getAsync: api_getAsync, set: api_set, remove: api_remove, keys: api_keys, wipe: api_wipe,
    whenReady: whenReady,
    get ready() { return ready; },
    get mode() { return mode; }
  };
})(typeof window !== "undefined" ? window : this);
