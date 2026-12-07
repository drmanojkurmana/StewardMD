/* MaiK history backup: an opt-in, encrypted copy of the latest 10 MaiK conversations on the server. window.SMD_MAIK_BACKUP. ES5.
 *
 * Owner 2026-12-07: "Save latest 10 on server too", "Give the user option in settings". OFF by default: MaiK history was
 * promised to stay on the phone, so nothing leaves it until the doctor turns on "Back up MaiK history" in Settings
 * (sidebar-redesign.js, Preferences). Turning it off deletes the server copy.
 *
 * Server: functions/api/maik/backup/[[path]].js, one opaque blob per Firebase user with a version (ETag) for compare-and-set.
 * THREAT MODEL (same as prep-sync.js). Key = HKDF-SHA256(uid, per-user random server salt, "maik-backup-v1") -> AES-GCM-256;
 * the blob is [flag][12-byte IV][ciphertext], flag 1 = gzip(JSON), 2 = raw JSON; the AAD is the info string plus the flag.
 * It protects the history against a database or backup leak and against anyone without the uid. It does NOT protect
 * against the server operator running modified code (the server sees the uid and holds the salt).
 *
 * Doc (the plaintext) = { v: 1, c: [{ id, title, ts, html }] newest first, at most 10, del: { id: ts } }.
 * Merge, each sync (GET, merge, PUT with If-Match, 412 -> again, at most 3 times):
 *   - a conversation is the newer of the two copies by ts; one on the server and not here is restored here (a new phone,
 *     a reinstall, or another phone of the same account);
 *   - del holds deletions (tombstones, 180 days): a conversation deleted on one phone is deleted on the others, unless it
 *     was changed after the deletion;
 *   - the upload is the 10 newest of the merged set; if the encrypted doc is over 1,000,000 bytes the oldest are left out.
 * When: on turning it on and once per app start (full sync); changes go up with one PUT when the app goes to the
 * background or at most every 10 minutes, and only if they differ from the last upload (see COST below).
 *
 * Local state: localStorage smd_maik_bk_<uid> = { on, del, at, n, err, gone, ver, salt, sent, dirty } (gone: a DELETE still owed to the server
 * after turning it off offline). home.js binds the conversation store with bind({ list, html, apply, refresh }). */
