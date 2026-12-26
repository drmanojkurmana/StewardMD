/* codeblue-team.js: Code Blue team screens and the bridge to the live code screen (window.CodeBlueTeam). Flag smd_code_team.
 * One phone leads; others join with a QR or a 6 character code and pick a role. codeblue-live.js stays the only code screen:
 * this file copies its log to the team and writes the team's events back into it. Losing the link never stops a local timer or
 * the metronome; the chip says "Not linked" at once and the logs join up again on return. */
(function (G) {
  "use strict";
  var Core = G.CodeBlueTeamCore, D = G.document;
  var net = null, root = null, screen = "home", busy = "", shownDup = 0, loading = null, lastEnded = false, off = null, joinRole = "";
  var TX = {
    title: ["Code Blue team", "कोड ब्लू टीम"], intro: ["One phone leads and keeps the clock. Others join and pick a role. Everyone sees one log.", "एक फ़ोन लीड करता है और घड़ी रखता है। बाकी जुड़कर भूमिका चुनते हैं। सबको एक ही लॉग दिखता है।"],
    lead: ["Lead a team", "टीम लीड करें"], join: ["Join a team", "टीम से जुड़ें"], drill: ["Drill", "ड्रिल"],
    drillSub: ["Practice in real time. Nothing goes to a patient record. Role prompts are spoken.", "असली समय में अभ्यास। मरीज के रिकॉर्ड में कुछ नहीं जाता। भूमिका के अनुसार आवाज़ में संकेत।"],
    net: ["Teams link over the internet, because Bluetooth here joins two phones only. No patient name or number is sent. Notes stay on the phone that wrote them.", "टीम इंटरनेट से जुड़ती है, क्योंकि यहां ब्लूटूथ केवल दो फ़ोन जोड़ता है। मरीज का नाम या नंबर नहीं भेजा जाता। नोट उसी फ़ोन पर रहते हैं।"],
    show: ["Show this to each person who joins. The code changes after each one.", "जुड़ने वाले हर व्यक्ति को यह दिखाएं। हर बार कोड बदलता है।"], prep: ["Preparing the code", "कोड तैयार हो रहा है"],
    noNet: ["No internet. The code timer still works on this phone.", "इंटरनेट नहीं है। इस फ़ोन पर टाइमर चलता रहेगा।"], limited: ["Too many codes in a short time. A new code comes in a minute.", "कम समय में बहुत कोड बने। एक मिनट में नया कोड आएगा।"],
    wants: ["wants to join. Does their phone show", "जुड़ना चाहते हैं। क्या उनके फ़ोन पर यह दिखता है"], someone: ["Someone", "कोई"], accept: ["Yes, add", "हां, जोड़ें"], refuse: ["No", "नहीं"],
    team: ["Team", "टीम"], you: ["you", "आप"], leadw: ["lead", "लीड"], linked: ["Linked", "जुड़ा है"], lost: ["Not linked", "जुड़ा नहीं है"], pick: ["Your role", "आपकी भूमिका"], noRole: ["No role yet", "भूमिका नहीं चुनी"],
    code: ["6 character code", "6 अक्षर का कोड"], scan: ["Scan the QR code", "QR कोड स्कैन करें"], go: ["Join", "जुड़ें"], same: ["The lead's phone should show the same number. They tap Yes, add.", "लीड के फ़ोन पर यही नंबर होना चाहिए। वे \"हां, जोड़ें\" दबाएंगे।"],
    waitStart: ["You are in. The code screen opens when the lead starts the clock.", "आप जुड़ गए। लीड के घड़ी शुरू करते ही कोड स्क्रीन खुलेगी।"], start: ["Start the clock", "घड़ी शुरू करें"], back: ["Back to the code", "कोड पर वापस"], leave: ["Leave the team", "टीम छोड़ें"], endTeam: ["End the team", "टीम समाप्त करें"],
    dup: ["Logged on two phones", "दो फ़ोन पर दर्ज"], dupSub: ["Same event, or two events? Nothing is merged until you choose.", "एक ही घटना या दो? आपके चुनने तक कुछ नहीं जोड़ा जाता।"], sameEv: ["Same event", "एक ही"], both: ["Keep both", "दोनों रखें"],
    bad: ["That code was not found. Codes work once. Ask the lead for the one on screen now.", "यह कोड नहीं मिला। कोड एक बार चलता है। लीड से अभी स्क्रीन पर दिख रहा कोड लें।"], fail: ["Could not join. Check the internet and try again.", "जुड़ नहीं सके। इंटरनेट जांचें और फिर कोशिश करें।"],
    ended: ["The lead ended the code.", "लीड ने कोड समाप्त किया।"], endHere: ["End here too", "यहां भी समाप्त करें"], close: ["Close", "बंद करें"], prompts: ["Role prompts", "भूमिका संकेत"]
  };
  var lang = (function () { try { return localStorage.getItem("smd_cbt_lang") === "hi" ? "hi" : "en"; } catch (e) { return "en"; } })();
  function t(k) { return TX[k][lang === "hi" ? 1 : 0]; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function on() { return !!(G.SMD_ACC_FLAGS && G.SMD_ACC_FLAGS.on("smd_code_team")); }
  function live() { return G.CodeBlueLive && G.CodeBlueLive._team; }
  function active() { return !!(net && net.joined()); }
  function member() { return active() && net.side() === "member"; }

  /* kardia-sync.js (key agreement, codes) and kardia-qr.js load on the first use only. */
  function need() {
    if (G.KARDIA_SYNC && G.KARDIA_QR) return Promise.resolve();
    if (loading) return loading;
    function js(src) { return new Promise(function (res, rej) { var s = D.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error(src)); }; D.head.appendChild(s); }); }
    loading = Promise.all([G.KARDIA_QR ? null : js("/kardia-qr.js"), G.KARDIA_SYNC ? null : js("/kardia-sync.js")]).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  function token() {
    try { var u = G.SMD_AUTH && G.SMD_AUTH.currentUser; if (u && u.getIdToken) return u.getIdToken().then(function (x) { return x || "kardia-anon"; }, function () { return "kardia-anon"; }); } catch (e) {}
    return Promise.resolve("kardia-anon");
  }
  function make() {
    if (off) off();
    net = G.CodeBlueTeamNet.create({
      K: G.KARDIA_SYNC, subtle: G.crypto.subtle, random: function (n) { return G.crypto.getRandomValues(new Uint8Array(n)); }, now: function () { return Date.now(); },
      fetch: function (u, o) { return G.fetch(u, o); }, WebSocket: G.WebSocket, token: token, http: G.SMD_KARDIA_SYNC_URL || null,
      setTimeout: G.setTimeout.bind(G), clearTimeout: G.clearTimeout.bind(G), setInterval: G.setInterval.bind(G), clearInterval: G.clearInterval.bind(G),
      state: function () { var L = live(); return L ? L.state() : {}; }
    });
    lastEnded = false; off = net.on(onNet); return net;
  }

  /* ---------- live screen <-> team log ---------- */
  var known = {}; // team id -> label last copied, so an edit on this phone is noticed
  function reset() { known = {}; }
  /* This phone's log to the team. Called by the live screen after every change. */
  function push(sess) {
    if (!active() || !sess || !net.log()) return;
    var log = net.log(), here = {}, wrote = false;
    sess.events.forEach(function (e) {
      if (!e.tid) {
        if (member() && (e.kind === "modeSet" || e.kind === "cprStart" || e.kind === "cprEnd")) return; // the lead's log has these
        var op = log.add({ t: e.elapsed, kind: e.kind, label: e.label, role: net.role() }); e.tid = op.i; known[e.tid] = e.label; wrote = true;
      } else if (known[e.tid] !== undefined && known[e.tid] !== e.label) { log.change(e.tid, { label: e.label }); known[e.tid] = e.label; wrote = true; }
      if (e.tid) here[e.tid] = 1;
    });
    Object.keys(known).forEach(function (id) { if (!here[id]) { var cur = log.get(id); if (cur && !cur.d) { log.change(id, { del: true }); wrote = true; } delete known[id]; } });
    if (wrote) net.changed();
  }
  /* The team's events into this phone's log. */
  function pull(sess) {
    if (!active() || !sess || !net.log()) return false;
    var ev = net.log().events(), byId = {}, changed = false, me = net.me();
    ev.forEach(function (e) { byId[e.id] = e; });
    sess.events = sess.events.filter(function (e) { if (!e.tid || byId[e.tid]) return true; delete known[e.tid]; changed = true; return false; });
    var have = {}; sess.events.forEach(function (e) { if (e.tid) have[e.tid] = e; });
    ev.forEach(function (e) {
      var cur = have[e.id];
      if (!cur) { sess.events.push({ id: "t-" + e.id, tid: e.id, elapsed: e.elapsed, kind: e.kind, label: e.label, edited: e.edited, source: "team", role: e.role }); known[e.id] = e.label; changed = true; }
      else {
        if (e.by !== me && cur.label !== e.label) { cur.label = e.label; cur.edited = e.edited; known[e.id] = e.label; changed = true; }
        if (cur.role !== e.role) { cur.role = e.role; changed = true; }
      }
    });
    return changed;
  }
  /* This phone's own watch speaks the same role's cues (the watches never talk to each other). */
  var toldWatch = "";
  function tellWatch() {
    try {
      var C = G.Capacitor, p = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.WatchBridge, F = G.SMD_ACC_FLAGS;
      if (!p || !p.codeTeam || (C.getPlatform && C.getPlatform() !== "ios")) return;
      var m = { active: active(), role: active() ? net.role() || "" : "", drill: active() && net.drill(), prompts: !!(F && F.on("smd_code_prompts")), fatigue: !!(F && F.on("smd_code_fatigue")) }, k = JSON.stringify(m);
      if (k === toldWatch) return; toldWatch = k; var r = p.codeTeam(m); if (r && r.catch) r.catch(function () {});
    } catch (e) {}
  }
  function onNet(type) {
    var L = live(); tellWatch();
    if (type === "log" && L) L.pull();
    if ((type === "lead" || type === "clock" || type === "joined") && member() && L) {
      var s = net.leadState(), e = net.leadElapsed();
      if (s && s.r && e != null) { if (!L.running()) { reset(); L.start({ mode: s.m, drill: net.drill(), elapsed: e, team: true }); if (root) close(); } else L.setClock(e, !!s.p); }
    }
    if (type === "ended" && !lastEnded) { lastEnded = true; if (L) L.refresh(); }
    if (type === "log" || type === "change" || type === "joined" || type === "ended") { if (L) L.refresh(); if (root) render(); }
  }

  /* ---------- prompts for this phone's role ---------- */
  function promptsOn() { return active() && (net.drill() || !!(G.SMD_ACC_FLAGS && G.SMD_ACC_FLAGS.on("smd_code_prompts"))); }
  function hears(cue) { return !promptsOn() || !net.role() || Core.roleHears(net.role(), cue); }
  function ticks() { return !promptsOn() || !net.role() || Core.roleTicks(net.role()); }
  function breaths() { return !promptsOn() || !net.role() || Core.roleBreaths(net.role()); }

  /* ---------- screens ---------- */
  function b(act, label, cls, extra) { return '<button type="button" class="cbt-btn ' + (cls || "") + '" data-t="' + act + '"' + (extra || "") + ">" + label + "</button>"; }
  function roles(cur) { return '<div class="cbt-roles" role="group" aria-label="' + t("pick") + '">' + Core.ROLES.map(function (r) { return b("role", esc(Core.roleName(r.id, lang)), "cbt-role" + (cur === r.id ? " on" : ""), ' data-r="' + r.id + '" aria-pressed="' + (cur === r.id) + '"'); }).join("") + "</div>"; }
  function memberList() {
    return "<h3>" + t("team") + "</h3><ul class='cbt-list'>" + net.members().map(function (m) {
      var mine = m.dev === net.me(); return "<li><span>" + esc(Core.roleName(m.role, lang) || t("noRole")) + (m.lead ? " · " + t("leadw") : "") + (mine ? " · " + t("you") : "") + '</span><b class="' + (m.linked || mine ? "ok" : "bad") + '">' + (m.linked || mine ? t("linked") : t("lost")) + "</b></li>";
    }).join("") + "</ul>";
  }
  function dupList() {
    var d = net.log() ? net.log().duplicates() : []; shownDup = d.length; if (!d.length || net.side() !== "lead") return "";
    var R = G.CodeBlueReport, mm = function (s) { return R ? R.mmss(s) : Math.round(s) + " s"; };
    return '<div class="cbt-card" data-state="dups"><h3>' + t("dup") + "</h3><p>" + t("dupSub") + "</p>" + d.map(function (x) {
      return '<div class="cbt-dup"><p>' + esc(mm(x.a.elapsed) + " " + x.a.label + " (" + (Core.roleName(x.a.role, lang) || x.a.by) + ")") + "<br>" + esc(mm(x.b.elapsed) + " " + x.b.label + " (" + (Core.roleName(x.b.role, lang) || x.b.by) + ")") + '</p><div class="cbt-row">' + b("dup-same", t("sameEv"), "pri", ' data-a="' + esc(x.a.id) + '" data-b="' + esc(x.b.id) + '"') + b("dup-both", t("both"), "", ' data-k="' + esc(x.key) + '"') + "</div></div>";
    }).join("") + "</div>";
  }
  function body() {
    if (busy) return '<p class="cbt-note" role="status">' + esc(busy) + "</p>";
    if (net && net.side() === "lead" && net.joined()) {
      var info = net.joinInfo(), wait = net.waiting(), n = net.note(), L = live(), running = L && L.running();
      return wait.map(function (w, i) { return '<div class="cbt-card cbt-ask" data-state="ask"><p>' + t("someone") + " " + t("wants") + ' <b class="cbt-code4">' + esc(w.code4) + '</b>?</p><div class="cbt-row">' + b("accept", t("accept"), "pri", ' data-i="' + i + '"') + b("refuse", t("refuse"), "", ' data-i="' + i + '"') + "</div></div>"; }).join("") +
        dupList() + (running ? b("close", t("back"), "pri wide") : b("start", t("start"), "pri wide")) + memberList() + "<h3>" + t("pick") + "</h3>" + roles(net.role()) +
        '<div class="cbt-card"><p>' + t("show") + "</p>" + (info ? '<canvas id="cbtQr" width="240" height="240" role="img" aria-label="QR"></canvas><p class="cbt-code" data-state="code">' + esc(info.code.slice(0, 3) + " " + info.code.slice(3)) + "</p>" : '<p class="cbt-note" role="status">' + (n === "offline" || n === "relay" ? t("noNet") : n === "rate-limited" ? t("limited") : t("prep")) + "</p>") + "</div>" + b("leave", t("endTeam"), "quiet wide");
    }
    if (net && net.side() === "member" && net.joined()) return (net.leadState() && net.leadState().r ? b("close", t("back"), "pri wide") : '<p class="cbt-note" role="status">' + t("waitStart") + "</p>") + "<h3>" + t("pick") + "</h3>" + roles(net.role()) + memberList() + b("leave", t("leave"), "quiet wide");
    if (screen === "confirm") return '<div class="cbt-card" data-state="confirm"><p class="cbt-code">' + esc(net.confirmCode()) + "</p><p>" + t("same") + "</p></div>" + b("cancel", t("close"), "quiet wide");
    if (screen === "join") {
      var C = G.Capacitor, can = !!(C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.CapacitorBarcodeScanner);
      return "<h3>" + t("pick") + "</h3>" + roles(joinRole) + (can ? b("scan", t("scan"), "pri wide") : "") + '<label for="cbtCode">' + t("code") + '</label><input id="cbtCode" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="7" placeholder="ABC 234"><p class="cbt-err" id="cbtErr" role="alert"></p>' + b("join-go", t("go"), can ? "wide" : "pri wide") + b("home", t("close"), "quiet wide");
    }
    return "<p>" + t("intro") + "</p>" + '<button type="button" class="cbt-toggle' + (drill ? " on" : "") + '" data-t="drill" aria-pressed="' + drill + '"><b>' + t("drill") + "</b><span>" + t("drillSub") + "</span></button>" + b("lead", t("lead"), "pri wide") + b("join", t("join"), "wide") + '<p class="cbt-note">' + t("net") + "</p>";
  }
  var drill = false;
  function render() {
    if (!root) return;
    var code = D.getElementById("cbtCode"), keep = code ? code.value : "", foc = code && D.activeElement === code, top = root.querySelector(".cbt-body") ? root.querySelector(".cbt-body").scrollTop : 0;
    root.innerHTML = '<div class="cbt-head"><h2>' + t("title") + "</h2>" + b("lang", lang === "hi" ? "EN" : "हिं", "cbt-lang", ' aria-label="' + (lang === "hi" ? "English" : "Hindi") + '"') + b("close", t("close"), "") + '</div><div class="cbt-body">' + body() + "</div>";
    root.querySelector(".cbt-body").scrollTop = top;
    var c2 = D.getElementById("cbtCode"); if (c2 && keep) { c2.value = keep; if (foc) c2.focus(); }
    var info = net && net.side() === "lead" && net.joinInfo(); if (info) qr(D.getElementById("cbtQr"), info.qr);
  }
  function qr(cv, text) {
    var Q = G.KARDIA_QR; if (!cv || !Q || !cv.getContext) return;
    try {
      var q = Q(0, "M"); q.addData(text, "Byte"); q.make(); var n = q.getModuleCount(), s = Math.max(2, Math.ceil(260 / (n + 8))), x = cv.getContext("2d"); cv.width = cv.height = (n + 8) * s;
      x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = "#000"; for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect((c + 4) * s, (r + 4) * s, s, s);
    } catch (e) {}
  }
  function open() {
    if (!on() || !D) return false;
    if (!root) { root = D.createElement("div"); root.id = "cbtRoot"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", t("title")); root.addEventListener("click", click); D.body.appendChild(root); }
    if (!active()) { var L = live(); drill = L && L.running() ? L.state().drill : drill; screen = "home"; }
    render(); return true;
  }
  function close() { if (root) { root.remove(); root = null; } }
  function err(e) { busy = ""; render(); var el = D.getElementById("cbtErr"); if (el) el.textContent = e && (e.reason === "not-found" || e.reason === "bad-code") ? t("bad") : e && e.reason === "rate-limited" ? t("limited") : t("fail"); }
  function doJoin(input) {
    busy = "..."; render();
    need().then(function () { return make().join(input, { role: joinRole }); }).then(function () { busy = ""; screen = "confirm"; render(); }, function (e) { net = null; screen = "join"; err(e); });
  }
  function click(e) {
    var el = e.target.closest ? e.target.closest("[data-t]") : null; if (!el) return; e.stopPropagation(); var a = el.getAttribute("data-t"), L = live();
    if (a === "close") { close(); return; }
    if (a === "lang") { lang = lang === "hi" ? "en" : "hi"; try { localStorage.setItem("smd_cbt_lang", lang); } catch (x) {} render(); return; }
    if (a === "drill") { if (!(L && L.running())) drill = !drill; render(); return; }
    if (a === "home") { screen = "home"; render(); return; }
    if (a === "join") { screen = "join"; render(); return; }
    if (a === "lead") { busy = t("prep"); render(); need().then(function () { reset(); return make().host({ drill: drill, role: "" }); }).then(function () { busy = ""; if (L && L.running()) L.push(); render(); }, function (x) { net = null; err(x); }); return; }
    if (a === "join-go") { var i = D.getElementById("cbtCode"); doJoin(i ? i.value : ""); return; }
    if (a === "scan") {
      try { G.Capacitor.Plugins.CapacitorBarcodeScanner.scanBarcode({ hint: 0, scanInstructions: t("scan"), scanButton: false, scanText: " ", cameraDirection: 1, scanOrientation: 3 }).then(function (r) { if (r && r.ScanResult) doJoin(r.ScanResult); }, function () {}); } catch (x) { err(x); }
      return;
    }
    if (a === "cancel") { if (net) net.stop(); net = null; screen = "join"; render(); return; }
    if (a === "accept") { net.accept(net.waiting()[+el.getAttribute("data-i")]); return; }
    if (a === "refuse") { net.refuse(net.waiting()[+el.getAttribute("data-i")]); return; }
    if (a === "role") { var r = el.getAttribute("data-r"); if (active()) net.setRole(net.role() === r ? "" : r); else joinRole = joinRole === r ? "" : r; if (L) L.cues(); render(); return; }
    if (a === "start") { if (L && !L.running()) L.start({ drill: net.drill() }); close(); return; }
    if (a === "dup-same") { net.log().merge(el.getAttribute("data-a"), el.getAttribute("data-b")); net.changed(); return; }
    if (a === "dup-both") { net.log().keepBoth(el.getAttribute("data-k")); net.changed(); return; }
    if (a === "leave") { leave(); render(); }
  }
  function leave() { if (net) { net.stop(); } net = null; screen = "home"; tellWatch(); var L = live(); if (L) { L.refresh(); L.cues(); } }

  /* What the live screen shows. */
  function chip() {
    if (!on()) return "";
    if (!active()) return '<button type="button" class="cbl-iconbtn" data-act="team" aria-label="' + t("title") + '"><span>' + t("team") + "</span></button>";
    var bad = !net.linked(), dup = net.side() === "lead" && net.log() ? net.log().duplicates().length : 0, ask = net.side() === "lead" ? net.waiting().length : 0;
    return '<button type="button" class="cbl-iconbtn cbt-chip' + (bad ? " bad" : ask || dup ? " ask" : "") + '" data-act="team" data-state="team-chip"><span>' + (bad ? t("lost") : t("team") + " " + net.members().length) + (ask || dup ? " · " + (ask + dup) : "") + "</span></button>";
  }
  function banner() { return lastEnded && member() ? '<div class="cbl-watchprompt" data-state="team-ended" role="group"><p>' + t("ended") + '</p><div class="cbl-row"><button type="button" class="cbl-btn cbl-primary" data-act="team-end">' + t("endHere") + "</button></div></div>" : ""; }
  function codeEnded() { if (active() && net.side() === "lead") net.endCode(); if (active()) G.setTimeout(leave, 2500); }
  G.CodeBlueTeam = { on: on, open: open, close: close, isOpen: function () { return !!root; }, active: active, member: member, chip: chip, banner: banner, push: push, pull: pull, hears: hears, ticks: ticks, breaths: breaths, codeEnded: codeEnded, reset: reset,
    drill: function () { return active() ? net.drill() : false; }, roleName: function (r) { return Core.roleName(r, lang); }, _net: function () { return net; }, _need: need, _make: make };
})(window);
