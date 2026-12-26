/* Ostéon shared parts: screens, reference lists, links into the rest of StewardMD, copy and share, alarms, and the
   encrypted store for the clinic list. ES5. host._p for the other osteon-*.js files. Loaded after osteon.js.
   Clinical lines stay in English in both languages, so a dose reads exactly as its reference gives it (the Tokós Clinic
   rule); buttons, headings and words said to a patient are in English and Hindi. */
(function (G) {
  "use strict";
  var host = G.OSTEON;
  if (!host || !host._internal || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico;
  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    ref: T("Reference", "संदर्भ"), copy: T("Copy", "कॉपी करें"), copied: T("Copied", "कॉपी हो गया"), share: T("Share", "साझा करें"), retry: T("Try again", "फिर कोशिश करें"), loading: T("Loading", "लोड हो रहा है"),
    err: T("This page did not load. Check your connection and try again.", "यह पेज लोड नहीं हुआ। अपना कनेक्शन जाँचें और फिर कोशिश करें।"),
    off: T("This did not open. Close Ostéon and open it from Home.", "यह नहीं खुला। Ostéon बंद करके इसे होम से खोलें।"),
    unit: T("A draft that no orthopaedic surgeon has reviewed yet. Follow your own unit's protocol.", "यह ड्राफ़्ट है, अभी किसी ऑर्थोपेडिक सर्जन ने इसकी समीक्षा नहीं की। अपनी यूनिट के प्रोटोकॉल का पालन करें।"),
    enNote: T("", "क्लिनिकल पाठ अंग्रेज़ी में है ताकि खुराक ठीक वैसी ही पढ़ी जाए जैसी गाइडलाइन में है।"), practice: T("Usual practice, no guideline line", "सामान्य अभ्यास, कोई गाइडलाइन पंक्ति नहीं"),
    noSave: T("This phone cannot save safely, so nothing was kept.", "यह फ़ोन सुरक्षित रूप से सहेज नहीं सकता, इसलिए कुछ नहीं रखा गया।")
  };
  function s(k, v) { return I.t(typeof k === "string" ? STR[k] || T(k, k) : k).replace(/\{(\w+)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }
  function h(k, v) { return esc(s(k, v)); }
  function hi() { return I.lang() === "hi"; }
  function en(t) { return hi() ? '<span lang="en">' + esc(t) + "</span>" : esc(t); }

  /* ---------- data ---------- */
  var cache = {};
  function load(p) { if (!cache[p]) cache[p] = I.getJSON(p).then(null, function (e) { delete cache[p]; throw e; }); return cache[p]; }

  /* ---------- screens ---------- */
  // o: {view, title, sub, html, back: fn, again: fn, leave: fn, focus, cls, noNote}
  function screen(o) {
    var same = st.view === o.view, sc = same && I.root().querySelector(".sp-scroll"), y = o.keep && sc ? sc.scrollTop : 0;
    if (!same || o.fresh) I.leave();
    st.view = o.view; st.again = o.again || null; st.onBack = o.back ? function () { o.back(); return true; } : null; if (o.leave) st.onLeave = o.leave;
    I.paint(I.top(o.backLabel ? s(o.backLabel) : I.raw("back"), esc(o.title), o.sub ? esc(o.sub) : "", I.langBtn()) + '<div class="sp-scroll sp-pad"><div class="sp-col ost' + (o.cls ? " " + o.cls : "") + '">' +
      (hi() && !o.noNote ? '<p class="sp-small ost-en">' + h("enNote") + "</p>" : "") + o.html + (o.noNote ? "" : '<p class="sp-note">' + h("unit") + "</p>") + "</div></div>", o.focus || null);
    if (y) I.root().querySelector(".sp-scroll").scrollTop = y;
  }
  // A hub tab body that waits for its file. render(data) returns html.
  function home(tab, sub, file, render, focusSel) {
    var data = null, failed = false;
    function draw() {
      st.view = "hub"; st.onBack = null;
      var body = data ? render(data) : failed ? '<div class="ost-empty" role="alert"><p>' + h("err") + '</p><button type="button" class="sp-btn sec" data-act="ostretry">' + h("retry") + "</button></div>" : '<p class="ost-empty" role="status">' + h("loading") + "</p>";
      I.paint(I.markTop(h(sub)) + '<div class="sp-scroll sp-pad"><div class="sp-col ost">' + host._learn.tabs(tab) + body + "</div></div>", focusSel);
    }
    A.ostretry = function () { failed = false; draw(); go(); };
    function go() { load(file).then(function (d) { data = d; }, function () { failed = true; }).then(function () { if (host.isOpen() && st.view === "hub" && st.prefs.tab === tab) draw(); }); }
    if (cache[file]) return cache[file].then(function (d) { data = d; if (host.isOpen() && st.view === "hub" && st.prefs.tab === tab) draw(); }, function () { failed = true; draw(); });
    draw(); go();
  }
  function toHub(tab, sel) { I.leave(); if (tab) I.setPref("tab", tab); I.renderHub(sel || null); }

  /* ---------- lines and references ---------- */
  function shorts(refs, keys) { return (keys || []).map(function (k) { return refs[k] ? refs[k].short : ""; }).filter(Boolean).join(", "); }
  function line(x, refs) { var r = shorts(refs, x.refs); return "<li>" + en(x.t) + (r ? ' <span class="ost-ref">' + esc(r) + "</span>" : "") + "</li>"; }
  function list(items, refs, cls) { var g = /dots/.test(cls || "") ? "ul" : "ol"; return "<" + g + ' class="' + (cls || "ost-steps") + '">' + items.map(function (x) { return line(x, refs); }).join("") + "</" + g + ">"; }
  function plain(items, cls) { return '<ul class="' + (cls || "ost-dots") + '">' + items.map(function (x) { return "<li>" + en(x) + "</li>"; }).join("") + "</ul>"; }
  function refList(refs, keys) {
    var seen = {}, out = ""; (keys || []).forEach(function (k) { if (seen[k] || !refs[k]) return; seen[k] = 1; out += '<li><a href="' + esc(refs[k].url) + '" target="_blank" rel="noopener noreferrer">' + en(refs[k].label) + "</a></li>"; });
    return out ? '<details class="ost-src"><summary>' + h("ref") + "</summary><ul>" + out + "</ul></details>" : "";
  }
  function keysOf(items) { return items.reduce(function (a, x) { return a.concat(x.refs || []); }, []); }

  /* ---------- controls ---------- */
  function btn(act, label, o) { o = o || {}; return '<button type="button" class="sp-btn ' + (o.kind || "sec") + (o.wide === false ? "" : " sp-wide") + '" data-act="' + act + '"' + (o.t != null ? ' data-t="' + esc(o.t) + '"' : "") + (o.v != null ? ' data-v="' + esc(o.v) + '"' : "") + (o.off ? " disabled" : "") + ">" + (o.icon ? ico(o.icon) + " " : "") + esc(typeof label === "string" ? label : s(label)) + "</button>"; }
  function chip(act, v, label, on, extra) { return '<button type="button" class="ost-chip" data-act="' + act + '" data-v="' + esc(v) + '" aria-pressed="' + !!on + '"' + (extra || "") + ">" + (on ? ico("check") : "") + "<span>" + label + "</span></button>"; }
  function seg(act, items, cur, label) { return '<div class="sp-seg ost-seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (x) { return '<button type="button" data-act="' + act + '" data-v="' + esc(x[0]) + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>"; }
  function field(id, label, o) {
    o = o || {}; return '<div class="ost-f"><label for="' + id + '">' + h(label) + '</label><input id="' + id + '" type="' + (o.type || "text") + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : "") + (o.max ? ' maxlength="' + o.max + '"' : "") + (o.ph ? ' placeholder="' + h(o.ph) + '"' : "") + ' autocomplete="off" value="' + esc(o.value == null ? "" : o.value) + '"></div>';
  }
  function area(id, label, v, rows) { return '<div class="ost-f"><label for="' + id + '">' + h(label) + '</label><textarea id="' + id + '" rows="' + (rows || 3) + '">' + esc(v || "") + "</textarea></div>"; }
  function select(id, label, items, cur) { return '<div class="ost-f"><label for="' + id + '">' + h(label) + '</label><select id="' + id + '">' + items.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(cur) ? " selected" : "") + ">" + esc(typeof x[1] === "string" ? x[1] : s(x[1])) + "</option>"; }).join("") + "</select></div>"; }
  function find(id, label) { return '<div class="ost-find">' + ico("search") + '<input type="search" id="' + id + '" autocomplete="off" aria-label="' + h(label) + '" placeholder="' + h(label) + '"></div>'; }
  // Every word typed must be somewhere in the row's data-k. count, if given, is told how many rows show.
  function filter(id, rows, noneId, told) {
    on(id, "input", function () {
      var q = val(id).toLowerCase().split(/\s+/).filter(Boolean), n = 0;
      Array.prototype.forEach.call(D.querySelectorAll(rows), function (r) { var k = r.getAttribute("data-k") || "", ok = q.every(function (w) { return k.indexOf(w) >= 0; }); r.hidden = !ok; if (ok) n++; });
      var z = D.getElementById(noneId); if (z) z.hidden = n > 0; if (told) told(n, q.length > 0);
    });
  }
  // Back to the screen a link was pressed on, or to the open tab.
  function returner(sel) { var a = st.again, hub = st.view === "hub"; return function () { if (a && !hub) a(); else toHub(null, typeof sel === "string" && /^\[|^#/.test(sel) ? sel : null); }; }
  function val(id) { var e = D.getElementById(id); return e ? String(e.value).trim() : ""; }
  function on(id, ev, fn) { var e = D.getElementById(id); if (e) e.addEventListener(ev, fn); }

  /* ---------- copy and share ---------- */
  function copy(text) {
    function ok() { I.haptic("success"); I.toast(s("copied")); }
    function old() { try { var t = D.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; D.body.appendChild(t); t.select(); D.execCommand("copy"); D.body.removeChild(t); ok(); } catch (e) {} }
    var n = G.navigator; if (n && n.clipboard && n.clipboard.writeText) n.clipboard.writeText(text).then(ok, old); else old();
  }
  function share(title, text) {
    try {
      var C = G.Capacitor, S = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Share;
      if (S && S.share) return void Promise.resolve(S.share({ title: title, text: text, dialogTitle: title })).then(null, function () {});
      if (G.navigator && G.navigator.share) return void G.navigator.share({ title: title, text: text }).then(null, function () {});
    } catch (e) {}
    copy(text);
  }

  /* ---------- the rest of StewardMD, above Ostéon ---------- */
  // Calculators (870) and protocol pages (140) sit under this overlay (880), so they are lifted while opened from here.
  // Disease pages (900) and SURGX operations (1255) already sit above it.
  var timer = 0;
  function calcOn() { return !!D.querySelector(".mc-overlay.on"); }
  function protoOn() { var o = D.getElementById("sbrefOverlay"); return !!o && o.classList.contains("open"); }
  function kbOn() { var o = D.getElementById("dxOverlay"); return !!o && o.classList.contains("on") && o.classList.contains("dx-reference-mode"); }
  function opOn() { try { return !!(G.SURGX && G.SURGX.isOpen && G.SURGX.isOpen()); } catch (e) { return false; } }
  function lifted() { return D.documentElement.classList.contains("ost-lift"); }
  function drop() { G.clearInterval(timer); D.documentElement.classList.remove("ost-lift"); }
  function openApp(kind, ref) {
    drop(); D.documentElement.classList.add("ost-lift");
    try { if (kind === "calc") G.MEDCALC.open(ref); else if (kind === "proto") G.SMD_KBPROTO.open({ id: ref }); else if (kind === "op") G.SURGX.open("procedure/" + ref); else if (kind === "kb") G.DX.openRef(ref, { standalone: true, backLabel: "‹ Back", onBack: function () {} }); else throw new Error(kind); } catch (e) { drop(); I.toast(s("off")); return; }
    timer = G.setInterval(function () { if (!host.isOpen()) drop(); }, 1000);
  }
  var hostBack = host.back; // swipe-back.js hands every back step to Ostéon while it is open: the page on top closes first.
  host.back = function () {
    if (kbOn()) { var kb = D.getElementById("dxMgmtBack"); if (kb) { kb.click(); return true; } }
    if (opOn()) { var ob = D.querySelector(".sgx-open .sgx-back, .sgx-back"); if (ob) ob.click(); if (!ob || !D.querySelector(".sgx-open .sgx-back, .sgx-back")) G.SURGX.close(); return true; }
    if (lifted() && calcOn()) { G.MEDCALC.close(); return true; }
    if (lifted() && protoOn()) { G.SB.closeRef(); return true; }
    return hostBack.apply(host, arguments);
  };
  var ICON = { calc: "calc", proto: "book", kb: "book", op: "list", fx: "bone", tool: "sliders", clinic: "steth", duty: "siren" }, OUT = { calc: 1, proto: 1, kb: 1, op: 1 };
  // Links: [kind, ref, label]. calc and proto open the app's own page; other kinds are screens a osteon-*.js file registers in P.go.
  function links(ls) {
    return '<div class="ost-links">' + (ls || []).map(function (l) { return '<button type="button" class="ost-link" data-act="ostgo" data-k="' + esc(l[0]) + '" data-t="' + esc(l[1]) + '">' + ico(ICON[l[0]] || "arrow") + "<span>" + en(l[2]) + "</span></button>"; }).join("") + "</div>";
  }
  A.ostgo = function (b) { var k = b.getAttribute("data-k"), t = b.getAttribute("data-t"); if (OUT[k]) return openApp(k, t); if (P.go[k]) P.go[k](t); };

  /* ---------- alarms: a phone notification when the app allows it, and always a buzz while Ostéon is open ---------- */
  function LN() { try { var C = G.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.LocalNotifications || null; } catch (e) { return null; } }
  // Never a patient label in a notification: it shows on the lock screen.
  function notify(id, at, title, body) {
    var L = LN(); if (!L) return Promise.resolve(false);
    return Promise.resolve(L.checkPermissions ? L.checkPermissions() : { display: "granted" }).then(function (p) { return p && p.display === "granted" ? p : L.requestPermissions(); })
      .then(function (p) { if (!p || p.display !== "granted") return false; return L.schedule({ notifications: [{ id: id, title: title, body: body, schedule: { at: new Date(at), allowWhileIdle: true } }] }).then(function () { return true; }); }).then(null, function () { return false; });
  }
  function unnotify(id) { var L = LN(); if (L && L.cancel) try { Promise.resolve(L.cancel({ notifications: [{ id: id }] })).then(null, function () {}); } catch (e) {} }

  /* ---------- storage ---------- */
  function lsGet(k, d) { try { var v = JSON.parse(G.localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { G.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  // The clinic list: AES-GCM through the app's clinic-crypto.js, the way SURGX keeps its notes on the phone (surgx-store.js), per account. It fails closed: with no
  // WebCrypto nothing is written. The key sits beside the data on the phone, so this protects a backup, not an unlocked phone.
  function uid() { try { var a = JSON.parse(G.localStorage.getItem("stewardmd_account") || "null"); return (a && (a.uid || a.email)) || "guest"; } catch (e) { return "guest"; } }
  var box = null, boxFor = "";
  function key() { return "smd_osteon_clinic_" + uid(); }
  function vault() {
    if (box && boxFor === uid()) return box;
    try {
      var C = G.SMD_CLINIC_CRYPTO, k = "smd_osteon_k_" + uid(), sec = G.localStorage.getItem(k), salt = G.localStorage.getItem(k + "_s"), a, i, x = "";
      if (!C || !G.crypto || !G.crypto.subtle) return null;
      if (!sec) { a = new Uint8Array(32); G.crypto.getRandomValues(a); for (i = 0; i < 32; i++) x += ("0" + a[i].toString(16)).slice(-2); sec = x; G.localStorage.setItem(k, sec); }
      if (!salt) { salt = C.newSalt(); G.localStorage.setItem(k + "_s", salt); }
      box = C.create(sec, salt); boxFor = uid(); return box;
    } catch (e) { return null; }
  }
  var clinic = {
    who: uid,
    ok: function () { return !!vault(); },
    // {list, error}: an unreadable store is reported, never treated as empty, so a save can not overwrite it.
    read: function () {
      var v = vault(), raw = null; try { raw = G.localStorage.getItem(key()); } catch (e) {}
      if (!raw) return Promise.resolve({ list: [] }); if (!v) return Promise.resolve({ list: [], error: true });
      return v.decrypt(raw).then(function (t) { return { list: JSON.parse(t).list || [] }; }).then(null, function () { return { list: [], error: true }; });
    },
    write: function (list) {
      var v = vault(), k = key(); if (!v) return Promise.resolve(false);
      return v.encrypt(JSON.stringify({ v: 1, list: list })).then(function (b) { G.localStorage.setItem(k, b); return true; }).then(null, function () { return false; });
    },
    wipe: function () { try { var k = "smd_osteon_k_" + uid(); [key(), k, k + "_s"].forEach(function (x) { G.localStorage.removeItem(x); }); } catch (e) {} box = null; }
  };

  /* ---------- time ---------- */
  function clock(ms) { var d = new Date(ms), m = d.getMinutes(); return d.getHours() + ":" + (m < 10 ? "0" : "") + m; }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dmy(ms) { var d = new Date(ms); return d.getDate() + " " + MON[d.getMonth()] + " " + d.getFullYear(); }
  function dayTxt(n) { var d = new Date(n * 86400000); return d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function local(ms) { var d = new Date(ms); function p(x) { return (x < 10 ? "0" : "") + x; } return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function todayStr() { return local(Date.now()).slice(0, 10); }
  function reduced() { try { return G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }

  var P = host._p = { T: T, STR: STR, s: s, h: h, en: en, hi: hi, load: load, screen: screen, home: home, toHub: toHub, line: line, list: list, plain: plain, refList: refList, keysOf: keysOf, shorts: shorts, btn: btn, chip: chip, seg: seg, field: field, area: area, select: select,
    val: val, on: on, find: find, filter: filter, returner: returner, copy: copy, share: share, openApp: openApp, links: links, go: {}, notify: notify, unnotify: unnotify, lsGet: lsGet, lsSet: lsSet, clinic: clinic, clock: clock, dmy: dmy, dayTxt: dayTxt, local: local, todayStr: todayStr, reduced: reduced };
})(typeof window !== "undefined" ? window : this);