(function (G) {
  "use strict";
  var INFO = "maik-backup-v1", N = 10, MAXB = 1000000, TOMB = 180 * 864e5;

  /* ================= pure ================= */
  function merge(localIdx, localDel, remote, now) {
    var del = {}, k, rdel = (remote && remote.del) || {};
    for (k in (localDel || {})) del[k] = +localDel[k] || 0;
    for (k in rdel) if (!(del[k] >= +rdel[k])) del[k] = +rdel[k] || 0;
    for (k in del) if (now - del[k] > TOMB) delete del[k];
    var by = {}, imports = [], removes = [];
    (localIdx || []).forEach(function (r) { if (r && r.id) by[r.id] = { id: r.id, title: r.title, ts: +r.ts || 0, local: true }; });
    ((remote && remote.c) || []).forEach(function (r) {
      if (!r || !r.id || typeof r.html !== "string") return;
      var ts = +r.ts || 0, l = by[r.id];
      if (del[r.id] != null && del[r.id] >= ts) return;
      if (!l || ts > l.ts) { imports.push({ id: r.id, title: r.title, ts: ts, html: r.html }); by[r.id] = { id: r.id, title: r.title, ts: ts, local: !!l, remote: r }; }
    });
    Object.keys(by).forEach(function (id) {
      var x = by[id];
      if (del[id] != null && del[id] >= x.ts) { if (x.local) removes.push(id); delete by[id]; }
    });
    var upload = Object.keys(by).map(function (id) { return by[id]; }).sort(function (a, b) { return b.ts - a.ts || (a.id < b.id ? -1 : 1); }).slice(0, N);
    return { del: del, imports: imports, removes: removes, upload: upload };
  }

  function utf8(s) { return new TextEncoder().encode(s); }
  function deriveKey(uid, salt) {
    var s = crypto.subtle;
    return s.importKey("raw", utf8(String(uid)), "HKDF", false, ["deriveKey"]).then(function (base) {
      return s.deriveKey({ name: "HKDF", hash: "SHA-256", salt: salt, info: utf8(INFO) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function pipe(bytes, stream) { return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function aad(flag) { var a = utf8(INFO), o = new Uint8Array(a.length + 1); o.set(a); o[a.length] = flag; return o; }
  function encrypt(key, doc) {
    var raw = utf8(JSON.stringify(doc)), gz = typeof CompressionStream === "function", flag = gz ? 1 : 2;
    return (gz ? pipe(raw, new CompressionStream("gzip")) : Promise.resolve(raw)).then(function (pt) {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: aad(flag) }, key, pt).then(function (ct) {
        var out = new Uint8Array(13 + ct.byteLength); out[0] = flag; out.set(iv, 1); out.set(new Uint8Array(ct), 13); return out;
      });
    });
  }
  function decrypt(key, blob) {
    blob = new Uint8Array(blob);
    var flag = blob[0];
    if ((flag !== 1 && flag !== 2) || blob.length < 29) return Promise.reject(new Error("bad-blob"));
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.subarray(1, 13), additionalData: aad(flag) }, key, blob.subarray(13)).then(function (pt) {
      return flag === 1 ? pipe(new Uint8Array(pt), new DecompressionStream("gzip")) : new Uint8Array(pt);
    }, function () { throw new Error("decrypt-failed"); }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }
  function b64enc(u) { var s = ""; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
  function b64dec(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  // Encrypt the newest conversations that fit under MAXB, dropping the oldest first.
  function fit(key, c, del, max) {
    max = max || MAXB;
    return encrypt(key, { v: 1, c: c, del: del }).then(function (blob) {
      if (blob.length <= max || !c.length) return { blob: blob, n: c.length };
      return fit(key, c.slice(0, c.length - 1), del, max);
    });
  }

  var PURE = { merge: merge, deriveKey: deriveKey, encrypt: encrypt, decrypt: decrypt, fit: fit, b64enc: b64enc, b64dec: b64dec, INFO: INFO, N: N, MAXB: MAXB };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= app ================= */
  var A = null, busy = null, again = false, timer = null, subs = [];
  function url() { return G.SMD_MAIK_BACKUP_API || "/api/maik/backup"; }
  function user() { try { var u = G.SMD_AUTH && G.SMD_AUTH.currentUser; return (u && u.uid && u.getIdToken) ? u : null; } catch (e) { return null; } }
  function skey(uid) { return "smd_maik_bk_" + uid; }
  function readS(uid) {
    var s = null; try { s = JSON.parse(G.localStorage.getItem(skey(uid)) || "null"); } catch (e) { s = null; }
    return s && typeof s === "object" ? s : { on: false, del: {}, at: 0, n: 0, err: null };
  }
  function writeS(uid, s) { try { G.localStorage.setItem(skey(uid), JSON.stringify(s)); return true; } catch (e) { return false; } }
  function notify() { subs.slice().forEach(function (fn) { try { fn(); } catch (e) {} }); }
  function req(u, method, body, headers) {
    return u.getIdToken().then(function (tok) {
      var h = { Authorization: "Bearer " + tok }, k;
      for (k in headers || {}) h[k] = headers[k];
      return G.fetch(url(), { method: method, headers: h, body: body, cache: "no-store" });
    });
  }
  function httpErr(r) { var e = new Error("HTTP " + r.status); e.status = r.status; return e; }
  function storeReady() { return new Promise(function (res) { if (G.SMD_MKSTORE && G.SMD_MKSTORE.whenReady) G.SMD_MKSTORE.whenReady(res); else res(); }); }

  /* COST (owner 2026-12-07: nothing may raise the Cloudflare bill). Only for a doctor who turned this on:
   *   - one GET per app launch (full sync: restore, merge), plus a PUT only if this phone has something the server lacks;
   *   - changes are uploaded with ONE PUT (If-Match the version from that GET), when the app goes to the background or
   *     at most every 10 minutes while it stays open, and not at all when the upload is identical to the last one;
   *   - a 412 (another phone wrote meanwhile) falls back to the full sync.
   * Off (the default) sends nothing. */
  var PUSH_MS = 600000;
  function sortObj(o) { var r = {}; Object.keys(o || {}).sort().forEach(function (k) { r[k] = o[k]; }); return r; }
  function canon(c, del) { return JSON.stringify({ v: 1, c: (c || []).map(function (x) { return { id: x.id, title: x.title, ts: x.ts, html: x.html }; }), del: sortObj(del) }); }
  function hashOf(str) { return crypto.subtle.digest("SHA-256", utf8(str)).then(function (d) { return b64enc(new Uint8Array(d)); }); }
  function htmlsFor(m) { return Promise.all(m.upload.map(function (x) { return x.remote ? x.remote.html : A.html(x); })); }
  function convsOf(m, htmls) { return m.upload.map(function (x, i) { return { id: x.id, title: x.title, ts: x.ts, html: htmls[i] || "" }; }).filter(function (x) { return x.html; }); }
  function put(u, key, c, del, ver, salt, h) {
    return fit(key, c, sortObj(del)).then(function (f) {
      return req(u, "PUT", b64enc(f.blob), { "If-Match": '"' + ver + '"', "X-Sync-Salt": salt, "Content-Type": "text/plain" }).then(function (p) {
        if (p.status === 412) return "retry";
        if (!p.ok) throw httpErr(p);
        return p.json().then(function (j) {
          var S = readS(u.uid);
          if (S.on) { S.del = del; S.ver = String(j.ver); S.salt = salt; S.sent = h; S.dirty = 0; S.at = Date.now(); S.n = f.n; S.err = null; writeS(u.uid, S); }
          return "done";
        });
      });
    });
  }

  // Full sync: GET, merge, PUT only when the merged newest 10 differ from what the server holds.
  function once(u) {
    var ver, salt, key, m, remote;
    return req(u, "GET").then(function (r) {
      if (!r.ok) throw httpErr(r);
      ver = (r.headers.get("ETag") || "").replace(/\D/g, ""); salt = r.headers.get("X-Sync-Salt") || "";
      return r.text();
    }).then(function (t) {
      if (!ver || !salt) throw new Error("bad-response");
      return deriveKey(u.uid, b64dec(salt)).then(function (k) { key = k; return t ? decrypt(key, b64dec(t)) : null; });
    }).then(function (rd) {
      remote = rd;
      var S = readS(u.uid);
      if (!S.on) throw new Error("off");
      m = merge(A.list(), S.del, remote, Date.now());
      if (m.imports.length || m.removes.length) { A.apply(m.imports, m.removes); try { A.refresh && A.refresh(); } catch (e) {} }
      return htmlsFor(m);
    }).then(function (htmls) {
      var c = convsOf(m, htmls), mine = canon(c, m.del);
      return hashOf(mine).then(function (h) {
        if (remote && mine === canon(remote.c, remote.del)) {   // the server already holds exactly this: no PUT
          var S = readS(u.uid);
          if (S.on) { S.del = m.del; S.ver = ver; S.salt = salt; S.sent = h; S.dirty = 0; S.at = Date.now(); S.n = c.length; S.err = null; writeS(u.uid, S); }
          return "done";
        }
        return put(u, key, c, m.del, ver, salt, h);
      });
    });
  }
  // Upload this phone's changes with one PUT on the version from the last sync; nothing when unchanged.
  function pushOnce(u) {
    var S = readS(u.uid);
    if (!S.on) return Promise.reject(new Error("off"));
    if (!S.ver || !S.salt) return once(u);
    var m = merge(A.list(), S.del, null, Date.now());
    return htmlsFor(m).then(function (htmls) {
      var c = convsOf(m, htmls), mine = canon(c, m.del);
      return hashOf(mine).then(function (h) {
        if (h === S.sent) { var S2 = readS(u.uid); S2.dirty = 0; writeS(u.uid, S2); return "done"; }
        return deriveKey(u.uid, b64dec(S.salt)).then(function (key) { return put(u, key, c, m.del, S.ver, S.salt, h); });
      });
    }).then(function (x) { return x === "retry" ? once(u) : x; });
  }

  function run(kind) {
    if (busy) { again = true; return busy; }
    var u = user();
    if (!u || !A) return Promise.resolve({ ok: false, err: u ? "not-ready" : "signed-out" });
    var S = readS(u.uid);
    if (!S.on) return Promise.resolve({ ok: false, err: "off" });
    function go(n) { return (kind === "push" && n === 0 ? pushOnce(u) : once(u)).then(function (x) { if (x === "retry") { if (n >= 2) throw new Error("conflict"); return go(n + 1); } }); }
    busy = storeReady().then(function () { return go(0); }).then(function () { return { ok: true, err: null }; }, function (e) {
      var msg = (e && e.message) || "error", S2 = readS(u.uid);
      if (S2.on && msg !== "off") { S2.err = msg; writeS(u.uid, S2); }
      return { ok: false, err: msg };
    }).then(function (res) {
      busy = null; notify();
      if (again) { again = false; schedule(); }
      return res;
    });
    notify();
    return busy;
  }
  function sync() { return run("sync"); }
  function flush() { if (timer) { clearTimeout(timer); timer = null; } var u = user(); if (!u || !readS(u.uid).dirty) return Promise.resolve({ ok: true, err: null }); return run("push"); }
  function schedule() { if (!timer) timer = setTimeout(function () { timer = null; flush(); }, PUSH_MS); }
  function markDirty(u) { var S = readS(u.uid); if (!S.on) return false; S.dirty = 1; writeS(u.uid, S); schedule(); return true; }
  // the app leaving the screen is the moment to upload (one PUT for the whole session's changes)
  try { G.document.addEventListener("visibilitychange", function () { if (G.document.visibilityState === "hidden") flush(); }); } catch (e) {}

  // DELETE the server copy; on failure remember it and try again at the next start.
  function wipeServer(u) {
    return req(u, "DELETE").then(function (r) {
      if (!r.ok) throw httpErr(r);
      var S = readS(u.uid); delete S.gone; writeS(u.uid, S); return true;
    }).catch(function () { var S = readS(u.uid); S.gone = 1; writeS(u.uid, S); return false; });
  }

  var API = {
    bind: function (adapter) { A = adapter; },
    isOn: function () { var u = user(); return !!(u && readS(u.uid).on); },
    status: function () {
      var u = user(); if (!u) return { signedIn: false, on: false };
      var S = readS(u.uid);
      return { signedIn: true, on: !!S.on, at: S.at || 0, n: S.n || 0, err: S.err || null, busy: !!busy };
    },
    enable: function () {
      var u = user(); if (!u) return Promise.reject(new Error("sign-in-required"));
      var S = readS(u.uid); S.on = true; S.err = null; delete S.gone;
      if (!writeS(u.uid, S)) return Promise.reject(new Error("storage-full"));
      notify();
      return sync();
    },
    disable: function () {
      var u = user(); if (!u) return Promise.resolve(false);
      var S = readS(u.uid); S.on = false; S.del = {}; S.at = 0; S.n = 0; S.err = null; delete S.ver; delete S.salt; delete S.sent; delete S.dirty; writeS(u.uid, S);
      if (timer) { clearTimeout(timer); timer = null; }
      notify();
      return wipeServer(u).then(function (ok) { notify(); return ok; });
    },
    // a conversation was saved or changed (home.js maikUpsertConv)
    changed: function () { var u = user(); if (u) markDirty(u); },
    // a conversation was deleted (home.js maikDeleteConv): a tombstone, so the other copies drop it too
    deleted: function (id) {
      var u = user(); if (!u || !id) return;
      var S = readS(u.uid); if (!S.on) return;
      S.del = S.del || {}; S.del[id] = Date.now(); writeS(u.uid, S); markDirty(u);
    },
    sync: sync,
    flush: flush,
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
    _pure: PURE
  };

  /* ---- Settings row (sidebar-redesign.js, Preferences) ---- */
  function ago(ts) { var s = Math.max(0, (Date.now() - ts) / 1000); if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago"; return Math.floor(s / 86400) + " d ago"; }
  function line() {
    var st = API.status();
    if (!st.signedIn) return "Sign in to keep an encrypted copy of your latest 10 MaiK conversations.";
    if (!st.on) return "Off. MaiK conversations stay only on this phone. On: your latest 10 are kept encrypted on the StewardMD server, so a new phone or a reinstall gets them back.";
    if (st.busy) return "On. Backing up…";
    if (st.err) return "On. Last backup failed (" + (/HTTP|fetch|Load|network/i.test(st.err) ? "no connection" : st.err) + "). It tries again on its own.";
    if (st.at) return "On. Latest " + st.n + " conversation" + (st.n === 1 ? "" : "s") + ", encrypted. Backed up " + ago(st.at) + ".";
    return "On. Your latest 10 conversations are kept encrypted.";
  }
  API.settingsHTML = function () {
    var st = API.status();
    return '<div class="sbr-tg" data-mkbk><div class="sbr-tg-l"><span class="sbr-tg-t">Back up MaiK history</span><span class="sbr-tg-s" data-mkbk-st>' + line() + '</span></div>' +
      '<button class="sbr-sw' + (st.on ? " on" : "") + '" data-mkbk-sw type="button" role="switch" aria-checked="' + !!st.on + '" aria-label="Back up MaiK history"' + (st.signedIn ? "" : " disabled") + '><span></span></button></div>';
  };
  API.wireSettings = function (root) {
    var box = root && root.querySelector("[data-mkbk]"); if (!box) return;
    var sw = box.querySelector("[data-mkbk-sw]"), st = box.querySelector("[data-mkbk-st]");
    function paint() { if (!box.isConnected) { off(); return; } var s = API.status(); sw.classList.toggle("on", !!s.on); sw.setAttribute("aria-checked", String(!!s.on)); st.textContent = line(); }
    var off = API.subscribe(paint);
    sw.addEventListener("click", function () {
      var s = API.status(); if (!s.signedIn) return;
      if (s.on) API.disable().then(function (ok) { paint(); try { G.toast && G.toast(ok ? "MaiK backup off. The server copy was deleted." : "MaiK backup off. The server copy will be deleted when you are online."); } catch (e) {} });
      else API.enable().then(paint, paint);
      paint();
    });
  };

  /* ---- start: once per launch, when signed in (Firebase restores the session a few seconds after start) ---- */
  function boot(n) {
    var u = user();
    if (!u) { if (n < 6) setTimeout(function () { boot(n + 1); }, 5000); return; }
    var S = readS(u.uid);
    if (S.gone && !S.on) wipeServer(u);
    else if (S.on) sync();
  }
  try { G.addEventListener("load", function () { setTimeout(function () { boot(0); }, 6000); }); } catch (e) {}

  G.SMD_MAIK_BACKUP = API;
})(typeof window !== "undefined" ? window : this);
